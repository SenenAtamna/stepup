import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
} from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * Live integration test for the AI smart-content endpoint.
 *
 * All 8 StepUp AI features funnel through a single endpoint
 * (`POST /api/generate-smart-content`). This test boots the real Express app,
 * signs in as a freshly-seeded confirmed Supabase therapist, and exercises every
 * content type (plus the client-facing aliases) against the live endpoint — which
 * calls the real Supabase project (for RLS) and the real OpenAI integration.
 *
 * It also guards the auth gate (401 without/with a bad token) and RLS (a user
 * cannot reach another user's child). All seeded users/rows are cleaned up.
 *
 * Required env (already present in the Replit environment):
 *   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY,
 *   AI_INTEGRATIONS_OPENAI_API_KEY, AI_INTEGRATIONS_OPENAI_BASE_URL
 */

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? "";
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

const hasEnv = Boolean(
  SUPABASE_URL &&
    ANON_KEY &&
    SERVICE_KEY &&
    process.env.AI_INTEGRATIONS_OPENAI_API_KEY &&
    process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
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
    }),
  });
  if (!res.ok) {
    throw new Error(`Failed to seed child: ${res.status} ${await res.text()}`);
  }
  const rows = await res.json();
  return rows[0].id;
}

async function seedSession(childId: string): Promise<void> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/sessions`, {
    method: "POST",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
    body: JSON.stringify({
      child_id: childId,
      date: new Date().toISOString(),
      observations: "מפגש בדיקה: עבודה על מוטוריקה עדינה, שיתוף פעולה טוב.",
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
  await fetch(`${SUPABASE_URL}/rest/v1/${table}?${filter}`, {
    method: "DELETE",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
  }).catch(() => undefined);
}

async function deleteUser(id: string): Promise<void> {
  await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${id}`, {
    method: "DELETE",
    headers: serviceHeaders,
  }).catch(() => undefined);
}

let server: Server;
let endpoint: string;
let userA: SeededUser;
let userB: SeededUser;
let childId: string;

async function callEndpoint(
  body: Record<string, unknown>,
  token: string | null,
): Promise<{ status: number; json: any }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(endpoint, {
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

describeIf("AI smart-content endpoint (live integration)", () => {
  beforeAll(async () => {
    // Boot the real Express app on an ephemeral port.
    const { default: app } = await import("../src/app");
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const { port } = server.address() as AddressInfo;
    endpoint = `http://127.0.0.1:${port}/api/generate-smart-content`;

    // Seed two confirmed therapists and one child belonging to user A.
    [userA, userB] = await Promise.all([
      createConfirmedUser("a"),
      createConfirmedUser("b"),
    ]);
    childId = await seedChild(userA.id);
    await seedSession(childId);
  });

  afterAll(async () => {
    // Clean up every row this test could have created, then the auth users.
    if (childId) {
      await deleteRows("intake_chat_messages", `child_id=eq.${childId}`);
      await deleteRows("ai_insights", `child_id=eq.${childId}`);
      await deleteRows("ai_reports", `child_id=eq.${childId}`);
      await deleteRows("sessions", `child_id=eq.${childId}`);
      await deleteRows("children", `id=eq.${childId}`);
    }
    if (userA) await deleteRows("ai_reports", `therapist_id=eq.${userA.id}`);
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

    it("briefing returns a greeting and insight", async () => {
      const { status, json } = await callEndpoint(
        { type: "briefing", clinicalData: { therapistName: "בודק" } },
        userA.token,
      );
      expect(status).toBe(200);
      expect(json.success).toBe(true);
      expect(typeof json.data?.greeting).toBe("string");
      expect(typeof json.data?.insight).toBe("string");
    });

    it("chat returns an answer", async () => {
      const { status, json } = await callEndpoint(
        {
          type: "chat",
          question: "מהי דרך טובה לעבוד על מוטוריקה עדינה?",
          childId,
        },
        userA.token,
      );
      expect(status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data && typeof json.data).toBe("object");
      expect(typeof json.data.answer).toBe("string");
    });

    it("intake_chat returns an assistant message", async () => {
      const { status, json } = await callEndpoint(
        {
          type: "intake_chat",
          childId,
          message: "הילד מתקשה באחיזת עיפרון.",
        },
        userA.token,
      );
      expect(status).toBe(200);
      expect(json.success).toBe(true);
      expect(typeof json.data?.message).toBe("string");
    });

    it("initial_iep generates an IEP report", async () => {
      const { status, json } = await callEndpoint(
        { type: "initial_iep", childId, force: true },
        userA.token,
      );
      expect(status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data && typeof json.data).toBe("object");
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

    // Client-facing aliases that must keep normalizing to internal types.
    it.each(["iep", "summary", "report", "parent_snapshot"])(
      "alias %s is accepted and returns a success envelope",
      async (alias) => {
        const { status, json } = await callEndpoint(
          { type: alias, childId, force: true },
          userA.token,
        );
        expect(status).toBe(200);
        expect(json.success).toBe(true);
        expect(json.data && typeof json.data).toBe("object");
      },
    );
  });
});
