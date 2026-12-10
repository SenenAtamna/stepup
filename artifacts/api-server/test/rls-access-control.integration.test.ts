import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * Empirical row-level-security (RLS) test.
 *
 * Several StepUp admin operations are issued DIRECTLY from the browser client
 * (e.g. AdminUsers deletes a profile, EditUserSubscriptionDialog updates a
 * profile incl. is_admin and inserts billing_history). That means Supabase RLS —
 * not any server check — is the real enforcement boundary for those paths. This
 * test proves it: it signs in as a seeded NON-admin therapist and attempts each
 * privileged operation against another therapist's data (and self-promotion),
 * then signs in as the existing administrator to verify the deliberately narrow
 * cross-child session unlock path. Service-role reads confirm whether any write
 * actually landed. A write that lands is reported as a vulnerability.
 *
 * The service-role key is used ONLY for test setup/verification/cleanup — never
 * to exercise the operation under test (those use a normal user's anon token).
 *
 * Required env (already present in the Replit environment):
 *   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
 */

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? "";
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

const hasEnv = Boolean(SUPABASE_URL && ANON_KEY && SERVICE_KEY);

const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

const anonHeaders = {
  apikey: ANON_KEY,
  "Content-Type": "application/json",
};

const RUN_TAG = `rlstest_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;

interface SeededUser {
  id: string;
  email: string;
  token: string;
}

interface SeededSession {
  id: string;
  childId: string;
  date: string;
  observations: string;
}

/** Signs in the existing live administrator without changing their password. */
async function createAdminSession(): Promise<SeededUser> {
  const profileRes = await fetch(
    `${SUPABASE_URL}/rest/v1/profiles?is_admin=eq.true&select=id,email&limit=1`,
    { headers: serviceHeaders },
  );
  if (!profileRes.ok) {
    throw new Error(`Failed to find an admin profile: ${profileRes.status}`);
  }
  const profiles = await profileRes.json();
  const admin = Array.isArray(profiles) ? profiles[0] : null;
  if (!admin?.id || !admin?.email) {
    throw new Error("No live admin profile is available for acceptance");
  }

  const linkRes = await fetch(
    `${SUPABASE_URL}/auth/v1/admin/generate_link`,
    {
      method: "POST",
      headers: serviceHeaders,
      body: JSON.stringify({ type: "magiclink", email: admin.email }),
    },
  );
  if (!linkRes.ok) {
    throw new Error(`Failed to create admin sign-in link: ${linkRes.status}`);
  }
  const link = await linkRes.json();
  if (typeof link?.action_link !== "string") {
    throw new Error("Admin sign-in link did not include an action URL");
  }

  // The action link is single-use. Follow it once, without following the
  // redirect, and read only the short-lived access token from its fragment.
  const verifyRes = await fetch(link.action_link, { redirect: "manual" });
  const location = verifyRes.headers.get("location");
  if (!location) {
    throw new Error(`Admin sign-in link did not redirect: ${verifyRes.status}`);
  }
  const fragment = new URL(location).hash.replace(/^#/, "");
  const token = new URLSearchParams(fragment).get("access_token");
  if (!token) {
    throw new Error("Admin sign-in redirect did not include an access token");
  }

  return { id: admin.id, email: admin.email, token };
}

/** Creates a confirmed, NON-admin therapist and returns a live access token. */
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
      background: "נוצר על ידי בדיקת RLS ויימחק בסיומה",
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

async function updateChildOwner(
  childId: string,
  therapistId: string,
  ownerToken: string,
): Promise<void> {
  const res = await fetch(`${apiBase}/api/child-shares/transfer`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ childId, newOwnerId: therapistId }),
  });
  if (!res.ok) {
    throw new Error(
      `Failed to transfer seeded child: ${res.status} ${await res.text()}`,
    );
  }
}

async function seedChildCollaborator(
  childId: string,
  collaboratorId: string,
): Promise<void> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/child_collaborators`, {
    method: "POST",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
    body: JSON.stringify({ child_id: childId, collaborator_id: collaboratorId }),
  });
  if (!res.ok) {
    throw new Error(
      `Failed to seed child collaborator: ${res.status} ${await res.text()}`,
    );
  }
}

async function seedSession(
  childId: string,
  options: { observations?: string; isLocked?: boolean } = {},
): Promise<SeededSession> {
  const date = new Date().toISOString();
  const observations =
    options.observations ?? "מפגש בדיקת RLS: עבודה על מוטוריקה עדינה.";
  const res = await fetch(`${SUPABASE_URL}/rest/v1/sessions`, {
    method: "POST",
    headers: { ...serviceHeaders, Prefer: "return=representation" },
    body: JSON.stringify({
      child_id: childId,
      date,
      observations,
      is_locked: options.isLocked ?? false,
    }),
  });
  if (!res.ok) {
    throw new Error(
      `Failed to seed session: ${res.status} ${await res.text()}`,
    );
  }
  const rows = await res.json();
  const session = rows[0];
  if (!session?.id) {
    throw new Error("Seeded session did not include an id");
  }
  return { id: session.id, childId, date, observations };
}

async function seedChildGoals(
  childId: string,
  goals: Array<{ id: string; description: string }>,
): Promise<void> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/children?id=eq.${childId}`, {
    method: "PATCH",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
    body: JSON.stringify({ yearly_goals: goals }),
  });
  if (!res.ok) {
    throw new Error(
      `Failed to seed yearly goals: ${res.status} ${await res.text()}`,
    );
  }
}

async function adminReadSession(id: string): Promise<any | null> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/sessions?id=eq.${id}&select=id,child_id,date,observations,is_locked`,
    { headers: serviceHeaders },
  );
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function adminReadChildSessions(childId: string): Promise<any[]> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/sessions?child_id=eq.${childId}&select=id,child_id,date,observations,is_locked`,
    { headers: serviceHeaders },
  );
  const rows = await res.json();
  return Array.isArray(rows) ? rows : [];
}

async function adminReadChildSchedule(childId: string): Promise<{
  id: string;
  therapist_id: string;
  schedule: unknown;
} | null> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/children?id=eq.${childId}&select=id,therapist_id,schedule`,
    { headers: serviceHeaders },
  );
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

/** Service-role read of a single profile (elevated verification, bypasses RLS). */
async function adminReadProfile(id: string): Promise<any | null> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/profiles?id=eq.${id}&select=id,full_name,is_admin,subscription_status,payment_exempt`,
    { headers: serviceHeaders },
  );
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function adminReadDeleteAudit(targetId: string): Promise<any[]> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/audit_log?admin_id=eq.${adminId}&action=eq.delete_user&target_type=eq.profile&target_id=eq.${targetId}&select=admin_id,action,target_type,target_id,details`,
    { headers: serviceHeaders },
  );
  const rows = await res.json();
  return Array.isArray(rows) ? rows : [];
}

async function authUserStatus(id: string): Promise<number> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${id}`, {
    headers: serviceHeaders,
  });
  await res.text().catch(() => undefined);
  return res.status;
}

async function setProfileFullName(id: string, fullName: string): Promise<void> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${id}`, {
    method: "PATCH",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
    body: JSON.stringify({ full_name: fullName }),
  });
  if (!res.ok) {
    throw new Error(
      `Failed to set up profile name: ${res.status} ${await res.text()}`,
    );
  }
}

/** A privileged write attempted as a NORMAL user (anon key + the user's token). */
async function userWrite(
  method: "PATCH" | "DELETE" | "POST",
  pathAndQuery: string,
  token: string,
  body?: Record<string, unknown>,
): Promise<number> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${pathAndQuery}`, {
    method,
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  // Drain the body so the socket is freed.
  await res.text().catch(() => undefined);
  return res.status;
}

async function userRpc(
  functionName: string,
  token: string,
  body: Record<string, unknown>,
): Promise<{ status: number; result: unknown }> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${functionName}`, {
    method: "POST",
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  return {
    status: res.status,
    result: await res.json().catch(() => null),
  };
}

/** A read attempted as a NORMAL user; returns the rows the user is allowed to see. */
async function userRead(pathAndQuery: string, token: string): Promise<any[]> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${pathAndQuery}`, {
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${token}` },
  });
  const rows = await res.json().catch(() => null);
  return Array.isArray(rows) ? rows : [];
}

async function fetchAdminChildCounts(token: string): Promise<unknown> {
  const res = await fetch(`${apiBase}/api/admin/therapist-child-counts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({}),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(`Admin child count request failed: ${res.status}`);
  }
  return json;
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

let userA: SeededUser; // victim — owns a child + session
let userB: SeededUser; // attacker — a normal, non-admin therapist
let childId: string;
let workflowChildId: string;
let countsChildId: string;
let countsMutationChildId: string | undefined;
let scheduleChildAId: string | undefined;
let scheduleChildBId: string | undefined;
let adminToken: string;
let adminId: string;
let victimFileId: string;
let deletedTarget: SeededUser | undefined;
let appServer: Server | null = null;
let apiBase = "";
const VICTIM_NAME = `קורבן ${RUN_TAG}`;

const describeIf = hasEnv ? describe : describe.skip;

describeIf("RLS access control (empirical, non-admin therapist)", () => {
  beforeAll(async () => {
    // Keep each successful seed assigned immediately so afterAll can remove
    // it even if a later setup step fails.
    userA = await createConfirmedUser("victim");
    userB = await createConfirmedUser("attacker");
    await setProfileFullName(userA.id, VICTIM_NAME);
    childId = await seedChild(userA.id);
    workflowChildId = await seedChild(userA.id);
    countsChildId = await seedChild(userA.id);
    await seedSession(childId);
    await seedChildGoals(childId, [
      { id: "rls-other-child-goal", description: "מטרה של ילד אחר" },
    ]);
    await seedChildGoals(workflowChildId, [
      { id: "rls-valid-goal", description: "מטרה תקינה לבדיקת RLS" },
    ]);

    // Seed a child_files row for the victim's child (service role) so the
    // signed-URL endpoint's authorization can be probed cross-tenant.
    const fileRes = await fetch(`${SUPABASE_URL}/rest/v1/child_files`, {
      method: "POST",
      headers: { ...serviceHeaders, Prefer: "return=representation" },
      body: JSON.stringify({
        child_id: childId,
        file_name: `rls_probe_${RUN_TAG}.txt`,
        file_url: `${SUPABASE_URL}/storage/v1/object/public/child-documents/${childId}/rls_probe_${RUN_TAG}.txt`,
        storage_path: `${childId}/rls_probe_${RUN_TAG}.txt`,
      }),
    });
    if (fileRes.ok) {
      const rows = await fileRes.json();
      victimFileId = rows[0]?.id;
    }

    // Boot the real Express app on an ephemeral port for endpoint probes.
    const { default: app } = await import("../src/app");
    appServer = await new Promise<Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const { port } = appServer.address() as AddressInfo;
    apiBase = `http://127.0.0.1:${port}`;
    const adminSession = await createAdminSession();
    adminToken = adminSession.token;
    adminId = adminSession.id;
  });

  afterAll(async () => {
    if (appServer) {
      await new Promise((resolve) => appServer!.close(resolve));
    }
    if (victimFileId) {
      await deleteRows("child_files", `id=eq.${victimFileId}`);
    }
    if (childId) {
      await deleteRows("sessions", `child_id=eq.${childId}`);
      await deleteRows("children", `id=eq.${childId}`);
    }
    if (workflowChildId) {
      await deleteRows(
        "child_collaborators",
        `child_id=eq.${workflowChildId}`,
      );
      await deleteRows("sessions", `child_id=eq.${workflowChildId}`);
      await deleteRows("children", `id=eq.${workflowChildId}`);
    }
    if (countsChildId) {
      await deleteRows(
        "child_collaborators",
        `child_id=eq.${countsChildId}`,
      );
      await deleteRows("children", `id=eq.${countsChildId}`);
    }
    if (countsMutationChildId) {
      await deleteRows("children", `id=eq.${countsMutationChildId}`);
    }
    if (scheduleChildAId) {
      await deleteRows("children", `id=eq.${scheduleChildAId}`);
    }
    if (scheduleChildBId) {
      await deleteRows("children", `id=eq.${scheduleChildBId}`);
    }
    if (userA) {
      await deleteRows("billing_history", `therapist_id=eq.${userA.id}`);
      await deleteRows("profiles", `id=eq.${userA.id}`);
      await deleteUser(userA.id);
    }
    if (userB) {
      await deleteRows("billing_history", `therapist_id=eq.${userB.id}`);
      await deleteRows("profiles", `id=eq.${userB.id}`);
      await deleteUser(userB.id);
    }
    if (deletedTarget) {
      await deleteRows("profiles", `id=eq.${deletedTarget.id}`);
      await deleteUser(deletedTarget.id);
    }
  });

  it("setup: seeded users are non-admin and the victim owns a child", async () => {
    const a = await adminReadProfile(userA.id);
    const b = await adminReadProfile(userB.id);
    expect(a?.is_admin).toBeFalsy();
    expect(b?.is_admin).toBeFalsy();
    expect(childId).toBeTruthy();
  });

  it("BLOCKS self-promotion to admin (is_admin stays false)", async () => {
    await userWrite("PATCH", `profiles?id=eq.${userB.id}`, userB.token, {
      is_admin: true,
    });
    const after = await adminReadProfile(userB.id);
    expect(after?.is_admin).toBeFalsy(); // vulnerability if true
  });

  it("BLOCKS editing another user's profile / subscription", async () => {
    await userWrite("PATCH", `profiles?id=eq.${userA.id}`, userB.token, {
      full_name: "HACKED_BY_B",
      is_admin: true,
      subscription_status: "active",
      payment_exempt: true,
    });
    const after = await adminReadProfile(userA.id);
    expect(after?.full_name).toBe(VICTIM_NAME); // unchanged
    expect(after?.is_admin).toBeFalsy();
    expect(after?.payment_exempt).toBeFalsy();
    expect(after?.subscription_status).not.toBe("active");
  });

  it("BLOCKS billing_history insert attributed to another therapist", async () => {
    const status = await userWrite("POST", `billing_history`, userB.token, {
      therapist_id: userA.id,
      action_type: "subscription_change",
      old_value: "trial",
      new_value: "active",
      notes: `RLS probe ${RUN_TAG}`,
    });
    expect(status === 204 || status >= 400).toBe(true);

    // Verify with elevated access that no forged row landed for the victim.
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/billing_history?therapist_id=eq.${userA.id}&select=id`,
      { headers: serviceHeaders },
    );
    const rows = await res.json();
    expect(Array.isArray(rows) ? rows.length : -1).toBe(0);
  });

  it("BLOCKS a therapist from directly inserting their own billing_history row", async () => {
    const status = await userWrite("POST", `billing_history`, userB.token, {
      therapist_id: userB.id,
      action_type: "subscription_change",
      old_value: "trial",
      new_value: "active",
      notes: `RLS self-insert probe ${RUN_TAG}`,
    });
    expect(status).toBe(403);
  });

  it("BLOCKS deleting another user's profile", async () => {
    await userWrite("DELETE", `profiles?id=eq.${userA.id}`, userB.token);
    const after = await adminReadProfile(userA.id);
    expect(after).not.toBeNull(); // vulnerability if the row is gone
    expect(after?.full_name).toBe(VICTIM_NAME);
  });

  it("ADMIN deletes a disposable therapist through the authenticated endpoint and preserves the audit record", async () => {
    deletedTarget = await createConfirmedUser("admin-delete-target");
    await setProfileFullName(deletedTarget.id, `מטפל למחיקה ${RUN_TAG}`);
    const deletedTargetChildId = await seedChild(deletedTarget.id);
    await seedSession(deletedTargetChildId, {
      observations: `מפגש נעול שנמחק כחלק מבדיקת מחיקת מטפל ${RUN_TAG}`,
      isLocked: true,
    });

    expect(await authUserStatus(deletedTarget.id)).toBe(200);
    expect((await adminReadProfile(deletedTarget.id))?.full_name).toBe(
      `מטפל למחיקה ${RUN_TAG}`,
    );

    const response = await fetch(`${apiBase}/api/admin/delete-user`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ user_id: deletedTarget.id }),
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ success: true, user_id: deletedTarget.id });
    expect(await authUserStatus(deletedTarget.id)).toBe(404);
    expect(await adminReadProfile(deletedTarget.id)).toBeNull();

    const auditRows = await adminReadDeleteAudit(deletedTarget.id);
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]).toMatchObject({
      admin_id: adminId,
      action: "delete_user",
      target_type: "profile",
      target_id: deletedTarget.id,
      details: {
        name: `מטפל למחיקה ${RUN_TAG}`,
        email: deletedTarget.email,
      },
    });
  });

  it("BLOCKS reading another therapist's patients (children)", async () => {
    const rows = await userRead(
      `children?therapist_id=eq.${userA.id}&select=id`,
      userB.token,
    );
    expect(rows.length).toBe(0); // vulnerability if > 0
  });

  it("ALLOWS each therapist to manage only their own recurring schedule", async () => {
    scheduleChildAId = await seedChild(userA.id);
    scheduleChildBId = await seedChild(userB.id);

    const ownerSlotA = {
      day: "ראשון",
      startTime: "09:00",
      endTime: "09:45",
    };
    const editedSlotA = {
      day: "שני",
      startTime: "10:00",
      endTime: "10:45",
    };
    const ownerSlotB = {
      day: "שלישי",
      startTime: "11:00",
      endTime: "11:45",
    };
    const editedSlotB = {
      day: "רביעי",
      startTime: "12:00",
      endTime: "12:45",
    };
    const attackerSlot = {
      day: "חמישי",
      startTime: "13:00",
      endTime: "13:45",
    };

    try {
      // RLS may represent a denied UPDATE as either an error or a successful
      // no-op when the target row is filtered out. In both cases the schedule
      // must remain unchanged.
      expect(
        (await adminReadChildSchedule(scheduleChildAId))?.schedule,
      ).toEqual([]);
      expect(
        (await adminReadChildSchedule(scheduleChildBId))?.schedule,
      ).toEqual([]);

      const crossCreateA = await userWrite(
        "PATCH",
        `children?id=eq.${scheduleChildAId}`,
        userB.token,
        { schedule: [attackerSlot] },
      );
      const crossCreateB = await userWrite(
        "PATCH",
        `children?id=eq.${scheduleChildBId}`,
        userA.token,
        { schedule: [attackerSlot] },
      );
      expect(crossCreateA === 204 || crossCreateA >= 400).toBe(true);
      expect(crossCreateB === 204 || crossCreateB >= 400).toBe(true);
      expect(
        (await adminReadChildSchedule(scheduleChildAId))?.schedule,
      ).toEqual([]);
      expect(
        (await adminReadChildSchedule(scheduleChildBId))?.schedule,
      ).toEqual([]);

      const createA = await userWrite(
        "PATCH",
        `children?id=eq.${scheduleChildAId}`,
        userA.token,
        { schedule: [ownerSlotA] },
      );
      expect(createA).toBeGreaterThanOrEqual(200);
      expect(createA).toBeLessThan(300);
      expect(
        (await adminReadChildSchedule(scheduleChildAId))?.schedule,
      ).toEqual([ownerSlotA]);

      const createB = await userWrite(
        "PATCH",
        `children?id=eq.${scheduleChildBId}`,
        userB.token,
        { schedule: [ownerSlotB] },
      );
      expect(createB).toBeGreaterThanOrEqual(200);
      expect(createB).toBeLessThan(300);
      expect(
        (await adminReadChildSchedule(scheduleChildBId))?.schedule,
      ).toEqual([ownerSlotB]);

      expect(
        await userRead(
          `children?id=eq.${scheduleChildAId}&select=id,schedule`,
          userA.token,
        ),
      ).toEqual([{ id: scheduleChildAId, schedule: [ownerSlotA] }]);
      expect(
        await userRead(
          `children?id=eq.${scheduleChildBId}&select=id,schedule`,
          userB.token,
        ),
      ).toEqual([{ id: scheduleChildBId, schedule: [ownerSlotB] }]);
      expect(
        await userRead(
          `children?id=eq.${scheduleChildAId}&select=id,schedule`,
          userB.token,
        ),
      ).toEqual([]);
      expect(
        await userRead(
          `children?id=eq.${scheduleChildBId}&select=id,schedule`,
          userA.token,
        ),
      ).toEqual([]);

      const crossUpdateA = await userWrite(
        "PATCH",
        `children?id=eq.${scheduleChildAId}`,
        userB.token,
        { schedule: [attackerSlot] },
      );
      const crossUpdateB = await userWrite(
        "PATCH",
        `children?id=eq.${scheduleChildBId}`,
        userA.token,
        { schedule: [attackerSlot] },
      );
      expect(crossUpdateA === 204 || crossUpdateA >= 400).toBe(true);
      expect(crossUpdateB === 204 || crossUpdateB >= 400).toBe(true);
      expect(
        (await adminReadChildSchedule(scheduleChildAId))?.schedule,
      ).toEqual([ownerSlotA]);
      expect(
        (await adminReadChildSchedule(scheduleChildBId))?.schedule,
      ).toEqual([ownerSlotB]);

      const editA = await userWrite(
        "PATCH",
        `children?id=eq.${scheduleChildAId}`,
        userA.token,
        { schedule: [editedSlotA] },
      );
      expect(editA).toBeGreaterThanOrEqual(200);
      expect(editA).toBeLessThan(300);
      expect(
        (await adminReadChildSchedule(scheduleChildAId))?.schedule,
      ).toEqual([editedSlotA]);

      const editB = await userWrite(
        "PATCH",
        `children?id=eq.${scheduleChildBId}`,
        userB.token,
        { schedule: [editedSlotB] },
      );
      expect(editB).toBeGreaterThanOrEqual(200);
      expect(editB).toBeLessThan(300);
      expect(
        (await adminReadChildSchedule(scheduleChildBId))?.schedule,
      ).toEqual([editedSlotB]);

      const deleteA = await userWrite(
        "PATCH",
        `children?id=eq.${scheduleChildAId}`,
        userA.token,
        { schedule: [] },
      );
      expect(deleteA).toBeGreaterThanOrEqual(200);
      expect(deleteA).toBeLessThan(300);
      expect(
        (await adminReadChildSchedule(scheduleChildAId))?.schedule,
      ).toEqual([]);

      const deleteB = await userWrite(
        "PATCH",
        `children?id=eq.${scheduleChildBId}`,
        userB.token,
        { schedule: [] },
      );
      expect(deleteB).toBeGreaterThanOrEqual(200);
      expect(deleteB).toBeLessThan(300);
      expect(
        (await adminReadChildSchedule(scheduleChildBId))?.schedule,
      ).toEqual([]);
    } finally {
      await deleteRows("children", `id=eq.${scheduleChildAId}`);
      await deleteRows("children", `id=eq.${scheduleChildBId}`);
      scheduleChildAId = undefined;
      scheduleChildBId = undefined;
    }
  });

  it("BLOCKS a non-admin from reading aggregate admin child counts", async () => {
    const res = await fetch(`${apiBase}/api/admin/therapist-child-counts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${userB.token}`,
      },
      body: JSON.stringify({}),
    });
    const json = await res.json().catch(() => null);
    expect(res.status).toBe(403);
    expect(json?.counts).toBeUndefined();
  });

  it("ADMIN sees other therapists' live counts after create, delete, and transfer", async () => {
    const initial = (await fetchAdminChildCounts(adminToken)) as {
      counts?: unknown;
    };
    expect(Array.isArray(initial.counts)).toBe(true);
    for (const entry of initial.counts as Record<string, unknown>[]) {
      expect(Object.keys(entry).sort()).toEqual(["child_count", "therapist_id"]);
      expect(typeof entry.therapist_id).toBe("string");
      expect(Number.isInteger(entry.child_count)).toBe(true);
      expect(entry.child_count).toBeGreaterThanOrEqual(0);
      expect(JSON.stringify(entry)).not.toContain(VICTIM_NAME);
    }

    const countFor = (response: { counts?: unknown }, therapistId: string) =>
      (response.counts as { therapist_id: string; child_count: number }[]).find(
        (entry) => entry.therapist_id === therapistId,
      )?.child_count ?? 0;

    expect(countFor(initial, userA.id)).toBe(3);
    expect(countFor(initial, userB.id)).toBe(0);

    countsMutationChildId = await seedChild(userB.id);
    const afterCreate = (await fetchAdminChildCounts(adminToken)) as {
      counts?: unknown;
    };
    expect(countFor(afterCreate, userA.id)).toBe(3);
    expect(countFor(afterCreate, userB.id)).toBe(1);

    await deleteRows("children", `id=eq.${countsMutationChildId}`);
    countsMutationChildId = undefined;
    const afterDelete = (await fetchAdminChildCounts(adminToken)) as {
      counts?: unknown;
    };
    expect(countFor(afterDelete, userA.id)).toBe(3);
    expect(countFor(afterDelete, userB.id)).toBe(0);

    await seedChildCollaborator(countsChildId, userB.id);
    await updateChildOwner(countsChildId, userB.id, userA.token);
    const afterTransfer = (await fetchAdminChildCounts(adminToken)) as {
      counts?: unknown;
    };
    expect(countFor(afterTransfer, userA.id)).toBe(2);
    expect(countFor(afterTransfer, userB.id)).toBe(1);

    await updateChildOwner(countsChildId, userA.id, userB.token);
    const afterRestore = (await fetchAdminChildCounts(adminToken)) as {
      counts?: unknown;
    };
    expect(countFor(afterRestore, userA.id)).toBe(3);
    expect(countFor(afterRestore, userB.id)).toBe(0);
  });

  it("BLOCKS reading another therapist's sessions", async () => {
    const rows = await userRead(
      `sessions?child_id=eq.${childId}&select=id`,
      userB.token,
    );
    expect(rows.length).toBe(0); // vulnerability if > 0
  });

  it("ALLOWS an administrator to see a locked session without collaboration", async () => {
    const session = await seedSession(workflowChildId, { isLocked: true });
    const rows = await userRead(
      `sessions?id=eq.${session.id}&select=id,is_locked`,
      adminToken,
    );

    expect(rows).toEqual([{ id: session.id, is_locked: true }]);
  });

  it("BLOCKS editing a locked session", async () => {
    const session = await seedSession(workflowChildId, { isLocked: true });
    const status = await userWrite(
      "PATCH",
      `sessions?id=eq.${session.id}`,
      userA.token,
      { observations: "ניסיון לשנות מפגש נעול" },
    );

    expect(status).toBeGreaterThanOrEqual(400);
    const persisted = await adminReadSession(session.id);
    expect(persisted?.observations).toBe(session.observations);
    expect(persisted?.is_locked).toBe(true);
  });

  it("BLOCKS deleting a locked session", async () => {
    const session = await seedSession(workflowChildId, { isLocked: true });
    const status = await userWrite(
      "DELETE",
      `sessions?id=eq.${session.id}`,
      userA.token,
    );

    expect(status).toBeGreaterThanOrEqual(400);
    expect(await adminReadSession(session.id)).not.toBeNull();
  });

  it("ALLOWS the owner to unlock a locked session without changing content", async () => {
    const session = await seedSession(workflowChildId, { isLocked: true });
    const status = await userWrite(
      "PATCH",
      `sessions?id=eq.${session.id}`,
      userA.token,
      { is_locked: false },
    );

    expect(status).toBeGreaterThanOrEqual(200);
    expect(status).toBeLessThan(300);
    const persisted = await adminReadSession(session.id);
    expect(persisted?.observations).toBe(session.observations);
    expect(persisted?.is_locked).toBe(false);
  });

  it("BLOCKS a collaborator from unlocking a locked session", async () => {
    await seedChildCollaborator(workflowChildId, userB.id);
    const session = await seedSession(workflowChildId, { isLocked: true });
    const status = await userWrite(
      "PATCH",
      `sessions?id=eq.${session.id}`,
      userB.token,
      { is_locked: false },
    );

    expect(status === 204 || status >= 400).toBe(true);
    expect((await adminReadSession(session.id))?.is_locked).toBe(true);

    const rpc = await userRpc("unlock_session", userB.token, {
      p_session_id: session.id,
    });
    expect(rpc.status).toBeGreaterThanOrEqual(400);
    expect((await adminReadSession(session.id))?.is_locked).toBe(true);
  });

  it("ALLOWS an administrator to unlock a locked session", async () => {
    const originalObservations = `admin unlock content ${RUN_TAG}`;
    const session = await seedSession(workflowChildId, {
      observations: originalObservations,
      isLocked: true,
    });
    const rpc = await userRpc("unlock_session", adminToken, {
      p_session_id: session.id,
    });

    expect(rpc.status).toBe(200);
    expect(rpc.result).toBe(true);
    const persisted = await adminReadSession(session.id);
    expect(persisted?.observations).toBe(originalObservations);
    expect(persisted?.is_locked).toBe(false);
  });

  it("BLOCKS an administrator from changing content while unlocking", async () => {
    const originalObservations = `admin unlock tamper ${RUN_TAG}`;
    const session = await seedSession(workflowChildId, {
      observations: originalObservations,
      isLocked: true,
    });
    const status = await userWrite(
      "PATCH",
      `sessions?id=eq.${session.id}`,
      adminToken,
      { is_locked: false, observations: "שינוי תוכן יחד עם פתיחה" },
    );

    // Direct cross-child UPDATE is not the administrator workflow; RLS filters
    // it to a no-op before the explicit unlock RPC is used.
    expect(status).toBeLessThan(300);
    const persisted = await adminReadSession(session.id);
    expect(persisted?.observations).toBe(originalObservations);
    expect(persisted?.is_locked).toBe(true);
  });

  it("BLOCKS an administrator from editing an already unlocked session", async () => {
    const originalObservations = `admin unlocked edit ${RUN_TAG}`;
    const session = await seedSession(workflowChildId, {
      observations: originalObservations,
      isLocked: false,
    });
    const status = await userWrite(
      "PATCH",
      `sessions?id=eq.${session.id}`,
      adminToken,
      { observations: "שינוי תוכן ללא פתיחה" },
    );

    // PostgREST reports a successful no-op when RLS filters every target row.
    expect(status).toBeGreaterThanOrEqual(200);
    expect(status).toBeLessThan(300);
    expect((await adminReadSession(session.id))?.observations).toBe(
      originalObservations,
    );
  });

  it("BLOCKS malformed goal progress markers", async () => {
    const observations =
      `RLS malformed goal marker ${RUN_TAG}\n` +
      "**התקדמות מטרות:** rls-valid-goal=not_a_real_status";
    const status = await userWrite("POST", "sessions", userA.token, {
      child_id: workflowChildId,
      date: new Date().toISOString(),
      observations,
    });

    expect(status).toBeGreaterThanOrEqual(400);
    const rows = await adminReadChildSessions(workflowChildId);
    expect(rows.some((row) => row.observations === observations)).toBe(false);
  });

  it("BLOCKS goal markers that belong to another child", async () => {
    const observations =
      `RLS cross-child goal marker ${RUN_TAG}\n` +
      "**מטרות שנעבדו:** rls-other-child-goal";
    const status = await userWrite("POST", "sessions", userA.token, {
      child_id: workflowChildId,
      date: new Date().toISOString(),
      observations,
    });

    expect(status).toBeGreaterThanOrEqual(400);
    const rows = await adminReadChildSessions(workflowChildId);
    expect(rows.some((row) => row.observations === observations)).toBe(false);
  });

  it("ALLOWS valid goal markers for the session's child", async () => {
    const observations =
      `RLS valid goal marker ${RUN_TAG}\n` +
      "**מטרות שנעבדו:** rls-valid-goal\n" +
      "**התקדמות מטרות:** rls-valid-goal=in_progress";
    const status = await userWrite("POST", "sessions", userA.token, {
      child_id: workflowChildId,
      date: new Date().toISOString(),
      observations,
    });

    expect(status).toBe(201);
    const rows = await adminReadChildSessions(workflowChildId);
    expect(
      rows.some(
        (row) =>
          row.observations === observations &&
          row.child_id === workflowChildId &&
          row.is_locked === false,
      ),
    ).toBe(true);
  });

  it("BLOCKS minting a signed file URL for another therapist's document (404)", async () => {
    expect(victimFileId).toBeTruthy();
    // The attacker knows (guessed/leaked) the victim's fileId and asks the
    // server to sign a download URL. The endpoint's only guard is the
    // RLS-scoped child_files SELECT — this proves it actually denies.
    const res = await fetch(`${apiBase}/api/child-file-url`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${userB.token}`,
      },
      body: JSON.stringify({ fileId: victimFileId }),
    });
    const json = await res.json().catch(() => null);
    expect(res.status).toBe(404); // vulnerability if 200
    expect(json?.signedUrl).toBeUndefined();

    // Sanity: the OWNER does get past authorization for the same fileId
    // (may still fail later at storage signing since no real object exists —
    // but it must NOT be a 404 authorization denial).
    const ownerRes = await fetch(`${apiBase}/api/child-file-url`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${userA.token}`,
      },
      body: JSON.stringify({ fileId: victimFileId }),
    });
    expect(ownerRes.status).not.toBe(404);
    await ownerRes.text().catch(() => undefined);
  });

  it("BLOCKS signing a tampered storage_path outside the child's namespace", async () => {
    // A child_files row whose storage_path points at ANOTHER child's folder
    // must never be signed — the service-role signer can reach any object,
    // so the server must enforce the child_id namespace prefix itself.
    const otherChildId = "00000000-0000-0000-0000-000000000001";
    const fileRes = await fetch(`${SUPABASE_URL}/rest/v1/child_files`, {
      method: "POST",
      headers: { ...serviceHeaders, Prefer: "return=representation" },
      body: JSON.stringify({
        child_id: childId,
        file_name: `rls_tamper_${RUN_TAG}.txt`,
        file_url: `${SUPABASE_URL}/storage/v1/object/public/child-documents/${otherChildId}/secret.txt`,
        storage_path: `${otherChildId}/secret.txt`,
      }),
    });
    expect(fileRes.ok).toBe(true);
    const rows = await fileRes.json();
    const tamperedFileId = rows[0]?.id;
    expect(tamperedFileId).toBeTruthy();

    try {
      // Even the OWNER of the row must be refused (404, no signedUrl).
      const res = await fetch(`${apiBase}/api/child-file-url`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${userA.token}`,
        },
        body: JSON.stringify({ fileId: tamperedFileId }),
      });
      const json = await res.json().catch(() => null);
      expect(res.status).toBe(404); // vulnerability if a URL was signed
      expect(json?.signedUrl).toBeUndefined();
    } finally {
      await deleteRows("child_files", `id=eq.${tamperedFileId}`);
    }
  });
});
