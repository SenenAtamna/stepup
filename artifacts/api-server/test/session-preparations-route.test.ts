import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CreateSessionPreparationTemplateFallbackBody } from "@workspace/api-zod";
import { SQL_SETUP_SCRIPT } from "../../stepup/src/utils/sql-templates";
import { publicPreparation } from "../src/routes/session-preparations";
import { buildTemplatePreparationFallback } from "../src/lib/visual-worksheets";
import { assertIsolatedTestProject } from "../../../scripts/sync-test-supabase-schema.mjs";

const SUPABASE_URL = process.env.SUPABASE_TEST_URL ?? "";
const ANON_KEY = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const APPLICATION_URL =
  process.env.SUPABASE_PRODUCTION_URL ?? process.env.VITE_SUPABASE_URL ?? "";
const TEST_PROJECT_REF = process.env.SUPABASE_TEST_PROJECT_REF ?? "";
const hasEnv = Boolean(
  SUPABASE_URL && ANON_KEY && SERVICE_KEY && APPLICATION_URL && TEST_PROJECT_REF,
);
if (hasEnv) assertIsolatedTestProject(SUPABASE_URL, APPLICATION_URL, TEST_PROJECT_REF);
const skipAuthBanWrites = process.env.SKIP_AUTH_BAN_INTEGRATION === "1";
const RUN_TAG = `preparation_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;

const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

type User = { id: string; email: string; token: string };

async function createConfirmedUser(label: string): Promise<User> {
  const email = `${RUN_TAG}_${label}@stepupapp.co`;
  const password = `Pw_${RUN_TAG}_${label}!`;
  const created = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders,
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  if (!created.ok) throw new Error(`create ${label}: ${await created.text()}`);
  const { id } = await created.json();

  const profile = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${id}`, {
    method: "PATCH",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
    body: JSON.stringify({
      email,
      full_name: `בדיקת הכנות ${label}`,
      profession: "occupational_therapy",
      subscription_status: "active",
      payment_exempt: false,
      subscription_expires_at: new Date(Date.now() + 86400000).toISOString(),
    }),
  });
  if (!profile.ok) throw new Error(`profile ${label}: ${await profile.text()}`);

  const signedIn = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!signedIn.ok) throw new Error(`sign in ${label}: ${await signedIn.text()}`);
  const { access_token: token } = await signedIn.json();
  return { id, email, token };
}

async function serviceInsert(table: string, body: Record<string, unknown>) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
    method: "POST",
    headers: { ...serviceHeaders, Prefer: "return=representation" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${table}: ${await response.text()}`);
  return (await response.json())[0];
}

async function deleteRows(table: string, filter: string) {
  await fetch(`${SUPABASE_URL}/rest/v1/${table}?${filter}`, {
    method: "DELETE",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
  }).catch(() => undefined);
}

async function deleteUser(id: string) {
  await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${id}`, {
    method: "DELETE",
    headers: serviceHeaders,
  }).catch(() => undefined);
}

async function setSubscriptionStatus(userId: string, status: "active" | "expired") {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}`, {
    method: "PATCH",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
    body: JSON.stringify({ subscription_status: status, payment_exempt: false }),
  });
  if (!response.ok) throw new Error(`set subscription ${status}: ${await response.text()}`);
}

async function clearAuthBan(userId: string) {
  if (skipAuthBanWrites) return;
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
    method: "PUT",
    headers: serviceHeaders,
    body: JSON.stringify({ ban_duration: "none" }),
  });
  if (!response.ok) throw new Error(`clear test auth ban: ${await response.text()}`);
}

describe("session preparation route safeguards", () => {
  it("requires authentication and subscription checks before reading or editing", async () => {
    const { default: app } = await import("../src/app");
    const server = app.listen(0);
    try {
      const address = server.address() as { port: number };
      const base = `http://127.0.0.1:${address.port}`;
      for (const request of [
        fetch(`${base}/api/session-preparations?childId=child-1`),
        fetch(`${base}/api/session-preparations/not-a-real-id/worksheet`),
        fetch(`${base}/api/session-preparations/template-fallback`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            childId: "child-1",
            sessionDate: "2026-11-20",
            templateId: "matching-shapes",
            targetGoalId: "goal-1",
            scaffoldingLevel: "partial_support",
          }),
        }),
        fetch(`${base}/api/session-preparations/not-a-real-id`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ therapist_plan: {} }),
        }),
      ]) {
        expect((await request).status).toBe(401);
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("installs collaborator-aware RLS and a worksheet-only data path", () => {
    expect(SQL_SETUP_SCRIPT).toContain("CREATE TABLE IF NOT EXISTS public.session_preparations");
    expect(SQL_SETUP_SCRIPT).toContain('"session_preparations_select_policy"');
    expect(SQL_SETUP_SCRIPT).toContain("collaborator_id = auth.uid()");
    expect(SQL_SETUP_SCRIPT).toContain("GRANT SELECT, INSERT, UPDATE ON TABLE public.session_preparations TO authenticated");
    const worksheet = publicPreparation({
      id: "p1",
      child_id: "c1",
      session_date: "2026-09-03",
      status: "ready",
      worksheet: {
        title: "פעילות",
        therapist_notes: "הערות פרטיות",
        raw_html: "<b>לא להציג</b>",
        visual: {
          templateId: "coloring-garden",
          activityType: "coloring",
          skill: "צביעה",
          difficulty: "easy",
          ageRange: "3–6",
          approvedGoalId: "goal-private-id",
        },
      },
      therapist_plan: { therapist_notes: "פרטי" },
      created_at: "2026-09-01",
      updated_at: "2026-09-01",
    }, true);
    expect(worksheet).toEqual(expect.objectContaining({
      worksheet: expect.objectContaining({ title: "פעילות" }),
    }));
    expect(worksheet.worksheet).not.toHaveProperty("therapist_notes");
    expect(worksheet.worksheet).not.toHaveProperty("raw_html");
    expect((worksheet.worksheet as any).visual).not.toHaveProperty("approvedGoalId");
    expect(worksheet).not.toHaveProperty("therapist_plan");
  });

  it("validates fallback requests against the generated API contract", () => {
    const parsed = CreateSessionPreparationTemplateFallbackBody.safeParse({
      childId: "child-1",
      sessionDate: "2026-09-03",
      templateId: "matching-shapes",
      targetGoalId: "goal-1",
      themeInterest: "animals",
      scaffoldingLevel: "partial_support",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.sessionDate).toBeInstanceOf(Date);

    expect(CreateSessionPreparationTemplateFallbackBody.safeParse({
      childId: "child-1",
      sessionDate: "2026-09-03",
      templateId: "unlisted-template",
      targetGoalId: "goal-1",
      scaffoldingLevel: "partial_support",
    }).success).toBe(false);
  });

  it("builds a labeled curated fallback linked to the selected goal and enforces template age", () => {
    const fallback = buildTemplatePreparationFallback({
      profession: "occupational_therapy",
      templateId: "matching-shapes",
      childAge: 5,
      approvedGoal: { id: "goal-approved", description: "ישפר התאמת צורות", category: "תפיסה חזותית" },
      scaffoldingLevel: "partial_support",
    });

    expect(fallback?.goal_links).toEqual([
      { id: "goal-approved", description: "ישפר התאמת צורות" },
    ]);
    expect(fallback?.worksheet.visual).toEqual(
      expect.objectContaining({ approvedGoalId: "goal-approved" }),
    );
    expect(fallback?._metadata).toEqual(
      expect.objectContaining({ templateId: "matching-shapes" }),
    );
    expect(buildTemplatePreparationFallback({
      profession: "occupational_therapy",
      templateId: "matching-shapes",
      childAge: 11,
      approvedGoal: { id: "goal-approved", description: "ישפר התאמת צורות", category: "תפיסה חזותית" },
      scaffoldingLevel: "partial_support",
    })).toBeNull();
  });
});


const describeIf = hasEnv ? describe : describe.skip;

describeIf("session preparation history (live integration)", () => {
  let owner: User;
  let collaborator: User;
  let unrelated: User;
  let expired: User;
  let childId = "";
  let unrelatedChildId = "";
  let firstPreparationId = "";
  let secondPreparationId = "";
  let fallbackPreparationId = "";
  let unrelatedPreparationId = "";
  let server: Server | null = null;
  let apiBase = "";

  beforeEach(async () => {
    if (!expired) return;
    await setSubscriptionStatus(expired.id, "active");
    await clearAuthBan(expired.id);
  });

  afterEach(async () => {
    if (!expired) return;
    await setSubscriptionStatus(expired.id, "active");
    await clearAuthBan(expired.id);
  });

  async function callRoute(
    path: string,
    user: User,
    init: RequestInit = {},
  ): Promise<{ response: Response; json: any }> {
    const response = await fetch(`${apiBase}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${user.token}`,
        ...init.headers,
      },
    });
    let json: any = null;
    try {
      json = await response.json();
    } catch {
      // Keep the response available for status-only assertions.
    }
    return { response, json };
  }

  beforeAll(async () => {
    [owner, collaborator, unrelated, expired] = await Promise.all([
      createConfirmedUser("owner"),
      createConfirmedUser("collaborator"),
      createConfirmedUser("unrelated"),
      createConfirmedUser("expired"),
    ]);
    childId = (await serviceInsert("children", {
      therapist_id: owner.id,
      name: `ילד הכנות ${RUN_TAG}`,
      gender: "זכר",
      age: 8,
      sensory_status: "תקין",
      motor_gross_status: "תקין",
      motor_fine_status: "נדרש תרגול",
      background: "נוצר על ידי בדיקת אינטגרציה ויימחק בסיומה",
      yearly_goals: [{
        id: "goal-1",
        description: "שיפור אחיזת עיפרון ותכנון מוטורי",
        category: "מוטוריקה עדינה",
      }, {
        id: "goal-2",
        description: "שיפור אחיזת עיפרון",
        category: "מוטוריקה עדינה",
      }],
    })).id;
    unrelatedChildId = (await serviceInsert("children", {
      therapist_id: owner.id,
      name: `ילד לא קשור ${RUN_TAG}`,
      gender: "נקבה",
      age: 7,
      sensory_status: "תקין",
      motor_gross_status: "תקין",
      motor_fine_status: "נדרש תרגול",
      background: "נוצר על ידי בדיקת אינטגרציה ויימחק בסיומה",
    })).id;

    const sessionDate = "2026-09-03";
    firstPreparationId = (await serviceInsert("session_preparations", {
      therapist_id: owner.id,
      child_id: childId,
      session_date: sessionDate,
      status: "ready",
      therapist_instruction: "הנחיה ראשונה",
      therapist_plan: { focus: "תכנון ראשון", therapist_notes: "פרטי מטפל ראשונים" },
      activities: [{ name: "פעילות ראשונה" }],
      materials: ["קוביות"],
      goal_links: [{ id: "goal-1", description: "שיפור אחיזת עיפרון ותכנון מוטורי" }],
      worksheet: {
        title: "דף ראשון",
        child_message: "בואו נתחיל",
        instructions: "סדרו את הקוביות",
        prompts: ["מה הצעד הראשון?"],
      },
      generation_metadata: { test: RUN_TAG },
    })).id;
    secondPreparationId = (await serviceInsert("session_preparations", {
      therapist_id: owner.id,
      child_id: childId,
      session_date: sessionDate,
      status: "ready",
      therapist_instruction: "הנחיה שנייה",
      therapist_plan: { focus: "תכנון שני", therapist_notes: "פרטי מטפל שניים" },
      activities: [{ name: "פעילות שנייה" }],
      materials: ["דפים"],
      goal_links: [{ id: "goal-1", description: "שיפור אחיזת עיפרון ותכנון מוטורי" }],
      worksheet: {
        title: "דף שני",
        child_message: "בואו ננסה",
        instructions: "בחרו דף",
        prompts: ["מה הצעד הבא?"],
      },
      generation_metadata: { test: RUN_TAG },
    })).id;
    unrelatedPreparationId = (await serviceInsert("session_preparations", {
      therapist_id: owner.id,
      child_id: unrelatedChildId,
      session_date: sessionDate,
      status: "ready",
      therapist_instruction: "הנחיה לילד אחר",
      therapist_plan: { therapist_notes: "מידע פרטי לילד אחר" },
      worksheet: { title: "דף לילד אחר", prompts: ["שאלה אחרת"] },
      generation_metadata: { test: RUN_TAG },
    })).id;

    await serviceInsert("child_collaborators", {
      child_id: childId,
      collaborator_id: collaborator.id,
    });

    const { default: app } = await import("../src/app");
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, () => resolve(listening));
    });
    apiBase = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  }, 60_000);

  afterAll(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    for (const id of [
      firstPreparationId,
      secondPreparationId,
      fallbackPreparationId,
      unrelatedPreparationId,
    ]) {
      if (id) await deleteRows("session_preparations", `id=eq.${id}`);
    }
    if (childId || unrelatedChildId) {
      await deleteRows(
        "child_collaborators",
        `child_id=in.(${[childId, unrelatedChildId].filter(Boolean).join(",")})`,
      );
    }
    for (const id of [childId, unrelatedChildId]) {
      if (id) await deleteRows("children", `id=eq.${id}`);
    }
    for (const user of [owner, collaborator, unrelated, expired]) {
      if (!user) continue;
      await deleteRows("profiles", `id=eq.${user.id}`);
      await deleteUser(user.id);
    }
  });

  it("keeps both same-date preparations in therapist history", async () => {
    const { response, json } = await callRoute(
      `/session-preparations?childId=${childId}`,
      owner,
    );
    expect(response.status).toBe(200);
    expect(json.preparations).toHaveLength(2);
    expect(json.preparations.map((row: any) => row.id)).toEqual(
      expect.arrayContaining([firstPreparationId, secondPreparationId]),
    );
    expect(json.preparations.every((row: any) => row.session_date === "2026-09-03")).toBe(true);
  });

  it("saves an age-matched StepUp fallback with its approved goal and source label", async () => {
    const { response, json } = await callRoute(
      "/session-preparations/template-fallback",
      owner,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          childId,
          sessionDate: "2026-09-04",
          templateId: "cut-paste-pattern",
          targetGoalId: "goal-1",
          scaffoldingLevel: "partial_support",
        }),
      },
    );

    expect(response.status).toBe(201);
    expect(json.preparation).toMatchObject({
      status: "ready",
      goal_links: [{ id: "goal-1", description: "שיפור אחיזת עיפרון ותכנון מוטורי" }],
      generation_metadata: {
        source: "stepup_template",
        used_fallback: true,
        fallback_source: "stepup_visual_worksheet_library",
        templateId: "cut-paste-pattern",
      },
      worksheet: {
        visual: { approvedGoalId: "goal-1" },
      },
    });
    fallbackPreparationId = json.preparation.id;

    const mismatchedMatchingSkill = await callRoute(
      "/session-preparations/template-fallback",
      owner,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          childId,
          sessionDate: "2026-09-06",
          templateId: "matching-objects",
          targetGoalId: "goal-1",
          scaffoldingLevel: "partial_support",
        }),
      },
    );
    expect(mismatchedMatchingSkill.response.status).toBe(422);
    expect(mismatchedMatchingSkill.json.error).toContain("מיומנות המטרה");

    const history = await callRoute(
      `/session-preparations?childId=${childId}`,
      owner,
    );
    expect(history.json.preparations.map((item: any) => item.id)).toContain(
      fallbackPreparationId,
    );
    expect(
      history.json.preparations.find((item: any) => item.id === fallbackPreparationId)
        ?.generation_metadata?.source,
    ).toBe("stepup_template");

    const mismatchedAge = await callRoute(
      "/session-preparations/template-fallback",
      owner,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          childId,
          sessionDate: "2026-09-05",
          templateId: "matching-shapes",
          targetGoalId: "goal-1",
          scaffoldingLevel: "partial_support",
        }),
      },
    );
    expect(mismatchedAge.response.status).toBe(422);

    const mismatchedMazeSkill = await callRoute(
      "/session-preparations/template-fallback",
      owner,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          childId,
          sessionDate: "2026-09-06",
          templateId: "maze-home",
          targetGoalId: "goal-2",
          scaffoldingLevel: "partial_support",
        }),
      },
    );
    expect(mismatchedMazeSkill.response.status).toBe(422);
    expect(mismatchedMazeSkill.json.error).toContain("מיומנות המטרה");
  });

  it("keeps a legacy collaborator out of session preparations", async () => {
    const sharedList = await callRoute(
      `/session-preparations?childId=${childId}`,
      collaborator,
    );
    expect(sharedList.response.status).toBe(200);
    expect(sharedList.json.preparations).toEqual([]);

    const update = await callRoute(`/session-preparations/${firstPreparationId}`, collaborator, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ therapist_instruction: "עודכן על ידי משתף פעולה" }),
    });
    expect(update.response.status).toBe(404);

    const unrelatedList = await callRoute(
      `/session-preparations?childId=${unrelatedChildId}`,
      collaborator,
    );
    expect(unrelatedList.response.status).toBe(200);
    expect(unrelatedList.json.preparations).toEqual([]);

    const unrelatedRead = await callRoute(
      `/session-preparations/${unrelatedPreparationId}`,
      collaborator,
    );
    expect(unrelatedRead.response.status).toBe(404);

    const unrelatedUpdate = await callRoute(`/session-preparations/${unrelatedPreparationId}`, collaborator, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ therapist_instruction: "אסור" }),
    });
    expect(unrelatedUpdate.response.status).toBe(404);
  });

  it("blocks expired users and never returns therapist-only fields in worksheets", async () => {
    const worksheet = await callRoute(
      `/session-preparations/${secondPreparationId}/worksheet`,
      owner,
    );
    expect(worksheet.response.status).toBe(200);
    expect(worksheet.json.preparation).toEqual(expect.objectContaining({
      id: secondPreparationId,
      child_id: childId,
      session_date: "2026-09-03",
      worksheet: expect.objectContaining({ title: "דף שני" }),
    }));
    for (const privateField of [
      "therapist_id",
      "therapist_instruction",
      "therapist_plan",
      "activities",
      "materials",
      "goal_links",
      "generation_metadata",
    ]) {
      expect(worksheet.json.preparation).not.toHaveProperty(privateField);
    }

    await setSubscriptionStatus(expired.id, "expired");
    // This verifies the API subscription gate, not Supabase's separate auth
    // ban. Keep the user token valid so the expected response is the route's 403.
    await clearAuthBan(expired.id);
    const expiredRead = await callRoute(
      `/session-preparations?childId=${childId}`,
      expired,
    );
    expect(expiredRead.response.status).toBe(403);
    expect(expiredRead.json.error).toBe("subscription_inactive");
  });
});
