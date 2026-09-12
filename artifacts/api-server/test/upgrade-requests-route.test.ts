import express from "express";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

import adminSubscriptionRouter from "../src/routes/admin-subscription";

type Plan = "monthly" | "annual";

function queryResult<T>(value: T, error: unknown = null) {
  const chain: Record<string, any> = {
    select: () => chain,
    eq: () => chain,
    order: () => chain,
    limit: () => chain,
    maybeSingle: async () => ({ data: value, error }),
    single: async () => ({ data: value, error }),
    then: (resolve: (result: { data: T; error: unknown }) => unknown) =>
      Promise.resolve({ data: value, error }).then(resolve),
  };
  return chain;
}

function fakeSupabase() {
  const requests: Array<Record<string, unknown>> = [];
  let nextId = 1;

  const admin = {
    from(table: string) {
      if (table === "profiles") {
        return {
          select: () =>
            queryResult({
              subscription_status: "free",
              subscription_expires_at: null,
              payment_exempt: false,
              is_admin: false,
              payment_status: "unpaid",
            }),
        };
      }

      if (table === "multi_patient_upgrade_requests") {
        return {
          select: () => {
            const chain = queryResult(requests[0] ?? null);
            chain.then = (resolve: (result: { data: unknown[]; error: null }) => unknown) =>
              Promise.resolve({ data: requests, error: null }).then(resolve);
            return chain;
          },
          insert: (row: Record<string, unknown>) => {
            const request = {
              id: `request-${nextId++}`,
              ...row,
              created_at: "2026-09-12T09:00:00.000Z",
              updated_at: "2026-09-12T09:00:00.000Z",
            };
            requests.unshift(request);
            return queryResult(request);
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  };

  const caller = {
    auth: {
      getUser: async () => ({
        data: { user: { id: "therapist-1" } },
        error: null,
      }),
    },
  };

  mocks.createClient.mockImplementation((_url: string, key: string) =>
    key === "service-role-key" ? admin : caller,
  );

  return { requests };
}

async function startRoute() {
  const app = express();
  app.use(express.json());
  app.use(adminSubscriptionRouter);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("test server did not expose a port");
  }
  return {
    server,
    url: `http://127.0.0.1:${address.port}/upgrade-requests`,
  };
}

async function stopServer(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

describe("POST /upgrade-requests", () => {
  let server: Server | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.VITE_SUPABASE_URL = "https://supabase.example.test";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
    fakeSupabase();
  });

  afterEach(async () => {
    if (server) await stopServer(server);
    server = undefined;
  });

  it.each<Plan>(["monthly", "annual"])("creates and reloads a %s request", async (plan) => {
    const route = await startRoute();
    server = route.server;
    const headers = {
      "Content-Type": "application/json",
      Authorization: "Bearer caller-token",
    };

    const createResponse = await fetch(route.url, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "create", plan }),
    });

    expect(createResponse.status).toBe(201);
    const createdBody = await createResponse.json();
    expect(createdBody.request).toMatchObject({
      therapist_id: "therapist-1",
      plan,
      status: "pending",
      current_subscription_status: "free",
      current_payment_status: "unpaid",
    });

    const listResponse = await fetch(route.url, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "list" }),
    });

    expect(listResponse.status).toBe(200);
    expect((await listResponse.json()).requests).toHaveLength(1);
  });
});