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
const jsonHeaders = { "Content-Type": "application/json" };

type TestUser = { id: string; email: string; token: string; profession: string };
type CreatedChild = { id: string; name: string };

let server: Server | undefined;
let api = "";
let child: CreatedChild | undefined;
const otherChildren: CreatedChild[] = [];
const users: TestUser[] = [];

function authHeaders(user: TestUser) {
  return {
    apikey: ANON_KEY,
    Authorization: `Bearer ${user.token}`,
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
});
