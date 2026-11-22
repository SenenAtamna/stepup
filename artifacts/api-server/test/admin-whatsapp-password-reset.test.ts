import express from "express";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  caller: { id: "admin-1" as string | null, isAdmin: true },
  targetPhone: "050-1234567",
  targetProfile: { full_name: "מטפל לבדיקה", phone: "050-1234567" },
  generateLink: vi.fn(),
  auditRows: [] as Array<Record<string, unknown>>,
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

import createUserRouter from "../src/routes/create-user";

function fakeSupabase() {
  const adminClient = {
    auth: {
      admin: {
        getUserById: vi.fn(async () => ({
          data: { user: { id: "therapist-1", email: "therapist@example.com" } },
          error: null,
        })),
        generateLink: mocks.generateLink,
      },
    },
    from(table: string) {
      if (table === "profiles") {
        return {
          select(selection: string) {
            let profileId = "";
            const chain = {
              eq(_column: string, value: string) {
                profileId = value;
                return chain;
              },
              maybeSingle: async () => ({
                data:
                  selection === "is_admin"
                    ? { is_admin: mocks.caller.isAdmin }
                    : profileId === "therapist-1"
                      ? mocks.targetProfile
                      : null,
                error: null,
              }),
            };
            return chain;
          },
        };
      }
      if (table === "audit_log") {
        return {
          insert: async (row: Record<string, unknown>) => {
            mocks.auditRows.push(row);
            return { error: null };
          },
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  };

  const callerClient = {
    auth: {
      getUser: async () => ({
        data: { user: mocks.caller.id ? { id: mocks.caller.id } : null },
        error: null,
      }),
    },
  };
  mocks.createClient.mockImplementation((_url: string, key: string) =>
    key === "service-role-key" ? adminClient : callerClient,
  );
}

async function startRoute() {
  fakeSupabase();
  process.env.VITE_SUPABASE_URL = "https://supabase.example.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
  process.env.APP_PUBLIC_URL = "https://stepupapp.co";

  const app = express();
  app.use(express.json());
  app.use(createUserRouter);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("test server did not expose a port");
  return {
    server,
    url: `http://127.0.0.1:${address.port}/admin/reset-password-whatsapp`,
  };
}

async function stopServer(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

describe("POST /admin/reset-password-whatsapp", () => {
  let server: Server | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.caller.id = "admin-1";
    mocks.caller.isAdmin = true;
    mocks.targetProfile = { full_name: "מטפל לבדיקה", phone: "050-1234567" };
    mocks.auditRows.length = 0;
    mocks.generateLink.mockResolvedValue({
      data: {
        properties: {
          action_link: "https://auth.example.test/recovery?long=provider-link",
          hashed_token: "one-time-test-hash",
        },
      },
      error: null,
    });
  });

  afterEach(async () => {
    if (server) await stopServer(server);
    server = undefined;
  });

  it("rejects callers without a valid authenticated session", async () => {
    mocks.caller.id = null;
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer invalid-session", "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: "therapist-1" }),
    });

    expect(response.status).toBe(401);
    expect(mocks.generateLink).not.toHaveBeenCalled();
  });

  it("rejects authenticated non-admin callers", async () => {
    mocks.caller.isAdmin = false;
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer therapist-session", "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: "therapist-1" }),
    });

    expect(response.status).toBe(403);
    expect(mocks.generateLink).not.toHaveBeenCalled();
  });

  it("generates a recovery link for admins, targets the app recovery route, and records the action", async () => {
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-session", "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: "therapist-1" }),
    });

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      success: true,
      reset_link: "https://stepupapp.co/auth?type=recovery#token_hash=one-time-test-hash",
      phone: "050-1234567",
      full_name: "מטפל לבדיקה",
    });
    expect(body.reset_link).not.toContain("auth.example.test");
    expect(mocks.generateLink).toHaveBeenCalledWith({
      type: "recovery",
      email: "therapist@example.com",
      options: { redirectTo: "https://stepupapp.co/auth?type=recovery" },
    });
    expect(mocks.auditRows).toEqual([{
      admin_id: "admin-1",
      action: "reset_password_whatsapp",
      target_type: "profile",
      target_id: "therapist-1",
      details: { channel: "whatsapp" },
    }]);
  });

  it("rejects invalid stored phone numbers without generating a link", async () => {
    mocks.targetProfile = { full_name: "מטפל לבדיקה", phone: "123" };
    const route = await startRoute();
    server = route.server;

    const response = await fetch(route.url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-session", "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: "therapist-1" }),
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "מספר הטלפון אינו תקין" });
    expect(mocks.generateLink).not.toHaveBeenCalled();
    expect(mocks.auditRows).toHaveLength(0);
  });
});
