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

type RequestRow = {
  id: string;
  therapist_id: string;
  plan: "monthly" | "annual";
  status: "pending" | "approved" | "rejected" | "resolved";
  created_at: string;
  updated_at: string;
};

type DecisionRow = {
  id: string;
  request_id: string;
  acted_by: string;
  acted_by_name: string;
  acted_at: string;
  prior_status: RequestRow["status"];
  new_status: RequestRow["status"];
  admin_notes: string | null;
};

function queryResult<T>(value: T) {
  const chain: Record<string, any> = {
    select: () => chain,
    eq: () => chain,
    in: () => chain,
    order: () => chain,
    limit: () => chain,
    maybeSingle: async () => ({ data: value, error: null }),
    single: async () => ({ data: value, error: null }),
    then: (resolve: (result: { data: T; error: null }) => unknown) =>
      Promise.resolve({ data: value, error: null }).then(resolve),
  };
  return chain;
}

function fakeSupabase(options: {
  request: RequestRow;
  decisions?: DecisionRow[];
  blockConcurrentReads?: boolean;
}) {
  const decisions = options.decisions ?? [];
  let requestReads = 0;
  let releaseRequestReads: (() => void) | undefined;
  const requestReadsReleased =
    options.blockConcurrentReads && new Promise<void>((resolve) => {
      releaseRequestReads = resolve;
    });

  const admin = {
    from(table: string) {
      if (table === "profiles") {
        return {
          select(selection: string) {
            if (selection === "is_admin") {
              return queryResult({ is_admin: true });
            }
            return queryResult([
              {
                id: options.request.therapist_id,
                full_name: "מטפל לבדיקה",
                profession: "קלינאות תקשורת",
              },
            ]);
          },
        };
      }

      if (table === "multi_patient_upgrade_requests") {
        return {
          select(selection: string) {
            if (selection === "id, status") {
              const chain = queryResult({
                id: options.request.id,
                status: options.request.status,
              });
              const maybeSingle = chain.maybeSingle;
              chain.maybeSingle = async () => {
                requestReads += 1;
                if (options.blockConcurrentReads && requestReads === 2) {
                  releaseRequestReads?.();
                }
                if (requestReadsReleased) await requestReadsReleased;
                return maybeSingle();
              };
              return chain;
            }
            const chain = queryResult(options.request);
            chain.limit = () => {
              chain.then = (resolve: (result: { data: RequestRow[]; error: null }) => unknown) =>
                Promise.resolve({ data: [options.request], error: null }).then(resolve);
              return chain;
            };
            return chain;
          },
        };
      }

      if (table === "multi_patient_upgrade_request_decision_history") {
        return queryResult(decisions);
      }

      throw new Error(`unexpected table ${table}`);
    },
    rpc: async (
      _functionName: string,
      args: {
        p_request_id: string;
        p_expected_status: RequestRow["status"];
        p_new_status: RequestRow["status"];
        p_admin_notes: string | null;
        p_reviewed_by: string;
      },
    ) => {
      if (options.request.status !== args.p_expected_status) {
        return {
          data: [{
            request_id: options.request.id,
            outcome: "conflict",
            prior_status: options.request.status,
            new_status: options.request.status,
          }],
          error: null,
        };
      }

      const priorStatus = options.request.status;
      options.request.status = args.p_new_status;
      options.request.updated_at = "2026-09-12T10:00:00.000Z";
      decisions.push({
        id: `decision-${decisions.length + 1}`,
        request_id: options.request.id,
        acted_by: args.p_reviewed_by,
        acted_by_name: "מנהל לבדיקה",
        acted_at: "2026-09-12T10:00:00.000Z",
        prior_status: priorStatus,
        new_status: args.p_new_status,
        admin_notes: args.p_admin_notes,
      });
      return {
        data: [{
          request_id: options.request.id,
          outcome: "updated",
          prior_status: priorStatus,
          new_status: args.p_new_status,
        }],
        error: null,
      };
    },
  };

  const caller = {
    auth: {
      getUser: async () => ({
        data: { user: { id: "admin-user-id" } },
        error: null,
      }),
    },
  };

  mocks.createClient.mockImplementation((_url: string, key: string) =>
    key === "service-role-key" ? admin : caller,
  );
}

async function startRoute(options: Parameters<typeof fakeSupabase>[0]) {
  fakeSupabase(options);
  process.env.VITE_SUPABASE_URL = "https://supabase.example.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";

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
    url: `http://127.0.0.1:${address.port}/admin/multi-patient-upgrade-requests`,
  };
}

async function stopServer(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

const baseRequest: RequestRow = {
  id: "request-1",
  therapist_id: "therapist-1",
  plan: "monthly",
  status: "pending",
  created_at: "2026-09-12T09:00:00.000Z",
  updated_at: "2026-09-12T09:00:00.000Z",
};

describe("POST /admin/multi-patient-upgrade-requests", () => {
  let server: Server | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(async () => {
    if (server) await stopServer(server);
    server = undefined;
  });

  it("returns decision history without adding unrelated clinical fields", async () => {
    const decision: DecisionRow = {
      id: "decision-1",
      request_id: baseRequest.id,
      acted_by: "admin-user-id",
      acted_by_name: "מנהל לבדיקה",
      acted_at: "2026-09-12T09:30:00.000Z",
      prior_status: "pending",
      new_status: "approved",
      admin_notes: "התשלום אומת",
    };
    const route = await startRoute({
      request: { ...baseRequest, status: "approved" },
      decisions: [decision],
    });
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer caller-token",
      },
      body: JSON.stringify({ action: "list" }),
    });

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.requests[0].decision_history).toEqual([decision]);
    expect(body.requests[0].decision_history[0]).not.toHaveProperty("diagnosis");
  });

  it("allows only one of two concurrent approvals to win and records one decision", async () => {
    const options = {
      request: { ...baseRequest },
      decisions: [] as DecisionRow[],
      blockConcurrentReads: true,
    };
    const route = await startRoute(options);
    server = route.server;

    const responses = await Promise.all(
      [1, 2].map(() =>
        fetch(route.url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer caller-token",
          },
          body: JSON.stringify({ action: "update", id: baseRequest.id, status: "approved" }),
        }),
      ),
    );

    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(options.request.status).toBe("approved");
    expect(options.decisions).toHaveLength(1);
    expect(options.decisions[0]).toMatchObject({
      prior_status: "pending",
      new_status: "approved",
      acted_by: "admin-user-id",
    });
  });

  it("records both a rejection and its later resolution", async () => {
    const options = {
      request: { ...baseRequest },
      decisions: [] as DecisionRow[],
    };
    const route = await startRoute(options);
    server = route.server;

    const update = (status: "rejected" | "resolved") =>
      fetch(route.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer caller-token",
        },
        body: JSON.stringify({ action: "update", id: baseRequest.id, status }),
      });

    expect((await update("rejected")).status).toBe(200);
    expect((await update("resolved")).status).toBe(200);
    expect(options.decisions.map(({ prior_status, new_status }) => ({
      prior_status,
      new_status,
    }))).toEqual([
      { prior_status: "pending", new_status: "rejected" },
      { prior_status: "rejected", new_status: "resolved" },
    ]);
  });
});