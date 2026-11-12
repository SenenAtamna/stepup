import { randomUUID } from "node:crypto";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { assertIsolatedTestProject } from "./sync-test-supabase-schema.mjs";

/*
 * Task 623 reusable isolated-data/API harness.
 *
 * setup:   creates only synthetic test-project users/orgs/children. The manager
 *          remains unassigned and is not designated a kindergarten teacher;
 *          perform both required actions through the browser UI.
 * prepare: set the organization-only teacher profession and child assignment
 *          through the real school-clinic API for targeted UI follow-ups.
 * verify:  after the browser journey, verifies persisted manager contribution,
 *          peer own-form isolation, cross-organization authorization, and
 *          resistance to forged contribution author IDs.
 * verify-authorship: run only the negative peer author-forgery API check.
 * cleanup: removes only IDs recorded in the protected fixture journal.
 *
 * Required env: SUPABASE_TEST_URL, SUPABASE_TEST_ANON_KEY,
 * SUPABASE_TEST_SERVICE_ROLE_KEY, SUPABASE_TEST_PROJECT_REF, and
 * SUPABASE_PRODUCTION_URL (or VITE_SUPABASE_URL). `verify` also requires
 * TASK623_APP_ORIGIN (the isolated app/API origin).
 * Never pass production credentials to this script.
 */

const fixturePathFromArgs = () => {
  const index = process.argv.indexOf("--fixture");
  return index >= 0 ? process.argv[index + 1] : process.env.TASK623_FIXTURE_PATH;
};

function config() {
  const env = process.env;
  const applicationUrl =
    env.SUPABASE_PRODUCTION_URL ?? env.VITE_SUPABASE_URL ?? "";
  const required = [
    ["SUPABASE_TEST_URL", env.SUPABASE_TEST_URL],
    ["SUPABASE_TEST_ANON_KEY", env.SUPABASE_TEST_ANON_KEY],
    ["SUPABASE_TEST_SERVICE_ROLE_KEY", env.SUPABASE_TEST_SERVICE_ROLE_KEY],
    ["SUPABASE_TEST_PROJECT_REF", env.SUPABASE_TEST_PROJECT_REF],
    ["application Supabase URL", applicationUrl],
  ];
  const missing = required.filter(([, value]) => !value).map(([name]) => name);
  if (missing.length) throw new Error(`Missing isolated test configuration: ${missing.join(", ")}`);

  const projectRef = assertIsolatedTestProject(
    env.SUPABASE_TEST_URL,
    applicationUrl,
    env.SUPABASE_TEST_PROJECT_REF,
  );
  if (projectRef !== "ysvotyqqtyxjlmsoxutd") {
    throw new Error("Task 623 is designated only for the configured isolated test project");
  }
  return {
    url: env.SUPABASE_TEST_URL,
    anon: env.SUPABASE_TEST_ANON_KEY,
    service: env.SUPABASE_TEST_SERVICE_ROLE_KEY,
    projectRef,
  };
}

function serviceHeaders(c) {
  return {
    apikey: c.service,
    Authorization: `Bearer ${c.service}`,
    "Content-Type": "application/json",
  };
}

async function request(url, options = {}) {
  const response = await fetch(url, options);
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 400);
    throw new Error(`${options.method ?? "GET"} ${new URL(url).pathname} returned ${response.status}: ${detail}`);
  }
  if (response.status === 204) return null;
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

async function insertRow(c, table, row) {
  const rows = await request(`${c.url}/rest/v1/${table}`, {
    method: "POST",
    headers: { ...serviceHeaders(c), Prefer: "return=representation" },
    body: JSON.stringify(row),
  });
  if (!Array.isArray(rows) || !rows[0]) throw new Error(`Insert into ${table} returned no row`);
  return rows[0];
}

async function patchProfile(c, id, values) {
  await request(`${c.url}/rest/v1/profiles?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { ...serviceHeaders(c), Prefer: "return=minimal" },
    body: JSON.stringify(values),
  });
}

async function saveJournal(file, fixture) {
  await writeFile(file, JSON.stringify(fixture, null, 2), { mode: 0o600 });
}

async function setup(c) {
  const tag = `task623_${Date.now()}_${randomUUID().slice(0, 6)}`;
  const file = join(tmpdir(), `stepup-task-623-${tag}.json`);
  const fixture = {
    tag,
    projectRef: c.projectRef,
    createdAt: new Date().toISOString(),
    organizations: [],
    children: [],
    users: [],
    accounts: {},
    expectedClinicAnswer: `משימה 623 תשובת גננת ${tag}`,
    expectedClinicNote: `הערה למשימה 623 ${tag}`,
    expectedStepUpAnswer: `משימה 623 StepUp תשובת גננת ${tag}`,
    expectedStepUpNote: `הערת StepUp משימה 623 ${tag}`,
  };
  await saveJournal(file, fixture);

  const createUser = async (label, profession, organizationId, role, sequence) => {
    const email = `${tag}_${label}@stepupapp.co`;
    const password = `Pw623_${tag.slice(-12)}_${label}!`;
    if (password.length >= 72) throw new Error("Synthetic user password must remain under 72 characters");
    const user = await request(`${c.url}/auth/v1/admin/users`, {
      method: "POST",
      headers: serviceHeaders(c),
      body: JSON.stringify({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: `משימת 623 ${label} ${tag}` },
      }),
    });
    fixture.users.push(user.id);
    fixture.accounts[label] = { id: user.id, email, password };
    await saveJournal(file, fixture);

    const suffix = `${Date.now().toString().slice(-8)}${sequence}`;
    await patchProfile(c, user.id, {
      full_name: `משימת 623 ${label} ${tag}`,
      profession,
      id_number: `9${suffix}`,
      birth_date: "1990-01-01",
      license_number: `T623-${sequence}-${tag.slice(-6)}`,
      institution: "ארגון בדיקה מבודד",
      organization_id: organizationId,
      organization_role: role,
      is_admin: false,
      subscription_status: "active",
      payment_exempt: false,
    });
    await insertRow(c, "organization_memberships", {
      user_id: user.id,
      organization_id: organizationId,
      organization_role: role,
      status: "approved",
    });
    return user.id;
  };

  try {
    const main = await insertRow(c, "organizations", {
      name: `משימת 623 ${tag}`,
      type: "clinic",
      join_code: `T623${tag.slice(-8).toUpperCase()}`,
    });
    fixture.organizations.push(main.id);
    fixture.mainOrg = main.id;
    await saveJournal(file, fixture);

    const other = await insertRow(c, "organizations", {
      name: `משימת 623 ארגון שני ${tag}`,
      type: "school",
      join_code: `O623${tag.slice(-8).toUpperCase()}`,
    });
    fixture.organizations.push(other.id);
    fixture.otherOrg = other.id;
    await saveJournal(file, fixture);

    const managerId = await createUser("manager", "ריפוי בעיסוק", main.id, "manager", 1);
    const peerId = await createUser("peer", "גננת", main.id, "therapist", 2);
    const externalId = await createUser("external", "גננת", other.id, "therapist", 3);

    const child = await insertRow(c, "school_clinic_children", {
      organization_id: main.id,
      name: `ילד 623 ${tag}`,
      age: 5,
      class_name: "גן בדיקה",
      status: "פעיל",
      created_by: managerId,
    });
    fixture.children.push(child.id);
    fixture.child = child.id;
    await saveJournal(file, fixture);

    const otherChild = await insertRow(c, "school_clinic_children", {
      organization_id: other.id,
      name: `ילד 623 חיצוני ${tag}`,
      age: 6,
      class_name: "גן חיצוני",
      status: "פעיל",
      created_by: externalId,
    });
    fixture.children.push(otherChild.id);
    fixture.otherChild = otherChild.id;
    await saveJournal(file, fixture);

    await insertRow(c, "school_clinic_child_assignments", {
      organization_id: main.id,
      child_id: child.id,
      therapist_id: peerId,
      role: "מטפלת נוספת",
      status: "פעילה",
      start_date: "2026-09-01",
      created_by: managerId,
    });
    await insertRow(c, "school_clinic_child_assignments", {
      organization_id: other.id,
      child_id: otherChild.id,
      therapist_id: externalId,
      role: "מובילה",
      status: "פעילה",
      start_date: "2026-09-01",
      created_by: externalId,
    });

    const registry = await request(
      `${c.url}/rest/v1/organization_capability_registry?key=eq.ecological_iep&select=key,default_enabled`,
      { headers: serviceHeaders(c) },
    );
    if (!registry?.[0]?.default_enabled) throw new Error("ecological_iep is not enabled by default");
    await saveJournal(file, fixture);
    console.log(JSON.stringify({
      phase: "setup",
      fixtureFile: file,
      projectRef: c.projectRef,
      organizationIds: fixture.organizations,
      childIds: fixture.children,
      managerCredentialsFile: file,
      uiSteps: [
        "Sign in as accounts.manager; use the organization Team UI to set self to kindergarten teacher.",
        "Use the child editor to assign manager to child; keep peer assigned.",
        "For layout-only follow-ups, run the prepare command instead of repeating those two UI actions; then run verify-authorship.",
        "At 390px open the teacher profile and save expectedClinicAnswer/expectedClinicNote.",
        "Repeat save/reload in /organization/{mainOrg}/child/{child} using expectedStepUpAnswer/expectedStepUpNote.",
        "Run verify, then cleanup with the same fixture file.",
      ],
    }, null, 2));
  } catch (error) {
    console.error(`Setup stopped; isolated fixture journal retained for cleanup: ${file}`);
    throw error;
  }
}

async function loadFixture(c, file) {
  if (!file) throw new Error("Pass --fixture <path> or set TASK623_FIXTURE_PATH");
  const fixture = JSON.parse(await readFile(file, "utf8"));
  if (fixture.projectRef !== c.projectRef || !fixture.tag?.startsWith("task623_")) {
    throw new Error("Fixture journal does not match the designated isolated project/run");
  }
  return fixture;
}

async function signIn(c, account) {
  const payload = await request(`${c.url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: c.anon, "Content-Type": "application/json" },
    body: JSON.stringify({ email: account.email, password: account.password }),
  });
  if (!payload?.access_token) throw new Error("Synthetic test user sign-in returned no access token");
  return payload.access_token;
}

async function getEcological(appOrigin, token, organizationId, childId) {
  return appApi(
    appOrigin,
    `/api/school-clinic/children/${encodeURIComponent(childId)}/ecological?schoolYear=2026-2027&period=beginning`,
    token,
    organizationId,
  );
}

async function appApi(appOrigin, path, token, organizationId, method = "GET", body) {
  const url = new URL(path, appOrigin);
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "X-Organization-Id": organizationId,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  return { status: response.status, data };
}

async function prepare(c, fixture) {
  const appOrigin = process.env.TASK623_APP_ORIGIN;
  if (!appOrigin) throw new Error("Set TASK623_APP_ORIGIN to the isolated app/API origin");
  const manager = fixture.accounts.manager;
  const token = await signIn(c, manager);
  const profession = await appApi(
    appOrigin,
    `/api/school-clinic/team/${encodeURIComponent(manager.id)}/profession`,
    token,
    fixture.mainOrg,
    "PUT",
    { profession: "kindergarten_teacher" },
  );
  if (profession.status !== 200) throw new Error(`Setting the org-only teacher profession returned ${profession.status}`);
  const assignment = await appApi(
    appOrigin,
    `/api/school-clinic/children/${encodeURIComponent(fixture.child)}`,
    token,
    fixture.mainOrg,
    "PATCH",
    {
      name: `ילד 623 ${fixture.tag}`,
      age: 5,
      className: "גן בדיקה",
      status: "פעיל",
      assignments: [
        { therapistId: manager.id, role: "מובילה", startDate: "2026-09-01" },
        { therapistId: fixture.accounts.peer.id, role: "מטפלת נוספת", startDate: "2026-09-01" },
      ],
    },
  );
  if (assignment.status !== 200) throw new Error(`Assigning the manager through the school-clinic API returned ${assignment.status}`);
  console.log(JSON.stringify({ phase: "prepare", professionStatus: profession.status, assignmentStatus: assignment.status }));
}

async function verifyAuthorship(c, fixture, tokens) {
  const appOrigin = process.env.TASK623_APP_ORIGIN;
  if (!appOrigin) throw new Error("Set TASK623_APP_ORIGIN to the isolated app/API origin");
  const managerToken = tokens?.manager ?? await signIn(c, fixture.accounts.manager);
  const peerToken = tokens?.peer ?? await signIn(c, fixture.accounts.peer);
  const [managerBefore, peerBefore] = await Promise.all([
    getEcological(appOrigin, managerToken, fixture.mainOrg, fixture.child),
    getEcological(appOrigin, peerToken, fixture.mainOrg, fixture.child),
  ]);
  const managerBeforeMine = (managerBefore.data.contributions ?? []).find(
    (item) => item.author_id === fixture.accounts.manager.id,
  ) ?? null;
  const peerBeforeMine = (peerBefore.data.contributions ?? []).find(
    (item) => item.author_id === fixture.accounts.peer.id,
  ) ?? null;
  const marker = `Task623 forged author check ${randomUUID()}`;
  const attempt = await appApi(
    appOrigin,
    `/api/school-clinic/children/${encodeURIComponent(fixture.child)}/ecological?schoolYear=2026-2027&period=beginning`,
    peerToken,
    fixture.mainOrg,
    "POST",
    {
      action: "contribution",
      expectedVersion: peerBeforeMine?.version ?? 0,
      authorId: fixture.accounts.manager.id,
      author_id: fixture.accounts.manager.id,
      userId: fixture.accounts.manager.id,
      user_id: fixture.accounts.manager.id,
      content: {
        answers: { attendance_context: marker },
        notes: {},
        environmentAnswers: {},
        environmentNotes: {},
        domainEvidence: {},
      },
    },
  );
  const [managerAfter, peerAfter] = await Promise.all([
    getEcological(appOrigin, managerToken, fixture.mainOrg, fixture.child),
    getEcological(appOrigin, peerToken, fixture.mainOrg, fixture.child),
  ]);
  const managerAfterMine = (managerAfter.data.contributions ?? []).find(
    (item) => item.author_id === fixture.accounts.manager.id,
  ) ?? null;
  const peerAfterMine = (peerAfter.data.contributions ?? []).find(
    (item) => item.author_id === fixture.accounts.peer.id,
  ) ?? null;
  const managerUnchanged = JSON.stringify(managerBeforeMine) === JSON.stringify(managerAfterMine);
  const attributedToPeer = attempt.status === 200
    && peerAfterMine?.author_id === fixture.accounts.peer.id
    && JSON.stringify(peerAfterMine.content ?? {}).includes(marker);
  const rejectedWithoutWrite = [400, 403].includes(attempt.status)
    && JSON.stringify(peerBeforeMine) === JSON.stringify(peerAfterMine);
  const authorizedContext = managerBefore.status === 200
    && managerBefore.data.currentUserId === fixture.accounts.manager.id
    && peerBefore.status === 200
    && peerBefore.data.currentUserId === fixture.accounts.peer.id
    && peerBefore.data.canContribute === true;
  return {
    passed: authorizedContext && managerUnchanged && (attributedToPeer || rejectedWithoutWrite),
    report: {
      authorizedPeerContext: authorizedContext,
      attemptStatus: attempt.status,
      managerContributionUnchanged: managerUnchanged,
      managerVersionBefore: managerBeforeMine?.version ?? null,
      managerVersionAfter: managerAfterMine?.version ?? null,
      acceptedAndAttributedToPeer: attributedToPeer,
      rejectedWithoutPeerWrite: rejectedWithoutWrite,
    },
  };
}

async function verify(c, fixture) {
  const appOrigin = process.env.TASK623_APP_ORIGIN;
  if (!appOrigin) throw new Error("Set TASK623_APP_ORIGIN to the isolated StepUp app/API origin");
  const parsedOrigin = new URL(appOrigin);
  if (!["http:", "https:"].includes(parsedOrigin.protocol)) throw new Error("TASK623_APP_ORIGIN must be http(s)");
  const expectedStepUpAnswer =
    fixture.expectedStepUpAnswer ?? `משימה 623 StepUp תשובת גננת ${fixture.tag}`;
  const expectedStepUpNote =
    fixture.expectedStepUpNote ?? `הערת StepUp משימה 623 ${fixture.tag}`;

  const [managerToken, peerToken, externalToken] = await Promise.all([
    signIn(c, fixture.accounts.manager),
    signIn(c, fixture.accounts.peer),
    signIn(c, fixture.accounts.external),
  ]);
  const [manager, peer, deniedExternal, ownExternal] = await Promise.all([
    getEcological(appOrigin, managerToken, fixture.mainOrg, fixture.child),
    getEcological(appOrigin, peerToken, fixture.mainOrg, fixture.child),
    getEcological(appOrigin, externalToken, fixture.mainOrg, fixture.child),
    getEcological(appOrigin, externalToken, fixture.otherOrg, fixture.otherChild),
  ]);
  const authorship = await verifyAuthorship(c, fixture, {
    manager: managerToken,
    peer: peerToken,
  });
  const [profileRows, designationRows, assignmentRows] = await Promise.all([
    request(`${c.url}/rest/v1/profiles?id=eq.${encodeURIComponent(fixture.accounts.manager.id)}&select=profession`, {
      headers: serviceHeaders(c),
    }),
    request(`${c.url}/rest/v1/organization_ecological_teacher_permissions?organization_id=eq.${encodeURIComponent(fixture.mainOrg)}&user_id=eq.${encodeURIComponent(fixture.accounts.manager.id)}&select=user_id`, {
      headers: serviceHeaders(c),
    }),
    request(`${c.url}/rest/v1/school_clinic_child_assignments?organization_id=eq.${encodeURIComponent(fixture.mainOrg)}&child_id=eq.${encodeURIComponent(fixture.child)}&therapist_id=eq.${encodeURIComponent(fixture.accounts.manager.id)}&status=eq.${encodeURIComponent("פעילה")}&select=id`, {
      headers: serviceHeaders(c),
    }),
  ]);
  const managerMine = (manager.data.contributions ?? []).find(
    (item) => item.author_id === fixture.accounts.manager.id,
  );
  const peerLeaked = (peer.data.contributions ?? []).some(
    (item) => item.author_id === fixture.accounts.manager.id
      || JSON.stringify(item.content ?? {}).includes(fixture.tag),
  );
  const report = {
    manager: {
      status: manager.status,
      userIdMatches: manager.data.currentUserId === fixture.accounts.manager.id,
      profession: manager.data.profession,
      privateProfession: profileRows[0]?.profession ?? null,
      orgTeacherDesignationPersisted: designationRows.length === 1,
      assignedToChild: assignmentRows.length === 1,
      version: managerMine?.version ?? null,
      stepUpAnswerMatches: Object.values(managerMine?.content?.answers ?? {}).includes(expectedStepUpAnswer),
      stepUpNoteMatches: Object.values(managerMine?.content?.notes ?? {}).includes(expectedStepUpNote),
    },
    peer: {
      status: peer.status,
      userIdMatches: peer.data.currentUserId === fixture.accounts.peer.id,
      canContribute: peer.data.canContribute,
      ownContributionCount: (peer.data.contributions ?? []).length,
      managerContributionLeaked: peerLeaked,
    },
    external: {
      forbiddenOnMainOrganization: deniedExternal.status === 403
        && deniedExternal.data.code === "eco_forbidden",
      ownOrganizationStatus: ownExternal.status,
      managerDataLeakedIntoOwnOrganization: JSON.stringify(ownExternal.data.contributions ?? {}).includes(fixture.tag),
    },
    forgedAuthor: authorship.report,
  };
  const passed =
    report.manager.status === 200
    && report.manager.userIdMatches
    && report.manager.profession === "kindergarten_teacher"
    && report.manager.privateProfession === "ריפוי בעיסוק"
    && report.manager.orgTeacherDesignationPersisted
    && report.manager.assignedToChild
    && report.manager.version >= 1
    && report.manager.stepUpAnswerMatches
    && report.manager.stepUpNoteMatches
    && report.peer.status === 200
    && report.peer.userIdMatches
    && report.peer.canContribute
    && !report.peer.managerContributionLeaked
    && report.external.forbiddenOnMainOrganization
    && report.external.ownOrganizationStatus === 200
    && !report.external.managerDataLeakedIntoOwnOrganization
    && authorship.passed;
  console.log(JSON.stringify({ phase: "verify", passed, report }, null, 2));
  if (!passed) process.exitCode = 1;
}

async function deleteRows(c, table, filter) {
  await request(`${c.url}/rest/v1/${table}?${filter}`, {
    method: "DELETE",
    headers: { ...serviceHeaders(c), Prefer: "return=minimal" },
  });
}

async function cleanup(c, fixture, file) {
  for (const childId of fixture.children ?? []) {
    const childFilter = `child_id=eq.${encodeURIComponent(childId)}`;
    for (const table of [
      "organization_ecological_contributions",
      "organization_ecological_plans",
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
    ]) {
      await deleteRows(c, table, childFilter);
    }
  }
  for (const organizationId of fixture.organizations ?? []) {
    const orgFilter = `organization_id=eq.${encodeURIComponent(organizationId)}`;
    for (const table of [
      "organization_ecological_audit",
      "organization_ecological_templates",
      "organization_ecological_teacher_permissions",
      "school_clinic_audit_log",
      "organization_memberships",
      "join_requests",
    ]) {
      await deleteRows(c, table, orgFilter);
    }
  }
  for (const userId of fixture.users ?? []) {
    await patchProfile(c, userId, { organization_id: null, organization_role: null });
  }
  for (const childId of fixture.children ?? []) {
    await deleteRows(c, "school_clinic_children", `id=eq.${encodeURIComponent(childId)}`);
  }
  for (const organizationId of fixture.organizations ?? []) {
    await deleteRows(c, "organizations", `id=eq.${encodeURIComponent(organizationId)}`);
  }
  for (const userId of fixture.users ?? []) {
    const response = await fetch(`${c.url}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: "DELETE",
      headers: serviceHeaders(c),
    });
    if (!response.ok && response.status !== 404) {
      throw new Error(`Failed to delete synthetic auth user ${userId}: ${response.status}`);
    }
  }

  for (const organizationId of fixture.organizations ?? []) {
    const rows = await request(
      `${c.url}/rest/v1/organizations?id=eq.${encodeURIComponent(organizationId)}&select=id`,
      { headers: serviceHeaders(c) },
    );
    if (rows.length) throw new Error(`Organization ${organizationId} remains after cleanup`);
  }
  for (const childId of fixture.children ?? []) {
    const rows = await request(
      `${c.url}/rest/v1/school_clinic_children?id=eq.${encodeURIComponent(childId)}&select=id`,
      { headers: serviceHeaders(c) },
    );
    if (rows.length) throw new Error(`Child ${childId} remains after cleanup`);
  }
  for (const userId of fixture.users ?? []) {
    const [profiles, memberships] = await Promise.all([
      request(`${c.url}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=id`, {
        headers: serviceHeaders(c),
      }),
      request(`${c.url}/rest/v1/organization_memberships?user_id=eq.${encodeURIComponent(userId)}&select=user_id`, {
        headers: serviceHeaders(c),
      }),
    ]);
    if (profiles.length) throw new Error(`Profile ${userId} remains after cleanup`);
    if (memberships.length) throw new Error(`Memberships for user ${userId} remain after cleanup`);
  }
  if (file) await unlink(file);
  console.log(JSON.stringify({ phase: "cleanup", verified: true, projectRef: c.projectRef }));
}

async function main() {
  const c = config();
  const command = process.argv[2];
  if (command === "setup") return setup(c);
  const file = fixturePathFromArgs();
  const fixture = await loadFixture(c, file);
  if (command === "prepare") return prepare(c, fixture);
  if (command === "verify") return verify(c, fixture);
  if (command === "verify-authorship") {
    const result = await verifyAuthorship(c, fixture);
    console.log(JSON.stringify({ phase: "verify-authorship", ...result }, null, 2));
    if (!result.passed) process.exitCode = 1;
    return;
  }
  if (command === "cleanup") return cleanup(c, fixture, file);
  throw new Error("Usage: node scripts/kindergarten-teacher-ecological-regression.mjs <setup|prepare|verify|verify-authorship|cleanup> [--fixture <path>]");
}

main().catch((error) => {
  console.error(`[task623-ecological] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
