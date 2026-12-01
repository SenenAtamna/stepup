import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * End-to-end coverage for the admin AI usage dashboard.
 *
 * The test schema synchronizer applies the repository migrations before the
 * integration workflow runs. Inserting into ai_usage_events here deliberately
 * makes a missing or stale migration fail the test instead of producing an
 * empty dashboard.
 */
const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? "";
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const hasEnv = Boolean(SUPABASE_URL && ANON_KEY && SERVICE_KEY);
const RUN_TAG = `aiusage_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;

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

interface UsageResponse {
  summary: {
    eventCount: number;
    generationCount: number;
    totalCostUsd: number;
    totalInputTokens: number;
    totalOutputTokens: number;
      totalTokens: number;
    unknownCostCount: number;
      byTherapist: Array<{
        therapistId: string | null;
        generationCount: number;
        totalTokens: number;
        costUsd: number;
      }>;
  };
  events: Array<{
    id: string;
    therapist_id: string | null;
    job_id: string | null;
    task_type: string;
    model: string;
    attempt: number;
    input_tokens: number;
    output_tokens: number;
    total_tokens: number;
    estimated_cost_usd: number | null;
    therapist: { id: string } | null;
  }>;
}

async function createConfirmedTherapist(): Promise<TestUser> {
  const email = `${RUN_TAG}@stepupapp.co`;
  const password = `Pw_${RUN_TAG}!`;
  const createResponse = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders,
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `AI usage test ${RUN_TAG}` },
    }),
  });
  if (!createResponse.ok) {
    throw new Error(
      `Failed to create disposable therapist: ${createResponse.status} ${await createResponse.text()}`,
    );
  }

  const created = (await createResponse.json()) as { id?: string };
  if (!created.id) throw new Error("Disposable therapist was created without an id");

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
      `Failed to sign in disposable therapist: ${tokenResponse.status} ${await tokenResponse.text()}`,
    );
  }

  const token = (await tokenResponse.json()) as { access_token?: string };
  if (!token.access_token) {
    throw new Error("Disposable therapist sign-in did not return an access token");
  }

  return { id: created.id, email, token: token.access_token };
}

async function createAdminSession(): Promise<TestUser> {
  const email = `${RUN_TAG}_admin@stepupapp.co`;
  const password = `Pw_${RUN_TAG}_Admin!`;
  const createResponse = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders,
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `AI usage admin ${RUN_TAG}` },
    }),
  });
  if (!createResponse.ok) {
    throw new Error(`Failed to create disposable admin: ${createResponse.status}`);
  }
  const created = (await createResponse.json()) as { id?: string };
  if (!created.id) throw new Error("Disposable admin was created without an id");

  try {
    const removeTriggeredProfile = await fetch(
      `${SUPABASE_URL}/rest/v1/profiles?id=eq.${created.id}`,
      { method: "DELETE", headers: serviceHeaders },
    );
    if (!removeTriggeredProfile.ok) {
      throw new Error(`Failed to prepare disposable admin profile: ${removeTriggeredProfile.status}`);
    }

    const insertAdminProfile = await fetch(`${SUPABASE_URL}/rest/v1/profiles`, {
      method: "POST",
      headers: serviceHeaders,
      body: JSON.stringify({
        id: created.id,
        email,
        full_name: `AI usage admin ${RUN_TAG}`,
        is_admin: true,
        payment_exempt: true,
        subscription_status: "active",
      }),
    });
    if (!insertAdminProfile.ok) {
      throw new Error(`Failed to create disposable admin profile: ${insertAdminProfile.status}`);
    }

    const tokenResponse = await fetch(
      `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
      {
        method: "POST",
        headers: anonHeaders,
        body: JSON.stringify({ email, password }),
      },
    );
    if (!tokenResponse.ok) {
      throw new Error(`Failed to sign in disposable admin: ${tokenResponse.status}`);
    }
    const tokenJson = (await tokenResponse.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      throw new Error("Disposable admin sign-in did not return an access token");
    }
    return { id: created.id, email, token: tokenJson.access_token };
  } catch (error) {
    await deleteUser(created.id);
    throw error;
  }
}

async function insertJson(
  table: string,
  rows: Record<string, unknown> | Array<Record<string, unknown>>,
): Promise<any[]> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
    method: "POST",
    headers: { ...serviceHeaders, Prefer: "return=representation" },
    body: JSON.stringify(rows),
  });
  if (!response.ok) {
    throw new Error(`Failed to seed ${table}: ${response.status} ${await response.text()}`);
  }
  const result = await response.json();
  return Array.isArray(result) ? result : [result];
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

async function callUsage(
  endpoint: string,
  token: string,
  body: Record<string, unknown> = {},
): Promise<{
  status: number;
  json: UsageResponse | { error?: string };
}> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, json: await response.json() };
}

const describeIf = hasEnv ? describe : describe.skip;

describeIf("admin AI usage dashboard end-to-end", () => {
  let server: Server | undefined;
  let endpoint = "";
  let therapist: TestUser | undefined;
  let admin: TestUser | undefined;
  let eventIds: string[] = [];
  let jobIds: string[] = [];

  beforeAll(async () => {
    therapist = await createConfirmedTherapist();
    admin = await createAdminSession();

    const { default: app } = await import("../src/app");
    server = await new Promise<Server>((resolve) => {
      const listeningServer = app.listen(0, () => resolve(listeningServer));
    });
    const { port } = server.address() as AddressInfo;
    endpoint = `http://127.0.0.1:${port}/api/admin/ai-usage`;
  }, 60_000);

  afterAll(async () => {
    if (eventIds.length) {
      await deleteRows("ai_usage_events", `id=in.(${eventIds.join(",")})`);
    }
    if (jobIds.length) {
      await deleteRows("ai_generation_jobs", `id=in.(${jobIds.join(",")})`);
    }
    if (therapist) await deleteUser(therapist.id);
    if (admin) await deleteUser(admin.id);
    if (server) {
      await new Promise<void>((resolve) => server?.close(() => resolve()));
    }
  });

  it("blocks non-admins and returns complete admin token and cost aggregates", async () => {
    const nonAdminResponse = await callUsage(endpoint, therapist!.token);
    expect(nonAdminResponse.status).toBe(403);
    expect(nonAdminResponse.json).toMatchObject({
      error: expect.any(String),
    });

    const before = await callUsage(endpoint, admin!.token);
    expect(before.status).toBe(200);
    if (before.status !== 200 || !("summary" in before.json)) {
      throw new Error("Admin AI usage response did not include a summary");
    }

    const job1 = randomUUID();
    const job2 = randomUUID();
    jobIds = [job1, job2];
    await insertJson("ai_generation_jobs", [
      {
        id: job1,
        therapist_id: therapist!.id,
        type: "initial_iep",
        dedupe_key: `${RUN_TAG}_job_1`,
        request: { type: "initial_iep", childId: null },
        status: "done",
        stage: "done",
      },
      {
        id: job2,
        therapist_id: therapist!.id,
        type: "initial_iep",
        dedupe_key: `${RUN_TAG}_job_2`,
        request: { type: "initial_iep", childId: null },
        status: "done",
        stage: "done",
      },
    ]);

    const seededEvents = await insertJson("ai_usage_events", [
      {
        therapist_id: therapist!.id,
        job_id: job1,
        task_type: "initial_iep",
        model: "gpt-4o",
        attempt: 1,
        input_tokens: 1_000_000,
        output_tokens: 1_000_000,
        total_tokens: 2_000_000,
        estimated_cost_usd: 20,
      },
      {
        therapist_id: therapist!.id,
        job_id: job1,
        task_type: "initial_iep",
        model: "gpt-4o-mini",
        attempt: 2,
        input_tokens: 1_000_000,
        output_tokens: 1_000_000,
        total_tokens: 2_000_000,
        estimated_cost_usd: 0.75,
      },
      {
        therapist_id: therapist!.id,
        job_id: null,
        task_type: "progress",
        model: "gpt-4o",
        attempt: 1,
        input_tokens: 500_000,
        output_tokens: 250_000,
        total_tokens: 750_000,
        estimated_cost_usd: 6.25,
      },
      {
        therapist_id: therapist!.id,
        job_id: job2,
        task_type: "initial_iep",
        model: "provider-model-not-priced",
        attempt: 1,
        input_tokens: 7,
        output_tokens: 11,
        total_tokens: 18,
        estimated_cost_usd: null,
      },
    ]);
    eventIds = seededEvents.map((event) => event.id);

    const after = await callUsage(endpoint, admin!.token);
    expect(after.status).toBe(200);
    if (after.status !== 200 || !("summary" in after.json)) {
      throw new Error("Admin AI usage response did not include a summary after seeding");
    }

    expect(after.json.summary).toMatchObject({
      eventCount: before.json.summary.eventCount + 4,
      generationCount: before.json.summary.generationCount + 2,
      totalCostUsd: Number((before.json.summary.totalCostUsd + 27).toFixed(8)),
      totalInputTokens: before.json.summary.totalInputTokens + 2_500_007,
      totalOutputTokens: before.json.summary.totalOutputTokens + 2_250_011,
      totalTokens: before.json.summary.totalTokens + 4_750_018,
      unknownCostCount: before.json.summary.unknownCostCount + 1,
    });
    expect(after.json.summary.byTherapist).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          therapistId: therapist!.id,
          generationCount: 2,
          totalTokens: 4_750_018,
          costUsd: 27,
        }),
      ]),
    );
    expect(after.json.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: eventIds[0],
          therapist_id: therapist!.id,
          model: "gpt-4o",
          estimated_cost_usd: 20,
          therapist: expect.objectContaining({ id: therapist!.id }),
        }),
        expect.objectContaining({
          id: eventIds[3],
          task_type: "initial_iep",
          model: "provider-model-not-priced",
          estimated_cost_usd: null,
        }),
      ]),
    );

    const therapistFolder = await callUsage(endpoint, admin!.token, {
      therapistId: therapist!.id,
    });
    expect(therapistFolder.status).toBe(200);
    if (therapistFolder.status !== 200 || !("summary" in therapistFolder.json)) {
      throw new Error("Therapist AI usage folder did not include a summary");
    }
    expect(therapistFolder.json.summary).toMatchObject({
      eventCount: 4,
      generationCount: 2,
      totalCostUsd: 27,
      totalInputTokens: 2_500_007,
      totalOutputTokens: 2_250_011,
      totalTokens: 4_750_018,
      unknownCostCount: 1,
    });
    expect(therapistFolder.json.events).toHaveLength(4);
    expect(therapistFolder.json.summary.byTherapist).toHaveLength(1);
  });
});