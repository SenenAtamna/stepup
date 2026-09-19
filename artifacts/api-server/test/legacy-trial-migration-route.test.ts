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

type Profile = {
  id: string;
  subscription_status: string;
  subscription_expires_at: string | null;
  payment_method: string | null;
  payment_status: string;
  payment_notes: string | null;
  is_admin?: boolean;
};

function queryResult<T>(rows: T[]) {
  let selectedRows = rows;
  const chain: Record<string, any> = {
    select: () => chain,
    eq: (column: string, value: unknown) => {
      selectedRows = selectedRows.filter((row) => (row as any)[column] === value);
      return chain;
    },
    in: (column: string, values: string[]) => {
      selectedRows = selectedRows.filter((row) => values.includes((row as any)[column]));
      return chain;
    },
    order: () => chain,
    limit: (count: number) => {
      selectedRows = selectedRows.slice(0, count);
      return chain;
    },
    maybeSingle: async () => ({ data: selectedRows[0] ?? null, error: null }),
    then: (resolve: (result: { data: T[]; error: null }) => unknown) =>
      Promise.resolve({ data: selectedRows, error: null }).then(resolve),
  };
  return chain;
}

function setupSupabase(
  profiles: Profile[],
  options: {
    isAdmin?: boolean;
    auditRows?: Array<Record<string, unknown>>;
  } = {},
) {
  let updateCalls = 0;
  const auditEntries: Record<string, unknown>[] = [];
  const auditRows = options.auditRows ?? [];
  let auditInsertError: { message: string } | null = null;
  const admin = {
    from(table: string) {
      if (table === "audit_log") {
        return {
          select() {
            return queryResult(auditRows);
          },
          insert(entry: Record<string, unknown>) {
            auditEntries.push(entry);
            return Promise.resolve({ error: auditInsertError });
          },
        };
      }
      if (table !== "profiles") throw new Error(`unexpected table ${table}`);
      return {
        select(selection: string) {
          if (selection === "is_admin") {
            return queryResult([{ id: "admin-user", is_admin: options.isAdmin ?? true }]);
          }
          return queryResult(profiles);
        },
        update(values: Partial<Profile>) {
          updateCalls += 1;
          return {
            eq(column: string, value: unknown) {
              return {
                in(_idColumn: string, ids: string[]) {
                  return {
                    select: async () => {
                      const changed = profiles.filter(
                        (profile) =>
                          profile.subscription_status === value &&
                          ids.includes(profile.id),
                      );
                      for (const profile of changed) Object.assign(profile, values);
                      return { data: changed.map(({ id }) => ({ id })), error: null };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };

  const caller = {
    auth: {
      getUser: async () => ({
        data: { user: { id: "admin-user" } },
        error: null,
      }),
    },
  };

  mocks.createClient.mockImplementation((_url: string, key: string) =>
    key === "service-role-key" ? admin : caller,
  );

  return {
    get updateCalls() {
      return updateCalls;
    },
    auditEntries,
    setAuditInsertError(error: { message: string } | null) {
      auditInsertError = error;
    },
  };
}

async function startRoute() {
  const app = express();
  app.use(express.json());
  app.use(adminSubscriptionRouter);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("test server did not expose a port");
  return {
    server,
    url: `http://127.0.0.1:${address.port}/admin/legacy-trial-migration`,
  };
}

async function stopServer(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

const trialProfile = (): Profile => ({
  id: "trial-user",
  subscription_status: "trial",
  subscription_expires_at: "2026-09-30",
  payment_method: "bit",
  payment_status: "paid",
  payment_notes: "legacy",
});

describe("POST /admin/legacy-trial-migration", () => {
  let server: Server | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.VITE_SUPABASE_URL = "https://supabase.example.test";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
    delete process.env.LEGACY_TRIAL_PROFILE_IDS;
  });

  afterEach(async () => {
    if (server) await stopServer(server);
    server = undefined;
  });

  it("previews entitlement fields without changing the selected profiles", async () => {
    const profiles = [
      trialProfile(),
      {
        ...trialProfile(),
        id: "free-user",
        subscription_status: "free",
        subscription_expires_at: null,
        payment_method: null,
        payment_status: "unpaid",
        payment_notes: null,
      },
    ];
    const state = setupSupabase(profiles);
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: {
        Authorization: "Bearer admin-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action: "preview",
        profile_ids: ["trial-user", "free-user"],
      }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      action: "preview",
      scope_source: "request",
      profile_ids: ["trial-user", "free-user"],
      count: 2,
    });
    expect(state.updateCalls).toBe(0);
    expect(state.auditEntries).toHaveLength(0);
    expect(profiles[0].subscription_status).toBe("trial");
  });

  it("returns prior cleanup runs only to admins", async () => {
    const route = await startRoute();
    server = route.server;
    setupSupabase([trialProfile()], {
      auditRows: [
        {
          id: "audit-1",
          action: "legacy_trial_migration",
          created_at: "2026-09-18T10:00:00.000Z",
          details: {
            profile_ids: ["submitted-a", "submitted-b"],
            changed_profile_ids: ["submitted-a"],
            changed_count: 1,
            executed_at: "2026-09-18T10:00:00.000Z",
          },
        },
      ],
    });

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "history" }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      action: "history",
      runs: [
        {
          id: "audit-1",
          profile_ids: ["submitted-a", "submitted-b"],
          changed_profile_ids: ["submitted-a"],
          changed_count: 1,
          executed_at: "2026-09-18T10:00:00.000Z",
        },
      ],
    });
  });

  it("does not expose cleanup history to non-admin users", async () => {
    setupSupabase([trialProfile()], { isAdmin: false, auditRows: [{ id: "secret-audit" }] });
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer caller-token", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "history" }),
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: "הפעולה מותרת למנהלים בלבד" });
  });

  it("rejects execution without an explicit scope instead of updating all trials", async () => {
    const state = setupSupabase([trialProfile()]);
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: {
        Authorization: "Bearer admin-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "execute" }),
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "legacy_trial_scope_required" });
    expect(state.updateCalls).toBe(0);
  });

  it("executes only the requested trial IDs and reports the exact changed IDs", async () => {
    const profiles = [
      trialProfile(),
      {
        ...trialProfile(),
        id: "already-free",
        subscription_status: "free",
        subscription_expires_at: null,
        payment_method: null,
        payment_status: "unpaid",
        payment_notes: null,
      },
    ];
    const state = setupSupabase(profiles);
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: {
        Authorization: "Bearer admin-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action: "execute",
        profile_ids: ["trial-user", "already-free"],
      }),
    });

    expect(response.status).toBe(200);
    const responseBody = await response.json();
    expect(responseBody).toMatchObject({
      action: "execute",
      scope_source: "request",
      profile_ids: ["trial-user", "already-free"],
      changed_profile_ids: ["trial-user"],
      changed_count: 1,
    });
    expect(typeof responseBody.executed_at).toBe("string");
    expect(Number.isNaN(Date.parse(responseBody.executed_at))).toBe(false);
    expect(state.updateCalls).toBe(1);
    expect(state.auditEntries).toHaveLength(1);
    expect(state.auditEntries[0]).toMatchObject({
      admin_id: "admin-user",
      action: "legacy_trial_migration",
      target_type: "subscription",
      target_id: null,
      details: {
        scope_source: "request",
        profile_ids: ["trial-user", "already-free"],
        changed_profile_ids: ["trial-user"],
        changed_count: 1,
        executed_at: responseBody.executed_at,
      },
    });
    expect(profiles[0].subscription_status).toBe("free");
    expect(profiles[1].subscription_status).toBe("free");
  });

  it("does not report success when the permanent audit record cannot be written", async () => {
    const state = setupSupabase([trialProfile()]);
    state.setAuditInsertError({ message: "audit unavailable" });
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: {
        Authorization: "Bearer admin-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action: "execute",
        profile_ids: ["trial-user"],
      }),
    });

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      code: "legacy_trial_audit_failed",
    });
    expect(state.auditEntries).toHaveLength(1);
    expect(state.updateCalls).toBe(1);
  });
});