import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  callOpenAIWithRetry: vi.fn(),
  ensureIepDocx: vi.fn(),
  enqueueDocumentDelivery: vi.fn(),
  sendOrganizationIepSavedEmail: vi.fn(),
}));

vi.mock("../src/routes/smart-content/engine", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/routes/smart-content/engine")>();
  return { ...actual, callOpenAIWithRetry: mocks.callOpenAIWithRetry };
});
vi.mock("../src/routes/smart-content/iep-docx", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/routes/smart-content/iep-docx")>();
  return { ...actual, ensureIepDocx: mocks.ensureIepDocx };
});
vi.mock("../src/lib/document-deliveries", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/document-deliveries")>();
  return { ...actual, enqueueDocumentDelivery: mocks.enqueueDocumentDelivery };
});
vi.mock("../src/lib/organization-iep-email", () => ({
  sendOrganizationIepSavedEmail: mocks.sendOrganizationIepSavedEmail,
}));

const TEST_URL = process.env.SUPABASE_TEST_URL ?? "";
const TEST_ANON_KEY = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const TEST_SERVICE_KEY = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const TEST_PROJECT_REF = process.env.SUPABASE_TEST_PROJECT_REF ?? "";
const APPLICATION_URL =
  process.env.SUPABASE_PRODUCTION_URL ?? process.env.VITE_SUPABASE_URL ?? "";
const hasIsolatedConfiguration = Boolean(
  TEST_URL && TEST_ANON_KEY && TEST_SERVICE_KEY && TEST_PROJECT_REF && APPLICATION_URL,
);
const describeWithIsolatedProject = hasIsolatedConfiguration ? describe : describe.skip;
const RUN_TAG = `plan629_${Date.now()}_${randomUUID().slice(0, 8)}`;
const SCHOOL_YEAR = (() => {
  const year = new Date().getFullYear();
  const start = new Date().getMonth() >= 8 ? year : year - 1;
  return `${start}-${start + 1}`;
})();
const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

type TestUser = {
  id: string;
  email: string;
  password: string;
  token: string;
  tokenExpiresAtMs: number;
  label: string;
};

type TestChild = {
  id: string;
  name: string;
  age: number;
  className: string;
};

type TestOrganization = {
  id: string;
};

const syntheticPrivateIep = {
  title: "תל״א בדיקה פרטית",
  summary: "סיכום סינתטי שנוצר לבדיקת שמירה.",
  strengths_and_successes: ["מתמיד/ה במשימה קצרה עם תמיכה חזותית."],
  present_level: "במשימה בדויה נדרש תיווך בארגון רצף פעולות.",
  goals: [{
    description: "ישלים/תשלים רצף של שלוש פעולות בעזרת תזכורת חזותית.",
    category: "תפקוד",
    indicators: ["3 פעולות ברצף"],
    strategies: ["תזכורת חזותית סינתטית"],
    timeline: "עד סוף שנת הלימודים",
  }],
  recommendations: ["להמשיך בתרגול סינתטי קצר."],
  parent_recommendations: ["לתרגל רצף פעולות במשחק."],
};

const serviceHeaders = () => ({
  apikey: TEST_SERVICE_KEY,
  Authorization: `Bearer ${TEST_SERVICE_KEY}`,
  "Content-Type": "application/json",
});

function assertIsolatedTestTarget(
  testUrl: string,
  applicationUrl: string,
  designatedRef: string,
) {
  if (!testUrl || !applicationUrl || !designatedRef) {
    throw new Error(
      "Plan-creation integration tests require a designated isolated Supabase project and application URL.",
    );
  }
  const test = new URL(testUrl);
  const application = new URL(applicationUrl);
  const testRef = test.hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i)?.[1];
  const applicationRef =
    application.hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i)?.[1];
  if (!testRef || !applicationRef) {
    throw new Error("Plan-creation tests require hosted Supabase project URLs.");
  }
  if (testRef !== designatedRef) {
    throw new Error(
      "SUPABASE_TEST_URL does not match SUPABASE_TEST_PROJECT_REF; no test data was written.",
    );
  }
  if (testRef === applicationRef) {
    throw new Error(
      "Refusing plan-creation test writes: the test Supabase project matches the application project.",
    );
  }
}

function serviceUrl(path: string) {
  return `${TEST_URL}/rest/v1/${path}`;
}

async function parseResponse(response: Response, label: string) {
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 350);
    throw new Error(`${label} failed (${response.status}): ${detail}`);
  }
  if (response.status === 204) return null;
  const body = await response.text();
  return body ? JSON.parse(body) : null;
}

async function serviceRequest(
  path: string,
  init: RequestInit = {},
  label = path,
) {
  return parseResponse(
    await fetch(serviceUrl(path), {
      ...init,
      headers: { ...serviceHeaders(), ...(init.headers ?? {}) },
    }),
    label,
  );
}

async function insertRow<T>(table: string, row: Record<string, unknown>): Promise<T> {
  const rows = await serviceRequest(
    table,
    {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(row),
    },
    `Insert synthetic ${table} fixture`,
  );
  if (!Array.isArray(rows) || !rows[0]) {
    throw new Error(`Synthetic ${table} fixture returned no row.`);
  }
  return rows[0] as T;
}

async function deleteRows(table: string, filter: string) {
  await serviceRequest(
    `${table}?${filter}`,
    { method: "DELETE", headers: { Prefer: "return=minimal" } },
    `Remove synthetic ${table} rows`,
  );
}

function userHeaders(user: TestUser, organizationId?: string) {
  return {
    apikey: TEST_ANON_KEY,
    Authorization: `Bearer ${user.token}`,
    "Content-Type": "application/json",
    ...(organizationId ? { "x-organization-id": organizationId } : {}),
  };
}

async function signIn(email: string, password: string) {
  const response = await fetch(`${TEST_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: TEST_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) {
    throw new Error(`Could not sign in synthetic therapist (${response.status}).`);
  }
  const body = await response.json() as {
    access_token?: unknown;
    expires_at?: unknown;
    expires_in?: unknown;
  };
  if (typeof body.access_token !== "string") {
    throw new Error("Synthetic therapist sign-in returned no access token.");
  }
  const expiresAtSeconds = Number(body.expires_at);
  const expiresInSeconds = Number(body.expires_in);
  const expiresAtMs = Number.isFinite(expiresAtSeconds) && expiresAtSeconds > 0
    ? expiresAtSeconds * 1000
    : Date.now() + (
      Number.isFinite(expiresInSeconds) && expiresInSeconds > 0
        ? expiresInSeconds
        : 300
    ) * 1000;
  return { token: body.access_token, expiresAtMs };
}

async function refreshTestUserTokenIfNeeded(user: TestUser) {
  // The full integration file can run longer than a short-lived test JWT.
  // Refresh before protected reads rather than turning an expired token into
  // an authorization failure that looks like an application regression.
  if (user.token && user.tokenExpiresAtMs > Date.now() + 60_000) return;
  const session = await signIn(user.email, user.password);
  user.token = session.token;
  user.tokenExpiresAtMs = session.expiresAtMs;
}

const createdUsers: TestUser[] = [];
let server: Server | undefined;
let apiBase = "";
let organization: TestOrganization | undefined;
let manager: TestUser | undefined;
let privateTherapist: TestUser | undefined;
let speechTherapist: TestUser | undefined;
let physicalTherapist: TestUser | undefined;
let occupationalTherapist: TestUser | undefined;
let privateChild: TestChild | undefined;
let organizationIepChild: TestChild | undefined;
let ecologicalChild: TestChild | undefined;
let tachiChild: TestChild | undefined;
let privateReportId: string | undefined;
let organizationIepId: string | undefined;
let ecologicalPlanId: string | undefined;
let tachiDocumentId: string | undefined;

async function createTestUser(
  label: string,
  profession: string,
  organizationRole?: "manager" | "therapist",
  organizationId?: string,
): Promise<TestUser> {
  const email = `${RUN_TAG}_${label}@example.test`;
  const password = `P629_${randomUUID()}_${label}!`;
  const response = await fetch(`${TEST_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders(),
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `מטפל/ת בדיקה ${label} ${RUN_TAG}` },
    }),
  });
  if (!response.ok) {
    throw new Error(`Could not create synthetic therapist ${label} (${response.status}).`);
  }
  const created = await response.json();
  if (typeof created.id !== "string") {
    throw new Error(`Synthetic therapist ${label} did not receive an account ID.`);
  }
  const user: TestUser = {
    id: created.id,
    email,
    password,
    token: "",
    tokenExpiresAtMs: 0,
    label,
  };
  // Track the ID immediately so teardown can remove an account even if a later
  // profile, membership, or sign-in step fails.
  createdUsers.push(user);

  const profile = {
    full_name: `מטפל/ת בדיקה ${label} ${RUN_TAG}`,
    profession,
    subscription_status: "active",
    payment_exempt: true,
    ...(organizationId && organizationRole
      ? { organization_id: organizationId, organization_role: organizationRole }
      : {}),
  };
  await serviceRequest(
    `profiles?id=eq.${encodeURIComponent(user.id)}`,
    {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(profile),
    },
    `Set synthetic therapist ${label} profile`,
  );
  if (organizationId && organizationRole) {
    await insertRow("organization_memberships", {
      user_id: user.id,
      organization_id: organizationId,
      organization_role: organizationRole,
      status: "approved",
      approved_at: new Date().toISOString(),
    });
  }
  const session = await signIn(email, password);
  user.token = session.token;
  user.tokenExpiresAtMs = session.expiresAtMs;
  return user;
}

async function seedOrganizationChild(input: {
  name: string;
  age: number;
  className: string;
  therapistId: string;
  teamMembers?: Array<{ therapistId: string; role: "מובילה" | "מטפלת נוספת" }>;
  managerId: string;
}): Promise<TestChild> {
  if (!organization) throw new Error("Synthetic organization was not initialized.");
  const child = await insertRow<{ id: string }>("school_clinic_children", {
    organization_id: organization.id,
    name: input.name,
    age: input.age,
    class_name: input.className,
    status: "פעיל",
    created_by: input.managerId,
  });
  for (const assignment of input.teamMembers ?? [{ therapistId: input.therapistId, role: "מובילה" }]) {
    await insertRow("school_clinic_child_assignments", {
      organization_id: organization.id,
      child_id: child.id,
      therapist_id: assignment.therapistId,
      role: assignment.role,
      status: "פעילה",
      start_date: `${SCHOOL_YEAR.slice(0, 4)}-09-01`,
      created_by: input.managerId,
    });
  }
  return { id: child.id, name: input.name, age: input.age, className: input.className };
}

function extractDocxText(bytes: Uint8Array): string {
  const directory = mkdtempSync(join(tmpdir(), "organization-dossier-e2e-"));
  try {
    const file = join(directory, "dossier.docx");
    writeFileSync(file, bytes);
    const xml = execFileSync("unzip", ["-p", file, "word/document.xml"], { encoding: "utf8" });
    return [...xml.matchAll(/<w:t(?:\s[^>]*)?>(.*?)<\/w:t>/g)]
      .map((match) => match[1])
      .join(" ");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

async function apiRequest(
  path: string,
  user: TestUser,
  init: RequestInit = {},
  organizationId?: string,
) {
  await refreshTestUserTokenIfNeeded(user);
  return fetch(`${apiBase}${path}`, {
    ...init,
    headers: { ...userHeaders(user, organizationId), ...(init.headers ?? {}) },
  });
}

async function authenticatedJson(
  path: string,
  user: TestUser,
  organizationId?: string,
  init: RequestInit = {},
) {
  const response = await apiRequest(path, user, init, organizationId);
  const body = await response.json().catch(() => null);
  return { response, body };
}

async function cleanupStorageForPrivateChild(childId: string) {
  const reports = await serviceRequest(
    `ai_reports?child_id=eq.${encodeURIComponent(childId)}&select=id,content`,
    {},
    "Read synthetic private plan storage references",
  );
  const files = await serviceRequest(
    `child_files?child_id=eq.${encodeURIComponent(childId)}&select=storage_path`,
    {},
    "Read synthetic private child file paths",
  );
  const paths = new Set<string>();
  for (const report of Array.isArray(reports) ? reports : []) {
    if (typeof report.content?.docx?.storage_path === "string") {
      paths.add(report.content.docx.storage_path);
    }
  }
  for (const file of Array.isArray(files) ? files : []) {
    if (typeof file.storage_path === "string" && file.storage_path.trim()) {
      paths.add(file.storage_path);
    }
  }
  for (const path of paths) {
    const encoded = path.split("/").map(encodeURIComponent).join("/");
    const response = await fetch(
      `${TEST_URL}/storage/v1/object/child-documents/${encoded}`,
      {
        method: "DELETE",
        headers: {
          apikey: TEST_SERVICE_KEY,
          Authorization: `Bearer ${TEST_SERVICE_KEY}`,
        },
      },
    );
    if (!response.ok && response.status !== 404) {
      throw new Error(`Could not remove a synthetic private plan file (${response.status}).`);
    }
  }
}

describe("plan-creation test target guard", () => {
  it("rejects missing isolated-project configuration before writes", () => {
    expect(() => assertIsolatedTestTarget("", "", "")).toThrow(
      /designated isolated Supabase project/,
    );
  });

  it("rejects the application project as a test target", () => {
    expect(() => assertIsolatedTestTarget(
      "https://same-ref.supabase.co",
      "https://same-ref.supabase.co",
      "same-ref",
    )).toThrow(/matches the application project/);
  });

  it("rejects a project URL that differs from the designated reference", () => {
    expect(() => assertIsolatedTestTarget(
      "https://wrong-ref.supabase.co",
      "https://application-ref.supabase.co",
      "designated-ref",
    )).toThrow(/does not match SUPABASE_TEST_PROJECT_REF/);
  });
});

describeWithIsolatedProject("synthetic StepUp plan creation integration", () => {
  beforeAll(async () => {
    // This guard runs before opening the test server or creating any database
    // rows; setup-supabase-target.ts also enforces the same isolation boundary.
    assertIsolatedTestTarget(TEST_URL, APPLICATION_URL, TEST_PROJECT_REF);
    try {
      await serviceRequest(
        "school_clinic_child_educational_settings?select=id&limit=0",
        {},
        "Verify isolated plan-test schema readiness",
      );
    } catch (error) {
      throw new Error(
        `The isolated plan-test schema is not ready; run pnpm run sync:test-schema first. ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    mocks.callOpenAIWithRetry.mockImplementation(async (systemPrompt: string) => {
      if (systemPrompt.includes("candidateIds only")) return { candidateIds: [] };
      return structuredClone(syntheticPrivateIep);
    });
    // Private DOCX backfill/storage behavior has its own regression suite and
    // is intentionally not exercised here; failing this best-effort step must
    // not create a document or an email-delivery row.
    mocks.ensureIepDocx.mockRejectedValue(
      new Error("Private DOCX generation is outside this plan-creation test."),
    );
    mocks.enqueueDocumentDelivery.mockResolvedValue({ status: "captured" });
    mocks.sendOrganizationIepSavedEmail.mockResolvedValue(false);

    const { default: app } = await import("../src/app");
    server = await new Promise<Server>((resolve) => {
      const instance = app.listen(0, () => resolve(instance));
    });
    const { port } = server.address() as AddressInfo;
    apiBase = `http://127.0.0.1:${port}/api`;

    const org = await insertRow<{ id: string }>("organizations", {
      name: `ארגון בדיקה ${RUN_TAG}`,
      type: "clinic",
      join_code: RUN_TAG.slice(0, 20).toUpperCase(),
    });
    organization = org;

    manager = await createTestUser("manager", "גננת", "manager", organization.id);
    privateTherapist = await createTestUser("private", "ריפוי בעיסוק");
    speechTherapist = await createTestUser(
      "speech",
      "קלינאות תקשורת",
      "therapist",
      organization.id,
    );
    physicalTherapist = await createTestUser(
      "physical",
      "פיזיותרפיה",
      "therapist",
      organization.id,
    );
    occupationalTherapist = await createTestUser(
      "occupational",
      "ריפוי בעיסוק",
      "therapist",
      organization.id,
    );

    const privateRow = await insertRow<{ id: string }>("children", {
      therapist_id: privateTherapist.id,
      name: `תמר בדיקה ${RUN_TAG}`,
      gender: "נקבה",
      age: 8,
      diagnosis: "נתון תמיכה סינתטי",
      background: "פרופיל בדיקה פיקטיבי בלבד.",
      sensory_status: "נדרשת תמיכה חזותית במשימות קצרות.",
      motor_gross_status: "ללא צורך בתמיכה נוספת בתרגיל הבדיקה.",
      motor_fine_status: "נדרש תרגול סינתטי של רצף תנועות.",
      social_status: "משתתפת במשחק מובנה עם תזכורת.",
      cognitive_status: "משלימה הוראות קצרות עם עזר חזותי.",
      adl_status: "ללא מידע קליני; נתון בדיקה בלבד.",
      yearly_goals: [{
        id: "synthetic-plan-goal",
        description: "ישלים/תשלים רצף של שלוש פעולות בעזרת תזכורת חזותית.",
      }],
    });
    privateChild = {
      id: privateRow.id,
      name: `תמר בדיקה ${RUN_TAG}`,
      age: 8,
      className: "כיתה ג׳ – בדיקה",
    };

    organizationIepChild = await seedOrganizationChild({
      name: `אורי בדיקה ${RUN_TAG}`,
      age: 12,
      className: "כיתה ו׳ – בדיקה",
      therapistId: speechTherapist.id,
      managerId: manager.id,
    });
    ecologicalChild = await seedOrganizationChild({
      name: `רוני בדיקה ${RUN_TAG}`,
      age: 5,
      className: "גן חובה – בדיקה",
      therapistId: manager.id,
      managerId: manager.id,
      teamMembers: [
        { therapistId: manager.id, role: "מובילה" },
        { therapistId: speechTherapist.id, role: "מטפלת נוספת" },
        { therapistId: occupationalTherapist.id, role: "מטפלת נוספת" },
      ],
    });
    tachiChild = await seedOrganizationChild({
      name: `יעל בדיקה ${RUN_TAG}`,
      age: 7,
      className: "כיתה א׳ – בדיקה",
      therapistId: speechTherapist.id,
      managerId: manager.id,
    });

    const settings = await serviceRequest("rpc/set_organization_educational_settings", {
      method: "POST",
      body: JSON.stringify({
        p_organization_id: organization.id,
        p_actor_id: manager.id,
        p_enabled_setting_types: ["special_ed_kindergarten", "mainstream_personal_eligibility"],
      }),
    }, "Enable the synthetic kindergarten and mainstream plan settings");
    if (!settings) throw new Error("Synthetic organization plan settings were not saved.");
    await serviceRequest("rpc/set_school_clinic_child_educational_setting", {
      method: "POST",
      body: JSON.stringify({
        p_organization_id: organization.id,
        p_child_id: ecologicalChild.id,
        p_school_year: SCHOOL_YEAR,
        p_setting_type: "special_ed_kindergarten",
        p_actor_id: manager.id,
      }),
    }, "Set the synthetic ecological-plan child setting");
    await serviceRequest("rpc/set_school_clinic_child_educational_setting", {
      method: "POST",
      body: JSON.stringify({
        p_organization_id: organization.id,
        p_child_id: tachiChild.id,
        p_school_year: SCHOOL_YEAR,
        p_setting_type: "mainstream_personal_eligibility",
        p_actor_id: manager.id,
      }),
    }, "Set the synthetic TACHI child setting");
    for (const plan of [
      {
        author: manager,
        discipline: "kindergarten_teacher",
        strength: "משתתף במשחק קבוצתי.",
        goal: "יצטרף לפעילות קבוצתית בגן.",
      },
      {
        author: speechTherapist,
        discipline: "speech_language_therapy",
        strength: "מבין הוראות קצרות.",
        goal: "יבקש עזרה במהלך פעילות.",
      },
      {
        author: occupationalTherapist,
        discipline: "occupational_therapy",
        strength: "מתמיד בפעילות יצירה.",
        goal: "ישלים רצף של שלבי יצירה.",
      },
    ]) {
      await insertRow("organization_plan_documents", {
        organization_id: organization.id,
        child_id: ecologicalChild.id,
        document_type: "individual_discipline_tala",
        discipline_key: plan.discipline,
        school_year: SCHOOL_YEAR,
        period: "beginning",
        author_id: plan.author.id,
        updated_by: manager.id,
        status: "submitted",
        content: {
          values: { domain_strengths: plan.strength },
          repeatSections: {
            discipline_goals: [{
              id: randomUUID(),
              values: {
                goal_domain_category: "השתתפות",
                long_term_goal: plan.goal,
                measurable_objectives: "בארבע מתוך חמש הזדמנויות.",
                intervention_strategies: "הכנה חזותית ותרגול.",
              },
            }],
          },
        },
      });
    }
  }, 120_000);

  afterAll(async () => {
    const cleanupErrors: string[] = [];
    const attempt = async (label: string, work: () => Promise<unknown>) => {
      try {
        await work();
      } catch (error) {
        cleanupErrors.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
      }
    };

    if (privateChild?.id) {
      await attempt("private plan storage", () => cleanupStorageForPrivateChild(privateChild!.id));
      await attempt("private child documents", () =>
        deleteRows("child_files", `child_id=eq.${encodeURIComponent(privateChild!.id)}`));
      await attempt("private AI usage rows", () =>
        deleteRows("ai_usage_events", `therapist_id=eq.${encodeURIComponent(privateTherapist!.id)}&child_id=eq.${encodeURIComponent(privateChild!.id)}`));
      await attempt("private generated reports", () =>
        deleteRows("ai_reports", `child_id=eq.${encodeURIComponent(privateChild!.id)}`));
      await attempt("private child", () =>
        deleteRows("children", `id=eq.${encodeURIComponent(privateChild!.id)}`));
    }

    if (organization?.id) {
      await attempt("synthetic organization children and documents", () =>
        deleteRows("school_clinic_children", `organization_id=eq.${encodeURIComponent(organization!.id)}`));
      await attempt("ecological audit rows", () =>
        deleteRows("organization_ecological_audit", `organization_id=eq.${encodeURIComponent(organization!.id)}`));
      await attempt("organization audit rows", () =>
        deleteRows("school_clinic_audit_log", `organization_id=eq.${encodeURIComponent(organization!.id)}`));
      const organizationUserIds = createdUsers
        .filter((user) => user.id !== privateTherapist?.id)
        .map((user) => encodeURIComponent(user.id));
      if (organizationUserIds.length) {
        await attempt("clear synthetic organization profile references", () =>
          serviceRequest(
            `profiles?id=in.(${organizationUserIds.join(",")})`,
            {
              method: "PATCH",
              headers: { Prefer: "return=minimal" },
              body: JSON.stringify({ organization_id: null, organization_role: null }),
            },
            "Clear synthetic organization profile references",
          ));
      }
      await attempt("synthetic organization and its child plans", () =>
        deleteRows("organizations", `id=eq.${encodeURIComponent(organization!.id)}`));
    }

    for (const user of [...createdUsers].reverse()) {
      await attempt(`synthetic therapist ${user.label}`, async () => {
        const response = await fetch(
          `${TEST_URL}/auth/v1/admin/users/${encodeURIComponent(user.id)}`,
          { method: "DELETE", headers: serviceHeaders() },
        );
        if (!response.ok && response.status !== 404) {
          throw new Error(`Account cleanup returned HTTP ${response.status}.`);
        }
      });
    }

    if (server) {
      await attempt("test API server", () =>
        new Promise<void>((resolve, reject) => {
          server!.close((error) => error ? reject(error) : resolve());
          server!.closeAllConnections();
        }));
    }
    if (cleanupErrors.length) {
      throw new Error(`Synthetic plan fixture cleanup failed: ${cleanupErrors.join("; ")}`);
    }
  });

  it("creates exactly one private, organization, and ecological plan", async () => {
    if (!privateTherapist || !manager || !speechTherapist || !physicalTherapist || !occupationalTherapist
      || !privateChild || !organizationIepChild || !ecologicalChild || !organization) {
      throw new Error("Synthetic therapist and child fixtures were not initialized.");
    }
    const privateResult = await authenticatedJson(
      "/generate-smart-content",
      privateTherapist,
      undefined,
      {
        method: "POST",
        body: JSON.stringify({
          type: "iep",
          childId: privateChild.id,
          profession: "ריפוי בעיסוק",
          period: "beginning",
          approvedGoals: [syntheticPrivateIep.goals[0].description],
          initialObservation: "תצפית משחקית סינתטית עם תמיכה חזותית.",
        }),
      },
    );
    expect(privateResult.response.status).toBe(200);
    expect(privateResult.body?.success).toBe(true);
    expect(privateResult.body?.reportId).toMatch(/^[0-9a-f-]{36}$/i);
    privateReportId = privateResult.body.reportId;

    const organizationContent = {
      summary: "תוכנית ארגונית סינתטית לשמירה.",
      strengths_and_successes: "מגיב/ה להדגמה קצרה.",
      present_level: "בתיאור בדיקה נדרשת תמיכה בהבנת הוראות.",
      goals: [{
        description: "יבקש/תבקש הבהרה פעם אחת במהלך משימה מובנית.",
        category: "תקשורת",
        indicators: "פעם אחת במפגש",
        strategies: "הצגת שתי אפשרויות סינתטיות",
        timeline: "עד אמצע השנה",
      }],
      recommendations: "הוראות קצרות ותרגול סינתטי.",
      parent_recommendations: "משחק תורות בדוי בבית.",
    };
    const organizationResult = await authenticatedJson(
      `/school-clinic/children/${organizationIepChild.id}/ieps`,
      speechTherapist,
      organization.id,
      {
        method: "POST",
        body: JSON.stringify({
          schoolYear: SCHOOL_YEAR,
          period: "beginning",
          content: organizationContent,
        }),
      },
    );
    expect(organizationResult.response.status).toBe(201);
    expect(organizationResult.body?.iep?.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(organizationResult.body?.emailSent).toBe(false);
    organizationIepId = organizationResult.body.iep.id;

    const ecoRoute =
      `/school-clinic/children/${ecologicalChild.id}/ecological?schoolYear=${encodeURIComponent(SCHOOL_YEAR)}&period=beginning`;
    for (const [teamMember, observation] of [
      [manager, "תצפית גננת סינתטית על השתתפות במשחק."],
      [speechTherapist, "תצפית קלינאית סינתטית על בקשת עזרה."],
      [occupationalTherapist, "תצפית מרפאה בעיסוק סינתטית על פעילות יצירה."],
    ] as const) {
      const therapistWorkspace = await authenticatedJson(ecoRoute, teamMember, organization.id);
      expect(therapistWorkspace.response.status).toBe(200);
      expect(therapistWorkspace.body?.canContribute).toBe(true);
      expect(therapistWorkspace.body?.domains?.length).toBeGreaterThan(0);
      const domainId = therapistWorkspace.body.domains[0].id as string;
      const contribution = await authenticatedJson(
        ecoRoute,
        teamMember,
        organization.id,
        {
          method: "POST",
          body: JSON.stringify({
            action: "contribution",
            expectedVersion: 0,
            content: {
              answers: {},
              notes: {},
              environmentAnswers: {},
              environmentNotes: {},
              domainEvidence: { [domainId]: observation },
            },
          }),
        },
      );
      expect(contribution.response.status).toBe(200);
    }

    const managerWorkspace = await authenticatedJson(
      ecoRoute,
      manager,
      organization.id,
    );
    const sourceIds = (managerWorkspace.body?.contributions ?? []).map((source: any) => source.id);
    expect(managerWorkspace.response.status).toBe(200);
    expect(sourceIds).toHaveLength(3);
    for (const sourceId of sourceIds) expect(sourceId).toMatch(/^[0-9a-f-]{36}$/i);

    const draft = await authenticatedJson(
      ecoRoute,
      manager,
      organization.id,
      {
        method: "POST",
        body: JSON.stringify({ action: "draft", sourceIds }),
      },
    );
    expect(draft.response.status).toBe(200);
    expect(draft.body?.content?.sources).toHaveLength(3);
    const savedPlan = await authenticatedJson(
      ecoRoute,
      manager,
      organization.id,
      {
        method: "POST",
        body: JSON.stringify({
          action: "plan",
          expectedVersion: draft.body.expectedVersion,
          configVersion: draft.body.content.configVersion,
          sourceIds,
          context: {
            institution: "גן בדיקה",
            meetingDate: `${SCHOOL_YEAR.slice(0, 4)}-11-13`,
            meetingDetails: "",
            documentsUsed: "",
            childWishes: "",
            parentRequests: "",
            team: "צוות בדיקה סינתטי",
            signOff: "",
            formativeEvaluation: "",
            continuationRecommendations: "",
            disagreements: "",
          },
          goals: draft.body.content.goals,
          status: "final",
        }),
      },
    );
    expect(savedPlan.response.status).toBe(200);
    expect(savedPlan.body?.ok).toBe(true);

    if (!tachiChild) throw new Error("Synthetic TACHI child was not initialized.");
    const tachiSaved = await authenticatedJson(
      `/school-clinic/children/${tachiChild.id}/plan-documents`,
      manager,
      organization.id,
      {
        method: "POST",
        body: JSON.stringify({
          documentType: "tachi_inclusion_plan",
          schoolYear: SCHOOL_YEAR,
          period: "beginning",
          expectedVersion: 0,
          status: "submitted",
          content: {
            values: {
              committee_reference_type: "ועדת זכאות ואפיון",
              student_strengths_and_interests: "חוזקה סינתטית: משתתפת במשחק תורות.",
              evaluation_stage: "גיבוש תחילת שנה",
            },
            repeatSections: {
              functional_profile: [
                "לימודי",
                "שפתי / תקשורתי",
                "רגשי / התנהגותי",
                "חברתי",
                "מוטורי / חושי",
                "כישורי חיים והתארגנות",
              ].map((functional_domain) => ({
                id: randomUUID(),
                values: { functional_domain, strengths: "", support_focus: "" },
              })),
              tachi_goals: [{
                id: randomUUID(),
                values: {
                  goal_area: "חברתי והשתתפות בקבוצת השווים",
                  annual_goal: "תצטרף למשחק קצר עם בת כיתה.",
                  class_curriculum_link: "השתתפות בפעילות חברתית כיתתית.",
                  goal_baseline: "נדרשת הזמנה של מבוגר כדי להצטרף.",
                  goal_success_criteria: "תצטרף ל־4 מתוך 5 הזדמנויות.",
                  goal_timeframe: "עד הערכת הביניים",
                  goal_responsible_role: "מנהל/ת מסגרת",
                  goal_responsible_person_id: manager.id,
                  measurable_benchmarks: "תשתתף בשלושה תורות בשתי הזדמנויות.",
                  homeroom_teacher_actions: "הגננת תציע בחירה חזותית.",
                  support_staff_actions: "הצוות יתאם תרגול במשחק.",
                },
                linkedGoalIds: [],
                objectives: [
                  {
                    id: randomUUID(),
                    values: {
                      objective: "תבחר משחק עם עמית/ה.",
                      success_criteria: "ב־3 מתוך 5 הזדמנויות.",
                      timeframe: "עד דצמבר.",
                      accommodation_types: ["התאמה"],
                      accommodations: "בחירה חזותית בין שני משחקים.",
                      responsible_role: "מחנכת / גננת",
                      responsible_person_id: manager.id,
                    },
                  },
                  {
                    id: randomUUID(),
                    values: {
                      objective: "תצטרף למשחק לאחר הזמנה אחת.",
                      success_criteria: "ב־4 מתוך 5 הזדמנויות.",
                      timeframe: "עד ינואר.",
                      accommodation_types: ["התאמה"],
                      accommodations: "הטרמה קצרה לפני המשחק.",
                      responsible_role: "מחנכת / גננת",
                      responsible_person_id: manager.id,
                    },
                  },
                  {
                    id: randomUUID(),
                    values: {
                      objective: "תשמור על שלושה תורות במשחק.",
                      success_criteria: "ב־4 מתוך 5 הזדמנויות.",
                      timeframe: "עד מרץ.",
                      accommodation_types: ["התאמה"],
                      accommodations: "כרטיס חזותי לתור ולסיום.",
                      responsible_role: "מחנכת / גננת",
                      responsible_person_id: manager.id,
                    },
                  },
                ],
              }],
            },
          },
        }),
      },
    );
    expect(tachiSaved.response.status).toBe(200);
    expect(tachiSaved.body?.document?.documentType).toBe("tachi_inclusion_plan");
    tachiDocumentId = tachiSaved.body.document.id;

    const [privateReports, organizationIeps, ecologicalPlans] = await Promise.all([
      serviceRequest(
        `ai_reports?child_id=eq.${encodeURIComponent(privateChild.id)}&therapist_id=eq.${encodeURIComponent(privateTherapist.id)}&type=eq.iep&select=id,content`,
      ),
      serviceRequest(
        `school_clinic_ieps?organization_id=eq.${encodeURIComponent(organization.id)}&child_id=eq.${encodeURIComponent(organizationIepChild.id)}&select=id,content`,
      ),
      serviceRequest(
        `organization_ecological_plans?organization_id=eq.${encodeURIComponent(organization.id)}&child_id=eq.${encodeURIComponent(ecologicalChild.id)}&select=id,status,content`,
      ),
    ]);
    expect(privateReports).toHaveLength(1);
    expect(organizationIeps).toHaveLength(1);
    expect(ecologicalPlans).toHaveLength(1);
    expect(organizationIeps[0].content.summary).toBe(organizationContent.summary);
    expect(ecologicalPlans[0].status).toBe("final");
    privateReportId = privateReports[0].id;
    ecologicalPlanId = ecologicalPlans[0].id;

    await refreshTestUserTokenIfNeeded(privateTherapist);
    const privateRead = await fetch(
      serviceUrl(`ai_reports?id=eq.${encodeURIComponent(privateReportId)}&select=id,child_id,type,content`),
      { headers: userHeaders(privateTherapist) },
    );
    const privateRows = await parseResponse(privateRead, "Read private synthetic IEP");
    expect(privateRows).toHaveLength(1);
    expect(privateRows[0].content.summary).toBe(syntheticPrivateIep.summary);

    const organizationDownload = await apiRequest(
      `/school-clinic/children/${organizationIepChild.id}/ieps/${organizationIepId}/docx`,
      speechTherapist,
      { method: "GET" },
      organization.id,
    );
    expect(organizationDownload.status).toBe(200);
    expect(organizationDownload.headers.get("content-type") ?? "").toContain(DOCX_MIME);
    const organizationBytes = new Uint8Array(await organizationDownload.arrayBuffer());
    expect(organizationBytes.length).toBeGreaterThan(1_000);
    expect(organizationBytes[0]).toBe(0x50);
    expect(organizationBytes[1]).toBe(0x4b);

    const ecologicalDownload = await apiRequest(
      `/school-clinic/children/${ecologicalChild.id}/ecological/${ecologicalPlanId}/docx?schoolYear=${encodeURIComponent(SCHOOL_YEAR)}&period=beginning`,
      manager,
      { method: "GET" },
      organization.id,
    );
    expect(ecologicalDownload.status).toBe(200);
    expect(ecologicalDownload.headers.get("content-type") ?? "").toContain(DOCX_MIME);
    const ecologicalBytes = new Uint8Array(await ecologicalDownload.arrayBuffer());
    expect(ecologicalBytes.length).toBeGreaterThan(1_000);
    expect(ecologicalBytes[0]).toBe(0x50);
    expect(ecologicalBytes[1]).toBe(0x4b);

    const organizationDossier = await apiRequest(
      `/school-clinic/children/${ecologicalChild.id}/dossier.docx`,
      manager,
      { method: "GET" },
      organization.id,
    );
    expect(organizationDossier.status).toBe(200);
    expect(organizationDossier.headers.get("content-type") ?? "").toContain(DOCX_MIME);
    const dossierBytes = new Uint8Array(await organizationDossier.arrayBuffer());
    expect(dossierBytes.length).toBeGreaterThan(1_000);
    expect(dossierBytes[0]).toBe(0x50);
    expect(dossierBytes[1]).toBe(0x4b);
    const dossierText = extractDocxText(dossierBytes);
    for (const expectedText of [
      ecologicalChild.name,
      "תל״א כללית",
      "תל״א אישית · גננת",
      "תל״א אישית · קלינאות תקשורת",
      "תל״א אישית · ריפוי בעיסוק",
      "יצטרף לפעילות קבוצתית בגן.",
      "יבקש עזרה במהלך פעילות.",
      "ישלים רצף של שלבי יצירה.",
    ]) expect(dossierText).toContain(expectedText);
    for (const internalLabel of ["kindergarten_teacher", "speech_language_therapy", "occupational_therapy"]) {
      expect(dossierText).not.toContain(internalLabel);
    }
    expect(dossierText).not.toContain("פיזיותרפיה");

    const therapistDossier = await apiRequest(
      `/school-clinic/children/${ecologicalChild.id}/dossier.docx`,
      physicalTherapist,
      { method: "GET" },
      organization.id,
    );
    expect(therapistDossier.status).toBe(403);

    const tachiDownload = await apiRequest(
      `/school-clinic/children/${tachiChild.id}/plan-documents/${tachiDocumentId}/docx`,
      manager,
      { method: "GET" },
      organization.id,
    );
    expect(tachiDownload.status).toBe(200);
    expect(tachiDownload.headers.get("content-type") ?? "").toContain(DOCX_MIME);
    expect(tachiDownload.headers.get("content-disposition") ?? "").toContain(".docx");
    const tachiBytes = new Uint8Array(await tachiDownload.arrayBuffer());
    expect(tachiBytes.length).toBeGreaterThan(1_000);
    expect(tachiBytes[0]).toBe(0x50);
    expect(tachiBytes[1]).toBe(0x4b);

    expect(mocks.callOpenAIWithRetry).toHaveBeenCalledTimes(2);
    expect(mocks.ensureIepDocx).toHaveBeenCalledTimes(1);
    expect(mocks.enqueueDocumentDelivery).not.toHaveBeenCalled();
    expect(mocks.sendOrganizationIepSavedEmail).toHaveBeenCalledTimes(1);
    const capturedOrganizationEmail = mocks.sendOrganizationIepSavedEmail.mock.calls[0][0];
    expect(capturedOrganizationEmail).toEqual({
      iepId: organizationIepId,
      updatedAt: expect.any(String),
      recipientEmail: speechTherapist.email,
      recipientUserId: speechTherapist.id,
    });
    expect(capturedOrganizationEmail.recipientEmail).toMatch(/\.test$/);
    expect(capturedOrganizationEmail.recipientEmail).not.toBe("senenatamnii@gmail.com");
    expect(JSON.stringify(capturedOrganizationEmail)).not.toContain(
      organizationContent.goals[0].description,
    );
  }, 180_000);

  it("limits every plan read to its authorized synthetic therapist accounts", async () => {
    if (!manager || !privateTherapist || !speechTherapist || !physicalTherapist
      || !occupationalTherapist || !organization || !privateChild
      || !organizationIepChild || !ecologicalChild || !tachiChild || !privateReportId
      || !organizationIepId || !ecologicalPlanId || !tachiDocumentId) {
      throw new Error("Plan-creation test documents were not saved by the preceding test.");
    }
    const therapistAccounts = [
      privateTherapist,
      speechTherapist,
      physicalTherapist,
      occupationalTherapist,
    ];

    for (const user of [manager, ...therapistAccounts]) {
      await refreshTestUserTokenIfNeeded(user);
      const response = await fetch(
        serviceUrl(`ai_reports?id=eq.${encodeURIComponent(privateReportId)}&select=id,child_id,type,content`),
        { headers: userHeaders(user) },
      );
      const visibleReports = await parseResponse(response, `Read private plan as ${user.label}`);
      expect(visibleReports).toHaveLength(user.id === privateTherapist.id ? 1 : 0);
    }

    for (const user of [manager, ...therapistAccounts]) {
      const response = await apiRequest(
        `/school-clinic/children/${organizationIepChild.id}/ieps/${organizationIepId}/docx`,
        user,
        { method: "GET" },
        organization.id,
      );
      const shouldHaveAccess = user.id === manager.id || user.id === speechTherapist.id;
      expect(response.status, `organization plan access for ${user.label}`)
        .toBe(shouldHaveAccess ? 200 : user.id === privateTherapist.id ? 403 : 404);
      if (shouldHaveAccess) {
        expect(response.headers.get("content-type") ?? "").toContain(DOCX_MIME);
        expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(1_000);
      }
    }

    for (const user of [manager, ...therapistAccounts]) {
      if (user.id === manager.id) user.tokenExpiresAtMs = 0;
      const response = await apiRequest(
        `/school-clinic/children/${tachiChild.id}/plan-documents/${tachiDocumentId}/docx`,
        user,
        { method: "GET" },
        organization.id,
      );
      if (user.id === manager.id) {
        expect(user.tokenExpiresAtMs).toBeGreaterThan(Date.now() + 60_000);
      }
      const shouldHaveAccess = user.id === manager.id || user.id === speechTherapist.id;
      expect(response.status, `TACHI document access for ${user.label}`)
        .toBe(shouldHaveAccess ? 200 : user.id === privateTherapist.id ? 403 : 404);
      if (shouldHaveAccess) {
        expect(response.headers.get("content-type") ?? "").toContain(DOCX_MIME);
        expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(1_000);
      }
    }

    const ecologicalReadPath =
      `/school-clinic/children/${ecologicalChild.id}/ecological/${ecologicalPlanId}/docx?schoolYear=${encodeURIComponent(SCHOOL_YEAR)}&period=beginning`;
    for (const user of [manager, ...therapistAccounts]) {
      const response = await apiRequest(
        ecologicalReadPath,
        user,
        { method: "GET" },
        organization.id,
      );
      const shouldHaveAccess = user.id === manager.id
        || user.id === speechTherapist.id
        || user.id === occupationalTherapist.id;
      expect(response.status, `ecological plan access for ${user.label}`)
        .toBe(shouldHaveAccess ? 200 : user.id === privateTherapist.id ? 403 : 403);
      if (shouldHaveAccess) {
        expect(response.headers.get("content-type") ?? "").toContain(DOCX_MIME);
        expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(1_000);
      }
    }
  });
});
