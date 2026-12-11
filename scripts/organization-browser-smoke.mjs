import { createServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import {
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { execFileSync, spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import process from "node:process";
import { assertIsolatedTestProject } from "./sync-test-supabase-schema.mjs";

const root = process.cwd();
const SUPABASE_URL = process.env.SUPABASE_TEST_URL ?? "";
const ANON_KEY = process.env.SUPABASE_TEST_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const APPLICATION_SUPABASE_URL =
  process.env.SUPABASE_PRODUCTION_URL ?? process.env.VITE_SUPABASE_URL ?? "";
const TEST_PROJECT_REF = process.env.SUPABASE_TEST_PROJECT_REF ?? "";
const hasEnv = Boolean(
  SUPABASE_URL &&
    ANON_KEY &&
    SERVICE_KEY &&
    APPLICATION_SUPABASE_URL &&
    TEST_PROJECT_REF,
);
const RUN_TAG = `organization_browser_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
const JOURNAL_DIRECTORY = join(tmpdir(), "stepup-organization-browser-smoke");
const JOURNAL_PREFIX = "organization-browser-smoke-";
const JOURNAL_PATH = join(JOURNAL_DIRECTORY, `${JOURNAL_PREFIX}${RUN_TAG}.json`);
const timeoutMs = 45_000;
let chromiumSequence = 0;
let activeFixture;
const activeBrowserStops = new Set();
const BROWSER_SMOKE_SCOPE = process.env.ORGANIZATION_BROWSER_SMOKE_SCOPE ?? "";
const DASHBOARD_ONLY = BROWSER_SMOKE_SCOPE === "dashboard";
const PRIVATE_DASHBOARD_VIEWPORT_ONLY =
  BROWSER_SMOKE_SCOPE === "private-dashboard-viewport";
const SESSION_PROGRESS_CHART_SUMMARIES_ONLY =
  BROWSER_SMOKE_SCOPE === "session-progress-chart-summaries";
const PRIVATE_PROFILE_RESUME_ONLY = BROWSER_SMOKE_SCOPE === "profile-resume-private";
const ORGANIZATION_PROFILE_RESUME_ONLY = BROWSER_SMOKE_SCOPE === "profile-resume-organization";
const ECOLOGICAL_AGE_THREE_ONLY = BROWSER_SMOKE_SCOPE === "ecological-age-three";
const DASHBOARD_SESSION_PROFESSIONS = [
  ["occupational_therapist", "ריפוי בעיסוק"],
  ["speech_language_pathologist", "קלינאות תקשורת"],
  ["physical_therapist", "פיזיותרפיה"],
  ["emotional_therapist", "טיפול רגשי"],
  ["behavior_analyst", "ניתוח התנהגות"],
  ["class_teacher", "חינוך מיוחד"],
];

const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

export function requiredEnv() {
  if (!hasEnv) {
    throw new Error(
      "Organization browser smoke requires SUPABASE_TEST_URL, SUPABASE_TEST_ANON_KEY, SUPABASE_TEST_SERVICE_ROLE_KEY, SUPABASE_TEST_PROJECT_REF, and the StepUp application URL",
    );
  }
  assertIsolatedTestProject(
    SUPABASE_URL,
    APPLICATION_SUPABASE_URL,
    TEST_PROJECT_REF,
  );
}

function cleanupIds(fixture) {
  fixture.cleanupIds ??= { organizations: [], children: [], privateChildren: [], users: [] };
  return fixture.cleanupIds;
}

async function writeFixtureJournal(fixture, journalPath = JOURNAL_PATH) {
  await mkdir(JOURNAL_DIRECTORY, { recursive: true });
  const journal = {
    runTag: fixture.runTag ?? RUN_TAG,
    pid: process.pid,
    createdAt: fixture.createdAt ?? new Date().toISOString(),
    cleanupIds: cleanupIds(fixture),
    organizationIds: [fixture.organization?.id, fixture.otherOrganization?.id].filter(Boolean),
    childIds: [fixture.child?.id, fixture.otherChild?.id, fixture.crossOrganizationChild?.id].filter(Boolean),
    privateChildIds: [fixture.privateChild?.id, ...(fixture.cleanupIds.privateChildren ?? [])].filter(Boolean),
    privateSessionMarkers: fixture.privateSessionMarkers ?? [],
    userIds: [
      fixture.user?.id,
      fixture.managerUser?.id,
      fixture.adminUser?.id,
      fixture.otherUser?.id,
      fixture.unassignedUser?.id,
      fixture.otherOrganizationTherapist?.id,
    ].filter(Boolean),
  };
  const temporaryPath = `${journalPath}.${process.pid}.tmp`;
  await writeFile(temporaryPath, JSON.stringify(journal), { mode: 0o600 });
  await rename(temporaryPath, journalPath);
}

async function recordFixtureId(kind, id) {
  if (!activeFixture || !id) return;
  const ids = cleanupIds(activeFixture)[kind];
  if (ids && !ids.includes(id)) {
    ids.push(id);
    await writeFixtureJournal(activeFixture);
  }
}

export function createPort() {
  return new Promise((resolve, reject) => {
    const server = createNetServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close((error) => {
        if (error) reject(error);
        else resolve(address.port);
      });
    });
  });
}

export async function waitForHttp(url, child, label, timeout = timeoutMs, shouldAbort = () => false) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeout) {
    if (shouldAbort()) throw new Error(`Interrupted while waiting for ${label}`);
    if (child?.exitCode !== null && child?.exitCode !== undefined) {
      throw new Error(`${label} exited before becoming ready:\n${child.logs()}`);
    }
    try {
      const response = await fetch(url);
      if (response.ok) return response;
    } catch {
      // The service is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`Timed out waiting for ${label} at ${url}\n${child?.logs() ?? ""}`);
}

export function startService(label, command, args, env) {
  const child = spawn(command, args, {
    cwd: root,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  const output = [];
  const collect = (chunk) => {
    output.push(String(chunk));
    if (output.length > 80) output.shift();
  };
  child.stdout.on("data", collect);
  child.stderr.on("data", collect);
  child.logs = () => `[${label}]\n${output.join("").slice(-8_000)}`;
  return child;
}

export function stopService(child) {
  if (!child || child.exitCode !== null) return Promise.resolve();
  const stopProcessGroup = (signal) => {
    try {
      process.kill(-child.pid, signal);
    } catch {
      child.kill(signal);
    }
  };
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      stopProcessGroup("SIGKILL");
      resolve();
    }, 5_000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    stopProcessGroup("SIGTERM");
  });
}

export function startProxy(vitePort, apiPort, iepAiMock) {
  const server = createServer(async (request, response) => {
    const requestUrl = new URL(request.url ?? "/", "http://localhost");
    let bufferedRequest;
    if (
      ECOLOGICAL_AGE_THREE_ONLY
      && request.method === "POST"
      && requestUrl.pathname.endsWith("/ecological")
    ) {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      bufferedRequest = Buffer.concat(chunks);
      const body = JSON.parse(bufferedRequest.toString("utf8") || "{}");
      if (body.action === "draft") {
        const mocked = iepAiMock.ecologicalDraft?.(body);
        response.writeHead(mocked ? 200 : 400, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        });
        response.end(JSON.stringify(mocked ?? { error: "Unexpected age-three ecological draft request" }));
        return;
      }
    }
    if (request.method === "POST" && requestUrl.pathname === "/api/generate-smart-content") {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      bufferedRequest = Buffer.concat(chunks);
      const payload = JSON.parse(bufferedRequest.toString("utf8"));
      if (payload.type === "session_note_improvement") {
        // Exercise the two-step compose/review/save UI without provider calls.
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ success: true, data: { note: payload.sessionDraft.notes } }));
        return;
      }
    }
    const isIepAiRoute = requestUrl.pathname.includes("/ieps/recommend-goals")
      || requestUrl.pathname.includes("/ieps/draft")
      || requestUrl.pathname.includes("/iep-draft-jobs/")
      || requestUrl.pathname.endsWith("/iep-ai-drafts");
    const isAiJobRoute = requestUrl.pathname === "/api/ai-jobs/start"
      || requestUrl.pathname === "/api/ai-jobs/recent"
      || /^\/api\/ai-jobs\/[^/]+\/(?:retry|mark-read)$/.test(requestUrl.pathname)
      || requestUrl.pathname === "/api/ai-jobs/mark-all-read";
    if (isAiJobRoute || (iepAiMock.enabled && isIepAiRoute)) {
      let body;
      if (request.method !== "GET" && request.method !== "HEAD") {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        const rawBody = Buffer.concat(chunks).toString("utf8");
        try {
          body = rawBody ? JSON.parse(rawBody) : {};
        } catch {
          response.writeHead(400, { "Content-Type": "application/json" });
          response.end(JSON.stringify({ error: "Invalid smoke request body" }));
          return;
        }
      }
      const mocked = iepAiMock.respond({
        method: request.method ?? "GET",
        pathname: requestUrl.pathname,
        body: body ?? {},
        organizationId: request.headers["x-organization-id"],
      });
      if (mocked) {
        response.writeHead(mocked.status ?? 200, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        });
        response.end(JSON.stringify(mocked.body));
        return;
      }
    }
    const targetPort = request.url?.startsWith("/api") ? apiPort : vitePort;
    try {
      const upstreamResponse = await fetch(`http://127.0.0.1:${targetPort}${request.url ?? "/"}`, {
        method: request.method,
        headers: request.headers,
        body: request.method === "GET" || request.method === "HEAD"
          ? undefined
          : bufferedRequest ?? request,
        duplex: "half",
      });
      response.writeHead(upstreamResponse.status, Object.fromEntries(upstreamResponse.headers));
      if (upstreamResponse.body) {
        for await (const chunk of upstreamResponse.body) response.write(chunk);
      }
      response.end();
    } catch (error) {
      response.statusCode = 502;
      response.end(`Smoke proxy error: ${error instanceof Error ? error.message : String(error)}`);
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({
        server,
        port: address.port,
        close: () => new Promise((done) => {
          server.closeAllConnections();
          server.close(() => done());
        }),
      });
    });
  });
}

async function createConfirmedUser(label = "therapist") {
  const email = `${RUN_TAG}_${label}@stepupapp.co`;
  const password = `Pw_${RUN_TAG.slice(-24)}_${label.slice(0, 16)}!`;
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders,
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `בדיקת גישה ארגונית ${RUN_TAG}` },
    }),
  });
  if (!response.ok) {
    throw new Error(`Failed to create disposable therapist: ${response.status} ${await response.text()}`);
  }
  const user = await response.json();
  if (!user.id) throw new Error("Disposable therapist was created without an id");
  await recordFixtureId("users", user.id);
  return { id: user.id, email, password };
}

async function insertRow(table, row) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
    method: "POST",
    headers: { ...serviceHeaders, Prefer: "return=representation" },
    body: JSON.stringify(row),
  });
  if (!response.ok) {
    throw new Error(`Failed to seed ${table}: ${response.status} ${await response.text()}`);
  }
  const rows = await response.json();
  if (!Array.isArray(rows) || !rows[0]) throw new Error(`Seeded ${table} without a returned row`);
  if (table === "organizations") await recordFixtureId("organizations", rows[0].id);
  if (table === "school_clinic_children") await recordFixtureId("children", rows[0].id);
  return rows[0];
}

async function patchProfile(userId, values) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}`, {
    method: "PATCH",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
    body: JSON.stringify(values),
  });
  if (!response.ok) {
    throw new Error(`Failed to configure disposable profile: ${response.status} ${await response.text()}`);
  }
}

async function patchRows(table, filter, values) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${filter}`, {
    method: "PATCH",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
    body: JSON.stringify(values),
  });
  if (!response.ok) {
    throw new Error(`Failed to update ${table}: ${response.status} ${await response.text()}`);
  }
}

async function deleteRows(table, filter) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${filter}`, {
    method: "DELETE",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
  });
  if (!response.ok) {
    throw new Error(`Failed to clean ${table}: ${response.status} ${await response.text()}`);
  }
}

async function selectRows(table, query) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`, {
    headers: serviceHeaders,
  });
  if (!response.ok) {
    throw new Error(`Failed to query ${table}: ${response.status} ${await response.text()}`);
  }
  return response.json();
}

async function deleteAuthUser(userId) {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
    method: "DELETE",
    headers: serviceHeaders,
  });
  if (!response.ok && response.status !== 404) {
    throw new Error(`Failed to clean disposable therapist: ${response.status} ${await response.text()}`);
  }
}

export async function seedFixture(fixture) {
  let user;
  let managerUser;
  let adminUser;
  let otherUser;
  let unassignedUser;
  let otherOrganizationTherapist;
  let organization;
  let otherOrganization;
  let child;
  let otherChild;
  let crossOrganizationChild;
  try {
    user = await createConfirmedUser();
    organization = await insertRow("organizations", {
      name: `ארגון בדיקת דפדפן ${RUN_TAG}`,
      type: ECOLOGICAL_AGE_THREE_ONLY ? "school" : "clinic",
      join_code: `BROWSER${RUN_TAG.slice(-8).toUpperCase()}`,
    });
    otherOrganization = await insertRow("organizations", {
      name: `ארגון אחר בדיקת דפדפן ${RUN_TAG}`,
      type: "school",
      join_code: `OTHER${RUN_TAG.slice(-8).toUpperCase()}`,
    });
    await patchProfile(user.id, {
      full_name: `מטפלת בדיקת דפדפן ${RUN_TAG}`,
      profession: "ריפוי בעיסוק",
      id_number: `9${RUN_TAG.slice(-8)}`,
      birth_date: "1990-01-01",
      license_number: `LIC-${RUN_TAG.slice(-8)}`,
      institution: "קליניקה לבדיקת דפדפן",
      organization_id: organization.id,
      organization_role: "therapist",
      is_admin: false,
      subscription_status: "active",
      payment_exempt: false,
    });
    await insertRow("organization_memberships", {
      user_id: user.id,
      organization_id: organization.id,
      organization_role: "therapist",
      status: "approved",
    });
    managerUser = await createConfirmedUser("manager");
    await patchProfile(managerUser.id, {
      full_name: `מנהלת בדיקת דפדפן ${RUN_TAG}`,
      profession: "ריפוי בעיסוק",
      organization_id: organization.id,
      organization_role: "manager",
      is_admin: false,
      subscription_status: "active",
      payment_exempt: false,
    });
    await insertRow("organization_memberships", {
      user_id: managerUser.id,
      organization_id: organization.id,
      organization_role: "manager",
      status: "approved",
    });
    adminUser = await createConfirmedUser("admin");
    // The live database intentionally blocks non-admin profile updates that
    // grant is_admin. Reinsert this disposable profile through the service
    // role so the smoke can exercise the real administrator branch without
    // changing any existing account.
    await deleteRows("profiles", `id=eq.${adminUser.id}`);
    await insertRow("profiles", {
      id: adminUser.id,
      email: adminUser.email,
      full_name: `מנהל מערכת בדיקת דפדפן ${RUN_TAG}`,
      profession: null,
      organization_id: null,
      organization_role: null,
      is_admin: true,
      subscription_status: "active",
      payment_exempt: false,
    });
    child = await insertRow("school_clinic_children", {
      organization_id: organization.id,
      name: `ילד ארגוני בדיקת דפדפן ${RUN_TAG}`,
      age: ECOLOGICAL_AGE_THREE_ONLY ? 3 : 8,
      class_name: ECOLOGICAL_AGE_THREE_ONLY ? "גן בדיקה" : "ג׳2",
      status: "פעיל",
      created_by: user.id,
    });
    await insertRow("school_clinic_child_assignments", {
      organization_id: organization.id,
      child_id: child.id,
      therapist_id: user.id,
      role: "מובילה",
      status: "פעילה",
      start_date: "2026-09-01",
      created_by: user.id,
    });
    if (ECOLOGICAL_AGE_THREE_ONLY) {
      const now = new Date();
      const month = now.getMonth() + 1;
      const schoolYearStart = month >= 9 ? now.getFullYear() : now.getFullYear() - 1;
      const schoolYear = `${schoolYearStart}-${schoolYearStart + 1}`;
      const period = month >= 9 && month <= 11
        ? "beginning"
        : month === 12 || month <= 3
          ? "mid"
          : "end";
      await insertRow("organization_educational_settings", {
        organization_id: organization.id,
        enabled_setting_types: ["special_ed_kindergarten"],
        updated_by: managerUser.id,
      });
      await insertRow("school_clinic_child_educational_settings", {
        organization_id: organization.id,
        child_id: child.id,
        school_year: schoolYear,
        setting_type: "special_ed_kindergarten",
        updated_by: managerUser.id,
      });
      fixture.ecologicalSchoolYear = schoolYear;
      fixture.ecologicalPeriod = period;
      fixture.ecologicalContribution = await insertRow("organization_ecological_contributions", {
        organization_id: organization.id,
        child_id: child.id,
        school_year: schoolYear,
        period,
        author_id: user.id,
        author_name: `מטפלת בדיקת דפדפן ${RUN_TAG}`,
        profession: "occupational_therapist",
        version: 1,
        content: {
          answers: {},
          notes: {},
          environmentAnswers: {},
          environmentNotes: {},
          domainEvidence: {
            ot_sensory_regulation: `תצפית בדיקה מבודדת ${RUN_TAG}`,
          },
        },
      });
    }
    await insertRow("school_clinic_sessions", {
      organization_id: organization.id,
      child_id: child.id,
      therapist_id: user.id,
      session_date: "2026-09-19",
      session_type: "ריפוי בעיסוק",
      note: `מפגש קיים בבדיקת דפדפן ${RUN_TAG}`,
    });
    otherUser = await createConfirmedUser("other_therapist");
    await patchProfile(otherUser.id, {
      full_name: `מטפלת אחרת בבדיקת דפדפן ${RUN_TAG}`,
      profession: "קלינאות תקשורת",
      id_number: `8${RUN_TAG.slice(-8)}`,
      birth_date: "1991-02-02",
      license_number: `LIC-OTHER-${RUN_TAG.slice(-8)}`,
      institution: "קליניקה לבדיקת דפדפן",
      organization_id: organization.id,
      organization_role: "therapist",
      is_admin: false,
      subscription_status: "active",
      payment_exempt: false,
    });
    await insertRow("organization_memberships", {
      user_id: otherUser.id,
      organization_id: organization.id,
      organization_role: "therapist",
      status: "approved",
    });
    await insertRow("school_clinic_child_assignments", {
      organization_id: organization.id,
      child_id: child.id,
      therapist_id: otherUser.id,
      role: "מטפלת נוספת",
      status: "פעילה",
      start_date: "2026-09-01",
      created_by: user.id,
    });
    unassignedUser = await createConfirmedUser("unassigned_therapist");
    await patchProfile(unassignedUser.id, {
      full_name: `מטפלת ללא שיוך בבדיקת דפדפן ${RUN_TAG}`,
      profession: "פיזיותרפיה",
      id_number: `7${RUN_TAG.slice(-8)}`,
      birth_date: "1992-03-03",
      license_number: `LIC-UNASSIGNED-${RUN_TAG.slice(-8)}`,
      institution: "קליניקה לבדיקת דפדפן",
      organization_id: organization.id,
      organization_role: "therapist",
      is_admin: false,
      subscription_status: "active",
      payment_exempt: false,
    });
    await insertRow("organization_memberships", {
      user_id: unassignedUser.id,
      organization_id: organization.id,
      organization_role: "therapist",
      status: "approved",
    });
    otherChild = await insertRow("school_clinic_children", {
      organization_id: organization.id,
      name: `ילד אחר בבדיקת דפדפן ${RUN_TAG}`,
      age: 9,
      class_name: "ג׳3",
      status: "פעיל",
      created_by: otherUser.id,
    });
    await insertRow("school_clinic_child_assignments", {
      organization_id: organization.id,
      child_id: otherChild.id,
      therapist_id: otherUser.id,
      role: "מובילה",
      status: "פעילה",
      start_date: "2026-09-01",
      created_by: otherUser.id,
    });
    await insertRow("school_clinic_sessions", {
      organization_id: organization.id,
      child_id: otherChild.id,
      therapist_id: otherUser.id,
      session_date: "2026-09-20",
      session_type: "קלינאות תקשורת",
      note: `מפגש חסוי בבדיקת דפדפן ${RUN_TAG}`,
    });
    otherOrganizationTherapist = await createConfirmedUser("other_organization_therapist");
    await patchProfile(otherOrganizationTherapist.id, {
      full_name: `מטפלת בארגון אחר בבדיקת דפדפן ${RUN_TAG}`,
      profession: "פיזיותרפיה",
      id_number: `6${RUN_TAG.slice(-8)}`,
      birth_date: "1993-04-04",
      license_number: `LIC-OTHER-ORG-${RUN_TAG.slice(-8)}`,
      institution: "קליניקה לבדיקת דפדפן",
      organization_id: otherOrganization.id,
      organization_role: "therapist",
      is_admin: false,
      subscription_status: "active",
      payment_exempt: false,
    });
    await insertRow("organization_memberships", {
      user_id: otherOrganizationTherapist.id,
      organization_id: otherOrganization.id,
      organization_role: "therapist",
      status: "approved",
    });
    crossOrganizationChild = await insertRow("school_clinic_children", {
      organization_id: otherOrganization.id,
      name: `ילד מארגון אחר בבדיקת דפדפן ${RUN_TAG}`,
      age: 10,
      class_name: "ד׳1",
      status: "פעיל",
      created_by: otherOrganizationTherapist.id,
    });
    await insertRow("school_clinic_child_assignments", {
      organization_id: otherOrganization.id,
      child_id: crossOrganizationChild.id,
      therapist_id: otherOrganizationTherapist.id,
      role: "מובילה",
      status: "פעילה",
      start_date: "2026-09-01",
      created_by: otherOrganizationTherapist.id,
    });
    await insertRow("school_clinic_sessions", {
      organization_id: otherOrganization.id,
      child_id: crossOrganizationChild.id,
      therapist_id: otherOrganizationTherapist.id,
      session_date: "2026-09-20",
      session_type: "פיזיותרפיה",
      note: `מפגש חסוי מארגון אחר בבדיקת דפדפן ${RUN_TAG}`,
    });
    return {
      user,
      managerUser,
      adminUser,
      otherUser,
      unassignedUser,
      otherOrganizationTherapist,
      organization,
      otherOrganization,
      child,
      otherChild,
      crossOrganizationChild,
      runTag: fixture.runTag,
      createdAt: fixture.createdAt,
      cleanupIds: fixture.cleanupIds,
      privateSessionMarkers: fixture.privateSessionMarkers,
      ecologicalSchoolYear: fixture.ecologicalSchoolYear,
      ecologicalPeriod: fixture.ecologicalPeriod,
      ecologicalContribution: fixture.ecologicalContribution,
    };
  } catch (error) {
    await cleanFixture({
      user,
      managerUser,
      adminUser,
      otherUser,
      unassignedUser,
      otherOrganizationTherapist,
      organization,
      otherOrganization,
      child,
      otherChild,
      crossOrganizationChild,
      runTag: fixture.runTag,
      cleanupIds: fixture.cleanupIds,
    });
    throw error;
  }
}

export async function cleanFixture(fixture) {
  if (!fixture) return;
  const recordedIds = cleanupIds(fixture);
  const cleanupErrors = [];
  const taggedOrganizations = [];
  const taggedPrivateChildren = [];
  if (fixture.runTag) {
    try {
      taggedOrganizations.push(...await selectRows(
        "organizations",
        `select=id&name=ilike.*${encodeURIComponent(fixture.runTag)}*`,
      ));
    } catch (error) {
      cleanupErrors.push(`find run-tagged organizations: ${error instanceof Error ? error.message : String(error)}`);
    }
    try {
      taggedPrivateChildren.push(...await selectRows(
        "children",
        `select=id&name=ilike.*${encodeURIComponent(fixture.runTag)}*`,
      ));
    } catch (error) {
      cleanupErrors.push(`find run-tagged private children: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const organizationIds = [...new Set([
    fixture.organization?.id,
    fixture.otherOrganization?.id,
    ...(recordedIds.organizations ?? []),
    ...taggedOrganizations.map(({ id }) => id),
  ].filter(Boolean))];
  const privateChildIds = [...new Set([
    fixture.privateChild?.id,
    ...(recordedIds.privateChildren ?? []),
    ...taggedPrivateChildren.map(({ id }) => id),
  ].filter(Boolean))];
  const privateSessionMarkers = fixture.privateSessionMarkers ?? [];
  const organizationChildIds = [...new Set([
    fixture.child?.id,
    fixture.otherChild?.id,
    fixture.crossOrganizationChild?.id,
    ...(recordedIds.children ?? []),
  ].filter(Boolean))];
  const userIds = [...new Set([
    fixture.user?.id,
    fixture.managerUser?.id,
    fixture.adminUser?.id,
    fixture.otherUser?.id,
    fixture.unassignedUser?.id,
    fixture.otherOrganizationTherapist?.id,
    ...(recordedIds.users ?? []),
  ].filter(Boolean))];
  const attempt = async (label, cleanup) => {
    try {
      await cleanup();
    } catch (error) {
      cleanupErrors.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  for (const marker of privateSessionMarkers) {
    await attempt(`private sessions for ${marker}`, () => deleteRows(
      "sessions",
      `observations=ilike.*${encodeURIComponent(marker)}*`,
    ));
  }
  for (const childId of privateChildIds) {
    await attempt(`private sessions for child ${childId}`, () => deleteRows("sessions", `child_id=eq.${childId}`));
    await attempt(`private child ${childId}`, () => deleteRows("children", `id=eq.${childId}`));
  }

  const clinicTablesInDeleteOrder = [
    "school_clinic_document_deliveries",
    "school_clinic_reports",
    "school_clinic_parent_conversations",
    "school_clinic_child_profiles",
    "school_clinic_child_assignments",
    "school_clinic_goals",
    "school_clinic_sessions",
    "school_clinic_notes",
    "school_clinic_observations",
    "school_clinic_ieps",
    "school_clinic_children",
    "school_clinic_audit_log",
  ];
  for (const organizationId of organizationIds) {
    await attempt(`organization profile references for ${organizationId}`, () => patchRows(
      "profiles",
      `organization_id=eq.${organizationId}`,
      { organization_id: null, organization_role: null },
    ));
    for (const table of clinicTablesInDeleteOrder) {
      await attempt(`${table} for organization ${organizationId}`, () => deleteRows(
        table,
        `organization_id=eq.${organizationId}`,
      ));
    }
    await attempt(`join requests for organization ${organizationId}`, () => deleteRows(
      "join_requests",
      `organization_id=eq.${organizationId}`,
    ));
    await attempt(`memberships for organization ${organizationId}`, () => deleteRows(
      "organization_memberships",
      `organization_id=eq.${organizationId}`,
    ));
  }
  for (const childId of organizationChildIds) {
    for (const table of clinicTablesInDeleteOrder.slice(0, -2)) {
      await attempt(`${table} for child ${childId}`, () => deleteRows(table, `child_id=eq.${childId}`));
    }
  }
  for (const userId of userIds) {
    await attempt(`profile ${userId}`, () => deleteRows("profiles", `id=eq.${userId}`));
  }
  for (const organizationId of organizationIds) {
    await attempt(`organization ${organizationId}`, () => deleteRows("organizations", `id=eq.${organizationId}`));
  }
  for (const userId of userIds) {
    await attempt(`disposable user ${userId}`, () => deleteAuthUser(userId));
  }

  for (const marker of privateSessionMarkers) {
    await attempt(`verify private sessions for ${marker}`, async () => {
      const rows = await selectRows("sessions", `select=id&observations=ilike.*${encodeURIComponent(marker)}*`);
      if (rows.length) throw new Error(`${rows.length} row(s) remain`);
    });
  }
  for (const childId of privateChildIds) {
    await attempt(`verify private child ${childId}`, async () => {
      const [remainingSessions, remainingChildren] = await Promise.all([
        selectRows("sessions", `select=id&child_id=eq.${childId}`),
        selectRows("children", `select=id&id=eq.${childId}`),
      ]);
      if (remainingSessions.length || remainingChildren.length) {
        throw new Error(`${remainingChildren.length} child row(s) and ${remainingSessions.length} session row(s) remain`);
      }
    });
  }
  for (const organizationId of organizationIds) {
    await attempt(`verify organization ${organizationId}`, async () => {
      const remaining = await selectRows("organizations", `select=id&id=eq.${organizationId}`);
      if (remaining.length) throw new Error("organization still exists");
    });
    for (const table of [
      ...clinicTablesInDeleteOrder,
      "organization_memberships",
      "join_requests",
    ]) {
      await attempt(`verify ${table} for organization ${organizationId}`, async () => {
        const column = table === "organization_memberships" ? "user_id" : "id";
        const remaining = await selectRows(
          table,
          `select=${column}&organization_id=eq.${organizationId}`,
        );
        if (remaining.length) throw new Error(`${remaining.length} row(s) remain`);
      });
    }
  }
  for (const userId of userIds) {
    await attempt(`verify profile ${userId}`, async () => {
      const remaining = await selectRows("profiles", `select=id&id=eq.${userId}`);
      if (remaining.length) throw new Error("profile still exists");
    });
  }
  if (cleanupErrors.length) {
    throw new Error(`Organization browser-smoke cleanup was incomplete:\n${cleanupErrors.join("\n")}`);
  }
}

export async function createManagedBrowserFixture() {
  let fixture = {
    runTag: `organization_browser_school_clinic_${Date.now()}_${Math.floor(Math.random() * 1e6)}`,
    createdAt: new Date().toISOString(),
    cleanupIds: { organizations: [], children: [], privateChildren: [], users: [] },
  };
  activeFixture = fixture;
  await writeFixtureJournal(fixture);
  fixture = await seedFixture(fixture);
  activeFixture = fixture;
  await writeFixtureJournal(fixture);
  return fixture;
}

export async function cleanupManagedBrowserFixture(fixture) {
  await cleanFixture(fixture);
  activeFixture = undefined;
  await rm(JOURNAL_PATH, { force: true });
}

function processIsRunning(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

export async function recoverInterruptedRuns(journalDirectory = JOURNAL_DIRECTORY) {
  await mkdir(journalDirectory, { recursive: true });
  const journals = (await readdir(journalDirectory))
    .filter((name) => name.startsWith(JOURNAL_PREFIX) && name.endsWith(".json"));
  for (const name of journals) {
    const journalPath = join(journalDirectory, name);
    let journal;
    try {
      journal = JSON.parse(await readFile(journalPath, "utf8"));
    } catch (error) {
      throw new Error(`Cannot read prior organization browser-smoke journal ${journalPath}: ${error}`);
    }
    if (processIsRunning(journal.pid)) continue;
    if (typeof journal.runTag !== "string" || !journal.runTag.startsWith("organization_browser_")) {
      throw new Error(`Refusing to clean an organization browser-smoke journal with an invalid run tag: ${journalPath}`);
    }
    const fixture = {
      runTag: journal.runTag,
      cleanupIds: journal.cleanupIds,
      privateChild: journal.privateChildIds?.[0] ? { id: journal.privateChildIds[0] } : undefined,
      privateSessionMarkers: journal.privateSessionMarkers ?? [],
    };
    if (journal.organizationIds?.[0]) fixture.organization = { id: journal.organizationIds[0] };
    if (journal.organizationIds?.[1]) fixture.otherOrganization = { id: journal.organizationIds[1] };
    if (journal.childIds?.[0]) fixture.child = { id: journal.childIds[0] };
    if (journal.childIds?.[1]) fixture.otherChild = { id: journal.childIds[1] };
    if (journal.childIds?.[2]) fixture.crossOrganizationChild = { id: journal.childIds[2] };
    if (journal.userIds?.[0]) fixture.user = { id: journal.userIds[0] };
    if (journal.userIds?.[1]) fixture.managerUser = { id: journal.userIds[1] };
    if (journal.userIds?.[2]) fixture.adminUser = { id: journal.userIds[2] };
    if (journal.userIds?.[3]) fixture.otherUser = { id: journal.userIds[3] };
    if (journal.userIds?.[4]) fixture.unassignedUser = { id: journal.userIds[4] };
    if (journal.userIds?.[5]) fixture.otherOrganizationTherapist = { id: journal.userIds[5] };
    console.warn(`[organization-browser-smoke] Recovering interrupted run ${journal.runTag}`);
    await cleanFixture(fixture);
    await rm(journalPath, { force: true });
  }
}

class CdpClient {
  #socket;
  #nextId = 1;
  #pending = new Map();
  #listeners = new Map();

  constructor(url) {
    this.#socket = new WebSocket(url);
    this.#socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (!message.id) {
        for (const listener of this.#listeners.get(message.method) ?? []) listener(message.params);
        return;
      }
      const pending = this.#pending.get(message.id);
      if (!pending) return;
      this.#pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
    });
    const rejectPending = (reason) => {
      for (const pending of this.#pending.values()) {
        clearTimeout(pending.timer);
        pending.reject(reason);
      }
      this.#pending.clear();
    };
    this.#socket.addEventListener("close", () => {
      rejectPending(new Error("Chromium closed the CDP connection"));
    });
    this.#socket.addEventListener("error", () => {
      rejectPending(new Error("Chromium CDP connection failed"));
    });
  }

  async connect() {
    if (this.#socket.readyState === WebSocket.OPEN) return;
    await new Promise((resolve, reject) => {
      const onOpen = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error("Could not connect to Chromium"));
      };
      const cleanup = () => {
        this.#socket.removeEventListener("open", onOpen);
        this.#socket.removeEventListener("error", onError);
      };
      this.#socket.addEventListener("open", onOpen);
      this.#socket.addEventListener("error", onError);
    });
  }

  on(method, listener) {
    const listeners = this.#listeners.get(method) ?? [];
    listeners.push(listener);
    this.#listeners.set(method, listeners);
  }

  send(method, params = {}) {
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`CDP ${method} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      this.#pending.set(id, { resolve, reject, timer });
      try {
        this.#socket.send(JSON.stringify({ id, method, params }));
      } catch (error) {
        clearTimeout(timer);
        this.#pending.delete(id);
        reject(error);
      }
    });
  }

  async evaluate(expression) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (result.exceptionDetails) {
      throw new Error(
        result.exceptionDetails.exception?.description
        || result.exceptionDetails.text
        || "Browser evaluation failed",
      );
    }
    return result.result?.value;
  }

  close() {
    this.#socket.close();
  }
}

export async function launchChromium() {
  const port = await createPort();
  const userDataDir = `/tmp/stepup-organization-browser-${process.pid}-${++chromiumSequence}`;
  const browser = spawn("/repl/tools/bin/chromium", [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--no-first-run",
    "--no-default-browser-check",
    `--user-data-dir=${userDataDir}`,
    `--remote-debugging-port=${port}`,
    "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"], detached: true });
  const signalBrowserGroup = (signal) => {
    try {
      process.kill(-browser.pid, signal);
    } catch {
      if (browser.exitCode === null && browser.signalCode === null) browser.kill(signal);
    }
  };
  const stopBrowserForSignal = () => {
    signalBrowserGroup("SIGTERM");
    const timer = setTimeout(() => signalBrowserGroup("SIGKILL"), 5_000);
    timer.unref();
  };
  activeBrowserStops.add(stopBrowserForSignal);
  const browserLogs = [];
  browser.stderr.on("data", (chunk) => {
    browserLogs.push(String(chunk));
    if (browserLogs.join("").length > 8_000) browserLogs.splice(0, browserLogs.length - 1);
  });
  const startedAt = Date.now();
  let targets = [];
  let pageTarget;
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      targets = await response.json();
      pageTarget = targets.find((target) => target.type === "page");
      if (pageTarget?.webSocketDebuggerUrl) break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (!pageTarget?.webSocketDebuggerUrl) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  if (!pageTarget?.webSocketDebuggerUrl) {
    signalBrowserGroup("SIGTERM");
    await new Promise((resolve) => setTimeout(resolve, 250));
    signalBrowserGroup("SIGKILL");
    activeBrowserStops.delete(stopBrowserForSignal);
    await rm(userDataDir, { recursive: true, force: true }).catch(() => undefined);
    throw new Error(`Chromium did not expose a page target: ${browserLogs.join("").slice(-2_000)}`);
  }
  const client = new CdpClient(pageTarget.webSocketDebuggerUrl);
  await client.connect();
  return {
    browser,
    client,
      diagnostics: () => JSON.stringify({
        pid: browser.pid,
        exitCode: browser.exitCode,
        signalCode: browser.signalCode,
        logs: browserLogs.join("").slice(-4_000),
      }),
      close: async () => {
        client.close();
        signalBrowserGroup("SIGTERM");
        if (browser.exitCode === null && browser.signalCode === null) {
          await new Promise((resolve) => {
            const timer = setTimeout(() => {
              signalBrowserGroup("SIGKILL");
              resolve();
            }, 5_000);
            browser.once("exit", () => {
              clearTimeout(timer);
              resolve();
            });
          });
        }
        signalBrowserGroup("SIGKILL");
        activeBrowserStops.delete(stopBrowserForSignal);
        await rm(userDataDir, { recursive: true, force: true }).catch(() => undefined);
    },
  };
}

export async function waitForExpression(client, expression, label, maxWaitMs = timeoutMs) {
  const startedAt = Date.now();
  let lastEvaluationError = "";
  while (Date.now() - startedAt < maxWaitMs) {
    try {
      if (await client.evaluate(expression)) return;
    } catch (error) {
      if (
        error instanceof Error
        && /^(?:CDP .* timed out|Chromium closed the CDP connection|Chromium CDP connection failed)$/.test(error.message)
      ) {
        throw error;
      }
      lastEvaluationError = error instanceof Error ? error.message : String(error);
      // React may be between route transitions.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const diagnostics = await client.evaluate(
    "JSON.stringify({ url: window.location.href, text: document.body?.innerText?.slice(0, 1000) || '' })",
  ).catch((error) => JSON.stringify({ evaluationError: error instanceof Error ? error.message : String(error) }));
  throw new Error(
    `Timed out waiting for ${label}; last-evaluation-error=${lastEvaluationError || "none"}; browser=${diagnostics}`,
  );
}

async function clickBrowserSelector(client, selector, label) {
  const point = await client.evaluate(`(async () => {
    const candidates = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const element = candidates.find((candidate) => {
      const style = getComputedStyle(candidate);
      return candidate.getClientRects().length > 0
        && style.visibility !== "hidden"
        && style.display !== "none";
    });
    if (!element) {
      const tabs = [...document.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent?.trim());
      throw new Error("Browser click target not found: " + ${JSON.stringify(selector)}
        + " while opening " + ${JSON.stringify(label)}
        + " on " + window.location.href + "; tabs=" + JSON.stringify(tabs)
        + "; candidateStates=" + JSON.stringify(candidates.map((candidate) => ({
          visible: candidate.getClientRects().length > 0,
          state: candidate.getAttribute("aria-pressed") || candidate.getAttribute("data-state"),
        })))
        + "; text=" + document.body?.innerText?.slice(0, 800));
    }
    element.scrollIntoView({ behavior: "instant", block: "center", inline: "center" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    const bounds = element.getBoundingClientRect();
    const x = bounds.left + bounds.width / 2;
    const y = bounds.top + bounds.height / 2;
    return {
      x,
      y,
    };
  })()`);
  await client.send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: point.x,
    y: point.y,
  });
  await client.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: point.x,
    y: point.y,
    button: "left",
    buttons: 1,
    clickCount: 1,
  });
  await client.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: point.x,
    y: point.y,
    button: "left",
    buttons: 0,
    clickCount: 1,
  });
}

async function dismissWhatsNewEmailPrompt(client) {
  const whatsNewPromptOpen = await client.evaluate(
    'Boolean(document.querySelector(\'[data-testid="whats-new-email-opt-in-prompt"]\'))',
  );
  if (whatsNewPromptOpen) {
    await client.evaluate(
      'document.querySelector(\'[data-testid="whats-new-email-dismiss"]\')?.click()',
    );
    await waitForExpression(
      client,
      '!document.querySelector(\'[data-testid="whats-new-email-opt-in-prompt"]\')',
      "the optional email update prompt to close",
    );
  }
}

async function openOrganizationProfessionalProfile(client, label) {
  await dismissWhatsNewEmailPrompt(client);
  const profileTab = '[data-testid="organization-tab-team"]';
  const profileTrigger = '[data-testid="organization-more-profile-trigger"]';
  await clickBrowserSelector(client, profileTab, label);
  await waitForExpression(
    client,
    `document.querySelector(${JSON.stringify(profileTab)})?.getAttribute("aria-selected") === "true"`,
    "the organization child additional-information tab",
  );
  await clickBrowserSelector(client, profileTrigger, label);
  await waitForExpression(
    client,
    `Boolean(document.querySelector('[data-testid="organization-clinical-profile"]'))`,
    "the organization child's professional profile section",
  );
}

async function openOrganizationIepPanel(client, label) {
  await dismissWhatsNewEmailPrompt(client);
  await clickBrowserSelector(
    client,
    '[data-testid="organization-tab-programs"]',
    `${label} programs tab`,
  );
  await waitForExpression(
    client,
    `document.querySelector('[data-testid="organization-tab-programs"]')?.getAttribute("aria-selected") === "true"`
      + ` && document.querySelector('[data-testid="organization-programs-tab"]')?.hidden === false`,
    `${label} programs tab to become active`,
  );
  await clickBrowserSelector(
    client,
    '[data-testid="organization-program-tab-organization_iep"]',
    `${label} organization IEP program`,
  );
  await waitForExpression(
    client,
    `document.querySelector('[data-testid="organization-iep-panel"]')?.getClientRects().length > 0`
      + ` && document.querySelector('[data-testid="organization-tab-programs"]')?.getAttribute("aria-selected") === "true"`
      + ` && document.querySelector('[data-testid="organization-program-tab-organization_iep"]')?.getAttribute("aria-selected") === "true"`,
    `${label} IEP panel`,
  );
}

async function openOrganizationIepAiProfileChooser(client, label) {
  await openOrganizationIepPanel(client, label);
  await clickBrowserSelector(
    client,
    '[data-testid="button-edit-organization-iep"]',
    label,
  );
  await waitForExpression(
    client,
    'Boolean(document.querySelector(\'[data-testid="organization-iep-editor"]\'))',
    `${label} editable IEP form`,
  );
  await clickBrowserSelector(
    client,
    '[data-testid="button-open-organization-iep-ai"]',
    label,
  );
  await waitForExpression(
    client,
    'Boolean(document.querySelector("#organization-iep-ai-profile"))',
    `${label} AI profile chooser`,
  );
}

async function reloadAndWaitForExpression(client, expression, label) {
  const previousDocumentTime = await client.evaluate("performance.timeOrigin");
  await client.send("Page.reload");
  await waitForExpression(
    client,
    `performance.timeOrigin !== ${JSON.stringify(previousDocumentTime)} && (${expression})`,
    label,
  );
}

async function waitForStableExpression(client, expression, label, stableMs = 1_500) {
  const startedAt = Date.now();
  let stableSince = null;
  let lastEvaluationError = "";
  while (Date.now() - startedAt < timeoutMs) {
    try {
      if (await client.evaluate(expression)) {
        stableSince ??= Date.now();
        if (Date.now() - stableSince >= stableMs) return;
      } else {
        stableSince = null;
      }
    } catch (error) {
      if (
        error instanceof Error
        && /^(?:CDP .* timed out|Chromium closed the CDP connection|Chromium CDP connection failed)$/.test(error.message)
      ) {
        throw error;
      }
      stableSince = null;
      lastEvaluationError = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const diagnostics = await client.evaluate(
    "JSON.stringify({ url: window.location.href, text: document.body?.innerText?.slice(0, 1000) || '' })",
  ).catch((error) => JSON.stringify({ evaluationError: error instanceof Error ? error.message : String(error) }));
  throw new Error(
    `Timed out waiting for ${label} to remain stable for ${stableMs}ms; last-evaluation-error=${lastEvaluationError || "none"}; browser=${diagnostics}`,
  );
}

function setInputExpression(selector, value) {
  return `(() => {
    const input = document.querySelector(${JSON.stringify(selector)});
    if (!input) throw new Error("Input not found: " + ${JSON.stringify(selector)});
    const prototype = input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
    setter?.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  })()`;
}

function openVisibleDialogExpression() {
  return `[...document.querySelectorAll('[role="dialog"][data-state="open"]')].find((dialog) => dialog.getClientRects().length > 0)`;
}

function visibleQuestionnaireDialogExpression() {
  return `[...document.querySelectorAll('[role="dialog"][data-state="open"]')].find((dialog) => dialog.getClientRects().length > 0 && dialog.querySelector('[data-testid="guided-questionnaire"]'))`;
}

function visibleDialogContainingSelectorExpression(selector) {
  return `[...document.querySelectorAll('[role="dialog"][data-state="open"]')].find((dialog) => dialog.getClientRects().length > 0 && dialog.querySelector(${JSON.stringify(selector)}))`;
}

function visibleSessionDialogExpression() {
  return visibleDialogContainingSelectorExpression("#session-date");
}

function visibleObservationDialogExpression() {
  return visibleDialogContainingSelectorExpression("#initial-observation-0");
}

function visibleParentConversationDialogExpression() {
  return visibleDialogContainingSelectorExpression("#parent-conversation-notes");
}

function visibleIepWizardDialogExpression() {
  return `([...document.querySelectorAll('[role="dialog"][data-state="open"]')].reverse().find((dialog) => dialog.getClientRects().length > 0 && dialog.querySelector('[data-testid^="wizard-"]')))`;
}

function scopedRootExpression(scopeSelector) {
  if (!scopeSelector) return "document";
  if (scopeSelector === '[role="dialog"]') return visibleQuestionnaireDialogExpression();
  return `document.querySelector(${JSON.stringify(scopeSelector)})`;
}

function dialogContainsTextExpression(text) {
  return `(() => {
    return [...document.querySelectorAll('[role="dialog"][data-state="open"]')]
      .some((dialog) => dialog.getClientRects().length > 0 && dialog.innerText.includes(${JSON.stringify(text)}));
  })()`;
}

function dialogContainsButtonExpression(text) {
  return `(() => {
    return [...document.querySelectorAll('[role="dialog"][data-state="open"]')]
      .some((dialog) => dialog.getClientRects().length > 0 && [...dialog.querySelectorAll("button")]
        .some((button) => button.textContent?.includes(${JSON.stringify(text)})));
  })()`;
}

function clickDialogButtonExpression(label) {
  return `(() => {
    const dialogs = [...document.querySelectorAll('[role="dialog"][data-state="open"]')]
      .filter((dialog) => dialog.getClientRects().length > 0);
    const button = dialogs.flatMap((dialog) => [...dialog.querySelectorAll("button")])
      .find((candidate) => candidate.textContent?.includes(${JSON.stringify(label)}));
    if (!button) throw new Error("Dialog button not found: " + ${JSON.stringify(label)});
    button.click();
  })()`;
}

async function interceptSessionInsertFailure(client, sessionsUrl) {
  let enabled = true;
  let intercepted = false;
  client.on("Fetch.requestPaused", async ({ requestId, request }) => {
    if (!enabled) return;
    if (request.method !== "POST" || !request.url.startsWith(sessionsUrl)) {
      await client.send("Fetch.continueRequest", { requestId });
      return;
    }
    intercepted = true;
    await client.send("Fetch.fulfillRequest", {
      requestId,
      responseCode: 503,
      responseHeaders: [
        { name: "Content-Type", value: "application/json" },
        { name: "Access-Control-Allow-Origin", value: "*" },
        { name: "Access-Control-Allow-Methods", value: "GET, POST, OPTIONS, PUT, PATCH, DELETE" },
        { name: "Access-Control-Allow-Headers", value: "*" },
      ],
      body: Buffer.from(JSON.stringify({
        code: "test_session_write_failure",
        message: "Simulated temporary session write failure",
      })).toString("base64"),
    });
  });
  await client.send("Fetch.enable", {
    patterns: [{ urlPattern: `${sessionsUrl}*`, requestStage: "Request" }],
  });
  return async () => {
    enabled = false;
    await client.send("Fetch.disable");
    return intercepted;
  };
}

async function interceptOrganizationSessionFailure(client, sessionPath) {
  let enabled = true;
  let intercepted = false;
  client.on("Fetch.requestPaused", async ({ requestId, request }) => {
    if (!enabled || request.method !== "POST" || !request.url.includes(sessionPath)) {
      await client.send("Fetch.continueRequest", { requestId });
      return;
    }
    intercepted = true;
    await client.send("Fetch.fulfillRequest", {
      requestId,
      responseCode: 503,
      responseHeaders: [{ name: "Content-Type", value: "application/json" }],
      body: Buffer.from(JSON.stringify({
        code: "test_session_write_failure",
        error: "שמירת המפגש נכשלה זמנית. אפשר לנסות שוב.",
      })).toString("base64"),
    });
  });
  await client.send("Fetch.enable", {
    patterns: [{ urlPattern: `*${sessionPath}*`, requestStage: "Request" }],
  });
  return async () => {
    enabled = false;
    await client.send("Fetch.disable");
    return intercepted;
  };
}

async function chooseDialogSelectOption(client, label) {
  await client.evaluate(`(() => {
    const dialog = ${visibleSessionDialogExpression()};
    const fieldLabel = [...(dialog?.querySelectorAll("label") ?? [])]
      .find((candidate) => candidate.textContent?.includes(${JSON.stringify(label)}));
    const field = fieldLabel?.parentElement?.querySelector('button[role="combobox"]');
    if (!field) throw new Error("Dialog select not found: " + ${JSON.stringify(label)});
    field.click();
  })()`);
  await waitForExpression(
    client,
    'Boolean(document.querySelector(\'[role="listbox"][data-state="open"] [role="option"]\'))',
    `the ${label} options`,
  );
  await client.evaluate(
    'document.querySelector(\'[role="listbox"][data-state="open"] [role="option"]\')?.click()',
  );
}

async function fillProfessionSessionDocumentation(client, marker) {
  await client.evaluate(`(() => {
    const dialog = ${visibleSessionDialogExpression()};
    if (!dialog) throw new Error("Visible session dialog not found while filling metrics");
    for (const metric of ["cooperation", "focus", "progress"]) {
      const button = dialog.querySelector('[data-testid="button-session-metric-' + metric + '-3"]');
      if (!button) throw new Error("Session chart metric not found: " + metric);
      button.click();
    }
  })()`);
  const selectLabels = await client.evaluate(`(() => {
    const dialog = ${visibleSessionDialogExpression()};
    return [...(dialog?.querySelectorAll("label") ?? [])]
      .filter((label) => label.parentElement?.querySelector('button[role="combobox"]'))
      .map((label) => label.textContent?.trim())
      .filter(Boolean);
  })()`);
  for (const label of selectLabels) {
    await chooseDialogSelectOption(client, label);
  }

  await client.evaluate(`(() => {
    const dialog = ${visibleSessionDialogExpression()};
    if (!dialog) throw new Error("Visible session dialog not found while filling checkbox fields");
    const groups = new Set(
      [...dialog.querySelectorAll('input[type="checkbox"]')]
        .map((input) => input.closest("div.grid") || input.parentElement),
    );
    for (const group of groups) {
      const checkbox = group?.querySelector('input[type="checkbox"]:not(:checked)');
      checkbox?.click();
    }
  })()`);

  await client.evaluate(`(() => {
    const dialog = ${visibleSessionDialogExpression()};
    if (!dialog) throw new Error("Visible session dialog not found while filling text fields");
    const value = ${JSON.stringify(marker)};
    for (const field of dialog.querySelectorAll('input:not([type="date"]):not([type="time"]), textarea')) {
      if (field.value) continue;
      const prototype = field instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
      setter?.call(field, value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
    }
  })()`);
}

async function snapshotProfessionSessionForm(client) {
  return client.evaluate(`(() => {
    const dialog = ${visibleSessionDialogExpression()};
    if (!dialog) throw new Error("Visible session dialog not found while snapshotting structured fields");
    return {
      date: dialog.querySelector("#session-date")?.value || "",
      time: dialog.querySelector("#session-time")?.value || "",
      selects: [...dialog.querySelectorAll('button[role="combobox"]')]
        .map((field) => field.textContent?.trim() || ""),
      checkboxes: [...dialog.querySelectorAll('input[type="checkbox"]')]
        .map((field) => field.checked),
      // The generated parent message is a separate saved artifact, not a session field.
      text: [...dialog.querySelectorAll(
        'input:not([type="date"]):not([type="time"]):not([type="checkbox"]), '
        + 'textarea:not([data-testid="textarea-parent-session-summary"])',
      )]
        .map((field) => field.value || ""),
    };
  })()`);
}

async function login(browser, baseUrl, account, label) {
  const origin = new URL(baseUrl).origin;
  await browser.send("Page.navigate", { url: `${baseUrl}/` });
  await waitForExpression(
    browser,
    `window.location.origin === ${JSON.stringify(origin)}`,
    `the app origin before clearing the ${label} browser session`,
  );
  await browser.evaluate("localStorage.clear(); sessionStorage.clear();");
  // Model the generic link sent in the saved-IEP email: no child id or
  // clinical content is embedded, and unauthenticated visitors must return
  // to the organization area after signing in.
  const loginFormExpression =
    'Boolean(document.querySelector("#login-id") && document.querySelector("#login-password"))';
  const loginFormLabel =
    `the normal StepUp login form after opening the organization email link for the ${label}`;
  let loginFormReady = false;
  let lastLoginError;
  // Vite can return a temporary 504 for an optimized dependency immediately
  // after its cache changes. The smoke proxy intentionally does not proxy HMR
  // WebSockets, so reload the route a bounded number of times while Vite
  // finishes re-optimizing instead of waiting for a reload event that cannot
  // reach Chromium.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await browser.send("Page.navigate", { url: `${baseUrl}/organization` });
    try {
      await waitForExpression(browser, loginFormExpression, loginFormLabel, 12_000);
      loginFormReady = true;
      break;
    } catch (error) {
      lastLoginError = error;
      if (
        error instanceof Error
        && /^(?:CDP .* timed out|Chromium closed the CDP connection|Chromium CDP connection failed)$/.test(error.message)
      ) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  if (!loginFormReady) throw lastLoginError;
  const preservedOrganizationReturnPath = await browser.evaluate(
    'window.location.pathname === "/auth" && new URLSearchParams(window.location.search).get("returnTo") === "/organization"',
  );
  if (!preservedOrganizationReturnPath) {
    throw new Error(`The generic organization email link did not survive authentication for the ${label}`);
  }
  await browser.evaluate(setInputExpression("#login-id", account.email));
  await browser.evaluate(setInputExpression("#login-password", account.password));
  await browser.evaluate('document.querySelector("form button[type=\\"submit\\"]")?.click()');
  const organizationButton = `[data-testid="button-enter-organization-${account.organizationId}"]`;
  const startedAt = Date.now();
  let subscriptionRetries = 0;
  let lastSubscriptionRetryAt = 0;
  while (Date.now() - startedAt < timeoutMs) {
    const state = await browser.evaluate(`(() => ({
      path: window.location.pathname,
      organizationReady: Boolean(document.querySelector(${JSON.stringify(organizationButton)})),
      retrySubscription: Boolean(document.querySelector('[data-testid="retry-subscription"]')),
      retryEnabled: !document.querySelector('[data-testid="retry-subscription"]')?.disabled,
    }))()`);
    if (state.path === "/organization" && state.organizationReady) break;
    if (
      state.retrySubscription &&
      state.retryEnabled &&
      subscriptionRetries < 3 &&
      Date.now() - lastSubscriptionRetryAt >= 2_000
    ) {
      await browser.evaluate(
        'document.querySelector(\'[data-testid="retry-subscription"]\')?.click()',
      );
      subscriptionRetries += 1;
      lastSubscriptionRetryAt = Date.now();
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  const organizationReady = await browser.evaluate(
    `window.location.pathname === "/organization" && Boolean(document.querySelector(${JSON.stringify(organizationButton)}))`,
  );
  if (!organizationReady) {
    throw new Error(`Could not enter the organization workspace for ${label} after ${subscriptionRetries} entitlement retries`);
  }
  await browser.evaluate(
    `document.querySelector(${JSON.stringify(organizationButton)})?.click()`,
  );
}

async function closeDialog(client, label, targetExpression = openVisibleDialogExpression()) {
  await client.evaluate(`(() => {
    const dialog = ${targetExpression};
    if (!dialog) throw new Error("No visible dialog to close for " + ${JSON.stringify(label)});
    dialog.setAttribute("data-browser-smoke-close-target", "true");
    dialog?.querySelector(":scope > button")?.click();
  })()`);
  await waitForExpression(
    client,
    'document.querySelector(\'[role="dialog"][data-state="open"][data-browser-smoke-close-target="true"]\') === null',
    `${label} dialog to close`,
  );
}

async function closeQuestionnaireDialog(client, label) {
  await client.evaluate(`(() => {
    const dialog = ${visibleQuestionnaireDialogExpression()};
    dialog?.querySelector(":scope > button")?.click();
  })()`);
  await waitForExpression(
    client,
    `!${visibleQuestionnaireDialogExpression()}`,
    `${label} questionnaire dialog to close`,
  );
}

async function closeIepWizardDialog(client, label) {
  await client.evaluate(`(() => {
    const dialog = ${visibleIepWizardDialogExpression()};
    dialog?.querySelector(":scope > button")?.click();
  })()`);
  await waitForExpression(
    client,
    `!${visibleIepWizardDialogExpression()}`,
    `${label} wizard dialog to close`,
  );
}

async function answerEveryQuestionInActiveDomain(client, label, scopeSelector = "") {
  const root = scopedRootExpression(scopeSelector);
  const domainSelector = '[data-testid^="guided-questionnaire-domain-"]:not([data-testid="guided-questionnaire-domain-stepper"]):not([data-testid^="guided-questionnaire-domain-step-"])';
  await client.evaluate(`(() => {
    const root = ${root};
    const domain = root?.querySelector(${JSON.stringify(domainSelector)});
    if (!domain) throw new Error("No active questionnaire domain while " + ${JSON.stringify(label)});
    const questions = [...domain.querySelectorAll("fieldset")];
    if (!questions.length) throw new Error("The active questionnaire domain has no questions");
    for (const question of questions) {
      const option = question.querySelector('[data-testid^="guided-question-option-"]');
      if (!option) throw new Error("A questionnaire question has no selectable option");
      if (option.getAttribute("data-state") !== "checked") option.click();
    }
  })()`);
  await waitForExpression(
    client,
    `(() => {
      const root = ${root};
      const domain = root?.querySelector(${JSON.stringify(domainSelector)});
      const questions = [...(domain?.querySelectorAll("fieldset") ?? [])];
      return questions.length > 0 && questions.every((question) =>
        question.querySelector('[data-testid^="guided-question-option-"]')?.getAttribute("data-state") === "checked"
      );
    })()`,
    `${label}: every question in the current domain answered`,
  );
}

async function getActiveQuestionnaireDomain(client, scopeSelector = "") {
  const root = scopedRootExpression(scopeSelector);
  const domainSelector = '[data-testid^="guided-questionnaire-domain-"]:not([data-testid="guided-questionnaire-domain-stepper"]):not([data-testid^="guided-questionnaire-domain-step-"])';
  return client.evaluate(
    `(${root})?.querySelector(${JSON.stringify(domainSelector)})?.getAttribute("data-testid") || ""`,
  );
}

async function getActiveQuestionnaireQuestionIds(client, scopeSelector = "") {
  const root = scopedRootExpression(scopeSelector);
  const domainSelector = '[data-testid^="guided-questionnaire-domain-"]:not([data-testid="guided-questionnaire-domain-stepper"]):not([data-testid^="guided-questionnaire-domain-step-"])';
  return client.evaluate(`(() => {
    const domain = (${root})?.querySelector(${JSON.stringify(domainSelector)});
    return [...(domain?.querySelectorAll("fieldset") ?? [])].map((question) => {
      const testId = question.querySelector('[data-testid^="guided-question-option-"]')?.getAttribute("data-testid") || "";
      return testId.replace(/^guided-question-option-/, "").replace(/-\\d+$/, "");
    }).filter(Boolean);
  })()`);
}

function activeQuestionnaireDomainChangedExpression(expectedDomain, scopeSelector = "") {
  const root = scopedRootExpression(scopeSelector);
  const domainSelector = '[data-testid^="guided-questionnaire-domain-"]:not([data-testid="guided-questionnaire-domain-stepper"]):not([data-testid^="guided-questionnaire-domain-step-"])';
  return `(() => {
    const domain = (${root})?.querySelector(${JSON.stringify(domainSelector)})?.getAttribute("data-testid");
    return Boolean(domain) && domain !== ${JSON.stringify(expectedDomain)};
  })()`;
}

async function verifyUnansweredDomainCanBeEdited(client, expectedDomain, label, scopeSelector = "") {
  const root = scopedRootExpression(scopeSelector);
  const domainSelector = `[data-testid="${expectedDomain}"]`;
  await waitForExpression(
    client,
    `(${root})?.querySelector(${JSON.stringify(domainSelector)}) !== null`,
    `${label}: first unfinished domain after reload`,
  );
  const initiallyBlank = await client.evaluate(`(() => {
    const domain = (${root})?.querySelector(${JSON.stringify(domainSelector)});
    const options = [...(domain?.querySelectorAll('[data-testid^="guided-question-option-"]') ?? [])];
    return options.length > 0 && options.every((option) => option.getAttribute("data-state") !== "checked");
  })()`);
  if (!initiallyBlank) {
    throw new Error(`${label}: the skipped domain was not unanswered after reload`);
  }
  await client.evaluate(`(() => {
    const domain = (${root})?.querySelector(${JSON.stringify(domainSelector)});
    const option = domain?.querySelector('[data-testid^="guided-question-option-"]');
    if (!option) throw new Error("The skipped domain has no editable answer");
    option.click();
  })()`);
  await waitForExpression(
    client,
    `(${root})?.querySelector(${JSON.stringify(`${domainSelector} [data-testid^="guided-question-option-"]`)})?.getAttribute("data-state") === "checked"`,
    `${label}: skipped domain remains editable`,
  );
}

async function runOrganizationProfileResumeSmoke(
  client,
  fixture,
  account = fixture.user,
  profession = "ריפוי בעיסוק",
  profileMarker = `בדיקת חידוש פרופיל ארגוני ${RUN_TAG}`,
) {
  await openOrganizationProfessionalProfile(client, "the organization profile resume check");
  const profileScope = '[data-testid="organization-clinical-profile"]';
  await waitForExpression(
    client,
    `Boolean(document.querySelector(${JSON.stringify(profileScope)})) && document.body.innerText.includes(${JSON.stringify(profession)})`,
    "the organization profile resume form",
  );
  await client.evaluate(setInputExpression("#organization-profile-diagnosis", profileMarker));
  await client.evaluate(setInputExpression("#organization-profile-strengths", profileMarker));
  await answerEveryQuestionInActiveDomain(client, "organization profile", profileScope);
  const answeredDomain = await getActiveQuestionnaireDomain(client, profileScope);
  const answeredQuestionIds = await getActiveQuestionnaireQuestionIds(client, profileScope);
  await client.evaluate(
    `document.querySelector(${JSON.stringify(profileScope)})?.querySelector('[data-testid="guided-questionnaire-next"]')?.click()`,
  );
  await waitForExpression(
    client,
    activeQuestionnaireDomainChangedExpression(answeredDomain, profileScope),
    "the organization questionnaire moving past its answered domain",
  );
  const skippedDomain = await getActiveQuestionnaireDomain(client, profileScope);
  if (!skippedDomain) throw new Error("The organization questionnaire did not show its next domain");
  const skippedQuestionIds = await getActiveQuestionnaireQuestionIds(client, profileScope);
  await waitForExpression(
    client,
    `!document.querySelector(${JSON.stringify(profileScope)})?.querySelector('[data-testid="guided-questionnaire-skip"]')?.disabled`,
    "organization profile navigation becoming available after saving",
  );
  await clickBrowserSelector(
    client,
    `${profileScope} [data-testid="guided-questionnaire-skip"]`,
    "the organization profile skip action",
  );
  await waitForExpression(
    client,
    `document.querySelector('${profileScope} [data-testid="guided-questionnaire-autosave-status"]')?.textContent?.trim() === "נשמר אוטומטית"`,
    "the skipped organization profile domain to be saved",
  );
  const organizationChildAfterReload =
    `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.child.id}"`
    + ` && document.readyState === "complete"`
    + ` && document.querySelector('[data-testid="organization-tab-sessions"]')?.getAttribute("aria-selected") === "true"`;
  await reloadAndWaitForExpression(
    client,
    organizationChildAfterReload,
    "the organization child after a real browser reload",
  );
  await waitForStableExpression(
    client,
    organizationChildAfterReload,
    "the organization child after a real browser reload",
    500,
  );
  await openOrganizationProfessionalProfile(client, "the organization profile after reload");
  await verifyUnansweredDomainCanBeEdited(
    client,
    skippedDomain,
    "organization profile",
    profileScope,
  );
  const persistedProfiles = await selectRows(
    "school_clinic_child_profiles",
    `child_id=eq.${fixture.child.id}&therapist_id=eq.${account.id}&select=content`,
  );
  const persistedAnswers = persistedProfiles[0]?.content?.answers || {};
  const answeredDomainRestored = persistedProfiles.length === 1
    && answeredQuestionIds.length > 0
    && answeredQuestionIds.every((questionId) =>
      Array.isArray(persistedAnswers[questionId]) && persistedAnswers[questionId].length > 0,
    );
  const skippedDomainStayedBlank = skippedQuestionIds.length > 0
    && skippedQuestionIds.every((questionId) => !persistedAnswers[questionId]?.length);
  if (!answeredDomainRestored || !skippedDomainStayedBlank) {
    throw new Error("The organization profile's saved answers did not survive a browser reload");
  }
  console.log("[organization-browser-smoke] PASS organization profile answers survived reload, resumed at the skipped unfinished domain, and remained editable");
}

async function verifyPrivateDashboardMobileViewport(baseUrl, browser, account) {
  await browser.send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await browser.send("Page.navigate", { url: `${baseUrl}/dashboard` });
  await waitForExpression(
    browser,
    'window.location.pathname === "/dashboard" && Boolean(document.querySelector(\'[data-testid="private-dashboard"]\'))',
    "the authenticated private dashboard at 390x844",
  );
  await dismissWhatsNewEmailPrompt(browser);

  const startsWithEmptyDashboard = await browser.evaluate(
    'Boolean(document.querySelector(\'[data-testid="new-therapist-empty-dashboard"]\'))',
  );
  if (startsWithEmptyDashboard) {
    const emptyDashboard = await browser.evaluate(`(() => {
      const dashboard = document.querySelector('[data-testid="private-dashboard"]');
      const welcome = document.querySelector('[data-testid="new-therapist-empty-dashboard"]');
      const organizationButton = document.querySelector('[data-testid="button-switch-to-organizations"]');
      const organizationRect = organizationButton?.getBoundingClientRect();
      return {
        width: window.innerWidth,
        height: window.innerHeight,
        visualViewportHeight: Math.round(window.visualViewport?.height ?? 0),
        documentWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
        hasDashboard: Boolean(dashboard),
        hasWelcome: Boolean(welcome),
        hasFirstChildAction: Boolean(document.querySelector('[data-testid="button-open-first-child"]')),
        hasDemoAction: Boolean(document.querySelector('[data-testid="button-preview-demo-child"]')),
        organizationSwitcherVisible: Boolean(
          organizationButton
          && organizationRect
          && organizationRect.width > 0
          && organizationRect.height > 0
          && organizationRect.left >= 0
          && organizationRect.right <= window.innerWidth
          && organizationRect.top >= 0
          && organizationRect.bottom <= window.innerHeight
          && !organizationButton.disabled
        ),
      };
    })()`);
    if (
      emptyDashboard.width !== 390
      || emptyDashboard.height !== 844
      || Math.abs(emptyDashboard.visualViewportHeight - 844) > 1
      || emptyDashboard.documentWidth > emptyDashboard.width
      || !emptyDashboard.hasDashboard
      || !emptyDashboard.hasWelcome
      || !emptyDashboard.hasFirstChildAction
      || !emptyDashboard.hasDemoAction
      || !emptyDashboard.organizationSwitcherVisible
    ) {
      throw new Error(
        `Empty private dashboard did not preserve onboarding and organization access at 390x844: ${JSON.stringify(emptyDashboard)}`,
      );
    }

    await clickBrowserSelector(
      browser,
      '[data-testid="button-open-first-child"]',
      "the first-patient action on the empty private dashboard",
    );
    await waitForExpression(
      browser,
      `Boolean(document.querySelector('[data-testid="dialog-add-child"] #name'))`
        + ` && Boolean(document.querySelector('[data-testid="dialog-add-child"] #age'))`
        + ` && Boolean(document.querySelector('[role="dialog"] input#name'))`
        + ` && document.querySelector('[data-testid="dialog-add-child"] h2')?.textContent?.trim() === "פתיחת תיק מטופל"`
        + ` && document.querySelector('[data-testid="dialog-add-child"]')?.innerText.includes("פתיחת תיק מטופל")`,
      "the first-patient dialog on the empty private dashboard",
    );
    await browser.send("Input.dispatchKeyEvent", {
      type: "keyDown",
      key: "Escape",
      code: "Escape",
    });
    await browser.send("Input.dispatchKeyEvent", {
      type: "keyUp",
      key: "Escape",
      code: "Escape",
    });
    await waitForExpression(
      browser,
      `document.querySelector('[data-testid="dialog-add-child"]') === null`,
      "the first-patient dialog to close before switching workspaces",
    );
    await clickBrowserSelector(
      browser,
      '[data-testid="button-open-first-child"]',
      "reopening the first-patient dialog to verify its close button",
    );
    await waitForExpression(
      browser,
      `Boolean(document.querySelector('[data-testid="dialog-add-child"] #name'))`,
      "the first-patient dialog reopening",
    );
    await clickBrowserSelector(
      browser,
      '[data-testid="dialog-add-child"] button[aria-label="סגירה"]',
      "closing the first-patient dialog with its close button",
    );
    await waitForExpression(
      browser,
      `document.querySelector('[data-testid="dialog-add-child"]') === null`,
      "the first-patient dialog to close before switching workspaces",
    );

    await clickBrowserSelector(
      browser,
      '[data-testid="button-switch-to-organizations"]',
      "the organization switcher on the empty private dashboard",
    );
    await waitForExpression(
      browser,
      'window.location.pathname === "/organization"',
      "the organization workspace from the empty private dashboard",
    );
    console.log(
      "[organization-browser-smoke] PASS empty private dashboard kept first-child and demo actions, and the organization switcher opened the organization workspace at 390x844",
    );

    const viewportFixtureChild = await insertRow("children", {
      therapist_id: account.id,
      organization_id: null,
      name: `מטופל בדיקת תצוגת דשבורד ${RUN_TAG}`,
      gender: "זכר",
      age: 7,
      diagnosis: "בדיקת דפדפן",
    });
    await recordFixtureId("privateChildren", viewportFixtureChild.id);
    await browser.send("Page.navigate", { url: `${baseUrl}/dashboard` });
    await waitForExpression(
      browser,
      'window.location.pathname === "/dashboard"'
        + ' && Boolean(document.querySelector(\'[data-testid="private-dashboard-card-tools"]\'))'
        + ' && Boolean(document.querySelector(\'[data-testid="private-dashboard-quick-summary"]\'))',
      "the regular private dashboard after seeding its browser-smoke child",
    );
  }

  const viewport = await browser.evaluate(`(() => {
    const root = document.scrollingElement;
    const header = document.querySelector("header.safe-top");
    const main = document.querySelector("main");
    const summary = document.querySelector('[data-testid="private-dashboard-quick-summary"]');
    const cards = [...document.querySelectorAll('[data-testid^="private-dashboard-card-"]')];
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      visualViewportHeight: Math.round(window.visualViewport?.height ?? 0),
      scrollHeight: root?.scrollHeight ?? 0,
      clientHeight: root?.clientHeight ?? 0,
      allSectionsCollapsed: cards.length === 4 && cards.every((card) => card.getAttribute("aria-expanded") === "false"),
      summaryVisible: Boolean(summary?.getClientRects().length)
        && getComputedStyle(summary).visibility !== "hidden"
        && Boolean(summary.textContent?.includes("סיכום מהיר")),
      viewportMeta: document.querySelector('meta[name="viewport"]')?.getAttribute("content") ?? "",
      safeTop: Boolean(header?.classList.contains("safe-top"))
        && Number.parseFloat(getComputedStyle(header).paddingTop) >= 8,
      safeBottom: Boolean(main?.className.includes("safe-area-inset-bottom"))
        && Number.parseFloat(getComputedStyle(main).paddingBottom) >= 16,
    };
  })()`);

  if (
    viewport.width !== 390
    || viewport.height !== 844
    || Math.abs(viewport.visualViewportHeight - 844) > 1
    || viewport.scrollHeight > viewport.clientHeight + 1
    || !viewport.allSectionsCollapsed
    || !viewport.summaryVisible
    || !viewport.viewportMeta.includes("viewport-fit=cover")
    || !viewport.safeTop
    || !viewport.safeBottom
  ) {
    throw new Error(`Private dashboard did not fit the authenticated 390x844 viewport: ${JSON.stringify(viewport)}`);
  }

  console.log("[organization-browser-smoke] PASS authenticated private dashboard fit 390x844 with four closed sections, visible summary, and safe-area spacing");
}

async function verifyPrivateDashboardPatientListScroll(baseUrl, browser, fixture, account) {
  for (let index = 1; index <= 10; index += 1) {
    const child = await insertRow("children", {
      therapist_id: account.id,
      organization_id: null,
      name: `מטופל גלילה בדיקת דפדפן ${RUN_TAG} ${String(index).padStart(2, "0")}`,
      gender: "זכר",
      age: 7,
      diagnosis: "בדיקת גלילה",
    });
    await recordFixtureId("privateChildren", child.id);
  }

  await browser.send("Page.navigate", {
    url: `${baseUrl}/dashboard?browser_smoke_scroll=${encodeURIComponent(RUN_TAG)}`,
  });
  await waitForExpression(
    browser,
    'window.location.pathname === "/dashboard" && Boolean(document.querySelector(\'[data-testid="private-dashboard-card-patients"]\'))',
    "the private dashboard before opening its patient list",
  );
  await browser.evaluate(
    'document.querySelector(\'[data-testid="private-dashboard-card-patients"]\')?.click()',
  );
  await waitForExpression(
    browser,
    'document.querySelectorAll(\'[data-testid^="private-patient-row-"]\').length >= 10',
    "the private patient list with enough rows to exercise page scrolling",
  );

  const scroll = await browser.evaluate(`(() => new Promise((resolve) => {
    requestAnimationFrame(() => {
      const rows = [...document.querySelectorAll('[data-testid^="private-patient-row-"]')];
      const lastRow = rows.at(-1);
      const root = document.scrollingElement;
      lastRow?.scrollIntoView({ block: "end", behavior: "instant" });
      requestAnimationFrame(() => resolve({
        rowCount: rows.length,
        scrollHeight: root?.scrollHeight ?? 0,
        clientHeight: root?.clientHeight ?? 0,
        scrollY: window.scrollY,
        lastRowBottom: lastRow?.getBoundingClientRect().bottom ?? 0,
        viewportHeight: window.innerHeight,
      }));
    });
  }))()`);

  if (
    scroll.rowCount < 10
    || scroll.scrollHeight <= scroll.clientHeight
    || scroll.scrollY <= 0
    || scroll.lastRowBottom > scroll.viewportHeight + 1
  ) {
    throw new Error(`Private patient panel did not scroll normally to its final row: ${JSON.stringify(scroll)}`);
  }

  console.log("[organization-browser-smoke] PASS opened private patient panel scrolled normally to its final row");
  await browser.evaluate('window.scrollTo({ top: 0, behavior: "instant" })');
  await browser.send("Emulation.clearDeviceMetricsOverride");
  await browser.send("Page.navigate", { url: `${baseUrl}/child/${fixture.privateChild.id}` });
  await waitForExpression(
    browser,
    `window.location.pathname === "/child/${fixture.privateChild.id}"`
      + ` && Boolean(document.querySelector('[data-testid="private-child-profile-header"]'))`
      + ` && Boolean(document.querySelector('[data-testid="button-open-professional-assistant"]'))`
      + ` && Boolean(document.querySelector('[data-testid="button-private-profile-menu"]'))`,
    "the private child profile after the dashboard scroll check",
  );
}

async function runDashboardQuickActionsSmoke(baseUrl, browser, fixture, apiRequests, account, restartBrowser) {
  const dashboardUrl = `${baseUrl}/dashboard`;
  const privateChildName = `מטופל חדש בדיקת דפדפן ${RUN_TAG}`;
  const openDashboardQuickActions = async (label) => {
    await waitForExpression(
      browser,
      'window.location.pathname === "/dashboard" && Boolean(document.querySelector(\'[data-testid="private-dashboard-card-tools"]\'))',
      `the private dashboard tools card before ${label}`,
    );
    const actionsAlreadyOpen = await browser.evaluate(
      'Boolean(document.querySelector(\'[data-testid="dashboard-quick-actions"]\'))',
    );
    if (!actionsAlreadyOpen) {
      await browser.evaluate(
        'document.querySelector(\'[data-testid="private-dashboard-card-tools"]\')?.click()',
      );
    }
    await waitForExpression(
      browser,
      'Boolean(document.querySelector(\'[data-testid="dashboard-quick-actions"]\'))',
      label,
    );
  };

  await verifyPrivateDashboardMobileViewport(baseUrl, browser, account);
  await openDashboardQuickActions("the dashboard quick actions");
  await dismissWhatsNewEmailPrompt(browser);

  await clickBrowserSelector(
    browser,
    '[data-testid="button-dashboard-add-child"]',
    "the dashboard add-patient action",
  );
  await waitForExpression(
    browser,
    `Boolean(document.querySelector('[data-testid="dialog-add-child"] #name'))`
      + ` && Boolean(document.querySelector('[data-testid="dialog-add-child"] #age'))`
      + ` && Boolean(document.querySelector('[role="dialog"] input#name'))`
      + ` && document.querySelector('[data-testid="dialog-add-child"] h2')?.textContent?.trim() === "פתיחת תיק מטופל"`
      + ` && document.querySelector('[data-testid="dialog-add-child"]')?.innerText.includes("פתיחת תיק מטופל")`,
    "the new-patient quick action dialog",
  );
  await browser.evaluate(setInputExpression("#name", privateChildName));
  await browser.evaluate(setInputExpression("#age", "7"));
  await browser.evaluate(
    'document.querySelector(\'[role="dialog"] form button[type="submit"]\')?.click()',
  );
  await waitForExpression(
    browser,
    `window.location.pathname.startsWith("/child/")`
      + ` && Boolean(document.querySelector('[data-testid="private-child-profile-header"]'))`
      + ` && Boolean(document.querySelector('[data-testid="button-open-professional-assistant"]'))`
      + ` && Boolean(document.querySelector('[data-testid="button-private-profile-menu"]'))`
      + ` && Boolean(document.querySelector('[data-testid="child-section-picker"]'))`
      + ` && document.body.innerText.includes(${JSON.stringify(privateChildName)})`,
    "the newly created private patient route",
  );
  await waitForExpression(
    browser,
    `window.location.pathname.startsWith("/child/")`
      + ` && document.querySelector('[data-testid="child-section-sessions"]')?.getAttribute("aria-selected") === "true"`
      + ` && Boolean(document.querySelector('[data-testid="private-child-profile-header"]'))`
      + ` && Boolean(document.querySelector('[data-testid="button-open-professional-assistant"]'))`
      + ` && Boolean(document.querySelector('[data-testid="button-private-profile-menu"]'))`
      + ` && document.body.innerText.includes(${JSON.stringify(privateChildName)})`,
    "the newly created private patient profile",
  );
  const privateChildId = await browser.evaluate(
    "window.location.pathname.split('/').filter(Boolean).pop()",
  );
  if (!privateChildId) throw new Error("The new-patient quick action did not return a child id");
  fixture.privateChild = { id: privateChildId, name: privateChildName };
  const privateChildren = cleanupIds(fixture).privateChildren;
  if (!privateChildren.includes(privateChildId)) privateChildren.push(privateChildId);
  await writeFixtureJournal(fixture);
  await verifyPrivateDashboardPatientListScroll(baseUrl, browser, fixture, account);

  await dismissWhatsNewEmailPrompt(browser);
  await clickBrowserSelector(
    browser,
    '[data-testid="button-private-profile-menu"]',
    "the private child's actions menu",
  );
  await waitForExpression(
    browser,
    `Boolean(document.querySelector('[data-testid="menu-edit-child"]'))`,
    "the private child edit action",
  );
  await clickBrowserSelector(
    browser,
    '[data-testid="menu-edit-child"]',
    "the private child's edit profile form",
  );
  await waitForExpression(
    browser,
    `Boolean(${visibleQuestionnaireDialogExpression()})`,
    "the private child's clinical profile questionnaire",
  );
  await answerEveryQuestionInActiveDomain(browser, "private profile", '[role="dialog"]');
  const privateAnsweredDomain = await getActiveQuestionnaireDomain(browser, '[role="dialog"]');
  await browser.evaluate(
    `(${visibleQuestionnaireDialogExpression()})?.querySelector('[data-testid="guided-questionnaire-next"]')?.click()`,
  );
  await waitForExpression(
    browser,
    activeQuestionnaireDomainChangedExpression(privateAnsweredDomain, '[role="dialog"]'),
    "the next private profile domain",
  );
  const privateSkippedDomain = await getActiveQuestionnaireDomain(browser, '[role="dialog"]');
  if (!privateSkippedDomain) throw new Error("The private profile did not advance to its next domain");
  await waitForExpression(
    browser,
    `!(${visibleQuestionnaireDialogExpression()})?.querySelector('[data-testid="guided-questionnaire-skip"]')?.disabled`,
    "private profile navigation becoming available after saving",
  );
  await browser.evaluate(
    `(${visibleQuestionnaireDialogExpression()})?.querySelector('[data-testid="guided-questionnaire-skip"]')?.click()`,
  );
  await waitForExpression(
    browser,
    activeQuestionnaireDomainChangedExpression(privateSkippedDomain, '[role="dialog"]'),
    "the private questionnaire advancing past a skipped domain",
  );
  const profileAfterReload =
    `window.location.pathname === "/child/${privateChildId}"`
      + ` && document.readyState === "complete"`
      + ` && Boolean(document.querySelector('[data-testid="private-child-profile-header"]'))`
      + ` && Boolean(document.querySelector('[data-testid="button-open-professional-assistant"]'))`
      + ` && Boolean(document.querySelector('[data-testid="button-private-profile-menu"]'))`
      + ` && document.querySelector('[data-testid="child-section-sessions"]')?.getAttribute("aria-selected") === "true"`
      + ` && document.body.innerText.includes(${JSON.stringify(privateChildName)})`;
  await reloadAndWaitForExpression(
    browser,
    profileAfterReload,
    "the private child profile after a browser reload",
  );
  await waitForStableExpression(
    browser,
    profileAfterReload,
    "the private child profile after a browser reload",
    500,
  );
  await dismissWhatsNewEmailPrompt(browser);
  await clickBrowserSelector(
    browser,
    '[data-testid="button-private-profile-menu"]',
    "the private child's actions menu after reload",
  );
  await waitForExpression(
    browser,
    `Boolean(document.querySelector('[data-testid="menu-edit-child"]'))`,
    "the private child edit action after reload",
  );
  await clickBrowserSelector(
    browser,
    '[data-testid="menu-edit-child"]',
    "the private child's edit profile form after reload",
  );
  await waitForExpression(
    browser,
    `Boolean(${visibleQuestionnaireDialogExpression()})`,
    "the private profile questionnaire after reload",
  );
  await verifyUnansweredDomainCanBeEdited(browser, privateSkippedDomain, "private profile", '[role="dialog"]');
  await browser.evaluate(
    `(${visibleQuestionnaireDialogExpression()})?.querySelector('[data-testid="guided-questionnaire-previous"]')?.click()`,
  );
  await waitForExpression(
    browser,
    activeQuestionnaireDomainChangedExpression(privateSkippedDomain, '[role="dialog"]'),
    "the saved private profile domain after reload",
  );
  const privateAnsweredDomainRestored = await browser.evaluate(`(() => {
    const domain = (${visibleQuestionnaireDialogExpression()})?.querySelector('[data-testid^="guided-questionnaire-domain-"]:not([data-testid="guided-questionnaire-domain-stepper"]):not([data-testid^="guided-questionnaire-domain-step-"])');
    const questions = [...(domain?.querySelectorAll("fieldset") ?? [])];
    return questions.length > 0 && questions.every((question) =>
      question.querySelector('[data-testid^="guided-question-option-"]')?.getAttribute("data-state") === "checked"
    );
  })()`);
  if (!privateAnsweredDomainRestored) {
    throw new Error("The private profile's saved answers did not survive a browser reload");
  }
  await closeQuestionnaireDialog(browser, "reloaded private child profile");
  console.log("[organization-browser-smoke] PASS private profile answers survived reload, resumed at the skipped unfinished domain, and remained editable");
  if (PRIVATE_PROFILE_RESUME_ONLY) return;

  await login(browser, baseUrl, account, "therapist after creating the private patient");

  await browser.send("Page.navigate", { url: `${dashboardUrl}?browser_smoke_reload=${encodeURIComponent(RUN_TAG)}` });
  await openDashboardQuickActions("the dashboard after creating the private patient");

  await browser.evaluate(
    'document.querySelector(\'[data-testid="button-quick-action-iep"]\')?.click()',
  );
  await waitForExpression(
    browser,
    'Boolean(document.querySelector(\'[data-testid="input-quick-action-child-search"]\'))',
    "the תל״א patient picker",
  );
  await waitForExpression(
    browser,
    `Boolean(document.querySelector('[data-testid="button-quick-action-child-${fixture.privateChild.id}"]'))`,
    "the תל״א patient option",
  );
  await browser.evaluate(
    `document.querySelector('[data-testid="button-quick-action-child-${fixture.privateChild.id}"]')?.click()`,
  );
  await waitForExpression(
    browser,
    `Boolean(document.querySelector('[data-testid="quick-action-iep-followup"]')) && document.querySelector('[data-testid="quick-action-iep-followup"]')?.innerText.includes(${JSON.stringify(fixture.privateChild.name)})`,
    "the selected patient in the תל״א quick action",
  );
  await browser.evaluate(
    'document.querySelector(\'[data-testid="button-quick-action-new-iep"]\')?.click()',
  );
  await waitForExpression(
    browser,
    `window.location.pathname === "/child/${fixture.privateChild.id}" && new URLSearchParams(window.location.search).get("action") === "iep" && Boolean(document.querySelector('[data-testid="wizard-profile-step"]'))`,
    "the new תל״א wizard for the selected patient",
  );
  await closeIepWizardDialog(browser, "new תל״א");

  await browser.send("Page.navigate", { url: dashboardUrl });
  await openDashboardQuickActions("the dashboard after the new תל״א flow");
  await browser.evaluate(
    'document.querySelector(\'[data-testid="button-quick-action-iep"]\')?.click()',
  );
  await waitForExpression(
    browser,
    `Boolean(document.querySelector('[data-testid="button-quick-action-child-${fixture.privateChild.id}"]'))`,
    "the existing תל״א patient option",
  );
  await browser.evaluate(
    `document.querySelector('[data-testid="button-quick-action-child-${fixture.privateChild.id}"]')?.click()`,
  );
  await waitForExpression(
    browser,
    'Boolean(document.querySelector(\'[data-testid="button-quick-action-existing-iep"]\'))',
    "the existing תל״א quick action",
  );
  await browser.evaluate(
    'document.querySelector(\'[data-testid="button-quick-action-existing-iep"]\')?.click()',
  );
  await waitForExpression(
    browser,
    `window.location.pathname === "/child/${fixture.privateChild.id}" && new URLSearchParams(window.location.search).get("report") === "1" && document.querySelector('[data-testid="child-section-documents"]')?.getAttribute("aria-selected") === "true"`,
    "the existing תל״א report view for the selected patient",
  );

  await browser.send("Page.navigate", { url: dashboardUrl });
  await openDashboardQuickActions("the dashboard before the parent summary flow");
  const parentSummaryRequestCount = apiRequests.length;
  await browser.evaluate(
    'document.querySelector(\'[data-testid="button-quick-action-parent-summary"]\')?.click()',
  );
  await waitForExpression(
    browser,
    'Boolean(document.querySelector(\'[data-testid="input-quick-action-child-search"]\'))',
    "the parent-summary patient picker",
  );
  await waitForExpression(
    browser,
    `Boolean(document.querySelector('[data-testid="button-quick-action-child-${fixture.privateChild.id}"]'))`,
    "the parent-summary patient option",
  );
  await browser.evaluate(
    `document.querySelector('[data-testid="button-quick-action-child-${fixture.privateChild.id}"]')?.click()`,
  );
  await waitForExpression(
    browser,
    `window.location.pathname === "/dashboard"`
      + ` && Boolean(document.querySelector('[data-testid="input-quick-action-child-search"]'))`
      + ` && document.querySelector('[data-testid="button-quick-action-child-${fixture.privateChild.id}"]')?.disabled === true`
      + ` && document.querySelector('[data-testid="button-quick-action-child-${fixture.privateChild.id}"]')?.innerText.includes("נדרש מפגש מתועד")`,
    "the parent-summary option stays disabled until a session is documented",
  );
  const parentSummaryRequest = apiRequests.slice(parentSummaryRequestCount).find(({ url, postData }) => {
    if (!url.includes("/api/ai-jobs/start") || !postData) return false;
    try {
      const body = JSON.parse(postData);
      return body.operation === "smart_content"
        && body.input?.type === "parent_snapshot"
        && body.childId === fixture.privateChild.id;
    } catch {
      return false;
    }
  });
  if (parentSummaryRequest) {
    throw new Error("The parent-summary quick action started an AI job before a session was documented");
  }
  console.log("[organization-browser-smoke] PASS parent summary stayed blocked without a documented session");

  const dashboardSessionMarkers = [];
  for (const [professionKey, profession] of DASHBOARD_SESSION_PROFESSIONS) {
    await patchProfile(fixture.user.id, { profession });
    await login(
      browser,
      baseUrl,
      account,
      `therapist with the ${profession} profession`,
    );
    await browser.send("Page.navigate", { url: dashboardUrl });
    await openDashboardQuickActions(`the dashboard before the ${profession} session shortcut`);
    await browser.evaluate(
      'document.querySelector(\'[data-testid="button-quick-action-documentation"]\')?.click()',
    );
    await waitForExpression(
      browser,
      'Boolean(document.querySelector(\'[data-testid="button-quick-document-type-session"]\'))',
      `the ${profession} session documentation type picker`,
    );
    await browser.evaluate(
      'document.querySelector(\'[data-testid="button-quick-document-type-session"]\')?.click()',
    );
    await waitForExpression(
      browser,
      'Boolean(document.querySelector(\'[data-testid="input-quick-action-child-search"]\'))',
      `the ${profession} session patient picker`,
    );
    await waitForExpression(
      browser,
      `Boolean(document.querySelector('[data-testid="button-quick-action-child-${fixture.privateChild.id}"]'))`,
      `the ${profession} session patient option`,
    );
    await browser.evaluate(
      `document.querySelector('[data-testid="button-quick-action-child-${fixture.privateChild.id}"]')?.click()`,
    );
    await waitForExpression(
      browser,
      dialogContainsTextExpression(profession),
      `the ${profession} session dialog for the selected patient`,
    );

    const marker = `browser-smoke-session-${professionKey}-${RUN_TAG}`;
    await fillProfessionSessionDocumentation(browser, marker);
    await browser.evaluate(setInputExpression('[role="dialog"][data-state="open"] #session-date', "2026-09-23"));
    await browser.evaluate(setInputExpression('[role="dialog"][data-state="open"] #session-time', "09:17"));
    await browser.evaluate(clickDialogButtonExpression("שלח ל-AI לסידור"));
    await waitForExpression(
      browser,
      dialogContainsButtonExpression("שמור תיעוד מפגש"),
      "the reviewed AI session before saving");
    const structuredSessionBeforeSave = await snapshotProfessionSessionForm(browser);
    const sessionsUrl = `${SUPABASE_URL.replace(/\/$/, "")}/rest/v1/sessions`;
    const stopSessionWriteFailure = await interceptSessionInsertFailure(browser, sessionsUrl);
    let sessionWriteWasIntercepted = false;
    try {
      await browser.evaluate(clickDialogButtonExpression("שמור תיעוד מפגש"));
      try {
        await waitForExpression(
          browser,
          `Boolean(${visibleSessionDialogExpression()}?.querySelector('[data-testid="dashboard-documentation-save-error"]'))`,
          `the failed ${profession} dashboard session documentation save error`,
        );
      } catch (error) {
        const saveState = await browser.evaluate(`(() => ({
          dialogOpen: Boolean(${visibleSessionDialogExpression()}),
          alerts: [...(${visibleSessionDialogExpression()}?.querySelectorAll('[role="alert"]') ?? [])].map((node) => node.textContent?.trim()).filter(Boolean),
          sessionButtons: [...(${visibleSessionDialogExpression()}?.querySelectorAll('[data-testid^="button-session-metric-"]') ?? [])].map((button) => ({
            id: button.getAttribute("data-testid"),
            pressed: button.getAttribute("aria-pressed"),
          })),
          sessionResources: performance.getEntriesByType("resource").map((entry) => entry.name).filter((name) => name.includes("/rest/v1/sessions")).slice(-5),
        }))()`);
        throw new Error(`${error instanceof Error ? error.message : String(error)}; session-save-state=${JSON.stringify(saveState)}`);
      }
    } finally {
      sessionWriteWasIntercepted = await stopSessionWriteFailure();
    }
    if (!sessionWriteWasIntercepted) throw new Error("The browser smoke did not intercept the session insert");
    const retainedSessionDocumentation = await browser.evaluate(
      `(() => { const dialog = ${visibleSessionDialogExpression()}; return Boolean(dialog)`
      + ` && dialog.innerText.includes("שגיאה בשמירת המפגש")`
      + ` && [...dialog.querySelectorAll('input, textarea')].some((field) => field.value.includes(${JSON.stringify(marker)})); })()`,
    );
    if (!retainedSessionDocumentation) {
      throw new Error(`The failed ${profession} dashboard session documentation did not retain the entered values`);
    }
    const failedSessions = await selectRows(
      "sessions",
      `child_id=eq.${fixture.privateChild.id}&select=id,observations`,
    );
    if (failedSessions.some((row) =>
      typeof row.observations === "string" && row.observations.includes(marker)
    )) {
      throw new Error(`The failed ${profession} dashboard session documentation unexpectedly created a row`);
    }
    await browser.evaluate(clickDialogButtonExpression("שמור תיעוד מפגש"));
    await waitForExpression(
      browser,
      dialogContainsTextExpression("התיעוד נשמר"),
      `the saved ${profession} session documentation state`,
    );
    await closeDialog(browser, `saved ${profession} session documentation`, visibleSessionDialogExpression());
    const sessionRows = await selectRows(
      "sessions",
      `child_id=eq.${fixture.privateChild.id}&select=id,child_id,observations&order=created_at.desc&limit=50`,
    );
    const matchingSessions = sessionRows.filter((row) =>
      row.child_id === fixture.privateChild.id
      && typeof row.observations === "string"
      && row.observations.includes(marker),
    );
    if (matchingSessions.length !== 1) {
      throw new Error(`The ${profession} dashboard session documentation saved ${matchingSessions.length} matching rows for the selected patient`);
    }
    const savedSessionId = matchingSessions[0].id;

    await browser.send("Page.navigate", { url: `${baseUrl}/child/${fixture.privateChild.id}` });
    await waitForExpression(
      browser,
      `window.location.pathname === "/child/${fixture.privateChild.id}" && Boolean(document.querySelector('[data-testid="child-section-sessions"]'))`,
      "the private patient's session section",
    );
    await dismissWhatsNewEmailPrompt(browser);
    await clickBrowserSelector(
      browser,
      '[data-testid="child-section-sessions"]',
      "the private patient's sessions tab",
    );
    await waitForExpression(
      browser,
      `window.location.pathname === "/child/${fixture.privateChild.id}"`
        + ` && document.querySelector('[data-testid="child-section-sessions"]')?.getAttribute("aria-selected") === "true"`
        + ` && document.body.innerText.includes(${JSON.stringify(marker)})`
        + ` && Boolean(document.querySelector('[data-testid="private-session-${savedSessionId}"]'))`,
      `the saved ${profession} session on the selected patient's profile`,
    );
    await clickBrowserSelector(
      browser,
      `[data-testid="button-private-session-menu-${savedSessionId}"]`,
      `the ${profession} session actions menu`,
    );
    await waitForExpression(
      browser,
      `Boolean(document.querySelector('[data-testid="menu-edit-private-session-${savedSessionId}"]'))`,
      `the saved ${profession} session actions`,
    );
    await clickBrowserSelector(
      browser,
      `[data-testid="menu-edit-private-session-${savedSessionId}"]`,
      `edit the ${profession} session`,
    );
    await waitForExpression(
      browser,
      dialogContainsTextExpression(profession),
      `the reopened ${profession} session editor`,
    );
    const structuredSessionAfterReopen = await snapshotProfessionSessionForm(browser);
    if (JSON.stringify(structuredSessionAfterReopen) !== JSON.stringify(structuredSessionBeforeSave)) {
      throw new Error(
        `The ${profession} session editor did not restore all structured values after reopening; `
        + `before=${JSON.stringify(structuredSessionBeforeSave)} `
        + `after=${JSON.stringify(structuredSessionAfterReopen)}`,
      );
    }
    await browser.evaluate(clickDialogButtonExpression("שלח ל-AI לסידור"));
    await waitForExpression(
      browser,
      dialogContainsButtonExpression("שמור עדכון"),
      "the reviewed session update");
    await browser.evaluate(clickDialogButtonExpression("שמור עדכון"));
    await waitForExpression(
      browser,
      `(() => {
        const messages = [
          ...[...document.querySelectorAll('[role="dialog"][data-state="open"]')].map((dialog) => dialog.innerText),
          ...[...document.querySelectorAll('[data-sonner-toast]')].map((toast) => toast.innerText),
        ];
        return messages.some((message) => message.includes("התיעוד נשמר") || message.includes("המפגש עודכן בהצלחה"));
      })()`,
      `the unchanged ${profession} session update`,
    );
    await closeDialog(browser, `reopened ${profession} session documentation`, visibleSessionDialogExpression());
    const updatedSessionRows = await selectRows(
      "sessions",
      `child_id=eq.${fixture.privateChild.id}&select=id,child_id,observations&order=created_at.desc&limit=50`,
    );
    const matchingUpdatedSessions = updatedSessionRows.filter((row) =>
      row.id === savedSessionId
      && row.child_id === fixture.privateChild.id
      && typeof row.observations === "string"
      && row.observations.includes(marker),
    );
    if (matchingUpdatedSessions.length !== 1) {
      throw new Error(`Saving the reopened ${profession} session did not keep exactly one row for the selected patient`);
    }
    dashboardSessionMarkers.push({ profession, marker, id: savedSessionId });
  }

  const [childProfileProfessionKey, childProfileProfession] = DASHBOARD_SESSION_PROFESSIONS[0];
  await patchProfile(fixture.user.id, { profession: childProfileProfession });
  await login(browser, baseUrl, account, `therapist with the ${childProfileProfession} profession for child-profile session checks`);
  await browser.send("Page.navigate", { url: `${baseUrl}/child/${fixture.privateChild.id}` });
  await waitForExpression(
    browser,
    `window.location.pathname === "/child/${fixture.privateChild.id}"`
      + ` && Boolean(document.querySelector('[data-testid="private-child-profile-header"]'))`
      + ` && Boolean(document.querySelector('[data-testid="button-open-professional-assistant"]'))`
      + ` && Boolean(document.querySelector('[data-testid="button-private-profile-menu"]'))`
      + ` && Boolean(document.querySelector('[data-testid="child-section-picker"]'))`,
    "the disposable child's profile section",
  );
  await waitForExpression(
    browser,
    `window.location.pathname === "/child/${fixture.privateChild.id}"`
      + ` && document.querySelector('[data-testid="child-section-sessions"]')?.getAttribute("aria-selected") === "true"`
      + ` && document.body.innerText.includes(${JSON.stringify(fixture.privateChild.name)})`
      + ` && Boolean(document.querySelector('[data-testid="button-private-profile-menu"]'))`,
    "the disposable child's profile quick actions",
  );
  await browser.evaluate(`(() => {
    const button = document.querySelector('[data-testid="button-open-child-session-list"]');
    if (!button) throw new Error("New session action not found in the child session section");
    button.click();
  })()`);
  await waitForExpression(
    browser,
    dialogContainsTextExpression(childProfileProfession),
    `the ${childProfileProfession} session dialog opened from the child profile`,
  );

  const childProfileMarker = `browser-smoke-child-profile-session-${childProfileProfessionKey}-${RUN_TAG}`;
  fixture.privateSessionMarkers ??= [];
  fixture.privateSessionMarkers.push(childProfileMarker);
  await writeFixtureJournal(fixture);
  await fillProfessionSessionDocumentation(browser, childProfileMarker);
  await browser.evaluate(setInputExpression("#session-date", "2026-09-24"));
  await browser.evaluate(setInputExpression("#session-time", "10:23"));
  await browser.evaluate(clickDialogButtonExpression("שלח ל-AI לסידור"));
  await waitForExpression(browser,
    dialogContainsButtonExpression("שמור תיעוד מפגש"),
    "the reviewed child-profile session before saving");
  const childProfileSessionBeforeSave = await snapshotProfessionSessionForm(browser);
  const sessionsUrl = `${SUPABASE_URL.replace(/\/$/, "")}/rest/v1/sessions`;
  const stopSessionWriteFailure = await interceptSessionInsertFailure(browser, sessionsUrl);
  let sessionWriteWasIntercepted = false;
  try {
    await browser.evaluate(clickDialogButtonExpression("שמור תיעוד מפגש"));
    try {
      await waitForExpression(
        browser,
        `Boolean(${visibleSessionDialogExpression()}) && Boolean(${visibleSessionDialogExpression()}?.querySelector('[data-testid="dashboard-documentation-save-error"]'))`,
        `the failed ${childProfileProfession} child-profile session save error`,
      );
    } catch (error) {
      const saveState = await browser.evaluate(`JSON.stringify((() => {
        const dialog = ${visibleSessionDialogExpression()};
        return {
          url: window.location.href,
          dialogOpen: Boolean(dialog),
          dialogText: dialog?.innerText?.slice(0, 1200) || "",
          saveErrors: [...document.querySelectorAll('[data-testid*="save-error"]')].map((node) => ({
            testId: node.getAttribute("data-testid"),
            text: node.textContent?.trim(),
          })),
          alerts: [...document.querySelectorAll('[role="alert"]')].map((node) => node.textContent?.trim()).filter(Boolean),
          saveButtons: [...(dialog?.querySelectorAll('button') ?? [])]
            .filter((button) => /שמור|שומר/.test(button.textContent || ""))
            .map((button) => ({ text: button.textContent?.trim(), disabled: button.disabled })),
          sessionResources: performance.getEntriesByType("resource")
            .filter((entry) => entry.name.includes("/rest/v1/sessions"))
            .slice(-5)
            .map((entry) => ({ name: entry.name, responseStatus: entry.responseStatus })),
        };
      })())`);
      throw new Error(`${error instanceof Error ? error.message : String(error)}; child-profile-session-save-state=${saveState}`);
    }
  } finally {
    sessionWriteWasIntercepted = await stopSessionWriteFailure();
  }
  if (!sessionWriteWasIntercepted) throw new Error("The browser smoke did not intercept the child-profile session insert");
  const childProfileSessionAfterFailure = await snapshotProfessionSessionForm(browser);
  if (JSON.stringify(childProfileSessionAfterFailure) !== JSON.stringify(childProfileSessionBeforeSave)) {
    throw new Error(`The failed ${childProfileProfession} child-profile session save did not retain every entered value`);
  }
  const childProfileMarkerFilter = `observations=ilike.*${encodeURIComponent(childProfileMarker)}*`;
  const failedChildProfileRows = await selectRows(
    "sessions",
    `select=id,child_id,observations&${childProfileMarkerFilter}`,
  );
  if (failedChildProfileRows.length !== 0) {
    throw new Error("The failed child-profile session save unexpectedly created a session row");
  }

  await browser.evaluate(clickDialogButtonExpression("שמור תיעוד מפגש"));
  await waitForExpression(
    browser,
    dialogContainsTextExpression("התיעוד נשמר"),
    `the retried ${childProfileProfession} child-profile session`,
  );
  await closeDialog(browser, "saved child-profile session documentation", visibleSessionDialogExpression());
  const retriedChildProfileRows = await selectRows(
    "sessions",
    `select=id,child_id,observations&${childProfileMarkerFilter}`,
  );
  if (
    retriedChildProfileRows.length !== 1
    || retriedChildProfileRows[0].child_id !== fixture.privateChild.id
  ) {
    throw new Error(
      `The child-profile session retry created ${retriedChildProfileRows.length} matching rows or attached the session to the wrong child`,
    );
  }

  const documentationTypes = [
    ["observation", "תצפיות —"],
    ["parent-conversation", "שיחת הורים —"],
  ];
  browser = await restartBrowser();
  const documentationMarkers = {
    observation: `browser-smoke-observation-${RUN_TAG}`,
    "parent-conversation": `browser-smoke-parent-conversation-${RUN_TAG}`,
  };
  for (const [type, title] of documentationTypes) {
    await browser.send("Page.navigate", { url: dashboardUrl });
    await openDashboardQuickActions(`the dashboard before ${type} documentation`);
    await browser.evaluate(
      'document.querySelector(\'[data-testid="button-quick-action-documentation"]\')?.click()',
    );
    await waitForExpression(
      browser,
      `Boolean(document.querySelector('[data-testid="button-quick-document-type-${type}"]'))`,
      `${type} documentation type picker`,
    );
    await browser.evaluate(
      `document.querySelector('[data-testid="button-quick-document-type-${type}"]')?.click()`,
    );
    await waitForExpression(
      browser,
      'Boolean(document.querySelector(\'[data-testid="input-quick-action-child-search"]\'))',
      `${type} documentation patient picker`,
    );
    await waitForExpression(
      browser,
      `Boolean(document.querySelector('[data-testid="button-quick-action-child-${fixture.privateChild.id}"]'))`,
      `${type} documentation patient option`,
    );
    await browser.evaluate(
      `document.querySelector('[data-testid="button-quick-action-child-${fixture.privateChild.id}"]')?.click()`,
    );
    const observationDialog = visibleObservationDialogExpression();
    const parentConversationDialog = visibleParentConversationDialogExpression();
    const selectedPatientDialogExpression = type === "observation"
      ? `Boolean(${observationDialog})`
        + ` && ${observationDialog}?.innerText.includes(${JSON.stringify(title)})`
        + ` && ${observationDialog}?.innerText.includes(${JSON.stringify(fixture.privateChild.name)})`
      : `Boolean(${parentConversationDialog})`
        + ` && ${parentConversationDialog}?.innerText.includes(${JSON.stringify(title)})`
        + ` && ${parentConversationDialog}?.innerText.includes(${JSON.stringify(fixture.privateChild.name)})`;
    await waitForExpression(
      browser,
      selectedPatientDialogExpression,
      `${type} documentation dialog for the selected patient`,
    );

    const marker = documentationMarkers[type];
    if (type === "observation") {
      await browser.evaluate(setInputExpression("#initial-observation-0", marker));
      await browser.evaluate(clickDialogButtonExpression("שמירת תצפית"));
      await waitForExpression(
        browser,
        `!${visibleObservationDialogExpression()}`,
        "the saved observation documentation dialog to close",
      );
      const childRows = await selectRows(
        "children",
        `id=eq.${fixture.privateChild.id}&select=id,initial_observation`,
      );
      if (
        childRows.length !== 1
        || childRows[0].id !== fixture.privateChild.id
        || !childRows[0].initial_observation?.includes(marker)
      ) {
        throw new Error("The dashboard observation documentation was not saved to the selected patient");
      }
    } else {
      await browser.evaluate(setInputExpression("#parent-conversation-date", "2026-09-23"));
      await browser.evaluate('document.querySelector("#parent-conversation-phone")?.click()');
      await browser.evaluate(setInputExpression("#parent-conversation-notes", marker));
      await browser.evaluate(clickDialogButtonExpression("שמירת שיחה"));
      await waitForExpression(
        browser,
        `!${visibleParentConversationDialogExpression()}`,
        "the saved parent conversation documentation dialog to close",
      );
      const childRows = await selectRows(
        "children",
        `id=eq.${fixture.privateChild.id}&select=id,parent_conversation_date,parent_conversation_method,parent_conversation_notes`,
      );
      if (
        childRows.length !== 1
        || childRows[0].id !== fixture.privateChild.id
        || childRows[0].parent_conversation_date !== "2026-09-23"
        || childRows[0].parent_conversation_method !== "phone"
        || childRows[0].parent_conversation_notes !== marker
      ) {
        throw new Error("The dashboard parent conversation documentation was not saved to the selected patient");
      }
    }
  }

  const dashboardAfterDocumentationReload =
    `window.location.pathname === "/dashboard" && Boolean(document.querySelector('[data-testid="private-dashboard-card-tools"]'))`;
  await reloadAndWaitForExpression(
    browser,
    dashboardAfterDocumentationReload,
    "the dashboard after documentation reload",
  );
  await waitForStableExpression(
    browser,
    dashboardAfterDocumentationReload,
    "the dashboard after documentation reload",
    500,
  );
  await browser.send("Page.navigate", { url: `${baseUrl}/child/${fixture.privateChild.id}` });
  await waitForExpression(
    browser,
    `window.location.pathname === "/child/${fixture.privateChild.id}" && Boolean(document.querySelector('[data-testid="child-section-sessions"]'))`,
    "the private patient's session section after reload",
  );
  await browser.evaluate(
    'document.querySelector(\'[data-testid="child-section-sessions"]\')?.click()',
  );
  await waitForExpression(
    browser,
    `window.location.pathname === "/child/${fixture.privateChild.id}" && ${dashboardSessionMarkers
      .map(({ marker }) => `document.body.innerText.includes(${JSON.stringify(marker)})`)
      .join(" && ")}`,
    "all profession-specific session documentation after a browser reload",
  );

  for (const [type, title] of documentationTypes) {
    await browser.send("Page.navigate", { url: dashboardUrl });
    await openDashboardQuickActions(`the dashboard before reloading ${type} documentation`);
    await browser.evaluate(
      'document.querySelector(\'[data-testid="button-quick-action-documentation"]\')?.click()',
    );
    await waitForExpression(
      browser,
      `Boolean(document.querySelector('[data-testid="button-quick-document-type-${type}"]'))`,
      `${type} documentation type picker after reload`,
    );
    await browser.evaluate(
      `document.querySelector('[data-testid="button-quick-document-type-${type}"]')?.click()`,
    );
    await waitForExpression(
      browser,
      `Boolean(document.querySelector('[data-testid="button-quick-action-child-${fixture.privateChild.id}"]'))`,
      `${type} documentation patient option after reload`,
    );
    await browser.evaluate(
      `document.querySelector('[data-testid="button-quick-action-child-${fixture.privateChild.id}"]')?.click()`,
    );
    await waitForExpression(
      browser,
      dialogContainsTextExpression(title),
      `${type} documentation dialog after reload`,
    );
    const marker = documentationMarkers[type];
    const visibleAfterReload = type === "observation"
      ? `document.querySelector("#initial-observation-0")?.value.includes(${JSON.stringify(marker)})`
      : `document.querySelector("#parent-conversation-notes")?.value === ${JSON.stringify(marker)}`;
    await waitForExpression(
      browser,
      visibleAfterReload,
      `${type} saved documentation content after reload`,
    );
    await closeDialog(
      browser,
      `${type} documentation after reload`,
      type === "observation"
        ? visibleObservationDialogExpression()
        : visibleParentConversationDialogExpression(),
    );
  }
}

async function runPrivateDashboardViewportSmoke(baseUrl, browser) {
  const setMobileViewport = (height) => browser.send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height,
    deviceScaleFactor: 1,
    mobile: true,
  });

  await setMobileViewport(844);
  await browser.send("Page.navigate", { url: `${baseUrl}/dashboard` });
  await waitForExpression(
    browser,
    'window.location.pathname === "/dashboard"'
      + ' && Boolean(document.querySelector(\'[data-testid="private-dashboard-section-cards"]\'))'
      + ' && Boolean(document.querySelector(\'[data-testid="private-dashboard-quick-summary"]\'))',
    "the signed-in private dashboard on a 390×844 phone viewport",
  );
  await dismissWhatsNewEmailPrompt(browser);
  await waitForStableExpression(
    browser,
    'Boolean(document.querySelector(\'[data-testid="private-dashboard-quick-summary"]\'))'
      + ' && [...document.querySelectorAll(\'[data-testid^="private-dashboard-card-"]\')]'
        + '.length === 4',
    "the collapsed private dashboard and quick summary",
    300,
  );

  const collapsedLayout = await browser.evaluate(`(() => {
    const root = document.documentElement;
    const summary = document.querySelector('[data-testid="private-dashboard-quick-summary"]');
    const header = document.querySelector('header.safe-top');
    const main = document.querySelector('main');
    const summaryRect = summary?.getBoundingClientRect();
    const headerStyle = header ? getComputedStyle(header) : null;
    const mainStyle = main ? getComputedStyle(main) : null;
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      visualViewportHeight: window.visualViewport?.height ?? null,
      documentHeight: Math.max(root.scrollHeight, document.body.scrollHeight),
      documentClientHeight: root.clientHeight,
      scrollY: window.scrollY,
      summaryVisible: Boolean(summaryRect && summaryRect.top >= 0 && summaryRect.bottom <= window.innerHeight),
      allCollapsed: [...document.querySelectorAll('[data-testid^="private-dashboard-card-"]')]
        .every((card) => card.getAttribute('aria-expanded') === 'false'),
      viewportFitCover: document.querySelector('meta[name="viewport"]')?.content.includes('viewport-fit=cover') ?? false,
      safeTopPadding: headerStyle ? parseFloat(headerStyle.paddingTop) : 0,
      safeBottomPadding: mainStyle ? parseFloat(mainStyle.paddingBottom) : 0,
    };
  })()`);
  if (
    collapsedLayout.width !== 390
    || collapsedLayout.height !== 844
    || collapsedLayout.documentHeight > collapsedLayout.documentClientHeight + 1
    || !collapsedLayout.summaryVisible
    || !collapsedLayout.allCollapsed
  ) {
    throw new Error(`Private dashboard does not fit the 390×844 phone viewport: ${JSON.stringify(collapsedLayout)}`);
  }
  if (
    !collapsedLayout.viewportFitCover
    || collapsedLayout.safeTopPadding < 8
    || collapsedLayout.safeBottomPadding < 16
  ) {
    throw new Error(`Private dashboard is missing its PWA safe-area spacing: ${JSON.stringify(collapsedLayout)}`);
  }

  // iOS browser chrome reduces the visible area without changing the CSS
  // viewport width. Chromium cannot render iOS chrome, so repeat the layout
  // with the same reduced viewport height and verify native page scrolling.
  await setMobileViewport(744);
  const shortenedViewport = await browser.evaluate(`(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
    visualViewportHeight: window.visualViewport?.height ?? null,
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
  }))()`);
  if (
    shortenedViewport.width !== 390
    || shortenedViewport.height !== 744
    || shortenedViewport.visualViewportHeight !== 744
  ) {
    throw new Error(`The reduced PWA viewport was not applied: ${JSON.stringify(shortenedViewport)}`);
  }

  await setMobileViewport(580);
  await browser.evaluate(
    'document.querySelector(\'[data-testid="private-dashboard-card-tools"]\')?.click()',
  );
  await waitForExpression(
    browser,
    'document.querySelector(\'[data-testid="private-dashboard-card-tools"]\')?.getAttribute("aria-expanded") === "true"'
      + ' && Boolean(document.querySelector(\'[data-testid="private-dashboard-active-panel"]\'))',
    "the open dashboard area on a short mobile viewport",
  );
  const expandedLayout = await browser.evaluate(`(() => {
    const root = document.documentElement;
    const panel = document.querySelector('[data-testid="private-dashboard-active-panel"]');
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      scrollHeight: Math.max(root.scrollHeight, document.body.scrollHeight),
      clientHeight: root.clientHeight,
      rootOverflowY: getComputedStyle(root).overflowY,
      bodyOverflowY: getComputedStyle(document.body).overflowY,
      panelBottom: panel?.getBoundingClientRect().bottom ?? 0,
    };
  })()`);
  if (
    expandedLayout.width !== 390
    || expandedLayout.height !== 580
    || expandedLayout.scrollHeight <= expandedLayout.clientHeight
    || expandedLayout.rootOverflowY === "hidden"
    || expandedLayout.bodyOverflowY === "hidden"
  ) {
    throw new Error(`The open dashboard area did not provide normal page scrolling: ${JSON.stringify(expandedLayout)}`);
  }
  await browser.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)");
  await new Promise((resolve) => setTimeout(resolve, 100));
  const scrolledToPanel = await browser.evaluate(`(() => {
    const panel = document.querySelector('[data-testid="private-dashboard-active-panel"]');
    const rect = panel?.getBoundingClientRect();
    return {
      scrollY: window.scrollY,
      panelVisible: Boolean(rect && rect.top < window.innerHeight && rect.bottom > 0),
    };
  })()`);
  if (scrolledToPanel.scrollY <= 0 || !scrolledToPanel.panelVisible) {
    throw new Error(`The opened dashboard area could not be reached by page scrolling: ${JSON.stringify(scrolledToPanel)}`);
  }
  console.log("[organization-browser-smoke] PASS signed-in private dashboard fits 390×844 with all four areas closed and summary visible; safe-area spacing and reduced PWA viewport checked; opened area remains reachable by normal scrolling");
}

async function runSessionProgressChartSummariesSmoke(baseUrl, browser, fixture) {
  await browser.send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await browser.send("Page.navigate", {
    url: `${baseUrl}/child/${fixture.privateChild.id}?section=sessions`,
  });
  await waitForExpression(
    browser,
    `window.location.pathname === "/child/${fixture.privateChild.id}"`
      + ` && Boolean(document.querySelector('[data-testid="button-open-professional-assistant"]'))`,
    "the authenticated child session screen on a 390×844 phone viewport",
  );
  await browser.evaluate(
    'document.querySelector(\'[data-testid="button-open-professional-assistant"]\')?.click()',
  );
  await waitForExpression(
    browser,
    'Boolean(document.querySelector(\'[data-testid="overview-tab-trends"]\'))',
    "the child progress trends panel",
  );
  await browser.evaluate(
    'document.querySelector(\'[data-testid="overview-tab-trends"]\')?.click()',
  );
  await waitForExpression(
    browser,
    'Boolean(document.querySelector(\'[data-testid="session-progress-chart-data-range"]\'))'
      + ' && document.querySelectorAll(\'[data-testid^="session-progress-chart-metric-summary-"]\').length === 3',
    "all three metric summaries in the child progress chart",
  );

  const summaries = await browser.evaluate(`(() => {
    const root = document.documentElement;
    const items = [...document.querySelectorAll('[data-testid^="session-progress-chart-metric-summary-"]')];
    return {
      viewportWidth: window.innerWidth,
      documentWidth: Math.max(root.scrollWidth, document.body.scrollWidth),
      summaries: items.map((item) => {
        const rect = item.getBoundingClientRect();
        return {
          text: item.textContent?.trim() ?? "",
          clientWidth: item.clientWidth,
          scrollWidth: item.scrollWidth,
          left: rect.left,
          right: rect.right,
        };
      }),
    };
  })()`);
  const expectedSummaries = [
    "שיתוף פעולה: 3 נקודות תקינות · טווח תאריכים: 20/08/2026–22/08/2026",
    "מיקוד: 3 נקודות תקינות · טווח תאריכים: 20/08/2026–22/08/2026",
    "התקדמות: 3 נקודות תקינות · טווח תאריכים: 20/08/2026–22/08/2026",
  ];
  const summaryText = summaries.summaries.map(({ text }) => text);
  if (
    summaries.viewportWidth !== 390
    || summaries.documentWidth > summaries.viewportWidth
    || summaries.summaries.length !== expectedSummaries.length
    || expectedSummaries.some((expected) => !summaryText.includes(expected))
    || summaries.summaries.some((item) =>
      item.clientWidth <= 0
      || item.scrollWidth > item.clientWidth + 1
      || item.left < -1
      || item.right > summaries.viewportWidth + 1
    )
  ) {
    throw new Error(
      `Child chart summaries were clipped or caused horizontal overflow at 390px: ${JSON.stringify(summaries)}`,
    );
  }
  console.log(
    "[organization-browser-smoke] PASS authenticated child progress chart showed all metric counts and date ranges without clipping or horizontal overflow at 390px",
  );
}

async function createEcologicalDraftMock(fixture) {
  const bundlePath = join(tmpdir(), `stepup-eco-candidates-${process.pid}-${Date.now()}.mjs`);
  execFileSync("pnpm", [
    "--filter", "@workspace/api-server", "exec", "esbuild",
    "src/lib/ecological-knowledge.ts",
    "--bundle", "--platform=node", "--format=esm",
    `--outfile=${bundlePath}`,
  ], { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
  try {
    const { candidatesFor } = await import(`${pathToFileURL(bundlePath).href}?run=${encodeURIComponent(RUN_TAG)}`);
    const candidates = candidatesFor([fixture.ecologicalContribution], 3, "special_ed_kindergarten");
    if (candidates.some((candidate) =>
      candidate.profession !== "occupational_therapist" || candidate.ageMin > 3 || candidate.ageMax < 3,
    )) throw new Error("The age-three draft mock contains an unapproved profession or age range");
    const goalCandidate = candidates[0];
    const objectiveCandidate = candidates.find((candidate) =>
      candidate.id !== goalCandidate?.id
      && candidate.profession === goalCandidate?.profession
      && candidate.domainId === goalCandidate?.domainId
      && candidate.ageMin <= 3 && candidate.ageMax >= 3,
    );
    if (!goalCandidate || !objectiveCandidate) throw new Error("No approved age-three goal and objective were generated");
    const environments = [
      { id: "table_games", label: "משחקי שולחן" }, { id: "yard", label: "חצר" },
      { id: "group_meeting", label: "מפגש קבוצתי" }, { id: "meal", label: "ארוחה" },
      { id: "workshop_art", label: "סדנה ויצירה" }, { id: "toilets", label: "שירותים" },
      { id: "free_symbolic_play", label: "משחק חופשי וסמלי" }, { id: "transitions", label: "מעברים" },
      { id: "therapy_adapted_teaching", label: "טיפול והוראה מותאמת" },
      { id: "nonroutine_activities", label: "פעילויות לא שגרתיות" },
    ];
    const measure = "ב־4 מתוך 5 הזדמנויות";
    return (body) => {
      if (body.action !== "draft" || body.sourceIds?.length !== 1
        || body.sourceIds[0] !== fixture.ecologicalContribution.id) return null;
      return {
        content: {
          schemaVersion: 1, configVersion: 0, educationalSettingType: "special_ed_kindergarten",
          context: {}, sources: [fixture.ecologicalContribution], environments,
          child: { name: fixture.child.name, age: 3 }, gaps: [], overarchingGoals: [], candidates,
          goals: [{
            candidateId: goalCandidate.id, timeline: "עד הערכת אמצע שנה", evaluation: measure,
            environmentIds: ["therapy_adapted_teaching"],
            objectives: [{ candidateId: objectiveCandidate.id, timeline: "עד הערכת אמצע שנה", evaluation: measure }],
          }],
        },
        expectedVersion: 0,
      };
    };
  } finally {
    await rm(bundlePath, { force: true });
  }
}

async function runEcologicalAgeThreeBrowserSmoke(baseUrl, fixture) {
  const browser = await launchChromium();
  const client = browser.client;
  const route = `/organization/${fixture.organization.id}/child/${fixture.child.id}`;
  try {
    await client.send("Page.enable");
    await client.send("Runtime.enable");
    await client.send("Network.enable");
    await login(client, baseUrl, { ...fixture.managerUser, organizationId: fixture.organization.id }, "age-three TALA manager");
    await client.send("Page.navigate", { url: `${baseUrl}${route}` });
    await waitForExpression(
      client,
      `window.location.pathname === ${JSON.stringify(route)} && Boolean(document.querySelector('[data-testid="organization-child-record-tabs"]'))`,
      "the isolated three-year-old's organization record",
    );
    await dismissWhatsNewEmailPrompt(client);
    await clickBrowserSelector(
      client,
      '[data-testid="organization-tab-programs"]',
      "the child's programs tab",
    );
    await waitForExpression(
      client,
      `document.querySelector('[data-testid="organization-tab-programs"]')?.getAttribute("aria-selected") === "true"`
        + ` && document.querySelector('[data-testid="organization-programs-tab"]')?.hidden === false`,
      "the child's programs tab to become active",
    );
    await clickBrowserSelector(
      client,
      '[data-testid="organization-program-tab-ecological"]',
      "the child's ecological TALA program",
    );
    await waitForExpression(
      client,
      `document.querySelector('[data-testid="organization-program-tab-ecological"]')?.getAttribute("aria-selected") === "true"`
        + ` && document.querySelector('[data-testid="section-organization-ecological-iep"]')?.hidden === false`
        + ` && !document.querySelector('[data-testid="eco-loading"]')`
        + ` && Boolean(document.querySelector('[data-testid="tab-eco-plan"]'))`,
      "the age-three ecological plan controls",
    );
    await waitForExpression(
      client,
      `document.querySelector('[data-testid="text-eco-term"]')?.textContent?.includes(${JSON.stringify(fixture.ecologicalSchoolYear)})`
        + ` && document.querySelector('[data-testid="select-eco-period"]')?.value === ${JSON.stringify(fixture.ecologicalPeriod)}`,
      "the isolated child's school year and period",
    );
    await client.evaluate('document.querySelector(\'[data-testid="tab-eco-plan"]\')?.click()');
    const source = `[data-testid="checkbox-source-${fixture.ecologicalContribution.id}"]`;
    await waitForExpression(client, `Boolean(document.querySelector(${JSON.stringify(source)}))`, "the approved age-three observation");
    await client.evaluate(`document.querySelector(${JSON.stringify(source)})?.click()`);
    await client.evaluate('document.querySelector(\'[data-testid="button-generate-draft"]\')?.click()');
    await waitForExpression(
      client,
      `Boolean(document.querySelector('[data-testid="goal-row-0"]'))`
        + ` && Boolean(document.querySelector('[data-testid="select-objective-0-0"]')?.value)`,
      "the approved age-three goal and objective",
    );
    const selection = await client.evaluate(`(() => {
      const row = document.querySelector('[data-testid="goal-row-0"]');
      const objective = row?.querySelector('[data-testid="select-objective-0-0"]');
      return {
        goal: (row?.querySelector("strong")?.textContent?.trim() || "").replace(/^\\d+\\.\\s*/, ""),
        objectiveId: objective?.value || "",
        objectiveText: objective?.selectedOptions?.[0]?.textContent?.trim() || "",
      };
    })()`);
    if (!selection.goal || !selection.objectiveId || !selection.objectiveText) {
      throw new Error(`Age-three approved goal/objective are missing in the draft: ${JSON.stringify(selection)}`);
    }
    await client.evaluate('document.querySelector(\'[data-testid="button-save-plan-draft"]\')?.click()');
    await waitForExpression(
      client,
      'document.querySelector(\'[data-testid="status-plan"]\')?.textContent?.includes("הטיוטה נשמרה כגרסה חדשה")',
      "the saved age-three TALA draft",
    );
    const plans = await selectRows(
      "organization_ecological_plans",
      `organization_id=eq.${fixture.organization.id}&child_id=eq.${fixture.child.id}`
        + `&school_year=eq.${encodeURIComponent(fixture.ecologicalSchoolYear)}`
        + `&period=eq.${fixture.ecologicalPeriod}&select=id,status,content`,
    );
    if (plans.length !== 1 || plans[0].status !== "draft") {
      throw new Error(`Expected one saved isolated age-three TALA draft; found ${plans.length}`);
    }
    const content = plans[0].content;
    const goal = content.goals?.[0];
    const goalCandidate = content.candidates?.find((candidate) => candidate.id === goal?.candidateId);
    const objective = goal?.objectives?.[0];
    const objectiveCandidate = content.candidates?.find((candidate) => candidate.id === objective?.candidateId);
    if (
      goalCandidate?.goal !== selection.goal
      || objective?.candidateId !== selection.objectiveId
      || !selection.objectiveText.endsWith(objectiveCandidate?.goal ?? "")
      || [goalCandidate, objectiveCandidate].some((candidate) =>
        !candidate || candidate.profession !== "occupational_therapist" || candidate.ageMin > 3 || candidate.ageMax < 3,
      )
    ) throw new Error("The database did not retain the approved age-three goal and objective");

    await client.evaluate('document.querySelector(\'[data-testid="tab-eco-history"]\')?.click()');
    const reopen = `[data-testid="button-reopen-plan-${plans[0].id}"]`;
    await waitForExpression(client, `Boolean(document.querySelector(${JSON.stringify(reopen)}))`, "the saved TALA version");
    await client.evaluate(`document.querySelector(${JSON.stringify(reopen)})?.click()`);
    await waitForExpression(
      client,
      `document.querySelector('[data-testid="goal-row-0"]')?.querySelector("strong")?.textContent?.includes(${JSON.stringify(selection.goal)})`
        + ` && document.querySelector('[data-testid="select-objective-0-0"]')?.value === ${JSON.stringify(selection.objectiveId)}`,
      "the goal and objective after reopening the saved plan",
    );
    console.log("[organization-browser-smoke] PASS isolated age-three goal and objective saved and reopened");
  } finally {
    await browser.close();
  }
}

async function runBrowser(baseUrl, fixture, iepAiMock) {
  if (ECOLOGICAL_AGE_THREE_ONLY) {
    await runEcologicalAgeThreeBrowserSmoke(baseUrl, fixture);
    return;
  }
  let browser = await launchChromium();
  let managerBrowser;
  const requests = new Set();
  const organizationChildPrivateTableRequests = new Set();
  const apiRequests = [];
  const responses = [];
  const browserErrors = [];
  const attachBrowserListeners = async () => {
    browser.client.on("Network.requestWillBeSent", ({ request, documentURL }) => {
      if (request?.url) {
        requests.add(request.url);
        apiRequests.push({ url: request.url, postData: request.postData });
        try {
          const requestPath = new URL(request.url).pathname;
          const pagePath = new URL(documentURL).pathname;
          if (
            /^\/organization\/[^/]+\/child\/[^/]+\/?$/.test(pagePath)
            && /\/rest\/v1\/children(?:\/|$)/.test(requestPath)
          ) {
            organizationChildPrivateTableRequests.add(requestPath);
          }
        } catch {
          // Non-HTTP navigations are not relevant to this privacy audit.
        }
      }
    });
    browser.client.on("Network.responseReceived", ({ response, requestId }) => {
      if (response?.url) responses.push({ url: response.url, status: response.status, requestId });
    });
    browser.client.on("Runtime.exceptionThrown", ({ exceptionDetails }) => {
      browserErrors.push(exceptionDetails?.text || "browser exception");
    });
    browser.client.on("Log.entryAdded", ({ entry }) => {
      if (
        entry?.level === "error"
        && !/WebSocket connection.*502/.test(entry.text || "")
        // Expected authorization and conflict probes are asserted directly
        // from their API responses; Chromium also reports them as console
        // errors even though the protected route is behaving correctly.
        && !/Failed to load resource: the server responded with a status of (?:401|403|404|409)\b/.test(entry.text || "")
        // 5xx response paths are reported separately from Network events
        // below, which distinguishes the smoke's deliberate 503 injections.
        && !/Failed to load resource: the server responded with a status of 5\d\d\b/.test(entry.text || "")
      ) {
        browserErrors.push(entry.text || "browser error");
      }
    });
    await browser.client.send("Page.enable");
    await browser.client.send("Runtime.enable");
    await browser.client.send("Network.enable");
    await browser.client.send("Log.enable");
  };
  await attachBrowserListeners();
  try {
    const browserUser = { ...fixture.user, organizationId: fixture.organization.id };
    const restartForDashboardDocumentation = async () => {
      await browser.close();
      browser = await launchChromium();
      browserErrors.splice(0, browserErrors.length);
      await attachBrowserListeners();
      await login(browser.client, baseUrl, browserUser, "therapist for dashboard documentation checks");
      return browser.client;
    };
    await login(browser.client, baseUrl, browserUser, "therapist");
    if (SESSION_PROGRESS_CHART_SUMMARIES_ONLY) {
      await runSessionProgressChartSummariesSmoke(baseUrl, browser.client, fixture);
      return;
    }
    if (PRIVATE_DASHBOARD_VIEWPORT_ONLY) {
      await runPrivateDashboardViewportSmoke(baseUrl, browser.client);
      return;
    }
    if (!ORGANIZATION_PROFILE_RESUME_ONLY) {
      await runDashboardQuickActionsSmoke(
        baseUrl,
        browser.client,
        fixture,
        apiRequests,
        browserUser,
        restartForDashboardDocumentation,
      );
    }
    if (DASHBOARD_ONLY || PRIVATE_PROFILE_RESUME_ONLY) {
      console.log(PRIVATE_PROFILE_RESUME_ONLY
        ? "[organization-browser-smoke] PASS private profile resume isolated run"
        : "[organization-browser-smoke] PASS dashboard quick actions isolated run");
      return;
    }
    await patchProfile(fixture.user.id, { profession: "ריפוי בעיסוק" });
    await browser.close();
    browser = await launchChromium();
    browserErrors.splice(0, browserErrors.length);
    await attachBrowserListeners();
    await login(browser.client, baseUrl, browserUser, "therapist for organization profile checks");
    await browser.client.send("Page.navigate", { url: `${baseUrl}/organization` });
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="button-enter-organization-${fixture.organization.id}"]'))`,
      "the seeded organization",
    );
    await waitForStableExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="button-enter-organization-${fixture.organization.id}"]'))`,
      "the seeded organization list",
      500,
    );
    // The private dashboard can query private children during login redirect.
    // Wait for the organization list to settle, then clear requests so the child
    // audit only observes the organization flow.
    requests.clear();
    await browser.client.evaluate(
      `document.querySelector('[data-testid="button-enter-organization-${fixture.organization.id}"]')?.click()`,
    );
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="link-open-organization-patient-${fixture.child.id}"]'))`,
      "the assigned organization child",
    );
    await waitForStableExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="link-open-organization-patient-${fixture.child.id}"]'))`,
      "the assigned organization child list",
      500,
    );
    // Scope this assertion to the organization child route, not dashboard or list startup requests.
    requests.clear();
    const onlyAssignedChild = await browser.client.evaluate(
      `Boolean(document.querySelector('[data-testid="link-open-organization-patient-${fixture.child.id}"]')) && !document.querySelector('[data-testid="link-open-organization-patient-${fixture.otherChild.id}"]')`,
    );
    if (!onlyAssignedChild) {
      throw new Error("The organization page exposed a child assigned to another therapist");
    }
    await browser.client.evaluate(
      `document.querySelector('[data-testid="link-open-organization-patient-${fixture.child.id}"]')?.click()`,
    );
    await waitForExpression(
      browser.client,
      `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.child.id}"`,
      "the organization child profile",
    );
    await waitForExpression(
      browser.client,
      `document.body.innerText.includes(${JSON.stringify(`מפגש קיים בבדיקת דפדפן ${RUN_TAG}`)})`,
      "the existing organization session",
    );

    if (ORGANIZATION_PROFILE_RESUME_ONLY) {
      await login(
        browser.client,
        baseUrl,
        { ...fixture.otherUser, organizationId: fixture.organization.id },
        "second therapist for the isolated profile-resume check",
      );
      await waitForExpression(
        browser.client,
        `Boolean(document.querySelector('[data-testid="link-open-organization-patient-${fixture.child.id}"]'))`,
        "the second therapist's assigned organization child",
      );
      await browser.client.evaluate(
        `document.querySelector('[data-testid="link-open-organization-patient-${fixture.child.id}"]')?.click()`,
      );
      await waitForExpression(
        browser.client,
        `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.child.id}" && document.body.innerText.includes("עדיין לא תועדו מפגשים בתיק הזה.")`,
        "the second therapist's organization child for the isolated profile-resume check",
      );
      await runOrganizationProfileResumeSmoke(
        browser.client,
        fixture,
        fixture.otherUser,
        "קלינאות תקשורת",
      );
      return;
    }

    const primaryProfileMarker = `פרופיל ריפוי בעיסוק בדיקת דפדפן ${RUN_TAG}`;
    await openOrganizationProfessionalProfile(browser.client, "the first assigned therapist's profile");
    await waitForExpression(
      browser.client,
      'Boolean(document.querySelector(\'[data-testid="organization-profile-domain-self_care"]\')) || Boolean(document.querySelector(\'[data-testid="organization-clinical-profile"]\')) && document.body.innerText.includes("ריפוי בעיסוק")',
      "the occupational-therapy organization profile form",
    );
    await browser.client.evaluate(setInputExpression("#organization-profile-diagnosis", primaryProfileMarker));
    await browser.client.evaluate(setInputExpression("#organization-profile-strengths", primaryProfileMarker));

    managerBrowser = await launchChromium();
    await managerBrowser.client.send("Page.enable");
    await managerBrowser.client.send("Runtime.enable");
    await managerBrowser.client.send("Network.enable");
    await login(
      managerBrowser.client,
      baseUrl,
      { ...fixture.managerUser, organizationId: fixture.organization.id },
      "manager in the separate profile-refresh session",
    );
    await waitForExpression(
      managerBrowser.client,
      `Boolean(document.querySelector('[data-testid="link-open-organization-patient-${fixture.child.id}"]'))`,
      "the shared child in the manager's separate browser session",
    );
    await managerBrowser.client.evaluate(
      `document.querySelector('[data-testid="link-open-organization-patient-${fixture.child.id}"]')?.click()`,
    );
    await waitForExpression(
      managerBrowser.client,
      `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.child.id}" && document.readyState === "complete" && document.querySelector('[data-testid="organization-tab-sessions"]')?.getAttribute("aria-selected") === "true"`,
      "the manager's open child profile before the therapist saves",
    );
    await openOrganizationProfessionalProfile(managerBrowser.client, "the manager's profile section");
    await waitForExpression(
      managerBrowser.client,
      `Boolean(document.querySelector('[data-testid="organization-clinical-profile"]'))`,
      "the manager's professional-profile tab",
    );
    const managerInitiallyHasTherapistProfile = await managerBrowser.client.evaluate(
      `Boolean(document.querySelector('[data-testid="organization-team-profile-${fixture.user.id}"]'))`,
    );
    if (managerInitiallyHasTherapistProfile) {
      throw new Error("The manager saw a therapist profile before that therapist saved one");
    }

    await browser.client.evaluate(
      'document.querySelector(\'[data-testid="button-save-organization-clinical-profile"]\')?.click()',
    );
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="organization-team-profile-${fixture.user.id}"]')) && document.querySelector('[data-testid="organization-team-profile-${fixture.user.id}"]')?.innerText.includes("טיוטה")`,
      "the therapist's saved incomplete profile",
    );
    await waitForExpression(
      managerBrowser.client,
      `Boolean(document.querySelector('[data-testid="organization-team-profile-${fixture.user.id}"]')) && document.querySelector('[data-testid="organization-team-profile-${fixture.user.id}"]')?.innerText.includes("טיוטה")`,
      "the therapist's updated draft profile in the manager's already-open child workspace",
    );

    await browser.client.evaluate(
      'document.querySelector(\'[data-testid^="guided-question-option-"]\')?.click()',
    );
    await waitForExpression(
      browser.client,
      'document.querySelector(\'[data-testid^="guided-question-option-"]\')?.getAttribute("data-state") === "checked"',
      "a selected occupational-therapy functional detail",
    );
    await waitForExpression(
      browser.client,
      '!document.querySelector(\'[data-testid="button-save-organization-clinical-profile"]\')?.disabled',
      "the completed therapist profile save button",
    );
    await browser.client.evaluate(
      'document.querySelector(\'[data-testid="button-save-organization-clinical-profile"]\')?.click()',
    );
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="organization-team-profile-${fixture.user.id}"]')) && document.querySelector('[data-testid="organization-team-profile-${fixture.user.id}"]')?.innerText.includes("הושלם")`,
      "the therapist's completed team profile",
    );
    await waitForExpression(
      managerBrowser.client,
      `Boolean(document.querySelector('[data-testid="organization-team-profile-${fixture.user.id}"]')) && document.querySelector('[data-testid="organization-team-profile-${fixture.user.id}"]')?.innerText.includes("הושלם")`,
      "the therapist's completed profile in the manager's already-open child workspace",
    );
    const primaryProfileRows = await selectRows(
      "school_clinic_child_profiles",
      `child_id=eq.${fixture.child.id}&therapist_id=eq.${fixture.user.id}&select=id,profession,content`,
    );
    if (
      primaryProfileRows.length !== 1
      || primaryProfileRows[0].profession !== "ריפוי בעיסוק"
      || primaryProfileRows[0].content?.diagnosis !== primaryProfileMarker
    ) {
      throw new Error(
        `The assigned therapist's profession-specific profile was not saved exactly once: ${JSON.stringify(primaryProfileRows)}`,
      );
    }
    const primaryProfileId = primaryProfileRows[0].id;
    iepAiMock.enabled = true;
    iepAiMock.recommendationsByProfile = new Map([
      [primaryProfileId, [{ id: "browser-ot-goal", description: "מטרה לעדכון הפרופיל", category: "תפקוד יומיומי" }]],
    ]);
    await openOrganizationIepPanel(
      managerBrowser.client,
      "the manager's IEP panel after the therapist profile was updated",
    );
    await managerBrowser.client.evaluate(
      'document.querySelector(\'[data-testid="button-edit-organization-iep"]\')?.click()',
    );
    await waitForExpression(
      managerBrowser.client,
      'Boolean(document.querySelector(\'[data-testid="organization-iep-editor"]\'))',
      "the manager's IEP editor before opening profile choices",
    );
    await managerBrowser.client.evaluate(
      'document.querySelector(\'[data-testid="button-open-organization-iep-ai"]\')?.click()',
    );
    await waitForExpression(
      managerBrowser.client,
      `Boolean(document.querySelector('#organization-iep-ai-profile option[value="${primaryProfileId}"]'))`,
      "the newly completed therapist profile in the manager's IEP selector",
    );
    await waitForExpression(
      managerBrowser.client,
      `document.body.innerText.includes("מטרה לעדכון הפרופיל")`,
      "the manager's profile suggestions after the completed profile refresh",
    );
    iepAiMock.enabled = false;

    const firstTherapistChildAfterReload =
      `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.child.id}"`
      + ` && document.readyState === "complete"`
      + ` && document.querySelector('[data-testid="organization-tab-sessions"]')?.getAttribute("aria-selected") === "true"`;
    await reloadAndWaitForExpression(
      browser.client,
      firstTherapistChildAfterReload,
      "the therapist's child profile after a browser refresh",
    );
    await waitForStableExpression(
      browser.client,
      firstTherapistChildAfterReload,
      "the therapist's child profile after a browser refresh",
      500,
    );
    await openOrganizationProfessionalProfile(browser.client, "the first assigned therapist's profile after reload");
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="organization-team-profile-${fixture.user.id}"]')) && document.querySelector('[data-testid="organization-team-profile-${fixture.user.id}"]')?.innerText.includes("הושלם")`,
      "the saved therapist profile after a browser refresh",
    );
    const privatePath = `/child/${fixture.child.id}`;
    const privateRouteUsed = [...requests].some((url) => {
      try {
        return new URL(url).pathname === privatePath;
      } catch {
        return false;
      }
    });
    if (privateRouteUsed) {
      throw new Error(`The organization child opened the private route ${privatePath}`);
    }
    if (organizationChildPrivateTableRequests.size > 0) {
      throw new Error("The organization child flow queried the private children table");
    }

    await browser.client.send("Page.navigate", {
      url: `${baseUrl}/organization/${fixture.organization.id}/child/${fixture.otherChild.id}`,
    });
    await waitForExpression(
      browser.client,
      `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.otherChild.id}"`,
      "the direct unassigned organization child profile",
    );
    await waitForExpression(
      browser.client,
      'Boolean(document.querySelector(\'[data-testid="organization-child-authorization-error"]\'))',
      "the organization child authorization message",
    );
    const deniedApiResponse = [...responses].reverse().find(({ url }) =>
      url.includes("/api/school-clinic/workspace")
      && url.includes(`child_id=${fixture.otherChild.id}`),
    );
    if (deniedApiResponse?.status !== 403) {
      throw new Error(`The unassigned organization child API request returned ${deniedApiResponse?.status ?? "no response"} instead of 403`);
    }
    const deniedChildVisible = await browser.client.evaluate(
      `document.body.innerText.includes(${JSON.stringify(fixture.otherChild.name)}) || document.body.innerText.includes(${JSON.stringify(`מפגש חסוי בבדיקת דפדפן ${RUN_TAG}`)}) || Boolean(document.querySelector('[data-testid="organization-care-team"]'))`,
    );
    if (deniedChildVisible) {
      throw new Error("The unassigned organization child profile, sessions, or care team was exposed");
    }

    await browser.client.send("Page.navigate", {
      url: `${baseUrl}/organization/${fixture.organization.id}/child/${fixture.crossOrganizationChild.id}`,
    });
    await waitForExpression(
      browser.client,
      `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.crossOrganizationChild.id}"`,
      "the direct cross-organization child profile",
    );
    await waitForExpression(
      browser.client,
      'Boolean(document.querySelector(\'[data-testid="organization-child-authorization-error"]\'))',
      "the cross-organization child authorization message",
    );
    const crossOrganizationDeniedApiResponse = [...responses].reverse().find(({ url }) =>
      url.includes("/api/school-clinic/workspace")
      && url.includes(`child_id=${fixture.crossOrganizationChild.id}`),
    );
    if (crossOrganizationDeniedApiResponse?.status !== 403) {
      throw new Error(`The cross-organization child API request returned ${crossOrganizationDeniedApiResponse?.status ?? "no response"} instead of 403`);
    }
    const crossOrganizationChildVisible = await browser.client.evaluate(
      `document.body.innerText.includes(${JSON.stringify(fixture.crossOrganizationChild.name)}) || document.body.innerText.includes(${JSON.stringify(`מפגש חסוי מארגון אחר בבדיקת דפדפן ${RUN_TAG}`)}) || Boolean(document.querySelector('[data-testid="organization-care-team"]'))`,
    );
    if (crossOrganizationChildVisible) {
      throw new Error("The cross-organization child profile, sessions, or care team was exposed");
    }

    await login(
      browser.client,
      baseUrl,
      { ...fixture.otherUser, organizationId: fixture.organization.id },
      "second assigned therapist",
    );
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="link-open-organization-patient-${fixture.child.id}"]'))`,
      "the child shared by both assigned therapists",
    );
    await browser.client.evaluate(
      `document.querySelector('[data-testid="link-open-organization-patient-${fixture.child.id}"]')?.click()`,
    );
    await waitForExpression(
      browser.client,
      `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.child.id}" && !document.body.innerText.includes(${JSON.stringify(`מפגש קיים בבדיקת דפדפן ${RUN_TAG}`)}) && document.body.innerText.includes("עדיין לא תועדו מפגשים בתיק הזה.")`,
      "the second therapist's assigned organization child",
    );
    const otherProfileMarker = `פרופיל קלינאות תקשורת בדיקת דפדפן ${RUN_TAG}`;
    await runOrganizationProfileResumeSmoke(
      browser.client,
      fixture,
      fixture.otherUser,
      "קלינאות תקשורת",
      otherProfileMarker,
    );
    await browser.client.evaluate(
      'document.querySelector(\'[data-testid="button-save-organization-clinical-profile"]\')?.click()',
    );
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="organization-team-profile-${fixture.otherUser.id}"]')) && document.querySelector('[data-testid="organization-team-profile-${fixture.otherUser.id}"]')?.innerText.includes("הושלם")`,
      "the second therapist's completed team profile",
    );
    const secondTherapistChildAfterReload =
      `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.child.id}"`
      + ` && document.readyState === "complete"`
      + ` && document.querySelector('[data-testid="organization-tab-sessions"]')?.getAttribute("aria-selected") === "true"`;
    await reloadAndWaitForExpression(
      browser.client,
      secondTherapistChildAfterReload,
      "the second therapist's child profile after a browser refresh",
    );
    await waitForStableExpression(
      browser.client,
      secondTherapistChildAfterReload,
      "the second therapist's child profile after a browser refresh",
      500,
    );
    await openOrganizationProfessionalProfile(browser.client, "the second assigned therapist's profile after reload");
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="organization-team-profile-${fixture.otherUser.id}"]')) && document.querySelector('[data-testid="organization-team-profile-${fixture.otherUser.id}"]')?.innerText.includes("הושלם")`,
      "the second therapist's saved profile after a browser refresh",
    );
    const otherProfileRows = await selectRows(
      "school_clinic_child_profiles",
      `child_id=eq.${fixture.child.id}&therapist_id=eq.${fixture.otherUser.id}&select=id,profession,content`,
    );
    if (
      otherProfileRows.length !== 1
      || otherProfileRows[0].profession !== "קלינאות תקשורת"
      || otherProfileRows[0].content?.diagnosis !== otherProfileMarker
    ) {
      throw new Error("The second assigned therapist's profession-specific profile was not saved exactly once");
    }
    const otherProfileId = otherProfileRows[0].id;
    const managerAfterSecondProfileReload =
      `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.child.id}"`
      + ` && document.readyState === "complete"`
      + ` && Boolean(document.querySelector('[data-testid="organization-child-profile-header"]'))`
      + ` && document.querySelector('[data-testid="organization-tab-sessions"]')?.getAttribute("aria-selected") === "true"`;
    await reloadAndWaitForExpression(
      managerBrowser.client,
      managerAfterSecondProfileReload,
      "the manager's child workspace after the second therapist profile was saved",
    );
    await waitForStableExpression(
      managerBrowser.client,
      managerAfterSecondProfileReload,
      "the manager's child workspace after the second therapist profile was saved",
      500,
    );
    iepAiMock.enabled = true;
    await openOrganizationIepAiProfileChooser(
      managerBrowser.client,
      "the manager's refreshed IEP profile chooser",
    );
    await waitForExpression(
      managerBrowser.client,
      `Boolean(document.querySelector('#organization-iep-ai-profile option[value="${otherProfileId}"]'))`,
      "the second therapist's profile in the manager's refreshed IEP selector",
    );
    iepAiMock.enabled = false;

    await login(
      browser.client,
      baseUrl,
      { ...fixture.unassignedUser, organizationId: fixture.organization.id },
      "unassigned organization therapist",
    );
    await browser.client.send("Page.navigate", {
      url: `${baseUrl}/organization/${fixture.organization.id}/child/${fixture.child.id}`,
    });
    await waitForExpression(
      browser.client,
      `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.child.id}" && Boolean(document.querySelector('[data-testid="organization-child-authorization-error"]'))`,
      "the unassigned therapist's blocked child profile",
    );
    const unassignedProfileUiVisible = await browser.client.evaluate(
      'Boolean(document.querySelector(\'[data-testid="organization-clinical-profile"]\'))'
      + ' || Boolean(document.querySelector(\'[data-testid="organization-iep-panel"]\'))'
      + ' || Boolean(document.querySelector(\'[data-testid="button-open-organization-iep-ai"]\'))'
      + ' || Boolean(document.querySelector(\'[data-testid="organization-iep-editor"]\'))',
    );
    if (unassignedProfileUiVisible) {
      throw new Error("The unassigned therapist could open another therapist's clinical profile or IEP panel");
    }
    const unassignedRequests = await browser.client.evaluate(`(async () => {
      const session = Object.values(localStorage).map((value) => {
        try { return JSON.parse(value); } catch { return null; }
      }).find((value) => typeof value?.access_token === "string");
      if (!session) throw new Error("The signed-in unassigned therapist session was not available");
      const headers = {
        "Content-Type": "application/json",
        Authorization: "Bearer " + session.access_token,
        "x-organization-id": ${JSON.stringify(fixture.organization.id)},
      };
      const profileResponse = await fetch(
        "/api/school-clinic/children/${fixture.child.id}/professional-profile",
        {
          method: "PUT",
          headers,
          body: JSON.stringify({ content: { diagnosis: "ניסיון שמירה ללא שיוך" } }),
        },
      );
      const draftResponse = await fetch(
        "/api/school-clinic/children/${fixture.child.id}/ieps/draft",
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            profileId: ${JSON.stringify(primaryProfileId)},
            schoolYear: "2026-2027",
            period: "beginning",
            goalIds: [],
          }),
        },
      );
      return { profileSaveStatus: profileResponse.status, draftUseStatus: draftResponse.status };
    })()`);
    if (unassignedRequests.profileSaveStatus !== 403 || unassignedRequests.draftUseStatus !== 404) {
      throw new Error(
        `The unassigned therapist's profile save/use requests returned ${unassignedRequests.profileSaveStatus}/${unassignedRequests.draftUseStatus} instead of 403/404`,
      );
    }

    await login(
      browser.client,
      baseUrl,
      { ...fixture.user, organizationId: fixture.organization.id },
      "assigned therapist for organization IEP",
    );
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="link-open-organization-patient-${fixture.child.id}"]'))`,
      "the assigned therapist's organization child",
    );
    await browser.client.evaluate(
      `document.querySelector('[data-testid="link-open-organization-patient-${fixture.child.id}"]')?.click()`,
    );
    await waitForExpression(
      browser.client,
      `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.child.id}" && Boolean(document.querySelector('[data-testid="organization-child-profile-header"]'))`,
      "the assigned therapist's organization child record",
    );
    await openOrganizationIepPanel(
      browser.client,
      "the assigned therapist's organization IEP panel",
    );
    await waitForExpression(
      browser.client,
      'Boolean(document.querySelector(\'[data-testid="button-edit-organization-iep"]\'))',
      "the organization manager's IEP controls",
    );
    await browser.client.evaluate(
      'document.querySelector(\'[data-testid="button-edit-organization-iep"]\')?.click()',
    );
    await waitForExpression(
      browser.client,
      'Boolean(document.querySelector(\'[data-testid="organization-iep-editor"]\'))',
      "the new organization IEP editor",
    );
    await browser.client.evaluate(setInputExpression("#organization-iep-school-year", "2026-2027"));
    const occupationalGoal = `בדיקת דפדפן: התלמיד יתארגן לציוד הלימודי בעזרת רשימת תמונות`;
    const speechGoal = `בדיקת דפדפן: התלמיד יביע בקשה במשפט בן שלוש מילים`;
    const uncheckedSpeechGoal = `בדיקת דפדפן: התלמיד יזהה צליל פותח במילים מוכרות`;
    iepAiMock.enabled = true;
    iepAiMock.recommendationsByProfile = new Map([
      [primaryProfileId, [
        { id: "browser-ot-goal", description: occupationalGoal, category: "תפקוד יומיומי" },
      ]],
      [otherProfileId, [
        { id: "browser-slp-goal-approved", description: speechGoal, category: "שפה ותקשורת" },
        { id: "browser-slp-goal-unchecked", description: uncheckedSpeechGoal, category: "שפה ותקשורת" },
      ]],
    ]);
    await browser.client.evaluate(
      'document.querySelector(\'[data-testid="button-open-organization-iep-ai"]\')?.click()',
    );
    await waitForExpression(
      browser.client,
      'Boolean(document.querySelector(\'[data-testid="select-organization-iep-ai-profile"]\'))',
      "the completed profile selector for IEP drafting",
    );
    await browser.client.evaluate(`(() => {
      const select = document.querySelector("#organization-iep-ai-profile");
      if (!select) throw new Error("The IEP profile selector was not found");
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
      setter?.call(select, ${JSON.stringify(primaryProfileId)});
      select.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    try {
      await waitForExpression(
        browser.client,
        `document.querySelector('#organization-iep-ai-profile')?.value === ${JSON.stringify(primaryProfileId)}`
        + ` && Boolean(document.querySelector('[data-testid="checkbox-organization-iep-suggested-goal-browser-ot-goal"]'))`
        + ` && document.body.innerText.includes(${JSON.stringify(occupationalGoal)})`
        + ` && document.querySelector('[data-testid="organization-iep-ai-draft"]')?.getClientRects().length > 0`,
        "occupational-therapy goal suggestions for the selected completed profile",
      );
    } catch (error) {
      const diagnostic = await browser.client.evaluate(`JSON.stringify({
        activeTab: [...document.querySelectorAll('[role="tab"]')].find((tab) => tab.getAttribute("data-state") === "active")?.textContent?.trim(),
        profileId: document.querySelector("#organization-iep-ai-profile")?.value,
        suggestionText: document.querySelector('[data-testid="organization-iep-goal-suggestions"]')?.innerText,
        suggestionVisible: document.querySelector('[data-testid="organization-iep-ai-draft"]')?.getClientRects().length > 0,
      })`);
      throw new Error(`${error instanceof Error ? error.message : String(error)}; iep=${diagnostic}; mockRequests=${JSON.stringify(iepAiMock.recommendationRequests)}; network=${JSON.stringify(apiRequests.filter(({ url }) => url.includes("ieps/recommend-goals")).map(({ url, postData }) => ({ url, postData })))}`);
    }
    const occupationalRecommendation = iepAiMock.recommendationRequests.find(
      ({ profileId }) => profileId === primaryProfileId,
    );
    if (!occupationalRecommendation) {
      throw new Error("The occupational-therapy recommendation request did not reach the browser smoke API");
    }
    await browser.client.evaluate(`(() => {
      const select = document.querySelector("#organization-iep-ai-profile");
      if (!select) throw new Error("The IEP profile selector was not found");
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
      setter?.call(select, ${JSON.stringify(otherProfileId)});
      select.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    await waitForExpression(
      browser.client,
      `document.querySelector('#organization-iep-ai-profile')?.value === ${JSON.stringify(otherProfileId)}`
      + ` && Boolean(document.querySelector('[data-testid="checkbox-organization-iep-suggested-goal-browser-slp-goal-approved"]'))`
      + ` && document.body.innerText.includes(${JSON.stringify(speechGoal)})`
      + ` && !document.body.innerText.includes(${JSON.stringify(occupationalGoal)})`,
      "speech-language suggestions replacing occupational-therapy suggestions",
    );
    const speechRecommendation = iepAiMock.recommendationRequests.find(
      ({ profileId }) => profileId === otherProfileId,
    );
    if (!speechRecommendation) {
      throw new Error("Changing the selected profile did not request speech-language goal suggestions");
    }
    await browser.client.evaluate(
      'document.querySelector(\'[data-testid="checkbox-organization-iep-suggested-goal-browser-slp-goal-unchecked"]\')?.click()',
    );
    const approvedSelection = await browser.client.evaluate(`(() => ({
      approved: document.querySelector('[data-testid="checkbox-organization-iep-suggested-goal-browser-slp-goal-approved"]')?.checked,
      unchecked: document.querySelector('[data-testid="checkbox-organization-iep-suggested-goal-browser-slp-goal-unchecked"]')?.checked,
    }))()`);
    if (!approvedSelection.approved || approvedSelection.unchecked) {
      throw new Error("The selected therapist's approved goal checkboxes did not match the choices in the browser");
    }
    iepAiMock.failNextDraftJob = true;
    iepAiMock.aiJobTargetRoute = `/organization/${fixture.organization.id}/child/${fixture.child.id}`;
    await browser.client.evaluate(
      'document.querySelector(\'[data-testid="button-generate-organization-iep-ai"]\')?.click()',
    );
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('button[aria-label="תהליכי יצירה"]'))`,
      "the AI job notification control after submitting the organization IEP draft",
    );
    await browser.client.evaluate(`(() => {
      const bell = document.querySelector('button[aria-label="תהליכי יצירה"]');
      if (bell?.getAttribute("aria-expanded") !== "true") bell?.click();
    })()`);
    await waitForExpression(
      browser.client,
      `document.body.innerText.includes(${JSON.stringify(iepAiMock.aiJobErrorMessage)})`
      + ` && [...document.querySelectorAll("button")].some((button) => button.textContent?.includes("נסה שוב מאותו מידע"))`,
      "the failed organization IEP job and its retry action in AI notifications",
    );
    const failedJobRequest = iepAiMock.draftRequests.at(-1);
    const failedJobInput = failedJobRequest?.input ?? {};
    if (
      failedJobRequest?.operation !== "organization_iep_draft"
      || failedJobRequest?.childId !== fixture.child.id
      || failedJobInput.profileId !== otherProfileId
      || failedJobInput.schoolYear !== "2026-2027"
      || failedJobInput.period !== "beginning"
      || JSON.stringify(failedJobInput.goalIds) !== JSON.stringify([])
      || JSON.stringify(failedJobInput.suggestedGoalIds) !== JSON.stringify(["browser-slp-goal-approved"])
    ) {
      throw new Error(
        `The failed IEP job did not preserve the selected profile and approved goal IDs: ${JSON.stringify(failedJobRequest)}`,
      );
    }
    await browser.client.evaluate(
      `(() => {
        const retry = [...document.querySelectorAll("button")]
          .find((button) => button.textContent?.includes("נסה שוב מאותו מידע"));
        retry?.click();
      })()`,
    );
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="organization-iep-ai-drafts"] [data-testid="organization-iep-ai-draft-organization-iep-browser-draft"]'))`,
      "the retried IEP draft saved in the separate inactive-drafts list",
    );
    await browser.client.evaluate(
      `document.querySelector('[data-testid="organization-iep-ai-draft-organization-iep-browser-draft"] summary')?.click()`,
    );
    await waitForExpression(
      browser.client,
      `document.querySelector('[data-testid="organization-iep-ai-draft-organization-iep-browser-draft"]')?.innerText.includes(${JSON.stringify(speechGoal)})`
      + ` && document.querySelector('[data-testid="organization-iep-ai-draft-organization-iep-browser-draft"]')?.innerText.includes("טיוטת בדיקה לדפדפן")`
      + ` && !document.querySelector('[data-testid="organization-iep-ai-draft-organization-iep-browser-draft"]')?.innerText.includes(${JSON.stringify(uncheckedSpeechGoal)})`,
      "the retry result containing only the approved speech-language goal",
    );
    const retryDraftState = {
      jobStatus: iepAiMock.aiJobStatus,
      retriedJobIds: iepAiMock.retryRequests,
      sourceProfileId: iepAiMock.aiJobDraft?.sourceProfileId,
      goals: iepAiMock.aiJobDraft?.content?.goals?.map((goal) => goal.description) ?? [],
      schoolYear: iepAiMock.aiJobDraft?.schoolYear,
      period: iepAiMock.aiJobDraft?.period,
    };
    if (
      retryDraftState.jobStatus !== "completed"
      || retryDraftState.retriedJobIds.length !== 1
      || retryDraftState.retriedJobIds[0] !== iepAiMock.aiJobId
      || retryDraftState.sourceProfileId !== otherProfileId
      || retryDraftState.schoolYear !== "2026-2027"
      || retryDraftState.period !== "beginning"
      || JSON.stringify(retryDraftState.goals) !== JSON.stringify([speechGoal])
    ) {
      throw new Error(`The retried organization IEP draft changed its selected profile or approved goal: ${JSON.stringify(retryDraftState)}`);
    }
    const activeIepsBeforeReload = await selectRows(
      "school_clinic_ieps",
      `child_id=eq.${fixture.child.id}&organization_id=eq.${fixture.organization.id}&select=id`,
    );
    if (activeIepsBeforeReload.length !== 0) {
      throw new Error(`An AI-only organization IEP draft unexpectedly changed the active plan: ${JSON.stringify(activeIepsBeforeReload)}`);
    }
    const savedDraftChildAfterReload =
      `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.child.id}"`
      + ` && document.readyState === "complete"`
      + ` && Boolean(document.querySelector('[data-testid="organization-child-profile-header"]'))`
      + ` && document.body.innerText.includes(${JSON.stringify(fixture.child.name)})`
      + ` && document.querySelector('[data-testid="organization-tab-sessions"]')?.getAttribute("aria-selected") === "true"`;
    await reloadAndWaitForExpression(
      browser.client,
      savedDraftChildAfterReload,
      "the assigned child's profile after reloading the saved AI draft",
    );
    await waitForStableExpression(
      browser.client,
      savedDraftChildAfterReload,
      "the assigned child's profile after reloading the saved AI draft",
      1_500,
    );
    await openOrganizationIepPanel(
      browser.client,
      "the saved organization AI draft after reload",
    );
    const savedAiDraftTestId = "organization-iep-ai-draft-organization-iep-browser-draft";
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid=${JSON.stringify(savedAiDraftTestId)}]'))`
      + ` && document.querySelector('[data-testid=${JSON.stringify(savedAiDraftTestId)}]')?.innerText.includes("2026-2027")`,
      "the saved inactive AI draft reappearing after a full page reload",
    );
    await browser.client.evaluate(
      `document.querySelector('[data-testid=${JSON.stringify(savedAiDraftTestId)}] summary')?.click()`,
    );
    const reloadedIepContent = await browser.client.evaluate(
      `document.querySelector('[data-testid=${JSON.stringify(savedAiDraftTestId)}]')?.innerText || ""`,
    );
    if (
      !reloadedIepContent.includes("2026-2027")
      || !reloadedIepContent.includes("טיוטת בדיקה לדפדפן")
      || !reloadedIepContent.includes(speechGoal)
      || reloadedIepContent.includes(uncheckedSpeechGoal)
    ) {
      throw new Error(`The saved AI draft did not survive a full page reload with only approved goals: ${reloadedIepContent}`);
    }
    await login(
      browser.client,
      baseUrl,
      { ...fixture.otherOrganizationTherapist, organizationId: fixture.otherOrganization.id },
      "therapist without membership in the IEP organization",
    );
    await browser.client.send("Page.navigate", {
      url: `${baseUrl}/organization/${fixture.organization.id}/child/${fixture.child.id}`,
    });
    await waitForExpression(
      browser.client,
      `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.child.id}"`
      + ` && Boolean(document.querySelector('[data-testid="organization-child-authorization-error"]'))`,
      "the IEP organization's child profile for a therapist without organization membership",
    );
    const nonMemberDeniedApiResponse = [...responses].reverse().find(({ url }) => {
      try {
        const parsedUrl = new URL(url);
        return parsedUrl.pathname.endsWith("/api/school-clinic/workspace")
          && parsedUrl.searchParams.get("organization_id") === fixture.organization.id
          && parsedUrl.searchParams.get("child_id") === fixture.child.id;
      } catch {
        return false;
      }
    });
    if (nonMemberDeniedApiResponse?.status !== 403) {
      throw new Error(
        `A therapist without organization membership received ${nonMemberDeniedApiResponse?.status ?? "no response"} instead of 403 for the organization child`,
      );
    }
    const nonMemberRecordVisible = await browser.client.evaluate(
      `document.body.innerText.includes(${JSON.stringify(fixture.child.name)})`
      + ` || document.body.innerText.includes("טיוטת בדיקה לדפדפן")`
      + ` || document.body.innerText.includes(${JSON.stringify(speechGoal)})`
      + ` || Boolean(document.querySelector('[data-testid="organization-iep-ai-drafts"]'))`
      + ` || Boolean(document.querySelector('[data-testid="organization-iep-panel"]'))`,
    );
    if (nonMemberRecordVisible) {
      throw new Error("A therapist without organization membership could see the organization's child record or AI draft");
    }
    const otherAssignmentRows = await selectRows(
      "school_clinic_child_assignments",
      `child_id=eq.${fixture.child.id}&therapist_id=eq.${fixture.otherUser.id}&select=id`,
    );
    if (otherAssignmentRows.length !== 1) {
      throw new Error(`Expected one active assignment for the second therapist, found ${otherAssignmentRows.length}`);
    }
    const otherAssignmentFilter = `id=eq.${otherAssignmentRows[0].id}`;
    await patchRows("school_clinic_child_assignments", otherAssignmentFilter, {
      status: "לא פעילה",
      end_date: "2026-10-01",
    });
    await reloadAndWaitForExpression(
      managerBrowser.client,
      `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.child.id}" && document.readyState === "complete" && Boolean(document.querySelector('[data-testid="organization-child-record-tabs"]'))`,
      "the manager's child workspace after refreshing the inactive assignment",
    );
    await openOrganizationProfessionalProfile(
      managerBrowser.client,
      "the manager's refreshed profile section after assignment deactivation",
    );
    await waitForExpression(
      managerBrowser.client,
      `!document.querySelector('[data-testid="organization-team-profile-${fixture.otherUser.id}"]')`,
      "the inactive therapist profile disappearing from the refreshed manager team list",
    );
    await login(
      browser.client,
      baseUrl,
      { ...fixture.user, organizationId: fixture.organization.id },
      "assigned therapist checking inactive IEP profile choices",
    );
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="link-open-organization-patient-${fixture.child.id}"]'))`,
      "the assigned therapist's child after assignment deactivation",
    );
    await browser.client.evaluate(
      `document.querySelector('[data-testid="link-open-organization-patient-${fixture.child.id}"]')?.click()`,
    );
    await waitForExpression(
      browser.client,
      `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.child.id}" && Boolean(document.querySelector('[data-testid="organization-child-profile-header"]'))`,
      "the assigned therapist's child after assignment deactivation",
    );
    await openOrganizationIepAiProfileChooser(
      browser.client,
      "the assigned therapist's IEP profile chooser after assignment deactivation",
    );
    await waitForExpression(
      browser.client,
      `!document.querySelector('#organization-iep-ai-profile option[value="${otherProfileId}"]')`,
      "the inactive therapist profile disappearing from the assigned therapist's IEP choices",
    );
    await patchRows("school_clinic_child_assignments", otherAssignmentFilter, {
      status: "פעילה",
      end_date: null,
    });
    await reloadAndWaitForExpression(
      managerBrowser.client,
      `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.child.id}" && document.readyState === "complete" && Boolean(document.querySelector('[data-testid="organization-child-record-tabs"]'))`,
      "the manager's child workspace after refreshing the reactivated assignment",
    );
    await openOrganizationProfessionalProfile(
      managerBrowser.client,
      "the manager's refreshed profile section after assignment reactivation",
    );
    await waitForExpression(
      managerBrowser.client,
      `Boolean(document.querySelector('[data-testid="organization-team-profile-${fixture.otherUser.id}"]'))`,
      "the reactivated therapist profile returning to the manager's team list",
    );
    await reloadAndWaitForExpression(
      browser.client,
      `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.child.id}" && document.readyState === "complete" && Boolean(document.querySelector('[data-testid="organization-child-record-tabs"]'))`,
      "the assigned therapist's child after assignment reactivation",
    );
    await openOrganizationIepAiProfileChooser(
      browser.client,
      "the assigned therapist's IEP profile chooser after assignment reactivation",
    );
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('#organization-iep-ai-profile option[value="${otherProfileId}"]'))`,
      "the therapist profile returning to the assigned therapist's IEP choices after assignment reactivation",
    );
    console.log("[organization-browser-smoke] PASS separate therapist and manager sessions refreshed saved profiles and removed profiles for inactive assignments");

    iepAiMock.enabled = false;
    await login(
      browser.client,
      baseUrl,
      { ...fixture.managerUser, organizationId: fixture.organization.id },
      "organization manager",
    );
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="link-open-organization-patient-${fixture.otherChild.id}"]'))`,
      "the manager's organization child list after profile selection",
    );
    const managerChildrenVisible = await browser.client.evaluate(
      `Boolean(document.querySelector('[data-testid="link-open-organization-patient-${fixture.child.id}"]')) && Boolean(document.querySelector('[data-testid="link-open-organization-patient-${fixture.otherChild.id}"]'))`,
    );
    if (!managerChildrenVisible) {
      throw new Error("The organization manager could not see every organization child");
    }
    await browser.client.evaluate(
      `document.querySelector('[data-testid="link-open-organization-patient-${fixture.otherChild.id}"]')?.click()`,
    );
    await waitForExpression(
      browser.client,
      `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.otherChild.id}" && document.body.innerText.includes(${JSON.stringify(`מפגש חסוי בבדיקת דפדפן ${RUN_TAG}`)})`,
      "the organization manager's unassigned child profile",
    );
    const managerReadOnlyState = await browser.client.evaluate(
      `Boolean(document.querySelector('[data-testid="button-organization-profile-menu"]'))`
      + ` && !document.querySelector('[data-testid="button-organization-quick-session"]')`,
    );
    if (!managerReadOnlyState) {
      throw new Error("The organization manager's other therapist child profile was not marked read-only");
    }
    await browser.client.evaluate(
      'document.querySelector(\'[data-testid="button-dismiss-phone-reminder"]\')?.click()',
    );
    await waitForExpression(
      browser.client,
      `!document.querySelector('[data-testid="therapist-contact-reminder"]')`,
      "the optional contact reminder to close before clicking the manager menu",
    );
    await browser.client.evaluate(
      `(() => {
        const trigger = document.querySelector('[data-testid="button-organization-profile-menu"]');
        if (!trigger) throw new Error("The manager profile action menu trigger is missing");
        trigger.dispatchEvent(new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          pointerType: "mouse",
          isPrimary: true,
          button: 0,
          buttons: 1,
        }));
      })()`,
    );
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="menu-organization-view-session"]'))`,
      "the manager's read-only session menu action",
    );
    await clickBrowserSelector(
      browser.client,
      '[data-testid="menu-organization-view-session"]',
      "the manager's read-only session form",
    );
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[role="dialog"] #organization-session-type'))`
      + ` && document.querySelector('[role="dialog"] #organization-session-type')?.tagName === "SELECT"`
      + ` && Boolean(document.querySelector('[role="dialog"] #organization-session-type')?.disabled)`
      + ` && Boolean(document.querySelector('[role="dialog"] #organization-session-date')?.disabled)`
      + ` && Boolean(document.querySelector('[role="dialog"] #organization-session-note')?.disabled)`
      + ` && Boolean(document.querySelector('[role="dialog"] [data-testid="organization-session-read-only"]'))`
      + ` && Boolean(document.querySelector('[role="dialog"] [data-testid="button-save-organization-session"]')?.disabled)`,
      "the manager's read-only session view form and disabled fields",
    );
    const managerSessionPath = `/api/school-clinic/children/${fixture.otherChild.id}/sessions`;
    const managerSessionRequestsBefore = apiRequests.filter(({ url }) => url.includes(managerSessionPath)).length;
    await browser.client.evaluate(
      setInputExpression('[role="dialog"] #organization-session-note', "ניסיון תיעוד חסום למנהל/ת"),
    );
    await browser.client.evaluate(
      'document.querySelector(\'[role="dialog"] [data-testid="button-save-organization-session"]\')?.click()',
    );
    await browser.client.evaluate("new Promise((resolve) => setTimeout(resolve, 250))");
    const managerSessionRequestsAfter = apiRequests.filter(({ url }) => url.includes(managerSessionPath)).length;
    if (managerSessionRequestsAfter !== managerSessionRequestsBefore) {
      throw new Error("The organization manager's child profile sent a restricted session request");
    }
    await clickBrowserSelector(browser.client, '[data-testid="button-close-organization-session-form"]');

    await login(
      browser.client,
      baseUrl,
      { ...fixture.adminUser, organizationId: fixture.organization.id },
      "platform administrator",
    );
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="link-open-organization-patient-${fixture.otherChild.id}"]'))`,
      "the administrator's selected organization child",
    );
    const adminChildrenVisible = await browser.client.evaluate(
      `Boolean(document.querySelector('[data-testid="link-open-organization-patient-${fixture.child.id}"]')) && Boolean(document.querySelector('[data-testid="link-open-organization-patient-${fixture.otherChild.id}"]'))`,
    );
    if (!adminChildrenVisible) {
      throw new Error("The platform administrator could not see every organization child");
    }
    await browser.client.evaluate(
      `document.querySelector('[data-testid="link-open-organization-patient-${fixture.otherChild.id}"]')?.click()`,
    );
    await waitForExpression(
      browser.client,
      `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.otherChild.id}" && document.body.innerText.includes(${JSON.stringify(`מפגש חסוי בבדיקת דפדפן ${RUN_TAG}`)})`,
      "the platform administrator's unassigned child profile",
    );
    const firstAdminOrganizationRequest = [...apiRequests].reverse().find(({ url, postData }) => {
      if (!url.endsWith("/api/organization-context") || !postData) return false;
      try {
        return JSON.parse(postData).organization_id === fixture.organization.id;
      } catch {
        return false;
      }
    });
    if (!firstAdminOrganizationRequest) {
      throw new Error("The platform administrator did not select the first organization through the organization-context API");
    }
    const firstAdminWorkspaceRequest = [...apiRequests].reverse().find(({ url }) => {
      try {
        const parsedUrl = new URL(url);
        return parsedUrl.pathname.endsWith("/api/school-clinic/workspace")
          && parsedUrl.searchParams.get("organization_id") === fixture.organization.id
          && parsedUrl.searchParams.get("child_id") === fixture.otherChild.id;
      } catch {
        return false;
      }
    });
    if (!firstAdminWorkspaceRequest) {
      throw new Error("The platform administrator's first child request used the wrong organization");
    }

    await browser.client.send("Page.navigate", { url: `${baseUrl}/organization` });
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="button-back-to-organizations"]')) || Boolean(document.querySelector('[data-testid="button-enter-organization-${fixture.otherOrganization.id}"]'))`,
      "the organization page after returning from the first organization",
    );
    const firstOrganizationStillOpened = await browser.client.evaluate(
      `Boolean(document.querySelector('[data-testid="button-back-to-organizations"]'))`,
    );
    if (firstOrganizationStillOpened) {
      await browser.client.evaluate(
        'document.querySelector(\'[data-testid="button-back-to-organizations"]\')?.click()',
      );
    }
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="button-enter-organization-${fixture.otherOrganization.id}"]'))`,
      "the second organization after returning to the organization list",
    );
    const organizationSwitcherReady = await browser.client.evaluate(
      `Boolean(document.querySelector('[data-testid="button-enter-organization-${fixture.organization.id}"]')) && Boolean(document.querySelector('[data-testid="button-enter-organization-${fixture.otherOrganization.id}"]'))`,
    );
    if (!organizationSwitcherReady) {
      throw new Error("The platform administrator could not see both organizations when switching");
    }
    await browser.client.evaluate(
      `document.querySelector('[data-testid="button-enter-organization-${fixture.otherOrganization.id}"]')?.click()`,
    );
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="link-open-organization-patient-${fixture.crossOrganizationChild.id}"]'))`,
      "the second organization's child after switching",
    );
    const switchedAdminChildren = await browser.client.evaluate(
      `Boolean(document.querySelector('[data-testid="link-open-organization-patient-${fixture.crossOrganizationChild.id}"]'))`
      + ` && !document.querySelector('[data-testid="link-open-organization-patient-${fixture.child.id}"]')`
      + ` && !document.querySelector('[data-testid="link-open-organization-patient-${fixture.otherChild.id}"]')`
      + ` && !document.body.innerText.includes(${JSON.stringify(fixture.child.name)})`
      + ` && !document.body.innerText.includes(${JSON.stringify(fixture.otherChild.name)})`,
    );
    if (!switchedAdminChildren) {
      throw new Error("The platform administrator saw a child from the first organization after switching");
    }
    const secondAdminOrganizationRequest = [...apiRequests].reverse().find(({ url, postData }) => {
      if (!url.endsWith("/api/organization-context") || !postData) return false;
      try {
        return JSON.parse(postData).organization_id === fixture.otherOrganization.id;
      } catch {
        return false;
      }
    });
    if (!secondAdminOrganizationRequest) {
      throw new Error("The platform administrator did not select the second organization through the organization-context API");
    }
    const reloadedOrganizationIsScoped =
      `window.location.pathname === "/organization/${fixture.otherOrganization.id}"`
      + ` && document.querySelector("h1")?.textContent === ${JSON.stringify(fixture.otherOrganization.name)}`
      + ` && Boolean(document.querySelector('[data-testid="link-open-organization-patient-${fixture.crossOrganizationChild.id}"]'))`
      + ` && !document.querySelector('[data-testid="link-open-organization-patient-${fixture.child.id}"]')`
      + ` && !document.querySelector('[data-testid="link-open-organization-patient-${fixture.otherChild.id}"]')`
      + ` && !document.body.innerText.includes(${JSON.stringify(fixture.child.name)})`
      + ` && !document.body.innerText.includes(${JSON.stringify(fixture.otherChild.name)})`;
    await reloadAndWaitForExpression(
      browser.client,
      reloadedOrganizationIsScoped,
      "the second organization and only its child after a browser reload",
    );
    await waitForStableExpression(
      browser.client,
      reloadedOrganizationIsScoped,
      "the second organization and only its child after a browser reload",
      1_500,
    );
    const reloadedAdminChildren = await browser.client.evaluate(reloadedOrganizationIsScoped);
    if (!reloadedAdminChildren) {
      throw new Error("The platform administrator saw a child from the first organization after reloading");
    }
    await browser.client.evaluate(
      `document.querySelector('[data-testid="link-open-organization-patient-${fixture.crossOrganizationChild.id}"]')?.click()`,
    );
    await waitForExpression(
      browser.client,
      `window.location.pathname === "/organization/${fixture.otherOrganization.id}/child/${fixture.crossOrganizationChild.id}" && document.body.innerText.includes(${JSON.stringify(`מפגש חסוי מארגון אחר בבדיקת דפדפן ${RUN_TAG}`)})`,
      "the platform administrator's second organization child profile",
    );
    const secondAdminWorkspaceRequest = [...apiRequests].reverse().find(({ url }) => {
      try {
        const parsedUrl = new URL(url);
        return parsedUrl.pathname.endsWith("/api/school-clinic/workspace")
          && parsedUrl.searchParams.get("organization_id") === fixture.otherOrganization.id
          && parsedUrl.searchParams.get("child_id") === fixture.crossOrganizationChild.id;
      } catch {
        return false;
      }
    });
    if (!secondAdminWorkspaceRequest) {
      throw new Error("The platform administrator's second child request used the wrong organization");
    }

    await login(browser.client, baseUrl, browserUser, "therapist after role checks");
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[data-testid="link-open-organization-patient-${fixture.child.id}"]'))`,
      "the therapist's assigned child after role checks",
    );
    await browser.client.send("Page.navigate", {
      url: `${baseUrl}/organization/${fixture.organization.id}/child/${fixture.child.id}`,
    });
    await waitForExpression(
      browser.client,
      `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.child.id}" && document.body.innerText.includes(${JSON.stringify(`מפגש קיים בבדיקת דפדפן ${RUN_TAG}`)})`,
      "the assigned organization child after the denied direct navigation",
    );

    await browser.client.evaluate(
      'document.querySelector(\'[data-testid="button-organization-quick-session"]\')?.click()',
    );
    await waitForExpression(
      browser.client,
      `Boolean(document.querySelector('[role="dialog"] #organization-session-note'))`
      + ` && !document.querySelector('[role="dialog"] #organization-session-note')?.disabled`,
      "the assigned therapist's editable session dialog",
    );
    const newNote = `מפגש חדש בבדיקת דפדפן ${RUN_TAG}`;
    await browser.client.evaluate(setInputExpression('[role="dialog"] #organization-session-note', newNote));
    const sessionPath = `/api/school-clinic/children/${fixture.child.id}/sessions`;
    const stopOrganizationSessionFailure = await interceptOrganizationSessionFailure(
      browser.client,
      sessionPath,
    );
    let organizationSessionFailureWasIntercepted = false;
    try {
      await browser.client.evaluate(
        'document.querySelector(\'[role="dialog"] [data-testid="button-save-organization-session"]\')?.click()',
      );
      await waitForExpression(
        browser.client,
        `Boolean(document.querySelector('[role="dialog"] [data-testid="organization-session-save-error"]'))`,
        "the visible organization session 503 error",
      );
    } finally {
      organizationSessionFailureWasIntercepted = await stopOrganizationSessionFailure();
    }
    if (!organizationSessionFailureWasIntercepted) {
      throw new Error("The browser smoke did not intercept the organization session 503 response");
    }
    const retainedNote = await browser.client.evaluate(
      'document.querySelector(\'[role="dialog"] #organization-session-note\')?.value === ' + JSON.stringify(newNote),
    );
    if (!retainedNote) throw new Error("The failed organization session note was cleared instead of being retained");
    const failedRows = await selectRows(
      "school_clinic_sessions",
      `child_id=eq.${fixture.child.id}&note=eq.${encodeURIComponent(newNote)}&select=id`,
    );
    if (failedRows.length !== 0) throw new Error("The failed organization session unexpectedly created a row");
    await browser.client.evaluate(
      'document.querySelector(\'[role="dialog"] [data-testid="button-save-organization-session"]\')?.click()',
    );
    await waitForExpression(
      browser.client,
      `document.body.innerText.includes(${JSON.stringify(newNote)}) && !document.querySelector('[data-testid="organization-session-save-error"]')`,
      "the retried organization session",
    );
    const savedOrganizationSessionAfterReload =
      `window.location.pathname === "/organization/${fixture.organization.id}/child/${fixture.child.id}"`
      + ` && document.readyState === "complete"`
      + ` && Boolean(document.querySelector('[data-testid="organization-child-profile-header"]'))`
      + ` && document.body.innerText.includes(${JSON.stringify(newNote)})`;
    await reloadAndWaitForExpression(
      browser.client,
      savedOrganizationSessionAfterReload,
      "the saved organization session after reload",
    );
    await waitForStableExpression(
      browser.client,
      savedOrganizationSessionAfterReload,
      "the saved organization session after reload",
      500,
    );
    const savedRows = await selectRows(
      "school_clinic_sessions",
      `child_id=eq.${fixture.child.id}&note=eq.${encodeURIComponent(newNote)}&select=id`,
    );
    if (savedRows.length !== 1) {
      throw new Error(`The retried organization session was saved ${savedRows.length} times instead of exactly once`);
    }
    if ([...requests].some((url) => url.includes(`/child/${fixture.child.id}`) && !url.includes("/organization/"))) {
      throw new Error("The organization session recovery used a private child endpoint");
    }
    console.log("[organization-browser-smoke] PASS authenticated organization patient flow");
    console.log("[organization-browser-smoke] PASS generic IEP email link survived sign-in and opened the organization area");
    console.log("[organization-browser-smoke] PASS assigned therapists saved separate profession-specific profiles visible after refresh");
    console.log("[organization-browser-smoke] PASS organization IEP suggestions refreshed for each selected therapist profession");
    console.log("[organization-browser-smoke] PASS failed organization IEP job retry kept the selected profile and approved goal");
    console.log("[organization-browser-smoke] PASS assigned therapist's retried IEP draft stayed inactive and survived reload");
    console.log("[organization-browser-smoke] PASS unassigned therapist could not access the child profile, save another profile, or start an IEP draft");
    console.log("[organization-browser-smoke] PASS therapist without current organization membership could not see the child record or AI draft");
    console.log("[organization-browser-smoke] PASS organization page hid children assigned to another therapist");
    console.log("[organization-browser-smoke] PASS direct unassigned child access returned 403 and showed the authorization message");
    console.log("[organization-browser-smoke] PASS unassigned child profile, sessions, and care team stayed hidden");
    console.log("[organization-browser-smoke] PASS cross-organization child access returned 403 and kept profile, sessions, and care team hidden");
    console.log("[organization-browser-smoke] PASS organization manager opened a child assigned to another therapist");
    console.log("[organization-browser-smoke] PASS organization manager saw read-only session controls and sent no restricted session request");
    console.log("[organization-browser-smoke] PASS platform administrator opened the same child after selecting the organization");
    console.log("[organization-browser-smoke] PASS platform administrator switched organizations without stale children");
    console.log("[organization-browser-smoke] PASS organization selection and child workspace requests matched the selected organization");
    console.log("[organization-browser-smoke] PASS selected organization and scoped child list survived browser reload");
    console.log("[organization-browser-smoke] PASS private child path was not used");
    console.log("[organization-browser-smoke] PASS failed organization session stayed available for retry");
    console.log("[organization-browser-smoke] PASS organization session retry created exactly one row");
    console.log("[organization-browser-smoke] PASS saved organization session survived reload");
    console.log("[organization-browser-smoke] PASS dashboard quick actions preserved the selected patient across navigation and dialogs");
    console.log("[organization-browser-smoke] PASS dashboard quick actions opened new/existing תל״א and all documentation types");
    console.log("[organization-browser-smoke] PASS failed dashboard session documentation stayed open with entered values for retry");
    console.log("[organization-browser-smoke] PASS dashboard session documentation retry created exactly one row");
    console.log("[organization-browser-smoke] PASS failed child-profile session documentation retained all profession-specific values");
    console.log("[organization-browser-smoke] PASS child-profile session retry created exactly one row for the selected child");
  } catch (error) {
    const serverFailures = responses
      .filter(({ status }) => status >= 500)
      .map(({ url, status }) => {
        try {
          const pathname = new URL(url).pathname;
          const expectedSessionFailure =
            status === 503
            && (
              pathname === "/rest/v1/sessions"
              || /^\/api\/school-clinic\/children\/[^/]+\/sessions$/.test(pathname)
            );
          return expectedSessionFailure ? null : `${status} ${pathname}`;
        } catch {
          return `${status} unknown`;
        }
      })
      .filter(Boolean);
    if (browserErrors.length || serverFailures.length) {
      const forbiddenPaths = responses
        .filter(({ status }) => status === 403)
        .map(({ url }) => {
          try {
            return new URL(url).pathname;
          } catch {
            return "unknown";
          }
        });
      const browserErrorSummary = browserErrors.length
        ? `; browser-errors=${[...new Set(browserErrors)].join(" | ")}`
        : "";
      throw new Error(`${error instanceof Error ? error.message : String(error)}${browserErrorSummary}; server-failures=${[...new Set(serverFailures)].join(",") || "none"}; forbidden-paths=${[...new Set(forbiddenPaths)].join(",") || "none"}`);
    }
    throw error;
  } finally {
    await Promise.all([
      browser.close(),
      managerBrowser?.close() ?? Promise.resolve(),
    ]);
  }
}

async function main() {
  requiredEnv();
  await recoverInterruptedRuns();
  let fixture = {
    runTag: RUN_TAG,
    createdAt: new Date().toISOString(),
    cleanupIds: { organizations: [], children: [], privateChildren: [], users: [] },
  };
  activeFixture = fixture;
  const iepAiMock = {
    enabled: false,
    recommendationsByProfile: new Map(),
    recommendationRequests: [],
    draftRequests: [],
    legacyDraftRequests: [],
    retryRequests: [],
    draftsByJob: new Map(),
    failedDraftJobs: new Map(),
    failNextDraftJob: false,
    aiJobId: null,
    aiJobStatus: null,
    aiJobErrorRead: false,
    aiJobStartedAt: null,
    aiJobCompletedAt: null,
    aiJobTargetRoute: null,
    aiJobChildId: null,
    aiJobErrorMessage: "הפקת טיוטת התל״א נכשלה בבדיקת הדפדפן. אפשר לנסות שוב.",
    aiJobDraft: null,
    createAiJobDraft() {
      const request = this.draftRequests.at(-1);
      const input = request?.input ?? {};
      const approvedIds = new Set(Array.isArray(input.suggestedGoalIds) ? input.suggestedGoalIds : []);
      const recommendations = this.recommendationsByProfile.get(input.profileId) ?? [];
      const approvedGoals = recommendations
        .filter((goal) => approvedIds.has(goal.id))
        .map((goal) => ({
          description: goal.description,
          category: goal.category ?? "מטרה מאושרת",
          indicators: "מדד בדיקה",
          strategies: "אסטרטגיית בדיקה",
          timeline: "השנה",
          approvedGoalId: goal.id,
        }));
      this.aiJobDraft = {
        id: "organization-iep-browser-draft",
        sourceProfileId: input.profileId,
        profession: "קלינאות תקשורת",
        schoolYear: input.schoolYear,
        period: input.period,
        content: {
          summary: "טיוטת בדיקה לדפדפן",
          strengths_and_successes: "חוזקה שאומתה בבדיקת הדפדפן",
          present_level: "רמת תפקוד לדוגמה",
          goals: approvedGoals,
          recommendations: "המלצה לצוות לבדיקה",
          parent_recommendations: "המלצה להורים לבדיקה",
        },
        createdAt: new Date().toISOString(),
        isActive: false,
      };
      return this.aiJobDraft;
    },
    aiJobOverview() {
      if (!this.aiJobId || !this.aiJobStatus) {
        return { jobs: [], notifications: [], unreadCount: 0 };
      }
      const errorNote = {
        id: `${this.aiJobId}-error`,
        jobId: this.aiJobId,
        kind: "error",
        title: "הכנת טיוטת תל״א",
        message: this.aiJobErrorMessage,
        targetRoute: this.aiJobTargetRoute,
        isRead: this.aiJobErrorRead,
        createdAt: this.aiJobStartedAt,
      };
      const readyNote = {
        id: `${this.aiJobId}-ready`,
        jobId: this.aiJobId,
        kind: "ready",
        title: "טיוטת תל״א מוכנה",
        message: "טיוטת בדיקה לדפדפן נשמרה כטיוטה לא פעילה.",
        targetRoute: this.aiJobTargetRoute,
        isRead: false,
        createdAt: this.aiJobCompletedAt,
      };
      const completed = this.aiJobStatus === "completed";
      return {
        jobs: [{
          jobId: this.aiJobId,
          childId: this.aiJobChildId,
          taskType: "organization_iep_draft",
          status: this.aiJobStatus,
          targetRoute: this.aiJobTargetRoute,
          createdAt: this.aiJobStartedAt,
          completedAt: completed ? this.aiJobCompletedAt : null,
        }],
        notifications: completed ? [errorNote, readyNote] : [errorNote],
        unreadCount: completed ? 1 : (this.aiJobErrorRead ? 0 : 1),
      };
    },
    respond({ method, pathname, body, organizationId }) {
      if (method === "POST" && pathname === "/api/ai-jobs/start") {
        if (body?.operation === "smart_content" && body?.input?.type === "parent_snapshot") {
          return {
            status: 202,
            body: { jobId: `parent-summary-browser-${body.childId}`, status: "queued", reused: false },
          };
        }
        if (body?.operation !== "organization_iep_draft") {
          return { status: 400, body: { error: "Unexpected AI job operation in organization browser smoke" } };
        }
        this.draftRequests.push(body);
        this.aiJobId = `organization-iep-browser-${this.draftRequests.length}`;
        this.aiJobStatus = this.failNextDraftJob ? "failed" : "queued";
        this.failNextDraftJob = false;
        this.aiJobErrorRead = false;
        this.aiJobStartedAt = new Date().toISOString();
        this.aiJobCompletedAt = null;
        this.aiJobChildId = body.childId;
        this.aiJobTargetRoute = organizationId
          ? `/organization/${organizationId}/child/${body.childId}`
          : `/child/${body.childId}`;
        this.aiJobDraft = null;
        return {
          status: 202,
          body: { jobId: this.aiJobId, status: "queued", reused: false },
        };
      }
      if (method === "GET" && pathname === "/api/ai-jobs/recent") {
        return { body: this.aiJobOverview() };
      }
      if (method === "POST" && pathname === "/api/ai-jobs/mark-all-read") {
        this.aiJobErrorRead = true;
        return { body: { ok: true } };
      }
      const retryMatch = pathname.match(/^\/api\/ai-jobs\/([^/]+)\/retry$/);
      if (method === "POST" && retryMatch) {
        const jobId = retryMatch[1];
        this.retryRequests.push(jobId);
        if (jobId !== this.aiJobId || this.aiJobStatus !== "failed") {
          return { status: 404, body: { error: "Unknown failed smoke job" } };
        }
        this.aiJobStatus = "completed";
        this.aiJobCompletedAt = new Date().toISOString();
        this.createAiJobDraft();
        this.draftsByJob.set(jobId, this.aiJobDraft);
        return { status: 202, body: { jobId, status: "queued", reused: false } };
      }
      const markReadMatch = pathname.match(/^\/api\/ai-jobs\/([^/]+)\/mark-read$/);
      if (method === "POST" && markReadMatch) {
        if (markReadMatch[1] === this.aiJobId) this.aiJobErrorRead = true;
        return { body: { ok: true } };
      }
      if (method === "GET" && pathname.endsWith("/iep-ai-drafts")) {
        return {
          body: {
            drafts: this.aiJobStatus === "completed" && this.aiJobDraft
              ? [this.aiJobDraft]
              : [],
          },
        };
      }
      if (method === "POST" && pathname.endsWith("/ieps/recommend-goals")) {
        const profileId = body?.profileId;
        this.recommendationRequests.push({ profileId });
        const recommendations = this.recommendationsByProfile.get(profileId);
        return recommendations
          ? { body: { recommendations } }
          : { status: 400, body: { error: "Unexpected smoke profile for IEP recommendations" } };
      }
      if (method === "POST" && pathname.endsWith("/ieps/draft")) {
        this.legacyDraftRequests.push(body);
        const jobId = `organization-iep-browser-legacy-${this.legacyDraftRequests.length}`;
        if (this.failNextDraftJob) {
          this.failNextDraftJob = false;
          this.failedDraftJobs.set(jobId, "הפקת הטיוטה נכשלה בבדיקת הדפדפן. אפשר לנסות שוב.");
          return { status: 202, body: { jobId, stage: "collecting", reused: false } };
        }
        const approvedGoals = Array.isArray(body?.suggestedGoals) ? body.suggestedGoals : [];
        this.draftsByJob.set(jobId, {
          summary: "טיוטת בדיקה לדפדפן",
          strengths_and_successes: "חוזקה שאומתה בבדיקת הדפדפן",
          present_level: "רמת תפקוד לדוגמה",
          goals: approvedGoals.map((description) => ({
            description,
            category: "מטרה מאושרת",
            indicators: "מדד בדיקה",
            strategies: "אסטרטגיית בדיקה",
            timeline: "השנה",
          })),
          recommendations: "המלצה לצוות לבדיקה",
          parent_recommendations: "המלצה להורים לבדיקה",
        });
        return { status: 202, body: { jobId, stage: "collecting", reused: false } };
      }
      const jobId = pathname.split("/").filter(Boolean).at(-1);
      const failure = this.failedDraftJobs.get(jobId);
      if (failure) return { body: { stage: "error", error: failure } };
      const draft = this.draftsByJob.get(jobId);
      return draft ? { body: { stage: "done", draft } } : null;
    },
  };
  let api;
  let vite;
  let proxy;
  let receivedSignal;
  let proxyShutdownFor;
  let proxyShutdown;
  const apiShutdown = { child: undefined, promise: Promise.resolve() };
  const viteShutdown = { child: undefined, promise: Promise.resolve() };
  const closeProxy = () => {
    if (proxy && proxyShutdownFor !== proxy) {
      proxyShutdownFor = proxy;
      proxyShutdown = proxy.close();
    }
    if (!proxy) return Promise.resolve();
    return proxyShutdown;
  };
  const stopOneService = (child, shutdown) => {
    if (child && shutdown.child !== child) {
      shutdown.child = child;
      shutdown.promise = stopService(child);
    }
    return shutdown.promise;
  };
  const stopServices = () => {
    return Promise.all([
      stopOneService(api, apiShutdown),
      stopOneService(vite, viteShutdown),
    ]);
  };
  const throwIfInterrupted = () => {
    if (receivedSignal) throw new Error(`Browser smoke interrupted by ${receivedSignal}`);
  };
  const onSignal = (signal) => {
    receivedSignal = signal;
    process.exitCode = signal === "SIGINT" ? 130 : 143;
    for (const stopBrowser of activeBrowserStops) stopBrowser();
    void closeProxy();
    void stopServices();
  };
  const onSigint = () => onSignal("SIGINT");
  const onSigterm = () => onSignal("SIGTERM");
  process.once("SIGINT", onSigint);
  process.once("SIGTERM", onSigterm);
  try {
    await writeFixtureJournal(fixture);
    fixture = await seedFixture(fixture);
    activeFixture = fixture;
    if (SESSION_PROGRESS_CHART_SUMMARIES_ONLY) {
      const privateChild = await insertRow("children", {
        therapist_id: fixture.user.id,
        organization_id: null,
        name: `ילד גרף בדיקת דפדפן ${RUN_TAG}`,
        gender: "זכר",
        age: 7,
        diagnosis: "בדיקת תצוגת גרף",
      });
      fixture.privateChild = privateChild;
      await recordFixtureId("privateChildren", privateChild.id);
      const metricSets = [
        ["**שיתוף פעולה:** טוב", "**מיקוד וריכוז:** גבוה", "**התקדמות במפגש:** משמעותית"],
        ["**שיתוף פעולה:** מצוין", "**מיקוד וריכוז:** בינוני", "**התקדמות במפגש:** מתונה"],
        ["**שיתוף פעולה:** נמוך", "**מיקוד וריכוז:** נמוך", "**התקדמות במפגש:** מינימלית"],
      ];
      for (const [index, observations] of metricSets.entries()) {
        await insertRow("sessions", {
          child_id: privateChild.id,
          therapist_id: fixture.user.id,
          date: `2026-08-${String(20 + index)}T10:00:00Z`,
          observations: observations.join("\n"),
          is_locked: false,
        });
      }
    }
    activeFixture = fixture;
    await writeFixtureJournal(fixture);
    if (ECOLOGICAL_AGE_THREE_ONLY) {
      iepAiMock.ecologicalDraft = await createEcologicalDraftMock(fixture);
    }
    throwIfInterrupted();
    const apiPort = await createPort();
    const vitePort = await createPort();
    throwIfInterrupted();
    api = startService(
      "api-server",
      "pnpm",
      ["--filter", "@workspace/api-server", "run", "dev"],
      {
        ...process.env,
        VITE_SUPABASE_URL: SUPABASE_URL,
        VITE_SUPABASE_ANON_KEY: ANON_KEY,
        SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
        SUPABASE_PRODUCTION_URL: APPLICATION_SUPABASE_URL,
        PORT: String(apiPort),
        NODE_ENV: "development",
        STEPUP_ORGANIZATION_BROWSER_SMOKE: "1",
        EMAIL_DELIVERY_DISABLED: "1",
        // This temporary API server shares the isolated test project with
        // integration tests. Do not let its startup/periodic account sweep ban
        // their disposable users while the browser flow is running.
        DISABLE_AUTH_BAN_SYNC: "1",
      },
    );
    await waitForHttp(`http://127.0.0.1:${apiPort}/api/healthz`, api, "the API server");
    throwIfInterrupted();
    vite = startService(
      "stepup",
      "pnpm",
      ["--filter", "@workspace/stepup", "run", "dev"],
      {
        ...process.env,
        VITE_SUPABASE_URL: SUPABASE_URL,
        VITE_SUPABASE_ANON_KEY: ANON_KEY,
        SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
        SUPABASE_PRODUCTION_URL: APPLICATION_SUPABASE_URL,
        PORT: String(vitePort),
        BASE_PATH: "/",
      },
    );
    await waitForHttp(`http://127.0.0.1:${vitePort}/`, vite, "the StepUp dev server");
    throwIfInterrupted();
    proxy = await startProxy(vitePort, apiPort, iepAiMock);
    await waitForHttp(
      `http://127.0.0.1:${proxy.port}/`,
      null,
      "the smoke proxy",
      timeoutMs,
      () => Boolean(receivedSignal),
    );
    throwIfInterrupted();
    await runBrowser(`http://127.0.0.1:${proxy.port}`, fixture, iepAiMock);
  } finally {
    process.removeListener("SIGINT", onSigint);
    process.removeListener("SIGTERM", onSigterm);
    const shutdownErrors = [];
    try {
      await closeProxy();
    } catch (error) {
      shutdownErrors.push(`proxy shutdown: ${error instanceof Error ? error.message : String(error)}`);
    }
    const stopped = await Promise.allSettled(await stopServices());
    for (const result of stopped) {
      if (result.status === "rejected") {
        shutdownErrors.push(`service shutdown: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`);
      }
    }
    try {
      await cleanFixture(fixture);
      await rm(JOURNAL_PATH, { force: true });
    } catch (error) {
      shutdownErrors.push(`fixture teardown: ${error instanceof Error ? error.message : String(error)}`);
    }
    activeFixture = undefined;
    if (shutdownErrors.length) {
      throw new Error(`Browser-smoke teardown failed:\n${shutdownErrors.join("\n")}`);
    }
  }
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  main().catch((error) => {
    console.error(`[organization-browser-smoke] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}