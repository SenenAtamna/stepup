import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { inflateRawSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getEducationalSetting } from "@workspace/stepup-catalog/educational-settings";
import {
  isNestedSection,
  isRepeatSection,
  organizationPlanSchemas,
  type PlanDocumentContent,
  type PlanFieldSchema,
} from "@workspace/stepup-catalog/plan-documents";
import { createShareRateLimitFingerprint } from "../src/lib/instant-sharing";

const URL = process.env.SUPABASE_TEST_URL ?? "";
const ANON_KEY = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const PROJECT_REF = process.env.SUPABASE_TEST_PROJECT_REF ?? "";
const APP_URL = process.env.SUPABASE_PRODUCTION_URL ?? process.env.VITE_SUPABASE_URL ?? "";
const isolated = (() => {
  try {
    const testRef = new globalThis.URL(URL).hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i)?.[1];
    const appRef = new globalThis.URL(APP_URL).hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i)?.[1];
    return Boolean(URL && ANON_KEY && SERVICE_KEY && PROJECT_REF && testRef === PROJECT_REF && testRef && appRef && testRef !== appRef);
  } catch {
    return false;
  }
})();
const describeIsolated = isolated ? describe : describe.skip;
const runTag = `private_plan_${Date.now()}_${randomUUID().slice(0, 8)}`;
const password = `Pw_${runTag}!`;
const testClientIp = `2001:db8:${runTag.slice(-8, -4)}:${runTag.slice(-4)}::1`;
const jsonHeaders = { "Content-Type": "application/json" };
const previousRuntimeEnv = {
  VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
  VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  TRUST_PROXY_HOPS: process.env.TRUST_PROXY_HOPS,
};

type TestUser = { id: string; email: string; token: string; profession: string };
type CreatedChild = { id: string; name: string };

let server: Server | undefined;
let api = "";
let child: CreatedChild | undefined;
const otherChildren: CreatedChild[] = [];
const users: TestUser[] = [];
let approvedTahiPlanId: string | undefined;

function authHeaders(user: TestUser) {
  return {
    apikey: ANON_KEY,
    Authorization: `Bearer ${user.token}`,
    "X-Forwarded-For": testClientIp,
    ...jsonHeaders,
  };
}

function serviceHeaders() {
  return {
    apikey: SERVICE_KEY,
    Authorization: `Bearer ${SERVICE_KEY}`,
    ...jsonHeaders,
  };
}

async function createUser(label: string, profession: string): Promise<TestUser> {
  const email = `${runTag}_${label}@example.test`;
  const response = await fetch(`${URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders(),
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `משתמש בדיקה ${label}` },
    }),
  });
  if (!response.ok) throw new Error(`Synthetic user creation failed (${response.status})`);
  const created = await response.json() as { id?: string };
  if (!created.id) throw new Error("Synthetic user was created without an ID");
  const profileResponse = await fetch(`${URL}/rest/v1/profiles?id=eq.${created.id}`, {
    method: "PATCH",
    headers: { ...serviceHeaders(), Prefer: "return=minimal" },
    body: JSON.stringify({
      full_name: `משתמש בדיקה ${label}`,
      email,
      profession,
      subscription_status: "free",
      subscription_expires_at: null,
      payment_exempt: false,
      is_admin: false,
      organization_id: null,
      organization_role: null,
    }),
  });
  if (!profileResponse.ok) throw new Error(`Synthetic profile setup failed (${profileResponse.status})`);
  const login = await fetch(`${URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON_KEY, ...jsonHeaders },
    body: JSON.stringify({ email, password }),
  });
  if (!login.ok) throw new Error(`Synthetic user sign-in failed (${login.status})`);
  const tokenBody = await login.json() as { access_token?: string };
  if (!tokenBody.access_token) throw new Error("Synthetic user sign-in returned no token");
  const user = { id: created.id, email, token: tokenBody.access_token, profession };
  users.push(user);
  return user;
}

async function apiRequest(user: TestUser, path: string, init: RequestInit = {}) {
  return fetch(`${api}${path}`, {
    ...init,
    headers: { ...authHeaders(user), ...(init.headers ?? {}) },
  });
}

async function serviceInsert(table: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const response = await fetch(`${URL}/rest/v1/${table}`, {
    method: "POST",
    headers: { ...serviceHeaders(), Prefer: "return=representation" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Synthetic ${table} insert failed (${response.status})`);
  const result = await response.json() as Record<string, unknown>[];
  if (!result[0]) throw new Error(`Synthetic ${table} insert returned no row`);
  return result[0];
}

async function servicePatch(table: string, query: string, body: Record<string, unknown>) {
  const response = await fetch(`${URL}/rest/v1/${table}?${query}`, {
    method: "PATCH",
    headers: { ...serviceHeaders(), Prefer: "return=minimal" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Synthetic ${table} update failed (${response.status})`);
}

async function directUserRead(user: TestUser, table: string, query: string) {
  const response = await fetch(`${URL}/rest/v1/${table}?${query}`, {
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${user.token}` },
  });
  return { response, rows: await response.json().catch(() => null) as unknown };
}

async function enableTestSubscription(user: TestUser) {
  await servicePatch("profiles", `id=eq.${user.id}`, {
    subscription_status: "trial",
    subscription_expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    payment_exempt: false,
    is_admin: false,
  });
}

async function apiJson<T>(user: TestUser, path: string, body?: unknown, method = "POST") {
  const response = await apiRequest(user, path, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const payload = response.status === 204 ? null : await response.json().catch(() => null);
  return { response, payload: payload as T };
}

async function createShare(
  owner: TestUser,
  recipient: TestUser,
  permission: "viewer" | "contributor",
  canReview = false,
) {
  const { response, payload } = await apiJson<{ access?: { id: string }; notice?: string }>(
    owner,
    "/private-plans/access",
    { childId: child!.id, email: recipient.email, permission, canReview },
  );
  expect(response.status).toBe(201);
  expect(payload.notice).toContain("לא נשלח דוא״ל");
  return payload.access!.id;
}

async function acceptShare(user: TestUser, accessId: string) {
  const { response } = await apiJson(user, `/private-plans/invitations/${accessId}/accept`, {});
  expect(response.status).toBe(200);
}

async function savePlan(user: TestUser, input: {
  childId: string;
  schoolYear: string;
  settingType: string;
  planType: "shared_tahi" | "shared_tala";
  period?: "beginning" | "mid" | "end";
  planId?: string | null;
  expectedVersion: number;
  status: "draft" | "submitted";
  content: PlanDocumentContent;
}) {
  return apiJson<{ plan?: Record<string, any>; code?: string; error?: string }>(user, "/private-plans", {
    ...input,
    period: input.period ?? "beginning",
    planId: input.planId ?? null,
  });
}

function valueFor(field: PlanFieldSchema, userId: string): string | number | string[] {
  if (field.type === "team_member_select") return userId;
  if (field.type === "date") return "2026-10-01";
  if (field.type === "number") return 1;
  if (field.type === "multi_select") {
    if (field.id === "support_services_allocated") return [];
    return field.id === "accommodation_types" ? ["התאמה"] : [];
  }
  if (field.type === "single_select") {
    if (field.id === "aide_eligibility") return "לא";
    if (field.id === "evaluation_stage") return "גיבוש תחילת שנה";
    return field.options?.[0] ?? "תיעוד סינתטי";
  }
  return "תיעוד סינתטי לבדיקה";
}

function completeTahi(userId: string): PlanDocumentContent {
  const schema = organizationPlanSchemas.tachi_inclusion_plan;
  const values: PlanDocumentContent["values"] = {};
  const repeatSections: NonNullable<PlanDocumentContent["repeatSections"]> = {};
  const domains = ["לימודי", "שפתי / תקשורתי", "רגשי / התנהגותי", "חברתי", "מוטורי / חושי", "כישורי חיים והתארגנות"];
  for (const section of schema.sections) {
    if (isNestedSection(section)) continue;
    if (!isRepeatSection(section)) {
      for (const field of section.fields) values[field.id] = valueFor(field, userId);
      continue;
    }
    if (section.section_id === "functional_profile") {
      repeatSections[section.section_id] = domains.map((domain) => ({
        id: randomUUID(),
        values: Object.fromEntries(section.fields.map((field) => [
          field.id,
          field.id === "functional_domain" ? domain : valueFor(field, userId),
        ])),
      }));
      continue;
    }
    if (section.section_id === "tachi_goals") {
      const nested = schema.sections.find((item) => item.nested_under === section.section_id)!;
      repeatSections[section.section_id] = [{
        id: randomUUID(),
        linkedGoalIds: [],
        values: Object.fromEntries(section.fields.map((field) => [field.id, valueFor(field, userId)])),
        objectives: Array.from({ length: nested.repeat_count ?? 3 }, () => ({
          id: randomUUID(),
          values: Object.fromEntries(nested.fields.map((field) => [field.id, valueFor(field, userId)])),
        })),
      }];
      continue;
    }
    repeatSections[section.section_id] = [];
  }
  return { values, repeatSections };
}

function completeTala(): PlanDocumentContent {
  const schema = organizationPlanSchemas.shared_ecological_tala;
  const values: PlanDocumentContent["values"] = {};
  const repeatSections: NonNullable<PlanDocumentContent["repeatSections"]> = {};
  for (const section of schema.sections) {
    if (isNestedSection(section)) continue;
    if (isRepeatSection(section)) {
      repeatSections[section.section_id] = [{
        id: randomUUID(),
        linkedGoalIds: [],
        values: Object.fromEntries(section.fields.map((field) => {
          if (field.id === "target_environments") return [field.id, ["חצר"]];
          if (field.id === "measurable_objectives") return [field.id, "יצטרף/תצטרף למשחק משותף"];
          if (field.id === "measurable_success_indicators") return [field.id, "ב-4 מתוך 5 הזדמנויות"];
          if (field.id === "timeframe") return [field.id, "עד סוף השנה"];
          return [field.id, valueFor(field, "")];
        })),
      }];
    } else {
      for (const field of section.fields) values[field.id] = valueFor(field, "");
    }
  }
  return { values, repeatSections };
}

function extractDocxDocumentXml(docx: Buffer): string {
  let offset = 0;
  while (offset + 30 <= docx.length && docx.readUInt32LE(offset) === 0x04034b50) {
    const method = docx.readUInt16LE(offset + 8);
    const compressedSize = docx.readUInt32LE(offset + 18);
    const fileNameLength = docx.readUInt16LE(offset + 26);
    const extraLength = docx.readUInt16LE(offset + 28);
    const fileNameStart = offset + 30;
    const dataStart = fileNameStart + fileNameLength + extraLength;
    const fileName = docx.toString("utf8", fileNameStart, fileNameStart + fileNameLength);
    const compressed = docx.subarray(dataStart, dataStart + compressedSize);
    if (fileName === "word/document.xml") {
      return (method === 0 ? compressed : inflateRawSync(compressed)).toString("utf8");
    }
    offset = dataStart + compressedSize;
  }
  throw new Error("DOCX did not contain word/document.xml");
}

function formatReviewDate(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));
}

const describeIfIsolated = describeIsolated;

describeIfIsolated("private shared plans: isolated permissions, versions, gates, and export", () => {
  let owner: TestUser;
  let teacher: TestUser;
  let contributor: TestUser;
  let viewer: TestUser;
  let reviewer: TestUser;
  let pending: TestUser;

  beforeAll(async () => {
    process.env.VITE_SUPABASE_URL = URL;
    process.env.VITE_SUPABASE_ANON_KEY = ANON_KEY;
    process.env.SUPABASE_SERVICE_ROLE_KEY = SERVICE_KEY;
    process.env.TRUST_PROXY_HOPS = "1";
    const { default: app } = await import("../src/app");
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, () => resolve(listening));
    });
    const { port } = server.address() as AddressInfo;
    api = `http://127.0.0.1:${port}/api`;

    owner = await createUser("owner", "ריפוי בעיסוק");
    teacher = await createUser("teacher", "גננת");
    contributor = await createUser("contributor", "קלינאות תקשורת");
    viewer = await createUser("viewer", "פסיכולוגיה");
    reviewer = await createUser("reviewer", "פסיכולוגיה");
    pending = await createUser("pending", "קלינאות תקשורת");

    const createdChild = await apiJson<{ child?: CreatedChild }>(owner, "/children", {
      name: `ילד בדיקה ${runTag}`,
      age: 6,
      gender: "זכר",
      educationalSettingType: "mainstream_personal_eligibility",
      educationalSettingSchoolYear: "2025-2026",
    });
    expect(createdChild.response.status).toBe(201);
    child = createdChild.payload.child!;
    const otherChild = await apiJson<{ child?: CreatedChild }>(contributor, "/children", {
      name: `רשומה פרטית לא שייכת ${runTag}`,
      age: 8,
      gender: "נקבה",
    });
    expect(otherChild.response.status).toBe(201);
    otherChildren.push(otherChild.payload.child!);
    const talaSetting = await apiJson(owner, "/private-plans/settings", {
      childId: child.id,
      schoolYear: "2026-2027",
      settingType: "special_ed_kindergarten",
    }, "PUT");
    expect(talaSetting.response.status).toBe(200);
  }, 120_000);

  afterAll(async () => {
    let cleanupFailure: unknown;
    const attempt = async (operation: () => Promise<void>) => {
      try { await operation(); } catch (error) { cleanupFailure ??= error; }
    };
    for (const createdChild of [...otherChildren, ...(child ? [child] : [])]) {
      await attempt(async () => {
        const response = await fetch(`${URL}/rest/v1/children?id=eq.${createdChild.id}`, {
          method: "DELETE",
          headers: { ...serviceHeaders(), Prefer: "return=minimal" },
        });
        if (!response.ok) throw new Error(`Synthetic child cleanup failed (${response.status})`);
      });
    }
    await attempt(async () => {
      const actions = ["create", "preview", "redeem"] as const;
      const fingerprints = [
        ...users.flatMap((user) =>
          actions.map((action) => createShareRateLimitFingerprint(SERVICE_KEY, "user", user.id, action)),
        ),
        ...actions.map((action) => createShareRateLimitFingerprint(SERVICE_KEY, "ip", testClientIp, action)),
      ];
      const query = new URLSearchParams({ fingerprint: `in.(${fingerprints.join(",")})` });
      const response = await fetch(`${URL}/rest/v1/instant_share_rate_limits?${query}`, {
        method: "DELETE",
        headers: { ...serviceHeaders(), Prefer: "return=minimal" },
      });
      if (!response.ok) throw new Error(`Synthetic rate-limit cleanup failed (${response.status})`);
    });
    for (const user of [...users].reverse()) {
      await attempt(async () => {
        const response = await fetch(`${URL}/rest/v1/profiles?id=eq.${user.id}`, {
          method: "DELETE",
          headers: { ...serviceHeaders(), Prefer: "return=minimal" },
        });
        if (!response.ok) throw new Error(`Synthetic profile cleanup failed (${response.status})`);
      });
      await attempt(async () => {
        const response = await fetch(`${URL}/auth/v1/admin/users/${user.id}`, {
          method: "DELETE",
          headers: serviceHeaders(),
        });
        if (!response.ok && response.status !== 404) throw new Error(`Synthetic Auth cleanup failed (${response.status})`);
      });
    }
    if (server) {
      await attempt(() => new Promise<void>((resolve, reject) => server!.close((error) => error ? reject(error) : resolve())));
    }
    if (previousRuntimeEnv.VITE_SUPABASE_URL === undefined) delete process.env.VITE_SUPABASE_URL;
    else process.env.VITE_SUPABASE_URL = previousRuntimeEnv.VITE_SUPABASE_URL;
    if (previousRuntimeEnv.VITE_SUPABASE_ANON_KEY === undefined) delete process.env.VITE_SUPABASE_ANON_KEY;
    else process.env.VITE_SUPABASE_ANON_KEY = previousRuntimeEnv.VITE_SUPABASE_ANON_KEY;
    if (previousRuntimeEnv.SUPABASE_SERVICE_ROLE_KEY === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousRuntimeEnv.SUPABASE_SERVICE_ROLE_KEY;
    if (previousRuntimeEnv.TRUST_PROXY_HOPS === undefined) delete process.env.TRUST_PROXY_HOPS;
    else process.env.TRUST_PROXY_HOPS = previousRuntimeEnv.TRUST_PROXY_HOPS;
    if (cleanupFailure) throw cleanupFailure;
  }, 120_000);

  it("enforces private ownership, invitations, contributor gates, version conflicts, reviews, revocation, and DOCX export", async () => {
    const ownerCannotCreate = await savePlan(owner, {
      childId: child.id,
      schoolYear: "2025-2026",
      settingType: "mainstream_personal_eligibility",
      planType: "shared_tahi",
      expectedVersion: 0,
      status: "draft",
      content: { values: {} },
    });
    expect(ownerCannotCreate.response.status).toBe(403);

    const teacherGrant = await createShare(owner, teacher, "contributor");
    const contributorGrant = await createShare(owner, contributor, "contributor");
    const viewerGrant = await createShare(owner, viewer, "viewer");
    const reviewerGrant = await createShare(owner, reviewer, "contributor", true);
    await createShare(owner, pending, "contributor");
    await acceptShare(teacher, teacherGrant);
    await acceptShare(contributor, contributorGrant);
    await acceptShare(viewer, viewerGrant);
    await acceptShare(reviewer, reviewerGrant);
    const pendingInvites = await apiJson<{ shares: Array<{ id: string; status: string }> }>(pending, "/private-plans/shared", undefined, "GET");
    expect(pendingInvites.response.status).toBe(200);
    expect(pendingInvites.payload.shares).toHaveLength(1);
    expect(pendingInvites.payload.shares[0].status).toBe("pending");

    const ownerCannotDecline = await apiJson(owner, `/private-plans/invitations/${pendingInvites.payload.shares[0].id}/decline`, {});
    expect(ownerCannotDecline.response.status).toBe(404);
    const declined = await apiJson<{ declined: boolean; emailSent?: boolean }>(
      pending,
      `/private-plans/invitations/${pendingInvites.payload.shares[0].id}/decline`,
      {},
    );
    expect(declined.response.status).toBe(200);
    expect(declined.payload).toEqual({ declined: true });
    const noLongerShared = await apiJson<{ shares: Array<{ id: string }> }>(pending, "/private-plans/shared", undefined, "GET");
    expect(noLongerShared.response.status).toBe(200);
    expect(noLongerShared.payload.shares).toHaveLength(0);
    const ownerAccessAfterDecline = await apiJson<{
      access: Array<{ id: string; status: string; declined_at: string | null }>;
    }>(owner, `/private-plans/access?childId=${child.id}`, undefined, "GET");
    const declinedAccess = ownerAccessAfterDecline.payload.access.find((row) => row.id === pendingInvites.payload.shares[0].id);
    expect(declinedAccess?.status).toBe("declined");
    expect(declinedAccess?.declined_at).toBeTruthy();
    const repeatedDecline = await apiJson(
      pending,
      `/private-plans/invitations/${pendingInvites.payload.shares[0].id}/decline`,
      {},
    );
    expect(repeatedDecline.response.status).toBe(404);

    const renewedPendingInvite = await apiJson<{ access: { id: string; status: string; declined_at: string | null } }>(
      owner,
      "/private-plans/access",
      { childId: child.id, email: pending.email, permission: "contributor", canReview: false },
    );
    expect(renewedPendingInvite.response.status).toBe(201);
    expect(renewedPendingInvite.payload.access.id).toBe(pendingInvites.payload.shares[0].id);
    expect(renewedPendingInvite.payload.access.status).toBe("pending");
    expect(renewedPendingInvite.payload.access.declined_at).toBeNull();

    const tableProbe = await fetch(`${URL}/rest/v1/private_shared_plans?select=id`, {
      headers: authHeaders(viewer),
    });
    expect([401, 403]).toContain(tableProbe.status);
    const historyTableProbe = await fetch(`${URL}/rest/v1/private_shared_plan_review_history?select=id`, {
      headers: authHeaders(viewer),
    });
    expect([401, 403]).toContain(historyTableProbe.status);

    const initialDraft = await savePlan(teacher, {
      childId: child.id,
      schoolYear: "2025-2026",
      settingType: "mainstream_personal_eligibility",
      planType: "shared_tahi",
      expectedVersion: 0,
      status: "draft",
      content: { values: {}, repeatSections: {} },
    });
    expect(initialDraft.response.status).toBe(200);
    const planId = String(initialDraft.payload.plan?.id);
    expect(planId).toMatch(/^[0-9a-f-]{36}$/i);
    const draftExport = await apiRequest(viewer, `/private-plans/${planId}/docx`);
    expect(draftExport.status).toBe(200);
    const draftXml = extractDocxDocumentXml(Buffer.from(await draftExport.arrayBuffer()));
    expect(draftXml).not.toContain("החלטת בדיקה");
    expect(draftXml).not.toContain("תאריך הבדיקה");
    expect(draftXml).not.toContain("אושרה");
    expect(draftXml).not.toContain("משתמש בדיקה reviewer");

    const viewerCannotEdit = await savePlan(viewer, {
      childId: child.id,
      schoolYear: "2025-2026",
      settingType: "mainstream_personal_eligibility",
      planType: "shared_tahi",
      planId,
      expectedVersion: 1,
      status: "draft",
      content: { values: {} },
    });
    expect(viewerCannotEdit.response.status).toBe(403);

    const oneContributorSubmit = await savePlan(teacher, {
      childId: child.id,
      schoolYear: "2025-2026",
      settingType: "mainstream_personal_eligibility",
      planType: "shared_tahi",
      planId,
      expectedVersion: 1,
      status: "submitted",
      content: completeTahi(teacher.id),
    });
    expect(oneContributorSubmit.response.status).toBe(400);
    expect(oneContributorSubmit.payload.code).toBe("private_plan_two_contributors_required");

    const ownerContribution = await savePlan(owner, {
      childId: child.id,
      schoolYear: "2025-2026",
      settingType: "mainstream_personal_eligibility",
      planType: "shared_tahi",
      planId,
      expectedVersion: 1,
      status: "draft",
      content: { values: {}, repeatSections: {} },
    });
    expect(ownerContribution.response.status).toBe(200);

    const invalidDomains = completeTahi(teacher.id);
    const domains = invalidDomains.repeatSections!.functional_profile!;
    domains[5].values.functional_domain = domains[0].values.functional_domain;
    const invalidTahi = await savePlan(teacher, {
      childId: child.id,
      schoolYear: "2025-2026",
      settingType: "mainstream_personal_eligibility",
      planType: "shared_tahi",
      planId,
      expectedVersion: 2,
      status: "submitted",
      content: invalidDomains,
    });
    expect(invalidTahi.response.status).toBe(400);

    const submittedTahi = await savePlan(teacher, {
      childId: child.id,
      schoolYear: "2025-2026",
      settingType: "mainstream_personal_eligibility",
      planType: "shared_tahi",
      planId,
      expectedVersion: 2,
      status: "submitted",
      content: completeTahi(teacher.id),
    });
    expect(submittedTahi.response.status).toBe(200);
    expect(submittedTahi.payload.plan?.status).toBe("submitted");
    const submittedList = await apiJson<{ plans: Array<Record<string, any>> }>(
      viewer,
      `/private-plans?childId=${child.id}&schoolYear=2025-2026`,
      undefined,
      "GET",
    );
    expect(submittedList.response.status).toBe(200);
    expect(submittedList.payload.plans[0].reviewer).toBeNull();
    const submittedExport = await apiRequest(viewer, `/private-plans/${planId}/docx`);
    expect(submittedExport.status).toBe(200);
    const submittedXml = extractDocxDocumentXml(Buffer.from(await submittedExport.arrayBuffer()));
    expect(submittedXml).not.toContain("החלטת בדיקה");
    expect(submittedXml).not.toContain("תאריך הבדיקה");
    expect(submittedXml).not.toContain("אושרה");
    expect(submittedXml).not.toContain("משתמש בדיקה reviewer");

    const ownerCannotApprove = await apiJson(owner, `/private-plans/${planId}/review`, { decision: "approve", note: "" });
    expect(ownerCannotApprove.response.status).toBe(403);
    const missingReturnNote = await apiJson(reviewer, `/private-plans/${planId}/review`, { decision: "return", note: "" });
    expect(missingReturnNote.response.status).toBe(400);
    const returned = await apiJson<{ plan?: Record<string, any> }>(reviewer, `/private-plans/${planId}/review`, {
      decision: "return",
      note: "יש להוסיף מקור תיעוד ליעד.",
    });
    expect(returned.response.status).toBe(200);
    expect(returned.payload.plan?.status).toBe("returned");
    expect(returned.payload.plan?.review_note).toContain("מקור תיעוד");
    expect(returned.payload.plan?.reviewed_at).toBeTruthy();
    const returnedList = await apiJson<{ plans: Array<Record<string, any>> }>(
      viewer,
      `/private-plans?childId=${child.id}&schoolYear=2025-2026`,
      undefined,
      "GET",
    );
    expect(returnedList.response.status).toBe(200);
    expect(returnedList.payload.plans[0].reviewHistory).toHaveLength(1);
    expect(returnedList.payload.plans[0].reviewHistory[0]).toMatchObject({
      decision: "return",
      reviewer_id: reviewer.id,
      reviewer_name: "משתמש בדיקה reviewer",
      reviewer_profession: reviewer.profession,
      note: "יש להוסיף מקור תיעוד ליעד.",
    });
    expect(returnedList.payload.plans[0].reviewHistory[0].reviewed_at).toBeTruthy();
    expect(returnedList.payload.plans[0].reviewed_at).toBe(returned.payload.plan?.reviewed_at);
    expect(returnedList.payload.plans[0].reviewer).toMatchObject({
      full_name: "משתמש בדיקה reviewer",
      profession: reviewer.profession,
    });
    const unauthorizedHistory = await apiJson(
      pending,
      `/private-plans?childId=${child.id}&schoolYear=2025-2026`,
      undefined,
      "GET",
    );
    expect(unauthorizedHistory.response.status).toBe(404);
    const returnedExport = await apiRequest(viewer, `/private-plans/${planId}/docx`);
    expect(returnedExport.status).toBe(200);
    const returnedXml = extractDocxDocumentXml(Buffer.from(await returnedExport.arrayBuffer()));
    expect(returnedXml).toContain("הוחזרה לתיקון");
    expect(returnedXml).toContain("תאריך הבדיקה");
    expect(returnedXml).toContain(formatReviewDate(returned.payload.plan!.reviewed_at));
    expect(returnedXml).toContain("משתמש בדיקה reviewer");
    expect(returnedXml).toContain("פסיכולוגיה");
    expect(returnedXml).toContain("הערה לתיקון");
    expect(returnedXml).toContain("מקור תיעוד");

    const reSubmitted = await savePlan(teacher, {
      childId: child.id,
      schoolYear: "2025-2026",
      settingType: "mainstream_personal_eligibility",
      planType: "shared_tahi",
      planId,
      expectedVersion: Number(returned.payload.plan?.version),
      status: "submitted",
      content: completeTahi(teacher.id),
    });
    expect(reSubmitted.response.status).toBe(200);
    const approved = await apiJson<{ plan?: Record<string, any> }>(reviewer, `/private-plans/${planId}/review`, {
      decision: "approve",
      note: "",
    });
    expect(approved.response.status).toBe(200);
    expect(approved.payload.plan?.status).toBe("approved");
    approvedTahiPlanId = planId;
    expect(approved.payload.plan?.reviewed_at).toBeTruthy();

    const list = await apiJson<{ child: Record<string, unknown>; plans: Array<Record<string, any>> }>(
      viewer,
      `/private-plans?childId=${child.id}&schoolYear=2025-2026`,
      undefined,
      "GET",
    );
    expect(list.response.status).toBe(200);
    expect(list.payload.child).toEqual({ id: child.id, name: child.name });
    expect(list.payload.plans[0].canEdit).toBe(false);
    expect(list.payload.plans[0].reviewed_at).toBe(approved.payload.plan?.reviewed_at);
    expect(list.payload.plans[0].reviewer).toMatchObject({
      full_name: "משתמש בדיקה reviewer",
      profession: reviewer.profession,
    });
    expect(list.payload.plans[0].reviewHistory).toHaveLength(2);
    expect(list.payload.plans[0].reviewHistory.map((row: any) => row.decision)).toEqual(["approve", "return"]);
    expect(list.payload.plans[0].reviewHistory[1]).toMatchObject({
      reviewer_id: reviewer.id,
      reviewer_profession: reviewer.profession,
      note: "יש להוסיף מקור תיעוד ליעד.",
    });
    const exported = await apiRequest(viewer, `/private-plans/${planId}/docx`);
    expect(exported.status).toBe(200);
    expect(exported.headers.get("content-type")).toContain("wordprocessingml.document");
    const docx = Buffer.from(await exported.arrayBuffer());
    expect(docx.byteLength).toBeGreaterThan(500);
    const documentXml = extractDocxDocumentXml(docx);
    expect(documentXml).toContain("2025-2026");
    expect(documentXml).toContain(getEducationalSetting("mainstream_personal_eligibility")!.label);
    expect(documentXml).toContain("משתמש בדיקה teacher");
    expect(documentXml).toContain("אושרה");
    expect(documentXml).toContain("תאריך הבדיקה");
    expect(documentXml).toContain(formatReviewDate(approved.payload.plan!.reviewed_at));
    expect(documentXml).toContain("משתמש בדיקה reviewer");
    expect(documentXml).toContain("פסיכולוגיה");
    expect(documentXml).not.toContain("מקור תיעוד");
    expect(documentXml).not.toContain(otherChildren[0].name);
    expect(documentXml).toContain("<w:rtl");

    const duplicateTahi = await savePlan(teacher, {
      childId: child.id,
      schoolYear: "2025-2026",
      settingType: "mainstream_personal_eligibility",
      planType: "shared_tahi",
      expectedVersion: 0,
      status: "draft",
      content: { values: {} },
    });
    expect(duplicateTahi.response.status).toBe(409);

    const changedSetting = await apiJson(owner, "/private-plans/settings", {
      childId: child.id,
      schoolYear: "2025-2026",
      settingType: "special_ed_school",
    }, "PUT");
    expect(changedSetting.response.status).toBe(200);
    const historical = await apiJson<{ setting: { setting_type: string }; plans: Array<Record<string, any>> }>(
      owner,
      `/private-plans?childId=${child.id}&schoolYear=2025-2026`,
      undefined,
      "GET",
    );
    expect(historical.response.status).toBe(200);
    expect(historical.payload.setting.setting_type).toBe("special_ed_school");
    expect(historical.payload.plans[0].setting_type).toBe("mainstream_personal_eligibility");
    expect(historical.payload.plans[0].canEdit).toBe(false);

    const talaDraft = await savePlan(teacher, {
      childId: child.id,
      schoolYear: "2026-2027",
      settingType: "special_ed_kindergarten",
      planType: "shared_tala",
      expectedVersion: 0,
      status: "draft",
      content: { values: {} },
    });
    expect(talaDraft.response.status).toBe(200);
    const talaId = String(talaDraft.payload.plan?.id);
    const ownerTalaContribution = await savePlan(owner, {
      childId: child.id,
      schoolYear: "2026-2027",
      settingType: "special_ed_kindergarten",
      planType: "shared_tala",
      planId: talaId,
      expectedVersion: 1,
      status: "draft",
      content: { values: { child_voice_summary: "תרומה סינתטית של בעל/ת התיק" } },
    });
    expect(ownerTalaContribution.response.status).toBe(200);

    const race = await Promise.all([
      savePlan(owner, {
        childId: child.id, schoolYear: "2026-2027", settingType: "special_ed_kindergarten",
        planType: "shared_tala", planId: talaId, expectedVersion: 2, status: "draft",
        content: { values: { child_voice_summary: "עדכון מקביל א" } },
      }),
      savePlan(contributor, {
        childId: child.id, schoolYear: "2026-2027", settingType: "special_ed_kindergarten",
        planType: "shared_tala", planId: talaId, expectedVersion: 2, status: "draft",
        content: { values: { child_voice_summary: "טיוטה מקבילה שלא תדרוס" } },
      }),
    ]);
    expect(race.map((result) => result.response.status).sort()).toEqual([200, 409]);
    expect(race.find((result) => result.response.status === 409)?.payload.code).toBe("private_plan_version_conflict");
    const secondTalaContributor = await savePlan(contributor, {
      childId: child.id,
      schoolYear: "2026-2027",
      settingType: "special_ed_kindergarten",
      planType: "shared_tala",
      planId: talaId,
      expectedVersion: 3,
      status: "draft",
      content: { values: { child_voice_summary: "תרומה של משתתף נוסף" } },
    });
    expect(secondTalaContributor.response.status).toBe(200);

    const emptyTalaSubmit = await savePlan(teacher, {
      childId: child.id,
      schoolYear: "2026-2027",
      settingType: "special_ed_kindergarten",
      planType: "shared_tala",
      planId: talaId,
      expectedVersion: 4,
      status: "submitted",
      content: { values: {}, repeatSections: {} },
    });
    expect(emptyTalaSubmit.response.status).toBe(400);
    expect(emptyTalaSubmit.payload.error).toContain("מטרה אקולוגית");

    const talaSubmitted = await savePlan(teacher, {
      childId: child.id,
      schoolYear: "2026-2027",
      settingType: "special_ed_kindergarten",
      planType: "shared_tala",
      planId: talaId,
      expectedVersion: 4,
      status: "submitted",
      content: completeTala(),
    });
    expect(talaSubmitted.response.status).toBe(200);
    expect(talaSubmitted.payload.plan?.status).toBe("submitted");
    expect(talaSubmitted.payload.plan?.content?.repeatSections?.functional_profile).toBeUndefined();

    const revokeTeacher = await apiJson(owner, `/private-plans/access/${teacherGrant}`, undefined, "DELETE");
    expect(revokeTeacher.response.status).toBe(200);
    const revokeContributor = await apiJson(owner, `/private-plans/access/${contributorGrant}`, undefined, "DELETE");
    expect(revokeContributor.response.status).toBe(200);
    const reviewerWithoutTwoActiveContributors = await apiJson(reviewer, `/private-plans/${talaId}/review`, {
      decision: "approve",
      note: "",
    });
    expect(reviewerWithoutTwoActiveContributors.response.status).toBe(400);
    expect(reviewerWithoutTwoActiveContributors.payload.code).toBe("private_plan_two_contributors_required");
    const revokedRead = await apiJson(teacher, `/private-plans?childId=${child.id}&schoolYear=2026-2027`, undefined, "GET");
    expect(revokedRead.response.status).toBe(404);
    const revokedExport = await apiRequest(teacher, `/private-plans/${talaId}/docx`);
    expect(revokedExport.status).toBe(404);
    const revokedReview = await apiJson(teacher, `/private-plans/${talaId}/review`, { decision: "approve", note: "" });
    expect(revokedReview.response.status).toBe(403);
    const revokedSave = await savePlan(teacher, {
      childId: child.id,
      schoolYear: "2026-2027",
      settingType: "special_ed_kindergarten",
      planType: "shared_tala",
      planId: talaId,
      expectedVersion: Number(talaSubmitted.payload.plan?.version),
      status: "draft",
      content: completeTala(),
    });
    expect(revokedSave.response.status).toBe(403);

    const renewedTeacherGrant = await createShare(owner, teacher, "contributor");
    await acceptShare(teacher, renewedTeacherGrant);
    const talaApproved = await apiJson<{ plan?: Record<string, any> }>(reviewer, `/private-plans/${talaId}/review`, {
      decision: "approve",
      note: "",
    });
    expect(talaApproved.response.status).toBe(200);
    expect(talaApproved.payload.plan?.status).toBe("approved");
    const locked = await apiJson(owner, `/private-plans/${talaId}/lock`, {});
    expect(locked.response.status).toBe(200);
    const lockedList = await apiJson<{ plans: Array<Record<string, any>> }>(
      owner,
      `/private-plans?childId=${child.id}&schoolYear=2026-2027`,
      undefined,
      "GET",
    );
    expect(lockedList.response.status).toBe(200);
    expect(lockedList.payload.plans.find((plan) => plan.id === talaId)).toMatchObject({
      status: "locked",
      reviewStatus: "approved",
      reviewer: {
        full_name: "משתמש בדיקה reviewer",
        profession: reviewer.profession,
      },
    });
    const deleted = await apiJson(owner, `/private-plans/${talaId}`, undefined, "DELETE");
    expect(deleted.response.status).toBe(200);
  }, 300_000);

  it("redeems one-time codes for one exact resource and preserves removal, expiry, and rate limits", async () => {
    await Promise.all([
      enableTestSubscription(owner),
      enableTestSubscription(pending),
      enableTestSubscription(viewer),
    ]);

    const planList = await apiJson<{ plans: Array<{ id: string; school_year: string; status: string }> }>(
      owner,
      `/private-plans?childId=${child.id}&schoolYear=2025-2026`,
      undefined,
      "GET",
    );
    expect(planList.response.status).toBe(200);
    if (!approvedTahiPlanId) throw new Error("The preceding test did not record its approved plan");
    const plan = planList.payload.plans.find((item) => item.id === approvedTahiPlanId);
    expect(plan).toMatchObject({ id: approvedTahiPlanId, status: "approved" });
    if (!plan) return;

    const planCode = await apiJson<{ codeId: string; code: string; expiresAt: string }>(
      owner,
      "/instant-share-codes",
      {
        scopeType: "private_shared_plan",
        resourceId: plan.id,
        childId: child.id,
        role: "contributor",
        canReview: true,
      },
    );
    expect(planCode.response.status).toBe(201);
    expect(planCode.payload.code).toMatch(/^STP-[A-F0-9]{8}(?:-[A-F0-9]{8}){3}$/);
    expect(planCode.payload).not.toHaveProperty("codeHash");

    const ownerSelfPreview = await apiJson(owner, "/instant-share-codes/preview", { code: planCode.payload.code });
    expect(ownerSelfPreview.response.status).toBe(404);
    const ownerSelfRedemption = await apiJson(owner, "/instant-share-codes/redeem", { code: planCode.payload.code });
    expect(ownerSelfRedemption.response.status).toBe(404);
    const preview = await apiJson<{
      scopeType: string;
      resourceId: string;
      role: string;
      canReview: boolean;
    }>(pending, "/instant-share-codes/preview", { code: planCode.payload.code });
    expect(preview.response.status).toBe(200);
    expect(preview.payload).toMatchObject({
      scopeType: "private_shared_plan",
      resourceId: plan.id,
      role: "contributor",
      canReview: true,
    });

    const redeemed = await apiJson<{
      accessId: string;
      scopeType: string;
      role: string;
      canReview: boolean;
    }>(pending, "/instant-share-codes/redeem", { code: planCode.payload.code });
    expect(redeemed.response.status).toBe(200);
    expect(redeemed.payload).toMatchObject({
      scopeType: "private_shared_plan",
      role: "contributor",
      canReview: true,
    });
    const repeatedRedemption = await apiJson(pending, "/instant-share-codes/redeem", { code: planCode.payload.code });
    expect(repeatedRedemption.response.status).toBe(404);

    const exactPlanAccess = await apiJson<{
      plans: Array<{ id: string; canEdit: boolean; canReview: boolean }>;
    }>(
      pending,
      `/private-plans?childId=${child.id}&schoolYear=${plan.school_year}&planId=${plan.id}`,
      undefined,
      "GET",
    );
    expect(exactPlanAccess.response.status).toBe(200);
    expect(exactPlanAccess.payload.plans).toHaveLength(1);
    expect(exactPlanAccess.payload.plans[0]).toMatchObject({
      id: plan.id,
      canEdit: false,
      canReview: true,
    });
    const otherPlanAccess = await apiJson(
      pending,
      `/private-plans?childId=${child.id}&schoolYear=${plan.school_year}&planId=${randomUUID()}`,
      undefined,
      "GET",
    );
    expect(otherPlanAccess.response.status).toBe(404);
    const directChildRead = await directUserRead(pending, "children", `id=eq.${child.id}&select=id`);
    expect(directChildRead.response.ok).toBe(true);
    expect(directChildRead.rows).toEqual([]);
    const directPlanRead = await directUserRead(pending, "private_shared_plans", `id=eq.${plan.id}&select=id`);
    expect(directPlanRead.response.status).toBe(403);
    expect(directPlanRead.rows).toMatchObject({ code: "42501" });

    const removal = await apiJson(pending, `/private-plans/access/${redeemed.payload.accessId}`, undefined, "DELETE");
    expect(removal.response.status).toBe(404);
    const ownerRemoval = await apiJson(owner, `/private-plans/access/${redeemed.payload.accessId}`, undefined, "DELETE");
    expect(ownerRemoval.response.status).toBe(200);
    const accessList = await apiJson<{
      codes: Array<{ redeemedBy: { fullName: string | null } | null; grantedAccessStatus: string | null }>;
    }>(
      owner,
      `/instant-share-codes?scopeType=private_shared_plan&resourceId=${plan.id}`,
      undefined,
      "GET",
    );
    expect(accessList.response.status).toBe(200);
    const redeemedCodeRow = accessList.payload.codes.find((row) => row.id === planCode.payload.codeId);
    expect(redeemedCodeRow?.redeemedBy?.fullName).toContain("משתמש בדיקה pending");
    expect(redeemedCodeRow?.grantedAccessStatus).toBe("revoked");

    const codeViewer = await createUser("code_viewer", "פסיכולוגיה");
    await enableTestSubscription(codeViewer);
    const viewerPlanCode = await apiJson<{ codeId: string; code: string }>(owner, "/instant-share-codes", {
      scopeType: "private_shared_plan",
      resourceId: plan.id,
      childId: child.id,
      role: "viewer",
      canReview: false,
    });
    expect(viewerPlanCode.response.status).toBe(201);
    const viewerRedemption = await apiJson<{ accessId: string; role: string; canReview: boolean }>(
      codeViewer,
      "/instant-share-codes/redeem",
      { code: viewerPlanCode.payload.code },
    );
    expect(viewerRedemption.response.status).toBe(200);
    expect(viewerRedemption.payload).toMatchObject({ role: "viewer", canReview: false });
    const viewerPlanAccess = await apiJson<{
      plans: Array<{ id: string; canEdit: boolean; canReview: boolean }>;
    }>(
      codeViewer,
      `/private-plans?childId=${child.id}&schoolYear=${plan.school_year}&planId=${plan.id}`,
      undefined,
      "GET",
    );
    expect(viewerPlanAccess.response.status).toBe(200);
    expect(viewerPlanAccess.payload.plans).toEqual([
      expect.objectContaining({ id: plan.id, canEdit: false, canReview: false }),
    ]);
    const viewerChildRead = await directUserRead(codeViewer, "children", `id=eq.${child.id}&select=id`);
    expect(viewerChildRead.rows).toEqual([]);

    const cancellableCode = await apiJson<{ codeId: string; code: string }>(owner, "/instant-share-codes", {
      scopeType: "private_shared_plan",
      resourceId: plan.id,
      childId: child.id,
      role: "viewer",
      canReview: false,
    });
    expect(cancellableCode.response.status).toBe(201);
    const cancelled = await apiJson<{ revoked: boolean }>(
      owner,
      `/instant-share-codes/revoke/${cancellableCode.payload.codeId}`,
      undefined,
      "DELETE",
    );
    expect(cancelled.response.status).toBe(200);
    const cancelledPreview = await apiJson(pending, "/instant-share-codes/preview", { code: cancellableCode.payload.code });
    expect(cancelledPreview.response.status).toBe(404);

    const expiredCode = await apiJson<{ codeId: string; code: string }>(
      owner,
      "/instant-share-codes",
      {
        scopeType: "private_shared_plan",
        resourceId: plan.id,
        childId: child.id,
        role: "viewer",
        canReview: false,
      },
    );
    expect(expiredCode.response.status).toBe(201);
    await servicePatch("instant_share_codes", `id=eq.${expiredCode.payload.codeId}`, {
      expires_at: "2000-01-01T00:00:00.000Z",
    });
    const expiredPreview = await apiJson(pending, "/instant-share-codes/preview", { code: expiredCode.payload.code });
    expect(expiredPreview.response.status).toBe(404);
    const expiredRedemption = await apiJson(pending, "/instant-share-codes/redeem", { code: expiredCode.payload.code });
    expect(expiredRedemption.response.status).toBe(404);

    const report = await serviceInsert("ai_reports", {
      child_id: child.id,
      therapist_id: owner.id,
      type: "summary",
      title: "מסמך בדיקת שיתוף",
      content: { test: true },
      ai_model: "test",
    });
    const reportId = String(report.id);
    const reportCode = await apiJson<{ codeId: string; code: string }>(owner, "/instant-share-codes", {
      scopeType: "report_view",
      resourceId: reportId,
      childId: child.id,
      role: "viewer",
      canReview: false,
    });
    expect(reportCode.response.status).toBe(201);
    const reportRedemption = await apiJson<{ accessId: string; role: string }>(
      pending,
      "/instant-share-codes/redeem",
      { code: reportCode.payload.code },
    );
    expect(reportRedemption.response.status).toBe(200);
    expect(reportRedemption.payload.role).toBe("viewer");
    const receivedReports = await apiJson<{
      shares: Array<{ share: { id: string; recipient_email: string | null; share_source: string }; report: { id: string } }>;
    }>(pending, "/report-shares/received", undefined, "GET");
    expect(receivedReports.response.status).toBe(200);
    expect(receivedReports.payload.shares).toEqual(expect.arrayContaining([
      expect.objectContaining({
        share: expect.objectContaining({
          id: reportRedemption.payload.accessId,
          recipient_email: null,
          share_source: "instant_code",
        }),
        report: expect.objectContaining({ id: reportId }),
      }),
    ]));
    const removeReportAccess = await apiJson(owner, `/report-shares/${reportRedemption.payload.accessId}/revoke`, {});
    expect(removeReportAccess.response.status).toBe(200);
    const removedReport = await apiJson<{ share: { status: string }; report: { content?: unknown } }>(
      pending,
      `/report-shares/received/${reportRedemption.payload.accessId}`,
      undefined,
      "GET",
    );
    expect(removedReport.response.status).toBe(200);
    expect(removedReport.payload.share.status).toBe("revoked");
    expect(removedReport.payload.report).not.toHaveProperty("content");

    const invalidCode = "STP-00000000-00000000-00000000-00000000";
    const rateLimitedStatuses: number[] = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const result = await apiJson(viewer, "/instant-share-codes/redeem", { code: invalidCode });
      rateLimitedStatuses.push(result.response.status);
    }
    expect(rateLimitedStatuses.slice(0, 5)).toEqual([404, 404, 404, 404, 404]);
    expect(rateLimitedStatuses[5]).toBe(429);
  }, 120_000);
});
