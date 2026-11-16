import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
} from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { openai } from "@workspace/integrations-openai-ai-server";

/**
 * Opt-in live integration test for the AI smart-content endpoint.
 *
 * All StepUp AI features funnel through a single endpoint
 * (`POST /api/generate-smart-content`). This test boots the real Express app,
 * signs in as a freshly-seeded confirmed Supabase therapist, and exercises every
 * content type (plus the client-facing aliases) against the live endpoint — which
 * calls the isolated test Supabase project (for RLS) and, only when explicitly enabled,
 * the real OpenAI integration.
 *
 * It also guards the auth gate (401 without/with a bad token) and RLS (a user
 * cannot reach another user's child). All seeded users/rows are cleaned up.
 *
 * Required env for an explicit live run:
 *   SUPABASE_TEST_URL, SUPABASE_TEST_ANON_KEY, SUPABASE_TEST_SERVICE_ROLE_KEY,
 *   SUPABASE_TEST_PROJECT_REF, SUPABASE_PRODUCTION_URL (or VITE_SUPABASE_URL),
 *   AI_INTEGRATIONS_OPENAI_API_KEY
 *   (optional) AI_INTEGRATIONS_OPENAI_BASE_URL — defaults to https://api.openai.com/v1
 * The focused profession-goal regression only needs the isolated test Supabase
 * configuration; it stubs the AI provider.
 */

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? "";
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const liveAiTestsEnabled =
  process.env.RUN_LIVE_AI_TESTS === "1" &&
  process.env.AI_LIVE_TESTS_DISABLED !== "1";

const hasEnv = Boolean(
  liveAiTestsEnabled &&
  SUPABASE_URL &&
    ANON_KEY &&
    SERVICE_KEY &&
    process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
);

const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

const anonHeaders = {
  apikey: ANON_KEY,
  "Content-Type": "application/json",
};

const RUN_TAG = `aitest_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;

interface SeededUser {
  id: string;
  email: string;
  token: string;
}

async function createConfirmedUser(label: string): Promise<SeededUser> {
  const email = `${RUN_TAG}_${label}@stepupapp.co`;
  const password = `Pw_${RUN_TAG}_${label}!`;

  const createRes = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders,
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  if (!createRes.ok) {
    throw new Error(
      `Failed to create user ${label}: ${createRes.status} ${await createRes.text()}`,
    );
  }
  const created = await createRes.json();
  const id: string = created.id;

  const tokenRes = await fetch(
    `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: anonHeaders,
      body: JSON.stringify({ email, password }),
    },
  );
  if (!tokenRes.ok) {
    throw new Error(
      `Failed to sign in user ${label}: ${tokenRes.status} ${await tokenRes.text()}`,
    );
  }
  const tokenJson = await tokenRes.json();
  const token: string = tokenJson.access_token;
  if (!token) throw new Error(`No access token returned for user ${label}`);

  return { id, email, token };
}

async function seedChild(therapistId: string): Promise<string> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/children`, {
    method: "POST",
    headers: { ...serviceHeaders, Prefer: "return=representation" },
    body: JSON.stringify({
      therapist_id: therapistId,
      name: `ילד בדיקה ${RUN_TAG}`,
      gender: "זכר",
      age: 7,
      diagnosis: "בדיקה אוטומטית",
      background: "נוצר על ידי בדיקת אינטגרציה ויימחק בסיומה",
      sensory_status: "תקין",
      motor_gross_status: "תקין",
      motor_fine_status: "דורש חיזוק",
      social_status: "תקין",
      cognitive_status: "תקין",
      adl_status: "תקין",
      yearly_goals: [
        { id: "goal-1", description: "שיפור התארגנות במטלה" },
      ],
    }),
  });
  if (!res.ok) {
    throw new Error(`Failed to seed child: ${res.status} ${await res.text()}`);
  }
  const rows = await res.json();
  return rows[0].id;
}

async function seedSession(
  childId: string,
  observations = "מפגש בדיקה: עבודה על מוטוריקה עדינה, שיתוף פעולה טוב.",
): Promise<void> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/sessions`, {
    method: "POST",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
    body: JSON.stringify({
      child_id: childId,
      date: new Date().toISOString(),
      observations,
    }),
  });
  if (!res.ok) {
    // Sessions are helpful context for progress reports but not strictly required;
    // surface the failure so a schema drift is visible rather than silently skipped.
    throw new Error(
      `Failed to seed session: ${res.status} ${await res.text()}`,
    );
  }
}

async function deleteRows(table: string, filter: string): Promise<void> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${filter}`, {
    method: "DELETE",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
  });
  if (!response.ok) {
    throw new Error(
      `Failed to delete test rows from ${table}: ${response.status} ${await response.text()}`,
    );
  }
}

async function cleanupChildDocuments(childId: string): Promise<void> {
  const reportResponse = await fetch(
    `${SUPABASE_URL}/rest/v1/ai_reports?child_id=eq.${childId}&select=id,content`,
    { headers: serviceHeaders },
  );
  if (!reportResponse.ok) {
    throw new Error(
      `Failed to read test IEP documents: ${reportResponse.status} ${await reportResponse.text()}`,
    );
  }
  const reports = await reportResponse.json();
  const storagePaths = new Set<string>();
  for (const report of Array.isArray(reports) ? reports : []) {
    if (typeof report.content?.docx?.storage_path === "string") {
      storagePaths.add(report.content.docx.storage_path);
    }
    if (typeof report.id === "string") {
      storagePaths.add(`${childId}/iep_${report.id}.docx`);
    }
  }

  const filesResponse = await fetch(
    `${SUPABASE_URL}/rest/v1/child_files?child_id=eq.${childId}&select=storage_path`,
    { headers: serviceHeaders },
  );
  if (!filesResponse.ok) {
    throw new Error(
      `Failed to read test child files: ${filesResponse.status} ${await filesResponse.text()}`,
    );
  }
  const files = await filesResponse.json();
  for (const file of Array.isArray(files) ? files : []) {
    if (typeof file.storage_path === "string" && file.storage_path.trim()) {
      storagePaths.add(file.storage_path);
    }
  }

  const storageCleanup = await Promise.all(
    [...storagePaths].map(async (storagePath) => {
      const response = await fetch(
        `${SUPABASE_URL}/storage/v1/object/child-documents/${storagePath}`,
        {
          method: "DELETE",
          headers: {
            apikey: SERVICE_KEY,
            Authorization: `Bearer ${SERVICE_KEY}`,
          },
        },
      );
      if (!response.ok && response.status !== 404) {
        throw new Error(
          `Failed to remove test document: ${response.status} ${await response.text()}`,
        );
      }
    }),
  ).then(
    () => null,
    (error) => error,
  );
  await deleteRows("child_files", `child_id=eq.${childId}`);
  if (storageCleanup) throw storageCleanup;
}

async function waitForUsageEvents(
  therapistId: string,
  taskTypes: string[],
): Promise<any[]> {
  const query = encodeURIComponent(`"${taskTypes.join('","')}"`);
  const url =
    `${SUPABASE_URL}/rest/v1/ai_usage_events?therapist_id=eq.${therapistId}` +
    `&task_type=in.(${query})&select=model,estimated_cost_usd,task_type` +
    "&order=created_at.desc";
  for (let attempt = 0; attempt < 20; attempt++) {
    const response = await fetch(url, { headers: serviceHeaders });
    if (response.ok) {
      const rows = await response.json();
      if (Array.isArray(rows) && rows.length > 0) return rows;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return [];
}

async function deleteUser(id: string): Promise<void> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${id}`, {
    method: "DELETE",
    headers: serviceHeaders,
  });
  if (!response.ok && response.status !== 404) {
    throw new Error(
      `Failed to delete integration-test user: ${response.status} ${await response.text()}`,
    );
  }
}

let server: Server;
let endpoint: string;
let goalRecommendationsEndpoint: string;
let userA: SeededUser;
let userB: SeededUser;
let childId: string;
let otherChildId: string;

async function callEndpoint(
  body: Record<string, unknown>,
  token: string | null,
): Promise<{ status: number; json: any }> {
  return callEndpointAt(endpoint, body, token);
}

async function callEndpointAt(
  targetEndpoint: string,
  body: Record<string, unknown>,
  token: string | null,
): Promise<{ status: number; json: any }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(targetEndpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    /* non-JSON body */
  }
  return { status: res.status, json };
}

const describeIf = hasEnv ? describe : describe.skip;
const hasIsolatedTestSupabase = Boolean(
  process.env.SUPABASE_TEST_URL &&
    process.env.SUPABASE_TEST_ANON_KEY &&
    process.env.SUPABASE_TEST_SERVICE_ROLE_KEY &&
    process.env.SUPABASE_TEST_PROJECT_REF,
);
const describeIsolatedTestSupabaseIf = hasIsolatedTestSupabase
  ? describe
  : describe.skip;

const NEW_PROFESSION_GOALS = [
  {
    profession: "ריפוי בעיסוק",
    goals: [
      "ייצוב שורש כף היד באקסטנציה והפחתת לחץ מפצה",
      "מתן משוב סנסורי וחזותי לגבולות השורה והאות",
      "עידוד אחיזת שלוש אצבעות דינמית וויסות עוצמת הלחיצה",
      "מתן קלט פרופריוצפטיבי עמוק להורדת עוררות וארגון מערכת העצבים",
      "אפשרות לתנועה עדינה תוך כדי שמירה על קשב למורה",
      "בניית כוח גזירה, הפרדת תנועת אגודל ושליטה בפתיחה-סגירה",
      "חיזוק קשתות כף היד וקשת אגודל-אצבע (Web Space)",
    ],
  },
  {
    profession: "קלינאות תקשורת",
    goals: [
      "דיוק הפקת הפונמה ברמת צליל מבודד $\\leftarrow$ הברה $\\leftarrow$ מילה",
      "הכללת ההיגוי המדויק בתוך משחק חווייתי ושילוב מודעות פונולוגית",
      "חיזוק אחסון המידע בלקסיקון המנטלי ושיפור מהירות השליפה",
      "לימוד אסטרטגיית הגדרה עצמית של מילים ללא תלות בשליפה מיידית",
      "תרגול שלבי פנייה: הפניית קשב או גוף לפי נוחות הילד $\\leftarrow$ פתיח $\\leftarrow$ הקשבה לתגובה $\\leftarrow$ תור הבא",
      "יוזמה עצמאית לבקשת משחק/חטיף מול חברים לכיתה",
    ],
  },
  {
    profession: "חינוך מיוחד",
    goals: [
      "פירוק משימה מורכבת לשלבים ברורים: פתח ספר $\\leftarrow$ מצא עמוד $\\leftarrow$ קרא שאלה 1",
      "הדגמה קולית של תהליך החשיבה: 'איך אני יודע מה לחפש בשאלה?'",
      "הדגשת מילת השאלה בצבע מסוים ואיתור התשובה בטקסט באותו הצבע",
      "שיפור שטף הקריאה, הדיוק והביטחון העצמי",
    ],
  },
];

describeIf("AI smart-content endpoint (live integration)", () => {
  beforeAll(async () => {
    // Boot the real Express app on an ephemeral port.
    const { default: app } = await import("../src/app");
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const { port } = server.address() as AddressInfo;
    endpoint = `http://127.0.0.1:${port}/api/generate-smart-content`;
    goalRecommendationsEndpoint = `http://127.0.0.1:${port}/api/goal-recommendations`;

    // Seed two confirmed therapists and one child belonging to user A.
    [userA, userB] = await Promise.all([
      createConfirmedUser("a"),
      createConfirmedUser("b"),
    ]);
    childId = await seedChild(userA.id);
    // Keep the foreign observation on the second therapist's child so the
    // target therapist's free-account fixture still has one child, matching
    // the subscription policy assumptions used by the rest of this suite.
    otherChildId = await seedChild(userB.id);
    await Promise.all([
      seedSession(
        childId,
        "OBSERVATION_221_TARGET: במפגש חיצוני הילד יזם משחק משותף ובנה מגדל קוביות.",
      ),
      seedSession(childId, ""),
      seedSession(
        otherChildId,
        "OBSERVATION_221_FOREIGN: תצפית השייכת לילד אחר ואסור שתיכנס לתל״א.",
      ),
    ]);
  });

  afterAll(async () => {
    // Clean up every row this test could have created, then the auth users.
    if (childId) {
      await deleteRows("ai_insights", `child_id=eq.${childId}`);
      await deleteRows("ai_reports", `child_id=eq.${childId}`);
      await deleteRows("session_preparations", `child_id=eq.${childId}`);
      await deleteRows("sessions", `child_id=eq.${childId}`);
      await deleteRows("children", `id=eq.${childId}`);
    }
    if (otherChildId) {
      await deleteRows("ai_insights", `child_id=eq.${otherChildId}`);
      await deleteRows("ai_reports", `child_id=eq.${otherChildId}`);
      await deleteRows("session_preparations", `child_id=eq.${otherChildId}`);
      await deleteRows("sessions", `child_id=eq.${otherChildId}`);
      await deleteRows("children", `id=eq.${otherChildId}`);
    }
    if (userA) await deleteRows("ai_reports", `therapist_id=eq.${userA.id}`);
    if (userA) await deleteRows("ai_usage_events", `therapist_id=eq.${userA.id}`);
    if (userB) await deleteRows("ai_usage_events", `therapist_id=eq.${userB.id}`);
    if (userA) await deleteUser(userA.id);
    if (userB) await deleteUser(userB.id);

    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  describe("auth gate", () => {
    it("rejects requests with no Authorization header (401)", async () => {
      const { status, json } = await callEndpoint(
        { type: "health_check" },
        null,
      );
      expect(status).toBe(401);
      expect(json?.error).toBeTruthy();
    });

    it("rejects requests with an invalid token (401)", async () => {
      const { status, json } = await callEndpoint(
        { type: "health_check" },
        "not-a-real-jwt",
      );
      expect(status).toBe(401);
      expect(json?.error).toBeTruthy();
    });
  });

  describe("RLS enforcement", () => {
    it("blocks a user from reaching another user's child (404)", async () => {
      // userB tries to generate a report against userA's child.
      const { status, json } = await callEndpoint(
        { type: "progress_check", childId },
        userB.token,
      );
      expect(status).toBe(404);
      expect(json?.error).toBe("Child not found");
    });

    it("blocks a user from reading another user's reports directly (RLS)", async () => {
      // Generate a report owned by userA first.
      await callEndpoint(
        { type: "progress_check", childId },
        userA.token,
      );
      // userB queries ai_reports for userA's child with their own token.
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/ai_reports?child_id=eq.${childId}&select=id`,
        {
          headers: {
            apikey: ANON_KEY,
            Authorization: `Bearer ${userB.token}`,
          },
        },
      );
      const rows = await res.json();
      expect(Array.isArray(rows)).toBe(true);
      expect(rows.length).toBe(0);
    });

    it("blocks a user from requesting goal recommendations for another user's child", async () => {
      const res = await fetch(goalRecommendationsEndpoint, {
        method: "POST",
        headers: {
          ...anonHeaders,
          Authorization: `Bearer ${userB.token}`,
        },
        body: JSON.stringify({
          childId,
          profession: "ריפוי בעיסוק",
        }),
      });

      expect(res.status).toBe(404);
      expect((await res.json()).error).toBe("Child not found");
    });
  });

  describe("content types", () => {
    it("health_check returns a status envelope with latency", async () => {
      const { status, json } = await callEndpoint(
        { type: "health_check" },
        userA.token,
      );
      expect(status).toBe(200);
      expect(typeof json.success).toBe("boolean");
      const latency = json.data?.latencyMs ?? json.latencyMs;
      expect(typeof latency).toBe("number");
    });

    it("keeps manual goal selection available when the goal bank has no match", async () => {
      const res = await fetch(goalRecommendationsEndpoint, {
        method: "POST",
        headers: {
          ...anonHeaders,
          Authorization: `Bearer ${userA.token}`,
        },
        body: JSON.stringify({
          childId,
          profession: `מקצוע בדיקה שלא קיים ${RUN_TAG}`,
        }),
      });
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.recommendations).toEqual([]);
      expect(json.reason).toBe("insufficient_bank");
      expect(json.message).toContain("אפשר לבחור מטרות ידנית");
    });

    it("returns age-appropriate exact goals from the approved bank", async () => {
      const res = await fetch(goalRecommendationsEndpoint, {
        method: "POST",
        headers: {
          ...anonHeaders,
          Authorization: `Bearer ${userA.token}`,
        },
        body: JSON.stringify({
          childId,
          profession: "ריפוי בעיסוק",
        }),
      });
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(Array.isArray(json.recommendations)).toBe(true);
      expect(json.recommendations.length).toBeGreaterThan(0);
      expect(json.recommendations.length).toBeLessThanOrEqual(3);

      const bankRes = await fetch(
        `${SUPABASE_URL}/rest/v1/goal_bank?profession=eq.%D7%A8%D7%99%D7%A4%D7%95%D7%99%20%D7%91%D7%A2%D7%99%D7%A1%D7%95%D7%A7&select=base_goal,category,age_min,age_max`,
        { headers: serviceHeaders },
      );
      expect(bankRes.ok).toBe(true);
      const bank = await bankRes.json();
      for (const recommendation of json.recommendations) {
        expect(
          bank.some(
            (goal: any) =>
              goal.base_goal === recommendation.description &&
              goal.category === recommendation.category &&
              (goal.age_min == null || Number(goal.age_min) <= 7) &&
              (goal.age_max == null || Number(goal.age_max) >= 7),
          ),
        ).toBe(true);
      }
    });

    it("briefing returns a greeting and insight", async () => {
      const { status, json } = await callEndpoint(
        { type: "briefing", clinicalData: { therapistName: "בודק" } },
        userA.token,
      );
      expect(status).toBe(200);
      expect(json.success).toBe(true);
      expect(typeof json.data?.greeting).toBe("string");
      expect(typeof json.data?.insight).toBe("string");
      expect(json.data.greeting).toMatch(/[\u0590-\u05FF]/);
      expect(json.data.insight).toMatch(/[\u0590-\u05FF]/);
      expect(json.usedFallback).toBe(false);

      const events = await waitForUsageEvents(userA.id, ["briefing"]);
      expect(events.some((event) => event.model === "gpt-5-nano")).toBe(true);
      const nanoEvent = events.find((event) => event.model === "gpt-5-nano");
      expect(typeof Number(nanoEvent?.estimated_cost_usd)).toBe("number");
      expect(Number(nanoEvent?.estimated_cost_usd)).toBeGreaterThanOrEqual(0);
    });

    it("parent_snapshot returns a Hebrew parent update and records nano usage", async () => {
      const { status, json } = await callEndpoint(
        { type: "parent_snapshot", childId, force: true },
        userA.token,
      );
      expect(status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data?.kind).toBe("parent_snapshot");
      expect(typeof json.data?.summary).toBe("string");
      expect(json.data.summary.length).toBeGreaterThan(40);
      expect(json.data.summary).toMatch(/[\u0590-\u05FF]/);
      expect(json.usedFallback).toBe(false);

      const events = await waitForUsageEvents(userA.id, ["parent_snapshot"]);
      expect(events.some((event) => event.model === "gpt-5-nano")).toBe(true);
      const nanoEvent = events.find((event) => event.model === "gpt-5-nano");
      expect(typeof Number(nanoEvent?.estimated_cost_usd)).toBe("number");
      expect(Number(nanoEvent?.estimated_cost_usd)).toBeGreaterThanOrEqual(0);
    });

    it("uses a complete parent fallback without persisting partial model output", async () => {
      const openAiClient = openai as any;
      const models = openAiClient.models;
      const completions = openAiClient.chat.completions;
      const originalRetrieve = models.retrieve;
      const originalCreate = completions.create;
      models.retrieve = async () => ({ id: "mock-model" });
      completions.create = async () => {
        throw new Error("simulated gpt-5-nano failure");
      };

      try {
        const { status, json } = await callEndpoint(
          { type: "parent_snapshot", childId, force: true },
          userA.token,
        );
        expect(status).toBe(200);
        expect(json.success).toBe(true);
        expect(json.usedFallback).toBe(true);
        expect(json.data?.kind).toBe("parent_snapshot");
        expect(typeof json.data?.summary).toBe("string");
        expect(json.data.summary).not.toContain("simulated gpt-5-nano failure");
        expect(json.data.summary).not.toContain("partial");

        const savedResponse = await fetch(
          `${SUPABASE_URL}/rest/v1/ai_reports?id=eq.${json.reportId}` +
            "&select=content,ai_model",
          { headers: serviceHeaders },
        );
        expect(savedResponse.ok).toBe(true);
        const savedRows = await savedResponse.json();
        expect(savedRows).toHaveLength(1);
        expect(savedRows[0].content?.summary).toBe(json.data.summary);
        expect(savedRows[0].content?.summary).not.toContain("partial");
        expect(savedRows[0].ai_model).toBe("gpt-5-nano (fallback)");
      } finally {
        models.retrieve = originalRetrieve;
        completions.create = originalCreate;
      }
    });

    it("rejects the removed chat types with 400 Unknown type", async () => {
      for (const removedType of ["chat", "intake_chat"]) {
        const { status, json } = await callEndpoint(
          { type: removedType, childId, question: "שאלה", message: "הודעה" },
          userA.token,
        );
        expect(status).toBe(400);
        expect(json?.error).toBe("Unknown type");
      }
    });

    it("initial_iep generates an IEP report", async () => {
      const { status, json } = await callEndpoint(
        { type: "initial_iep", childId, force: true, period: "beginning" },
        userA.token,
      );
      expect(status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data && typeof json.data).toBe("object");
    });

    it("passes only this child's non-empty external observations into IEP analysis", async () => {
      const capturedAiRequests: Array<{ messages?: Array<{ role?: string; content?: string }> }> = [];
      const openAiClient = openai as any;
      const models = openAiClient.models;
      const completions = openAiClient.chat.completions;
      const originalRetrieve = models.retrieve;
      const originalCreate = completions.create;

      // Stub the shared OpenAI client directly. The endpoint, Supabase
      // session lookup, prompt construction, and report persistence remain
      // real; only provider wording is deterministic for this assertion.
      models.retrieve = async () => ({ id: "mock-model" });
      completions.create = async (requestBody: any) => {
        capturedAiRequests.push(requestBody);
        return {
          id: "chatcmpl-test-221",
          object: "chat.completion",
          choices: [
            {
              index: 0,
              message: {
                role: "assistant",
                content: JSON.stringify({
                  title: "תל״א בדיקה",
                  summary: "סיכום המבוסס על פרופיל הילד ועל תצפיות המפגשים.",
                  present_level: "תפקוד נוכחי לפי התצפיות שנמסרו.",
                  goals: [
                    {
                      description: "שיפור התארגנות במטלה",
                      category: "כללי",
                      indicators: ["התלמיד יתארגן במטלה מוכרת", "התלמיד יבקש תמיכה בעת צורך"],
                      strategies: ["רצף חזותי קצר", "חיזוק יוזמה"],
                      timeline: "שנת לימודים",
                    },
                  ],
                  recommendations: ["מומלץ להציע רצף חזותי ברור."],
                  parent_recommendations: ["מומלץ לתרגל יחד התארגנות במטלה."],
                  strengths_and_successes: [],
                }),
              },
              finish_reason: "stop",
            },
          ],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        };
      };

      try {
        const { status, json } = await callEndpoint(
          {
            type: "initial_iep",
            childId,
            approvedGoals: ["שיפור התארגנות במטלה"],
            force: true,
            period: "end",
          },
          userA.token,
        );

        expect(status).toBe(200);
        expect(json.success).toBe(true);
        expect(capturedAiRequests).toHaveLength(1);

        const userPrompt = capturedAiRequests[0]?.messages?.find(
          (message) => message.role === "user",
        )?.content;
        expect(userPrompt).toContain("OBSERVATION_221_TARGET");
        expect(userPrompt).toContain("בנה מגדל קוביות");
        expect(userPrompt).toContain("שיפור התארגנות במטלה");
        expect(userPrompt).not.toContain("OBSERVATION_221_FOREIGN");
        expect(userPrompt).not.toContain("תצפית השייכת לילד אחר");
      } finally {
        models.retrieve = originalRetrieve;
        completions.create = originalCreate;
      }
    });

    it("progress_check generates a progress report", async () => {
      const { status, json } = await callEndpoint(
        { type: "progress_check", childId },
        userA.token,
      );
      expect(status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data && typeof json.data).toBe("object");
    });

    it("persists a bounded session preparation with the restored child name", async () => {
      const goalsResponse = await fetch(
        `${SUPABASE_URL}/rest/v1/children?id=eq.${childId}`,
        {
          method: "PATCH",
          headers: { ...serviceHeaders, Prefer: "return=minimal" },
          body: JSON.stringify({
            yearly_goals: [
              { id: "goal-1", description: "שיפור התארגנות במטלה" },
            ],
          }),
        },
      );
      expect(goalsResponse.ok).toBe(true);

      const { status, json } = await callEndpoint(
        {
          type: "session_preparation",
          childId,
          profession: "ריפוי בעיסוק",
          sessionDate: "2026-09-03",
          therapistInstruction: "להציע הכנה המבוססת על המטרה המאושרת",
        },
        userA.token,
      );
      expect(status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.preparationId).toBeTruthy();
      expect(JSON.stringify(json.data)).not.toContain("[PATIENT_NAME]");
      expect(json.data.activities.length).toBeGreaterThan(0);
      expect(json.data.goal_links).toEqual([
        { id: "goal-1", description: "שיפור התארגנות במטלה" },
      ]);
      expect(
        json.data.activities.every(
          (activity: any) =>
            activity.knowledge_domain_id &&
            activity.goal_links.every(
              (goal: string) => goal === "שיפור התארגנות במטלה",
            ),
        ),
      ).toBe(true);

      const savedResponse = await fetch(
        `${SUPABASE_URL}/rest/v1/session_preparations?id=eq.${json.preparationId}` +
          "&select=id,therapist_plan,activities,goal_links,worksheet,generation_metadata",
        { headers: serviceHeaders },
      );
      expect(savedResponse.ok).toBe(true);
      const savedRows = await savedResponse.json();
      expect(savedRows).toHaveLength(1);
      expect(JSON.stringify(savedRows[0])).not.toContain("[PATIENT_NAME]");
      expect(savedRows[0].goal_links).toEqual(json.data.goal_links);
      expect(typeof savedRows[0].generation_metadata?.used_fallback).toBe("boolean");
    });

    // Client-facing aliases that must keep normalizing to internal types.
    // The 'iep' alias needs a different period than the initial_iep test above,
    // or the 3-per-year limit would (correctly) block it with a 409.
    it.each(["iep", "summary", "report", "parent_snapshot"])(
      "alias %s is accepted and returns a success envelope",
      async (alias) => {
        const { status, json } = await callEndpoint(
          {
            type: alias,
            childId,
            force: true,
            ...(alias === "iep" ? { period: "mid" } : {}),
          },
          userA.token,
        );
        expect(status).toBe(200);
        expect(json.success).toBe(true);
        expect(json.data && typeof json.data).toBe("object");
      },
    );

    it("blocks a second תל\"א for the same period until the therapist confirms replace", async () => {
      const { status, json } = await callEndpoint(
        { type: "initial_iep", childId, period: "beginning" },
        userA.token,
      );
      expect(status).toBe(409);
      expect(["period_exists", "already_exists"]).toContain(json?.code);
      expect(json?.existingReport?.id).toBeTruthy();
      expect(String(json?.error || "")).toContain("תל\"א");
    });
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // 17.08 writing-rule compliance
  //
  // The rules are enforced only by the prompt; model drift or future prompt edits
  // could silently reintroduce technical metrics ("8 מתוך 10"), passive commands
  // ("יופעל"), month-by-month timelines, or goal descriptions that do not start
  // with a development noun. These assertions catch regressions on a live AI call.
  // ─────────────────────────────────────────────────────────────────────────────
  describe("17.08 writing-rule compliance (תל\"א)", () => {
    let rulesUser: SeededUser;
    let rulesChildId: string;
    let iepContent: any;

    const GOAL_PREFIXES = [
      "שיפור",
      "קידום",
      "ביסוס",
      "הרחבת",
      "פיתוח",
      "חיזוק",
    ];
    const FORBIDDEN_PASSIVES = ["יופעל", "יוגדרו", "יוטמע", "תבוצע"];

    beforeAll(async () => {
      rulesUser = await createConfirmedUser("rules");
      rulesChildId = await seedChild(rulesUser.id);
      await seedSession(rulesChildId);

      // Generate exactly one תל"א; all rule assertions run against this output.
      const { status, json } = await callEndpoint(
        {
          type: "initial_iep",
          childId: rulesChildId,
          force: true,
          period: "beginning",
        },
        rulesUser.token,
      );
      if (status !== 200 || !json?.success) {
        throw new Error(
          `initial_iep failed for 17.08 rules test: HTTP ${status} — ${JSON.stringify(json)}`,
        );
      }
      iepContent = json.data;
    });

    afterAll(async () => {
      if (rulesChildId) {
        await deleteRows("ai_insights", `child_id=eq.${rulesChildId}`);
        await deleteRows("ai_reports", `child_id=eq.${rulesChildId}`);
        await deleteRows("sessions", `child_id=eq.${rulesChildId}`);
        await deleteRows("children", `id=eq.${rulesChildId}`);
      }
      if (rulesUser) {
        await deleteRows("ai_reports", `therapist_id=eq.${rulesUser.id}`);
        await deleteUser(rulesUser.id);
      }
    });

    it("generates at least one goal", () => {
      const goals = Array.isArray(iepContent?.goals) ? iepContent.goals : [];
      expect(goals.length, "IEP must contain at least one goal").toBeGreaterThan(
        0,
      );
    });

    it("goal descriptions start with an approved development noun (שיפור/קידום/ביסוס/הרחבת/פיתוח/חיזוק)", () => {
      const goals = Array.isArray(iepContent?.goals) ? iepContent.goals : [];
      for (const goal of goals) {
        const desc: string = (goal?.description ?? "").trim();
        const ok = GOAL_PREFIXES.some((p) => desc.startsWith(p));
        expect(
          ok,
          `Goal description must start with a development noun but got: "${desc}"`,
        ).toBe(true);
      }
    });

    it("each goal has at least 2 indicators (יעדים אופרטיביים)", () => {
      const goals = Array.isArray(iepContent?.goals) ? iepContent.goals : [];
      for (const goal of goals) {
        const indicators: string[] = Array.isArray(goal?.indicators)
          ? goal.indicators
          : [];
        expect(
          indicators.length,
          `Goal "${goal?.description}" must have at least 2 indicators but has ${indicators.length}`,
        ).toBeGreaterThanOrEqual(2);
      }
    });

    it("indicators start with התלמיד or התלמידה", () => {
      const goals = Array.isArray(iepContent?.goals) ? iepContent.goals : [];
      for (const goal of goals) {
        const indicators: string[] = Array.isArray(goal?.indicators)
          ? goal.indicators
          : [];
        for (const ind of indicators) {
          const trimmed = ind.trim();
          const ok =
            trimmed.startsWith("התלמיד") || trimmed.startsWith("התלמידה");
          expect(
            ok,
            `Indicator must start with התלמיד/התלמידה but got: "${trimmed}"`,
          ).toBe(true);
        }
      }
    });

    it('no numeric "מתוך" metrics or bare percentages anywhere in the output', () => {
      const allText = JSON.stringify(iepContent ?? {});
      // Forbidden: "8 מתוך 10", "80%", "75 %", etc.
      expect(allText).not.toMatch(/\d+\s*מתוך\s*\d+/);
      expect(allText).not.toMatch(/\d+\s*%/);
    });

    it("goal timelines use a single overall timeframe, not a month-by-month schedule", () => {
      const goals = Array.isArray(iepContent?.goals) ? iepContent.goals : [];
      for (const goal of goals) {
        const timeline: string = goal?.timeline ?? "";
        // Forbidden patterns: "חודש 1-2:", "חודש 3:", "חודשים 1-3:".
        // /חודשים?/ covers both the singular (חודש) and plural (חודשים) forms.
        expect(
          timeline,
          `Timeline must be a single period, not a month-by-month schedule: "${timeline}"`,
        ).not.toMatch(/חודשים?\s*\d/);
      }
    });

    it("recommendations array is non-empty", () => {
      const recs = Array.isArray(iepContent?.recommendations)
        ? iepContent.recommendations
        : [];
      expect(
        recs.length,
        "IEP must include at least one team recommendation",
      ).toBeGreaterThan(0);
    });

    it("parent_recommendations array is non-empty", () => {
      const parentRecs = Array.isArray(iepContent?.parent_recommendations)
        ? iepContent.parent_recommendations
        : [];
      expect(
        parentRecs.length,
        "IEP must include at least one parent recommendation",
      ).toBeGreaterThan(0);
    });

    it("recommendations do not contain forbidden passive constructions (יופעל/יוגדרו/יוטמע/תבוצע)", () => {
      const recs: string[] = [
        ...(Array.isArray(iepContent?.recommendations)
          ? iepContent.recommendations
          : []),
        ...(Array.isArray(iepContent?.parent_recommendations)
          ? iepContent.parent_recommendations
          : []),
      ];
      for (const rec of recs) {
        for (const passive of FORBIDDEN_PASSIVES) {
          expect(
            rec,
            `Recommendation must not use passive form "${passive}": "${rec}"`,
          ).not.toContain(passive);
        }
      }
    });

  });

  // Yearly תל"א versioning: at most one ACTIVE iep per child. Regenerating must
  // archive the prior year's plan (type -> 'iep_archive') and persist the new
  // one — and the AI must build the goals list ONLY from the approved goals.
  // These assert PERSISTED DB STATE, not just the response envelope, because the
  // archive+save path previously failed silently while still returning 200.
  describe("yearly versioning (תל\"א archive on regeneration)", () => {
    let yvUser: SeededUser;
    let childHappy: string; // no prior IEP — first-ever plan
    let childArchive: string; // already has an active IEP — exercises archive

    const APPROVED_GOALS_1 = [
      "שיפור אחיזת עיפרון תקנית תוך שלושה חודשים",
      "חיזוק שרירי כף היד לפעילויות יומיום",
    ];
    const APPROVED_GOALS_2 = [
      "שיפור קואורדינציה דו-ידנית במשחקי בנייה",
      "הגברת סיבולת בכתיבה למשך עשר דקות רצופות",
      "שיפור דיוק בגזירה לאורך קו מסומן",
    ];

    beforeAll(async () => {
      yvUser = await createConfirmedUser("yv");
      [childHappy, childArchive] = await Promise.all([
        seedChild(yvUser.id),
        seedChild(yvUser.id),
      ]);
    });

    afterAll(async () => {
      for (const id of [childHappy, childArchive]) {
        if (!id) continue;
        await deleteRows("ai_insights", `child_id=eq.${id}`);
        await deleteRows("ai_reports", `child_id=eq.${id}`);
        await deleteRows("children", `id=eq.${id}`);
      }
      if (yvUser) {
        await deleteRows("ai_reports", `therapist_id=eq.${yvUser.id}`);
        await deleteUser(yvUser.id);
      }
    });

    async function fetchChildReports(childId: string): Promise<any[]> {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/ai_reports?child_id=eq.${childId}` +
          `&select=id,type,content,created_at&order=created_at.asc`,
        { headers: serviceHeaders },
      );
      const rows = await res.json();
      return Array.isArray(rows) ? rows : [];
    }

    // Seed a pre-existing ACTIVE iep for a prior school year, simulating a child
    // who already has last year's תל"א on file. Returns the new row id.
    async function seedActiveIep(
      childId: string,
      schoolYear: string,
    ): Promise<string> {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/ai_reports`, {
        method: "POST",
        headers: { ...serviceHeaders, Prefer: "return=representation" },
        body: JSON.stringify({
          child_id: childId,
          therapist_id: yvUser.id,
          type: "iep",
          title: `תל"א ${schoolYear}`,
          content: {
            school_year: schoolYear,
            goals: [{ description: "מטרה משנה קודמת שלא אמורה לחזור" }],
          },
        }),
      });
      if (!res.ok) {
        throw new Error(
          `Failed to seed prior IEP: ${res.status} ${await res.text()}`,
        );
      }
      const rows = await res.json();
      return rows[0].id;
    }

    function goalDescriptions(content: any): string[] {
      const goals = Array.isArray(content?.goals) ? content.goals : [];
      return goals
        .map((g: any) =>
          (typeof g === "string" ? g : (g?.description ?? "")).trim(),
        )
        .filter(Boolean);
    }

    function matches(approved: string, actual: string): boolean {
      const a = approved.replace(/\s+/g, " ").trim();
      const b = actual.replace(/\s+/g, " ").trim();
      return a === b || b.includes(a) || a.includes(b);
    }

    function assertUsesOnlyApprovedGoals(content: any, approved: string[]) {
      const descs = goalDescriptions(content);
      // No extra goals beyond the approved set...
      expect(descs.length).toBe(approved.length);
      // ...and every approved goal is present (AI never invents its own).
      for (const goal of approved) {
        expect(descs.some((d) => matches(goal, d))).toBe(true);
      }
    }

    it("first IEP persists as the active תל\"א using only approved goals", async () => {
      const { status, json } = await callEndpoint(
        {
          type: "initial_iep",
          childId: childHappy,
          approvedGoals: APPROVED_GOALS_1,
          force: true,
        },
        yvUser.token,
      );
      expect(status).toBe(200);
      expect(json.success).toBe(true);

      const reports = await fetchChildReports(childHappy);
      const active = reports.filter((r) => r.type === "iep");
      expect(active.length).toBe(1);
      expect(active[0].content?.school_year).toBeTruthy();
      assertUsesOnlyApprovedGoals(active[0].content, APPROVED_GOALS_1);
    });

    it("regenerating archives the prior year's תל\"א and keeps exactly one active", async () => {
      // Child already has last year's active plan on file.
      const priorId = await seedActiveIep(childArchive, "2024-2025");

      const { status, json } = await callEndpoint(
        {
          type: "initial_iep",
          childId: childArchive,
          approvedGoals: APPROVED_GOALS_2,
          force: true,
        },
        yvUser.token,
      );
      expect(status).toBe(200);
      expect(json.success).toBe(true);

      const after = await fetchChildReports(childArchive);
      const active = after.filter((r) => r.type === "iep");
      const archived = after.filter((r) => r.type === "iep_archive");

      // Exactly one active IEP survives, and it is the NEW row (not the prior).
      expect(active.length).toBe(1);
      expect(active[0].id).not.toBe(priorId);
      expect(active[0].content?.school_year).toBeTruthy();

      // The previously-active IEP is archived (data preserved, not lost) and
      // retains its original school_year — last year's plan stays on record.
      const archivedPrior = archived.find((r) => r.id === priorId);
      expect(archivedPrior).toBeTruthy();
      expect(archivedPrior.content?.school_year).toBe("2024-2025");

      // The new active IEP uses ONLY the newly approved goal set —
      // the prior year's seeded goal must NOT reappear.
      assertUsesOnlyApprovedGoals(active[0].content, APPROVED_GOALS_2);
    });
  });
});

describeIsolatedTestSupabaseIf(
  "new profession approved IEP goals (isolated Supabase integration)",
  () => {
    let isolatedServer: Server;
    let isolatedEndpoint: string;
    let testUser: SeededUser;
    let professionChildren: Record<string, string> = {};
    let failureProfessionChildren: Record<string, string> = {};

    beforeAll(async () => {
      const { default: app } = await import("../src/app");
      isolatedServer = await new Promise<Server>((resolve) => {
        const listener = app.listen(0, () => resolve(listener));
      });
      const { port } = isolatedServer.address() as AddressInfo;
      isolatedEndpoint = `http://127.0.0.1:${port}/api/generate-smart-content`;

      testUser = await createConfirmedUser("new-profession-goals");
      const childEntries = await Promise.all(
        NEW_PROFESSION_GOALS.map(async ({ profession }) => [
          profession,
          await seedChild(testUser.id),
        ] as const),
      );
      professionChildren = Object.fromEntries(childEntries);
      const failureChildEntries = await Promise.all(
        NEW_PROFESSION_GOALS.map(async ({ profession }) => [
          profession,
          await seedChild(testUser.id),
        ] as const),
      );
      failureProfessionChildren = Object.fromEntries(failureChildEntries);
    });

    afterAll(async () => {
      const cleanupErrors: unknown[] = [];
      for (const id of [
        ...Object.values(professionChildren),
        ...Object.values(failureProfessionChildren),
      ]) {
        for (const cleanup of [
          () => cleanupChildDocuments(id),
          () => deleteRows("ai_insights", `child_id=eq.${id}`),
          () => deleteRows("ai_reports", `child_id=eq.${id}`),
          () => deleteRows("children", `id=eq.${id}`),
        ]) {
          try {
            await cleanup();
          } catch (error) {
            cleanupErrors.push(error);
          }
        }
      }
      if (testUser) {
        for (const cleanup of [
          () => deleteRows("document_deliveries", `therapist_id=eq.${testUser.id}`),
          () => deleteRows("ai_usage_events", `therapist_id=eq.${testUser.id}`),
          () => deleteRows("ai_reports", `therapist_id=eq.${testUser.id}`),
          () => deleteUser(testUser.id),
        ]) {
          try {
            await cleanup();
          } catch (error) {
            cleanupErrors.push(error);
          }
        }
      }
      if (isolatedServer) {
        try {
          await new Promise<void>((resolve, reject) => {
            isolatedServer.close((error) => (error ? reject(error) : resolve()));
          });
        } catch (error) {
          cleanupErrors.push(error);
        }
      }
      if (cleanupErrors.length > 0) {
        throw new AggregateError(cleanupErrors, "Integration test cleanup failed");
      }
    });

    it("keeps every approved profession goal exact when the AI provider fails", async () => {
      const openAiClient = openai as any;
      const models = openAiClient.models;
      const completions = openAiClient.chat.completions;
      const originalRetrieve = models.retrieve;
      const originalCreate = completions.create;
      let providerAttempts = 0;
      const attemptedModels: string[] = [];

      // Exercise the real endpoint fallback without making any live AI calls.
      models.retrieve = async () => ({ id: "mock-model" });
      completions.create = async (requestBody: any) => {
        providerAttempts += 1;
        attemptedModels.push(requestBody.model);
        throw new Error("simulated AI provider outage");
      };

      try {
        for (const { profession, goals } of NEW_PROFESSION_GOALS) {
          const attemptsBeforeProfession = providerAttempts;
          const modelCountBeforeProfession = attemptedModels.length;
          const { status, json } = await callEndpointAt(
            isolatedEndpoint,
            {
              type: "initial_iep",
              childId: failureProfessionChildren[profession],
              profession,
              approvedGoals: goals,
              force: true,
              period: "beginning",
            },
            testUser.token,
          );

          expect(status, `${profession} IEP response: ${JSON.stringify(json)}`).toBe(200);
          expect(json.success).toBe(true);
          expect(json.usedFallback).toBe(true);
          expect(json.reportId).toBeTruthy();
          expect(providerAttempts).toBeGreaterThan(attemptsBeforeProfession);
          expect(
            new Set(attemptedModels.slice(modelCountBeforeProfession)).size,
            `${profession} retries with the quality model before falling back`,
          ).toBeGreaterThan(1);
          expect(
            (Array.isArray(json.data?.goals) ? json.data.goals : []).map(
              (goal: any) =>
                typeof goal === "string" ? goal : goal?.description,
            ),
            `${profession} fallback response goals`,
          ).toEqual(goals);

          const savedResponse = await fetch(
            `${SUPABASE_URL}/rest/v1/ai_reports?id=eq.${json.reportId}` +
              "&select=id,type,ai_model,content",
            { headers: serviceHeaders },
          );
          expect(savedResponse.ok).toBe(true);
          const savedRows = await savedResponse.json();
          expect(savedRows).toHaveLength(1);
          expect(savedRows[0].type).toBe("iep");
          expect(savedRows[0].ai_model).toContain("(fallback)");
          expect(
            (Array.isArray(savedRows[0].content?.goals)
              ? savedRows[0].content.goals
              : []
            ).map((goal: any) =>
              typeof goal === "string" ? goal : goal?.description,
            ),
            `${profession} persisted fallback goals`,
          ).toEqual(goals);
        }
        expect(NEW_PROFESSION_GOALS).toHaveLength(3);
      } finally {
        models.retrieve = originalRetrieve;
        completions.create = originalCreate;
      }
    });

    it("keeps every new profession goal exact in the generated and persisted IEP", async () => {
      const openAiClient = openai as any;
      const models = openAiClient.models;
      const completions = openAiClient.chat.completions;
      const originalRetrieve = models.retrieve;
      const originalCreate = completions.create;
      const capturedAiRequests: Array<{
        messages?: Array<{ role?: string; content?: string }>;
      }> = [];
      const originalFetch = globalThis.fetch;
      let injectedReportSaveInterruption = false;

      // This suite requires the validated isolated Supabase configuration but
      // stubs the provider, so it never sends a live AI request.
      models.retrieve = async () => ({ id: "mock-model" });
      globalThis.fetch = async (input, init) => {
        const requestUrl = new URL(
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
        );
        if (
          !injectedReportSaveInterruption &&
          requestUrl.origin === new URL(SUPABASE_URL).origin &&
          requestUrl.pathname.endsWith("/rest/v1/ai_reports") &&
          init?.method?.toUpperCase() === "POST"
        ) {
          injectedReportSaveInterruption = true;
          throw new TypeError("fetch failed");
        }
        return originalFetch(input, init);
      };
      completions.create = async (requestBody: any) => {
        capturedAiRequests.push(requestBody);
        return {
          id: "chatcmpl-new-profession-goals",
          object: "chat.completion",
          choices: [
            {
              index: 0,
              message: {
                role: "assistant",
                content: JSON.stringify({
                  title: "תל״א בדיקה",
                  summary: "סיכום בדיקה.",
                  present_level: "תפקוד נוכחי לפי המידע שנמסר.",
                  goals: [
                    {
                      description: "מטרה שהמודל ניסח מחדש ואינה מאושרת",
                      category: "כללי",
                      indicators: ["מדד בדיקה"],
                      strategies: ["אסטרטגיית בדיקה"],
                      timeline: "שנת לימודים",
                    },
                  ],
                  recommendations: ["המלצה לצוות."],
                  parent_recommendations: ["המלצה להורים."],
                  strengths_and_successes: [],
                }),
              },
              finish_reason: "stop",
            },
          ],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        };
      };

      try {
        for (let index = 0; index < NEW_PROFESSION_GOALS.length; index++) {
          const { profession, goals } = NEW_PROFESSION_GOALS[index];
          const goalBankResponse = await fetch(
            `${SUPABASE_URL}/rest/v1/goal_bank?profession=eq.${encodeURIComponent(profession)}` +
              "&select=base_goal",
            { headers: serviceHeaders },
          );
          expect(goalBankResponse.ok, `${profession} isolated goal bank`).toBe(
            true,
          );
          const goalBankRows = await goalBankResponse.json();
          const sourceGoalDescriptions = Array.isArray(goalBankRows)
            ? goalBankRows.map((row: any) => row.base_goal)
            : [];
          for (const goal of goals) {
            expect(
              sourceGoalDescriptions,
              `${profession} source goal is in the isolated goal bank`,
            ).toContain(goal);
          }

          const { status, json } = await callEndpointAt(
            isolatedEndpoint,
            {
              type: "initial_iep",
              childId: professionChildren[profession],
              profession,
              approvedGoals: goals,
              force: true,
              period: "beginning",
            },
            testUser.token,
          );

          expect(status, `${profession} IEP response`).toBe(200);
          expect(json.success).toBe(true);
          expect(json.reportId).toBeTruthy();
          expect(
            (Array.isArray(json.data?.goals) ? json.data.goals : []).map(
              (goal: any) =>
                typeof goal === "string" ? goal : goal?.description,
            ),
            `${profession} generated IEP goals`,
          ).toEqual(goals);

          const userPrompt = capturedAiRequests[index]?.messages?.find(
            (message) => message.role === "user",
          )?.content;
          const encodedGoals = userPrompt?.match(/<approved_goals_json>\s*([\s\S]*?)\s*<\/approved_goals_json>/)?.[1];
          expect(encodedGoals, `${profession} prompt includes approved goal payload`).toBeTruthy();
          // Compare decoded data, not JSON escaping (e.g. LaTeX backslashes).
          expect(JSON.parse(encodedGoals!), `${profession} exact prompt goals`).toEqual(goals);

          const savedResponse = await fetch(
            `${SUPABASE_URL}/rest/v1/ai_reports?id=eq.${json.reportId}` +
              "&select=id,type,content",
            { headers: serviceHeaders },
          );
          expect(savedResponse.ok).toBe(true);
          const savedRows = await savedResponse.json();
          expect(savedRows).toHaveLength(1);
          expect(savedRows[0].type).toBe("iep");
          expect(
            (Array.isArray(savedRows[0].content?.goals)
              ? savedRows[0].content.goals
              : []
            ).map((goal: any) =>
              typeof goal === "string" ? goal : goal?.description,
            ),
            `${profession} persisted IEP goals`,
          ).toEqual(goals);
        }
        expect(capturedAiRequests).toHaveLength(NEW_PROFESSION_GOALS.length);
        expect(injectedReportSaveInterruption).toBe(true);
      } finally {
        models.retrieve = originalRetrieve;
        completions.create = originalCreate;
        globalThis.fetch = originalFetch;
      }
    });
  },
);
