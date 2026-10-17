import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * End-to-end coverage for a therapist leaving an approved organization.
 *
 * This intentionally uses the real API route and Supabase Auth. Service-role
 * requests only create and inspect disposable fixtures; the leave request uses
 * the therapist's normal access token.
 *
 * Required env:
 *   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
 */

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? "";
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const hasEnv = Boolean(SUPABASE_URL && ANON_KEY && SERVICE_KEY);
const RUN_TAG = `organization_leave_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;

const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

const anonHeaders = {
  apikey: ANON_KEY,
  "Content-Type": "application/json",
};

interface TestUser {
  id: string;
  email: string;
  token: string;
}

async function createConfirmedUser(label: string): Promise<TestUser> {
  const email = `${RUN_TAG}_${label}@stepupapp.co`;
  const password = `Pw_${RUN_TAG}_${label}!`;
  const createResponse = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders,
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `בדיקת התנתקות ${label} ${RUN_TAG}` },
    }),
  });
  if (!createResponse.ok) {
    throw new Error(
      `Failed to create disposable ${label}: ${createResponse.status} ${await createResponse.text()}`,
    );
  }

  const created = (await createResponse.json()) as { id?: string };
  if (!created.id) throw new Error(`Disposable ${label} was created without an id`);

  const tokenResponse = await fetch(
    `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: anonHeaders,
      body: JSON.stringify({ email, password }),
    },
  );
  if (!tokenResponse.ok) {
    throw new Error(
      `Failed to sign in disposable ${label}: ${tokenResponse.status} ${await tokenResponse.text()}`,
    );
  }

  const token = (await tokenResponse.json()) as { access_token?: string };
  if (!token.access_token) {
    throw new Error(`Disposable ${label} sign-in did not return an access token`);
  }

  return { id: created.id, email, token: token.access_token };
}

async function createAdminSession(): Promise<TestUser> {
  const profileResponse = await fetch(
    `${SUPABASE_URL}/rest/v1/profiles?is_admin=eq.true&select=id,email&limit=1`,
    { headers: serviceHeaders },
  );
  if (!profileResponse.ok) {
    throw new Error(`Failed to find an admin profile: ${profileResponse.status}`);
  }

  const profiles = await profileResponse.json();
  const admin = Array.isArray(profiles) ? profiles[0] : null;
  if (!admin?.id || !admin.email) {
    throw new Error("No admin profile is available for organization-leave verification");
  }

  const linkResponse = await fetch(
    `${SUPABASE_URL}/auth/v1/admin/generate_link`,
    {
      method: "POST",
      headers: serviceHeaders,
      body: JSON.stringify({ type: "magiclink", email: admin.email }),
    },
  );
  if (!linkResponse.ok) {
    throw new Error(`Failed to create admin sign-in link: ${linkResponse.status}`);
  }

  const link = await linkResponse.json();
  if (typeof link?.action_link !== "string") {
    throw new Error("Admin sign-in link did not include an action URL");
  }

  const verifyResponse = await fetch(link.action_link, { redirect: "manual" });
  const location = verifyResponse.headers.get("location");
  if (!location) {
    throw new Error(`Admin sign-in link did not redirect: ${verifyResponse.status}`);
  }

  const token = new URLSearchParams(new URL(location).hash.slice(1)).get(
    "access_token",
  );
  if (!token) {
    throw new Error("Admin sign-in redirect did not include an access token");
  }

  return { id: admin.id, email: admin.email, token };
}

async function insertRow(
  table: string,
  row: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
    method: "POST",
    headers: { ...serviceHeaders, Prefer: "return=representation" },
    body: JSON.stringify(row),
  });
  if (!response.ok) {
    throw new Error(
      `Failed to seed ${table}: ${response.status} ${await response.text()}`,
    );
  }
  const rows = await response.json();
  if (!Array.isArray(rows) || !rows[0]) {
    throw new Error(`Seeded ${table} without a returned row`);
  }
  return rows[0] as Record<string, unknown>;
}

async function patchProfile(
  userId: string,
  profile: Record<string, unknown>,
): Promise<void> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}`, {
    method: "PATCH",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
    body: JSON.stringify(profile),
  });
  if (!response.ok) {
    throw new Error(
      `Failed to configure disposable profile: ${response.status} ${await response.text()}`,
    );
  }
}

async function readRows(
  table: string,
  query: string,
  headers = serviceHeaders,
): Promise<Array<Record<string, unknown>>> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`, {
    headers,
  });
  if (!response.ok) {
    throw new Error(
      `Failed to read ${table}: ${response.status} ${await response.text()}`,
    );
  }
  const rows = await response.json();
  return Array.isArray(rows) ? rows : [];
}

async function deleteRows(table: string, filter: string): Promise<void> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${filter}`, {
    method: "DELETE",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
  });
  if (!response.ok) {
    throw new Error(
      `Failed to clean ${table}: ${response.status} ${await response.text()}`,
    );
  }
}

async function deleteAuthUser(userId: string): Promise<void> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${userId}`, {
    method: "DELETE",
    headers: serviceHeaders,
  });
  if (!response.ok && response.status !== 404) {
    throw new Error(
      `Failed to clean disposable user: ${response.status} ${await response.text()}`,
    );
  }
}

async function leaveOrganization(
  endpoint: string,
  user: TestUser,
  organizationId: string,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${user.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ organization_id: organizationId }),
  });
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown>,
  };
}

async function simulateLeaveFailure(
  userId: string,
  organizationId: string,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/leave_organization`, {
    method: "POST",
    headers: serviceHeaders,
    body: JSON.stringify({
      p_user_id: userId,
      p_organization_id: organizationId,
      p_simulate_failure: true,
    }),
  });
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown>,
  };
}

async function replaceChildAssignments(
  organizationId: string,
  childId: string,
  userId: string,
  assignments: Array<Record<string, string>>,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/rpc/replace_school_clinic_child_assignments`,
    {
      method: "POST",
      headers: serviceHeaders,
      body: JSON.stringify({
        p_organization_id: organizationId,
        p_child_id: childId,
        p_user_id: userId,
        p_assignments: assignments,
      }),
    },
  );
  const responseText = await response.text();
  return {
    status: response.status,
    body: responseText ? (JSON.parse(responseText) as Record<string, unknown>) : {},
  };
}

const describeIf = hasEnv ? describe : describe.skip;

describeIf("therapist organization leave end-to-end", () => {
  let server: Server | undefined;
  let endpoint = "";
  let therapist: TestUser | undefined;
  let manager: TestUser | undefined;
  let admin: TestUser | undefined;
  let organizationId = "";
  let remainingOrganizationId = "";
  let privateChildId = "";
  let organizationChildId = "";
  let remainingOrganizationChildId = "";
  let concurrentOrganizationId = "";
  let concurrentOrganizationChildId = "";

  beforeAll(async () => {
    const { default: app } = await import("../src/app");
    server = await new Promise<Server>((resolve) => {
      const listeningServer = app.listen(0, () => resolve(listeningServer));
    });
    endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/organization-leave`;

    therapist = await createConfirmedUser("therapist");
    manager = await createConfirmedUser("manager");
    admin = await createAdminSession();

    const organization = await insertRow("organizations", {
      name: `ארגון בדיקת התנתקות ${RUN_TAG}`,
      type: "clinic",
      join_code: `LEAVE${RUN_TAG.slice(-8).toUpperCase()}`,
    });
    organizationId = String(organization.id);

    const remainingOrganization = await insertRow("organizations", {
      name: `ארגון נשאר ${RUN_TAG}`,
      type: "school",
      join_code: `KEEP${RUN_TAG.slice(-8).toUpperCase()}`,
    });
    remainingOrganizationId = String(remainingOrganization.id);

    await patchProfile(therapist.id, {
      organization_id: organizationId,
      organization_role: "therapist",
      is_admin: false,
    });
    await patchProfile(manager.id, {
      organization_id: organizationId,
      organization_role: "manager",
      is_admin: false,
    });

    await insertRow("organization_memberships", {
      user_id: therapist.id,
      organization_id: organizationId,
      organization_role: "therapist",
      status: "approved",
    });
    await insertRow("organization_memberships", {
      user_id: therapist.id,
      organization_id: remainingOrganizationId,
      organization_role: "therapist",
      status: "approved",
    });
    await insertRow("organization_memberships", {
      user_id: manager.id,
      organization_id: organizationId,
      organization_role: "manager",
      status: "approved",
    });

    const privateChild = await insertRow("children", {
      therapist_id: therapist.id,
      organization_id: null,
      name: `מטופל פרטי ${RUN_TAG}`,
      gender: "זכר",
      age: 7,
      diagnosis: "בדיקה אוטומטית",
    });
    privateChildId = String(privateChild.id);

    const organizationChild = await insertRow("school_clinic_children", {
      organization_id: organizationId,
      name: `ילד ארגוני ${RUN_TAG}`,
      age: 8,
      class_name: "כיתה א",
      status: "פעיל",
      created_by: manager.id,
    });
    organizationChildId = String(organizationChild.id);

    await insertRow("school_clinic_child_assignments", {
      organization_id: organizationId,
      child_id: organizationChildId,
      therapist_id: therapist.id,
      role: "מטפלת נוספת",
      status: "פעילה",
      start_date: "2026-09-01",
      created_by: manager.id,
    });
    await insertRow("school_clinic_child_assignments", {
      organization_id: organizationId,
      child_id: organizationChildId,
      therapist_id: therapist.id,
      role: "יועצת",
      status: "לא פעילה",
      start_date: "2026-01-01",
      end_date: "2026-08-31",
      created_by: manager.id,
    });

    const remainingOrganizationChild = await insertRow("school_clinic_children", {
      organization_id: remainingOrganizationId,
      name: `ילד ארגוני נשאר ${RUN_TAG}`,
      age: 9,
      class_name: "כיתה ב",
      status: "פעיל",
      created_by: therapist.id,
    });
    remainingOrganizationChildId = String(remainingOrganizationChild.id);

    await insertRow("school_clinic_child_assignments", {
      organization_id: remainingOrganizationId,
      child_id: remainingOrganizationChildId,
      therapist_id: therapist.id,
      role: "מטפלת נוספת",
      status: "פעילה",
      start_date: "2026-09-01",
      created_by: therapist.id,
    });
  }, 120_000);

  afterAll(async () => {
    let cleanupError: unknown;
    const attemptCleanup = async (cleanup: () => Promise<void>) => {
      try {
        await cleanup();
      } catch (error) {
        cleanupError ??= error;
      }
    };

    for (const user of [therapist, manager]) {
      if (!user) continue;
      await attemptCleanup(() =>
        patchProfile(user.id, {
          organization_id: null,
          organization_role: null,
        }),
      );
    }

    for (const currentOrganizationId of [
      organizationId,
      remainingOrganizationId,
      concurrentOrganizationId,
    ]) {
      if (!currentOrganizationId) continue;
      await attemptCleanup(() =>
        deleteRows(
          "school_clinic_child_assignments",
          `organization_id=eq.${currentOrganizationId}`,
        ),
      );
      await attemptCleanup(() =>
        deleteRows("school_clinic_children", `organization_id=eq.${currentOrganizationId}`),
      );
      await attemptCleanup(() =>
        deleteRows("organization_memberships", `organization_id=eq.${currentOrganizationId}`),
      );
      await attemptCleanup(() =>
        deleteRows("organizations", `id=eq.${currentOrganizationId}`),
      );
    }
    if (privateChildId) {
      await attemptCleanup(() =>
        deleteRows("children", `id=eq.${privateChildId}`),
      );
    }
    for (const user of [therapist, manager]) {
      if (!user) continue;
      await attemptCleanup(() => deleteRows("profiles", `id=eq.${user.id}`));
      await attemptCleanup(() => deleteAuthUser(user.id));
    }
    if (server) {
      await attemptCleanup(
        () =>
          new Promise<void>((resolve, reject) =>
            server!.close((error) => (error ? reject(error) : resolve())),
          ),
      );
    }
    if (cleanupError) throw cleanupError;
  }, 120_000);

  it("keeps a concurrent assignment replacement from restoring the departing therapist", async () => {
    if (!therapist || !manager || !endpoint) {
      throw new Error("Leave concurrency fixtures were not initialized");
    }

    const concurrentOrganization = await insertRow("organizations", {
      name: `ארגון בדיקת מירוץ ${RUN_TAG}`,
      type: "clinic",
      join_code: `RACE${RUN_TAG.slice(-8).toUpperCase()}`,
    });
    concurrentOrganizationId = String(concurrentOrganization.id);

    await insertRow("organization_memberships", {
      user_id: therapist.id,
      organization_id: concurrentOrganizationId,
      organization_role: "therapist",
      status: "approved",
    });
    await insertRow("organization_memberships", {
      user_id: manager.id,
      organization_id: concurrentOrganizationId,
      organization_role: "manager",
      status: "approved",
    });

    const concurrentOrganizationChild = await insertRow("school_clinic_children", {
      organization_id: concurrentOrganizationId,
      name: `ילד בדיקת מירוץ ${RUN_TAG}`,
      age: 8,
      class_name: "כיתה א",
      status: "פעיל",
      created_by: manager.id,
    });
    concurrentOrganizationChildId = String(concurrentOrganizationChild.id);

    await insertRow("school_clinic_child_assignments", {
      organization_id: concurrentOrganizationId,
      child_id: concurrentOrganizationChildId,
      therapist_id: manager.id,
      role: "מובילה",
      status: "פעילה",
      start_date: "2026-09-01",
      created_by: manager.id,
    });

    // Both requests start together. Leave locks the therapist profile first;
    // replacement uses the same lock and rechecks membership after waiting.
    // Therefore either replacement commits before leave and is deleted, or it
    // runs after leave and is rejected; neither ordering can restore access.
    const [leaveResult, replacementResult] = await Promise.all([
      leaveOrganization(endpoint, therapist, concurrentOrganizationId),
      replaceChildAssignments(
        concurrentOrganizationId,
        concurrentOrganizationChildId,
        manager.id,
        [{
          therapistId: therapist.id,
          role: "מטפלת נוספת",
          startDate: "2026-09-20",
        }],
      ),
    ]);

    expect(leaveResult.status).toBe(200);
    expect([200, 204, 400]).toContain(replacementResult.status);

    const memberships = await readRows(
      "organization_memberships",
      `user_id=eq.${therapist.id}&organization_id=eq.${concurrentOrganizationId}&status=eq.approved`,
    );
    expect(memberships).toEqual([]);

    const activeAssignments = await readRows(
      "school_clinic_child_assignments",
      `organization_id=eq.${concurrentOrganizationId}&therapist_id=eq.${therapist.id}&status=eq.%D7%A4%D7%A2%D7%99%D7%9C%D7%94`,
    );
    expect(activeAssignments).toEqual([]);
  }, 120_000);

  it("rolls back assignments, membership, and active context when the leave transaction fails", async () => {
    if (!therapist || !organizationId) {
      throw new Error("Leave fixtures were not initialized");
    }

    const result = await simulateLeaveFailure(therapist.id, organizationId);

    expect(result.status).toBe(400);
    expect(result.body).toMatchObject({
      message: "simulated_organization_leave_failure",
    });

    const profiles = await readRows(
      "profiles",
      `id=eq.${therapist.id}&select=id,organization_id,organization_role`,
    );
    expect(profiles).toEqual([
      expect.objectContaining({
        id: therapist.id,
        organization_id: organizationId,
        organization_role: "therapist",
      }),
    ]);

    const memberships = await readRows(
      "organization_memberships",
      `user_id=eq.${therapist.id}&organization_id=eq.${organizationId}&select=user_id,organization_id,status`,
    );
    expect(memberships).toEqual([
      {
        user_id: therapist.id,
        organization_id: organizationId,
        status: "approved",
      },
    ]);

    const activeAssignments = await readRows(
      "school_clinic_child_assignments",
      `organization_id=eq.${organizationId}&therapist_id=eq.${therapist.id}&status=eq.%D7%A4%D7%A2%D7%99%D7%9C%D7%94`,
    );
    expect(activeAssignments).toHaveLength(1);
  }, 120_000);

  it("removes the selected organization while keeping another organization active", async () => {
    if (!therapist || !organizationId) {
      throw new Error("Leave fixtures were not initialized");
    }

    const result = await leaveOrganization(endpoint, therapist, organizationId);

    expect(result.status).toBe(200);
    expect(result.body).toEqual({
      success: true,
      active_organization_id: remainingOrganizationId,
    });

    const profiles = await readRows(
      "profiles",
      `id=eq.${therapist.id}&select=id,organization_id,is_admin`,
    );
    expect(profiles).toEqual([
      expect.objectContaining({
        id: therapist.id,
        organization_id: remainingOrganizationId,
        is_admin: false,
      }),
    ]);

    const memberships = await readRows(
      "organization_memberships",
      `user_id=eq.${therapist.id}&organization_id=eq.${organizationId}`,
    );
    expect(memberships).toEqual([]);

    const activeAssignments = await readRows(
      "school_clinic_child_assignments",
      `organization_id=eq.${organizationId}&therapist_id=eq.${therapist.id}&status=eq.%D7%A4%D7%A2%D7%99%D7%9C%D7%94`,
    );
    expect(activeAssignments).toEqual([]);

    const remainingMemberships = await readRows(
      "organization_memberships",
      `user_id=eq.${therapist.id}&organization_id=eq.${remainingOrganizationId}&select=user_id,organization_id,organization_role,status`,
    );
    expect(remainingMemberships).toEqual([
      {
        user_id: therapist.id,
        organization_id: remainingOrganizationId,
        organization_role: "therapist",
        status: "approved",
      },
    ]);

    const remainingAssignments = await readRows(
      "school_clinic_child_assignments",
      `organization_id=eq.${remainingOrganizationId}&therapist_id=eq.${therapist.id}&status=eq.%D7%A4%D7%A2%D7%99%D7%9C%D7%94`,
    );
    expect(remainingAssignments).toHaveLength(1);
    expect(remainingAssignments[0]).toEqual(
      expect.objectContaining({
        child_id: remainingOrganizationChildId,
        organization_id: remainingOrganizationId,
        therapist_id: therapist.id,
        status: "פעילה",
      }),
    );

    const historicalAssignments = await readRows(
      "school_clinic_child_assignments",
      `organization_id=eq.${organizationId}&therapist_id=eq.${therapist.id}&status=eq.%D7%9C%D7%90%20%D7%A4%D7%A2%D7%99%D7%9C%D7%94`,
    );
    expect(historicalAssignments).toHaveLength(1);
    expect(historicalAssignments[0]).toEqual(
      expect.objectContaining({
        child_id: organizationChildId,
        status: "לא פעילה",
      }),
    );

    const privateChildren = await readRows(
      "children",
      `id=eq.${privateChildId}&therapist_id=eq.${therapist.id}&select=id,therapist_id,organization_id`,
    );
    expect(privateChildren).toEqual([
      {
        id: privateChildId,
        therapist_id: therapist.id,
        organization_id: null,
      },
    ]);

    const organizationChildren = await readRows(
      "school_clinic_children",
      `id=eq.${organizationChildId}&organization_id=eq.${organizationId}&select=id,organization_id`,
    );
    expect(organizationChildren).toEqual([
      {
        id: organizationChildId,
        organization_id: organizationId,
      },
    ]);
  }, 120_000);

  it("rejects organization managers and administrators without organization membership", async () => {
    if (!manager || !admin || !organizationId) {
      throw new Error("Leave authorization fixtures were not initialized");
    }

    await expect(
      leaveOrganization(endpoint, manager, organizationId),
    ).resolves.toMatchObject({
      status: 403,
      body: { error: "מנהל/ת ארגון לא יכול/ה להתנתק ללא העברת הניהול" },
    });
    await expect(
      leaveOrganization(endpoint, admin, organizationId),
    ).resolves.toMatchObject({
      status: 403,
      body: { error: "המשתמש אינו משויך לארגון הזה" },
    });

    const managerMemberships = await readRows(
      "organization_memberships",
      `user_id=eq.${manager.id}&organization_id=eq.${organizationId}`,
    );
    expect(managerMemberships).toHaveLength(1);
  }, 120_000);
});

describeIf("admin organization deletion transaction", () => {
  let admin: TestUser | undefined;
  let therapist: TestUser | undefined;
  let organizationId = "";
  let fallbackOrganizationId = "";
  let childId = "";

  beforeAll(async () => {
    admin = await createAdminSession();
    therapist = await createConfirmedUser("orgdelete");

    const organization = await insertRow("organizations", {
      name: `ארגון למחיקת בדיקה ${RUN_TAG}`,
      type: "clinic",
      join_code: `DEL${RUN_TAG.slice(-8).toUpperCase()}`,
    });
    organizationId = String(organization.id);

    const fallbackOrganization = await insertRow("organizations", {
      name: `ארגון חלופי למחיקה ${RUN_TAG}`,
      type: "school",
      join_code: `KEEP${RUN_TAG.slice(-8).toUpperCase()}`,
    });
    fallbackOrganizationId = String(fallbackOrganization.id);

    await patchProfile(therapist.id, {
      organization_id: organizationId,
      organization_role: "therapist",
      is_admin: false,
    });
    await insertRow("organization_memberships", {
      user_id: therapist.id,
      organization_id: organizationId,
      organization_role: "therapist",
      status: "approved",
    });
    await insertRow("organization_memberships", {
      user_id: therapist.id,
      organization_id: fallbackOrganizationId,
      organization_role: "manager",
      status: "approved",
    });

    const child = await insertRow("school_clinic_children", {
      organization_id: organizationId,
      name: `ילד למחיקת בדיקה ${RUN_TAG}`,
      age: 8,
      class_name: "כיתה א",
      status: "פעיל",
      created_by: therapist.id,
    });
    childId = String(child.id);

    await insertRow("school_clinic_child_assignments", {
      organization_id: organizationId,
      child_id: childId,
      therapist_id: therapist.id,
      role: "מובילה",
      status: "פעילה",
      start_date: "2026-10-01",
      created_by: therapist.id,
    });
    await insertRow("school_clinic_sessions", {
      organization_id: organizationId,
      child_id: childId,
      therapist_id: therapist.id,
      session_date: "2026-10-02",
      session_type: "טיפול",
      note: "רשומת בדיקה להסרת ארגון",
    });
    await insertRow("school_clinic_ieps", {
      organization_id: organizationId,
      child_id: childId,
      school_year: "2026-2027",
      period: "beginning",
      content: { goals: [] },
      created_by: therapist.id,
    });
  }, 120_000);

  afterAll(async () => {
    if (organizationId) {
      const remainingOrganization = await readRows(
        "organizations",
        `id=eq.${organizationId}&select=id`,
      );
      if (remainingOrganization.length > 0) {
        const dependentTables = [
          "school_clinic_child_assignments",
          "school_clinic_goals",
          "school_clinic_sessions",
          "school_clinic_notes",
          "school_clinic_observations",
          "school_clinic_ieps",
          "school_clinic_child_profiles",
          "school_clinic_parent_conversations",
          "school_clinic_reports",
          "school_clinic_document_deliveries",
          "school_clinic_children",
          "school_clinic_audit_log",
        ];
        for (const table of dependentTables) {
          await deleteRows(table, `organization_id=eq.${organizationId}`);
        }
        await deleteRows("organization_memberships", `organization_id=eq.${organizationId}`);
        await deleteRows("organizations", `id=eq.${organizationId}`);
      }
    }

    if (therapist) {
      await patchProfile(therapist.id, {
        organization_id: null,
        organization_role: null,
      });
      for (const orgId of [organizationId, fallbackOrganizationId]) {
        if (orgId) {
          await deleteRows(
            "organization_memberships",
            `user_id=eq.${therapist.id}&organization_id=eq.${orgId}`,
          );
        }
      }
    }

    if (fallbackOrganizationId) {
      await deleteRows("organizations", `id=eq.${fallbackOrganizationId}`);
    }
    if (organizationId && admin) {
      await deleteRows(
        "audit_log",
        `admin_id=eq.${admin.id}&action=eq.force_delete_organization&target_type=eq.organization&target_id=eq.${organizationId}`,
      );
    }
    if (therapist) await deleteAuthUser(therapist.id);
  }, 120_000);

  it("cleans audited child data atomically and preserves other memberships and auth accounts", async () => {
    if (!admin || !therapist) throw new Error("Integration fixtures were not initialized");

    const auditBeforeDelete = await readRows(
      "school_clinic_audit_log",
      `organization_id=eq.${organizationId}&select=id`,
    );
    expect(auditBeforeDelete.length).toBeGreaterThan(0);

    const deleteResponse = await fetch(`${SUPABASE_URL}/rest/v1/rpc/admin_delete_organization`, {
      method: "POST",
      headers: serviceHeaders,
      body: JSON.stringify({
        p_organization_id: organizationId,
        p_admin_id: admin.id,
      }),
    });
    expect(
      deleteResponse.ok,
      `Organization deletion failed: ${deleteResponse.status} ${await deleteResponse.text()}`,
    ).toBe(true);

    for (const table of [
      "organizations",
      "school_clinic_children",
      "school_clinic_child_assignments",
      "school_clinic_sessions",
      "school_clinic_ieps",
      "school_clinic_audit_log",
    ]) {
      const filter =
        table === "organizations"
          ? `id=eq.${organizationId}&select=id`
          : `organization_id=eq.${organizationId}&select=id`;
      expect(await readRows(table, filter)).toEqual([]);
    }

    expect(
      await readRows(
        "organization_memberships",
        `user_id=eq.${therapist.id}&organization_id=eq.${fallbackOrganizationId}&select=organization_id,organization_role,status`,
      ),
    ).toEqual([
      {
        organization_id: fallbackOrganizationId,
        organization_role: "manager",
        status: "approved",
      },
    ]);
    expect(
      await readRows(
        "profiles",
        `id=eq.${therapist.id}&select=organization_id,organization_role`,
      ),
    ).toEqual([
      {
        organization_id: fallbackOrganizationId,
        organization_role: "manager",
      },
    ]);

    const therapistAccountResponse = await fetch(
      `${SUPABASE_URL}/auth/v1/admin/users/${therapist.id}`,
      { headers: serviceHeaders },
    );
    expect(therapistAccountResponse.ok).toBe(true);

    expect(
      await readRows(
        "audit_log",
        `admin_id=eq.${admin.id}&action=eq.force_delete_organization&target_type=eq.organization&target_id=eq.${organizationId}&select=admin_id,action,target_type,target_id`,
      ),
    ).toEqual([
      {
        admin_id: admin.id,
        action: "force_delete_organization",
        target_type: "organization",
        target_id: organizationId,
      },
    ]);
  }, 120_000);
});