import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  checkDurableJobAuthorization,
  resumeIncompleteGenerationJobs,
} from "../src/routes/smart-content";
import {
  getDurableJob,
  requestToBody,
} from "../src/routes/smart-content/durable-jobs";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? "";
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const hasEnv = Boolean(SUPABASE_URL && ANON_KEY && SERVICE_KEY);
const RUN_TAG = `job_security_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;

const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

type User = { id: string; token: string; email: string };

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
  await setProfile(id, {
    email,
    subscription_status: "active",
    payment_exempt: false,
    subscription_expires_at: new Date(Date.now() + 86400000).toISOString(),
  });

  const signedIn = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!signedIn.ok) throw new Error(`sign in ${label}: ${await signedIn.text()}`);
  const { access_token: token } = await signedIn.json();
  return { id, token, email };
}

async function setProfile(userId: string, fields: Record<string, unknown>) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}`, {
    method: "PATCH",
    headers: { ...serviceHeaders, Prefer: "return=minimal" },
    body: JSON.stringify(fields),
  });
  if (!response.ok) throw new Error(`profile ${userId}: ${await response.text()}`);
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

function jobRow(input: {
  id?: string;
  therapistId: string;
  childId: string;
  status?: "queued" | "error" | "done";
}) {
  const status = input.status ?? "error";
  const request = {
    type: "progress_check",
    childId: input.childId,
    force: true,
  };
  return {
    id: input.id ?? randomUUID(),
    therapist_id: input.therapistId,
    child_id: input.childId,
    type: "progress_check",
    dedupe_key: `${RUN_TAG}:${randomUUID()}`,
    request,
    status,
    stage: status,
    attempt_count: 0,
    max_attempts: 3,
    error_code: status === "error" ? "generation_failed" : null,
    error_message: status === "error" ? "generation failed" : null,
    result: status === "done" ? { success: true, data: { summary: "private" } } : null,
    finished_at: status === "queued" ? null : new Date().toISOString(),
  };
}

const describeIf = hasEnv ? describe : describe.skip;

describeIf("durable AI job authorization (live integration)", () => {
  let owner: User;
  let therapist: User;
  let ownerChildId = "";
  let sharedChildId = "";
  let therapistChildId = "";
  let server: Server | null = null;
  let apiBase = "";
  let foreignQueuedJobId = "";
  let foreignErrorJobId = "";
  let ownErrorJobId = "";
  let sharedQueuedJobId = "";
  let foreignNotificationId = "";

  beforeAll(async () => {
    [owner, therapist] = await Promise.all([
      createConfirmedUser("owner"),
      createConfirmedUser("therapist"),
    ]);
    ownerChildId = (await serviceInsert("children", {
      therapist_id: owner.id,
      name: `ילד זר ${RUN_TAG}`,
      gender: "זכר",
      age: 8,
      background: "בדיקת הרשאות עבודות AI",
    })).id;
    sharedChildId = (await serviceInsert("children", {
      therapist_id: owner.id,
      name: `ילד משותף ${RUN_TAG}`,
      gender: "נקבה",
      age: 7,
      background: "בדיקת הרשאות עבודות AI",
    })).id;
    therapistChildId = (await serviceInsert("children", {
      therapist_id: therapist.id,
      name: `ילד מטפל ${RUN_TAG}`,
      gender: "זכר",
      age: 9,
      background: "בדיקת הרשאות עבודות AI",
    })).id;
    await serviceInsert("child_collaborators", {
      child_id: sharedChildId,
      collaborator_id: therapist.id,
    });

    const { default: app } = await import("../src/app");
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, () => resolve(listening));
    });
    apiBase = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  }, 60_000);

  afterAll(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    await deleteRows("ai_generation_jobs", `dedupe_key=like.${RUN_TAG}%`);
    await deleteRows("child_collaborators", `child_id=eq.${sharedChildId}`);
    for (const childId of [ownerChildId, sharedChildId, therapistChildId]) {
      if (childId) await deleteRows("children", `id=eq.${childId}`);
    }
    for (const user of [owner, therapist]) {
      if (user) await deleteUser(user.id);
    }
  });

  it("rejects an async job for an inaccessible child before persisting it", async () => {
    const response = await fetch(`${apiBase}/generate-smart-content`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${therapist.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type: "progress_check",
        childId: ownerChildId,
        force: true,
        async: true,
      }),
    });
    expect(response.status).toBe(404);
    expect((await response.json()).code).toBe("child_access_denied");

    const persisted = await fetch(
      `${SUPABASE_URL}/rest/v1/ai_generation_jobs?therapist_id=eq.${therapist.id}&child_id=eq.${ownerChildId}&select=id`,
      { headers: serviceHeaders },
    );
    expect(await persisted.json()).toEqual([]);
  });

  it("fails a malicious queued job during restart authorization without generating", async () => {
    const inserted = await serviceInsert(
      "ai_generation_jobs",
      jobRow({ therapistId: therapist.id, childId: ownerChildId, status: "queued" }),
    );
    foreignQueuedJobId = inserted.id;
    const queued = await getDurableJob(foreignQueuedJobId);
    await resumeIncompleteGenerationJobs([queued!]);
    const durable = await getDurableJob(foreignQueuedJobId);
    expect(durable?.status).toBe("error");
    expect(durable?.error_code).toBe("restart_requires_retry");

    const reports = await fetch(
      `${SUPABASE_URL}/rest/v1/ai_reports?therapist_id=eq.${therapist.id}&child_id=eq.${ownerChildId}&select=id`,
      { headers: serviceHeaders },
    );
    expect(await reports.json()).toEqual([]);

    const notifications = await fetch(
      `${SUPABASE_URL}/rest/v1/generation_notifications?job_id=eq.${foreignQueuedJobId}&select=id`,
      { headers: serviceHeaders },
    );
    foreignNotificationId = (await notifications.json())[0]?.id || "";
    expect(foreignNotificationId).toBeTruthy();
  });

  it("does not treat retained legacy collaborators as clinical AI access", async () => {
    const inserted = await serviceInsert(
      "ai_generation_jobs",
      jobRow({ therapistId: therapist.id, childId: sharedChildId, status: "queued" }),
    );
    sharedQueuedJobId = inserted.id;
    const durable = await getDurableJob(sharedQueuedJobId);
    expect(durable).not.toBeNull();
    const authorization = await checkDurableJobAuthorization(
      durable!,
      requestToBody(durable!.request),
      therapist.id,
    );
    expect(authorization.allowed).toBe(false);
    if (!authorization.allowed) {
      expect(authorization.status).toBe(404);
      expect(authorization.payload.code).toBe("child_access_denied");
    }
  });

  it("hides and refuses jobs after child access is lost", async () => {
    foreignErrorJobId = (await serviceInsert(
      "ai_generation_jobs",
      jobRow({ therapistId: therapist.id, childId: ownerChildId, status: "error" }),
    )).id;
    ownErrorJobId = (await serviceInsert(
      "ai_generation_jobs",
      jobRow({ therapistId: therapist.id, childId: therapistChildId, status: "error" }),
    )).id;

    const auth = { Authorization: `Bearer ${therapist.token}` };
    const poll = await fetch(`${apiBase}/smart-content-jobs/${foreignErrorJobId}`, {
      headers: auth,
    });
    expect(poll.status).toBe(404);
    expect((await poll.json()).code).toBe("child_access_denied");

    const retry = await fetch(`${apiBase}/smart-content-jobs/${foreignErrorJobId}/retry`, {
      method: "POST",
      headers: auth,
    });
    expect(retry.status).toBe(404);

    const list = await fetch(`${apiBase}/smart-content-jobs`, { headers: auth });
    expect(list.status).toBe(200);
    const ids = ((await list.json()).jobs || []).map((job: any) => job.jobId);
    expect(ids).toContain(ownErrorJobId);
    expect(ids).not.toContain(foreignErrorJobId);
    expect(ids).not.toContain(foreignQueuedJobId);

    const notifications = await fetch(`${apiBase}/generation-notifications`, {
      headers: auth,
    });
    expect(notifications.status).toBe(200);
    const notificationJobIds = ((await notifications.json()).notifications || []).map(
      (notification: any) => notification.job_id,
    );
    expect(notificationJobIds).not.toContain(foreignQueuedJobId);

    const markRead = await fetch(
      `${apiBase}/generation-notifications/${foreignNotificationId}/read`,
      { method: "POST", headers: auth },
    );
    expect(markRead.status).toBe(404);
  });

  it("blocks job list and retry immediately when the subscription expires", async () => {
    await setProfile(therapist.id, {
      subscription_status: "expired",
      payment_exempt: false,
    });
    const auth = { Authorization: `Bearer ${therapist.token}` };

    const list = await fetch(`${apiBase}/smart-content-jobs`, { headers: auth });
    expect(list.status).toBe(403);
    expect((await list.json()).error).toBe("subscription_inactive");

    const retry = await fetch(`${apiBase}/smart-content-jobs/${ownErrorJobId}/retry`, {
      method: "POST",
      headers: auth,
    });
    expect(retry.status).toBe(403);
    expect((await retry.json()).error).toBe("subscription_inactive");

    const notifications = await fetch(`${apiBase}/generation-notifications`, {
      headers: auth,
    });
    expect(notifications.status).toBe(403);
    expect((await notifications.json()).error).toBe("subscription_inactive");

    await setProfile(therapist.id, { subscription_status: "active" });
  });
});