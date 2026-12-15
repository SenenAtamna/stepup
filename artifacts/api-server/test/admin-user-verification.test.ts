import express from "express";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";

type FakeAuthUser = {
  id: string;
  email: string | null;
  email_confirmed_at: string | null;
  app_metadata: Record<string, unknown>;
};

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  caller: { id: "11111111-1111-4111-8111-111111111111" as string | null, isAdmin: true },
  targetUser: {} as FakeAuthUser,
  targetProfile: {
    full_name: "מטפל לבדיקה",
    phone: "050-1234567",
    service_updates_consent: false,
  },
  auditRows: [] as Array<Record<string, unknown>>,
  updates: [] as Array<{ userId: string; attributes: Record<string, unknown> }>,
  emailSend: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

import adminUsersRouter from "../src/routes/admin-users";
import { verifySignupVerificationToken } from "../src/lib/signup-verification-token";

function fakeSupabase() {
  const adminClient = {
    auth: {
      admin: {
        getUserById: vi.fn(async () => ({
          data: { user: { ...mocks.targetUser, app_metadata: { ...mocks.targetUser.app_metadata } } },
          error: null,
        })),
        updateUserById: vi.fn(async (userId: string, attributes: Record<string, unknown>) => {
          mocks.updates.push({ userId, attributes });
          mocks.targetUser = {
            ...mocks.targetUser,
            ...(attributes.email_confirm === true
              ? { email_confirmed_at: new Date().toISOString() }
              : {}),
            ...(attributes.app_metadata &&
            typeof attributes.app_metadata === "object" &&
            !Array.isArray(attributes.app_metadata)
              ? { app_metadata: attributes.app_metadata as Record<string, unknown> }
              : {}),
          };
          return { data: { user: mocks.targetUser }, error: null };
        }),
        listUsers: vi.fn(async () => ({
          data: { users: [{ ...mocks.targetUser }] },
          error: null,
        })),
        generateLink: mocks.emailSend,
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
                    : profileId === USER_ID
                      ? mocks.targetProfile
                      : null,
                error: null,
              }),
              then: (
                resolve: (value: { data: unknown[]; error: null }) => unknown,
                reject?: (reason: unknown) => unknown,
              ) =>
                Promise.resolve({
                  data:
                    selection === "id, service_updates_consent"
                      ? [
                          {
                            id: USER_ID,
                            service_updates_consent:
                              mocks.targetProfile.service_updates_consent,
                          },
                        ]
                      : [],
                  error: null,
                }).then(resolve, reject),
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
      if (table === "join_requests") {
        return {
          select() {
            type Query = {
              eq: (column: string, value: string) => Query;
              order: (column: string, options: { ascending: boolean }) => Query;
              limit: (limit: number) => Query;
              maybeSingle: () => Promise<{ data: { id: string }; error: null }>;
            };
            const chain: Query = {
              eq: () => chain,
              order: () => chain,
              limit: () => chain,
              maybeSingle: async () => ({
                data: { id: "approved-request" },
                error: null,
              }),
            };
            return chain;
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
  app.use(adminUsersRouter);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("test server did not expose a port");
  }
  return { server, origin: `http://127.0.0.1:${address.port}` };
}

async function stopServer(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

describe("administrator signup email verification", () => {
  let server: Server | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.caller.id = ADMIN_ID;
    mocks.caller.isAdmin = true;
    mocks.targetUser = {
      id: USER_ID,
      email: "therapist@example.test",
      email_confirmed_at: null,
      app_metadata: {},
    };
    mocks.targetProfile = {
      full_name: "מטפל לבדיקה",
      phone: "050-1234567",
      service_updates_consent: false,
    };
    mocks.auditRows.length = 0;
    mocks.updates.length = 0;
    mocks.emailSend.mockReset();
  });

  afterEach(async () => {
    if (server) await stopServer(server);
    server = undefined;
  });

  it("preserves an unexpired nonce, works without WhatsApp consent, and does not send email", async () => {
    const existingNonce = "existing-signup-nonce";
    const existingExpiry = Date.now() + 3 * 60 * 60 * 1_000;
    mocks.targetUser.app_metadata = {
      signup_verify_nonce: existingNonce,
      signup_verify_exp: existingExpiry,
      unrelated: "preserved",
    };
    const route = await startRoute();
    server = route.server;

    const response = await fetch(
      `${route.origin}/admin/users/${USER_ID}/verification-link`,
      { method: "POST", headers: { Authorization: "Bearer admin-session" } },
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      expiresAt: new Date(existingExpiry).toISOString(),
      phone: "972501234567",
      hasWhatsappConsent: false,
    });
    const url = new URL(body.verificationUrl);
    expect(url.origin).toBe("https://stepupapp.co");
    expect(url.pathname).toBe("/auth");
    expect(url.searchParams.get("type")).toBe("signup");
    const token = url.searchParams.get("verify_token");
    expect(token).toBeTruthy();
    expect(verifySignupVerificationToken(token!)).toEqual({
      uid: USER_ID,
      n: existingNonce,
      exp: existingExpiry,
    });
    expect(mocks.updates).toHaveLength(0);
    expect(mocks.emailSend).not.toHaveBeenCalled();
    expect(mocks.auditRows).toEqual([
      {
        admin_id: ADMIN_ID,
        action: "signup_verification_link_generated",
        target_type: "profile",
        target_id: USER_ID,
        details: {
          expires_at: new Date(existingExpiry).toISOString(),
          reused_existing_nonce: true,
        },
      },
    ]);
    expect(JSON.stringify(mocks.auditRows)).not.toContain(token);
  });

  it("creates and stores a fresh 24-hour nonce without using an email provider", async () => {
    const route = await startRoute();
    server = route.server;

    const response = await fetch(
      `${route.origin}/admin/users/${USER_ID}/verification-link`,
      { method: "POST", headers: { Authorization: "Bearer admin-session" } },
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    const token = new URL(body.verificationUrl).searchParams.get("verify_token");
    const payload = verifySignupVerificationToken(token!);
    expect(payload?.uid).toBe(USER_ID);
    expect(payload?.n).toBe(mocks.targetUser.app_metadata.signup_verify_nonce);
    expect(payload?.exp).toBe(mocks.targetUser.app_metadata.signup_verify_exp);
    expect(payload!.exp - Date.now()).toBeGreaterThan(23 * 60 * 60 * 1_000);
    expect(mocks.updates).toHaveLength(1);
    expect(mocks.emailSend).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated and non-admin callers", async () => {
    mocks.caller.id = null;
    const unauthenticated = await startRoute();
    server = unauthenticated.server;
    const denied = await fetch(
      `${unauthenticated.origin}/admin/users/${USER_ID}/verification-link`,
      { method: "POST", headers: { Authorization: "Bearer invalid-session" } },
    );
    expect(denied.status).toBe(401);
    await stopServer(server);
    server = undefined;

    mocks.caller.id = ADMIN_ID;
    mocks.caller.isAdmin = false;
    const nonAdmin = await startRoute();
    server = nonAdmin.server;
    const forbidden = await fetch(
      `${nonAdmin.origin}/admin/users/${USER_ID}/verification-link`,
      { method: "POST", headers: { Authorization: "Bearer therapist-session" } },
    );
    expect(forbidden.status).toBe(403);
    expect(mocks.updates).toHaveLength(0);
  });

  it("rejects already verified accounts instead of minting another token", async () => {
    mocks.targetUser.email_confirmed_at = new Date().toISOString();
    const route = await startRoute();
    server = route.server;

    const response = await fetch(
      `${route.origin}/admin/users/${USER_ID}/verification-link`,
      { method: "POST", headers: { Authorization: "Bearer admin-session" } },
    );

    expect(response.status).toBe(409);
    expect(mocks.updates).toHaveLength(0);
  });

  it("rate limits repeated verification-link creation for the same admin and user", async () => {
    mocks.caller.id = "33333333-3333-4333-8333-333333333333";
    const route = await startRoute();
    server = route.server;
    const url = `${route.origin}/admin/users/${USER_ID}/verification-link`;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await fetch(url, {
        method: "POST",
        headers: { Authorization: "Bearer admin-session" },
      });
      expect(response.status).toBe(200);
    }
    const limited = await fetch(url, {
      method: "POST",
      headers: { Authorization: "Bearer admin-session" },
    });

    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();
  });

  it("returns only verification status and WhatsApp consent for administrator user lists", async () => {
    const route = await startRoute();
    server = route.server;

    const response = await fetch(`${route.origin}/admin/users/verification-status`, {
      headers: { Authorization: "Bearer admin-session" },
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      statuses: [
        {
          user_id: USER_ID,
          email_verified: false,
          has_whatsapp_consent: false,
        },
      ],
    });
  });

  it("manually confirms email, clears the nonce, and audits the admin and alert", async () => {
    mocks.targetUser.app_metadata = {
      signup_verify_nonce: "old-nonce",
      signup_verify_exp: Date.now() + 60_000,
      other: "keep",
    };
    const route = await startRoute();
    server = route.server;

    const response = await fetch(
      `${route.origin}/admin/users/${USER_ID}/verify-email-manually`,
      { method: "POST", headers: { Authorization: "Bearer admin-session" } },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, email_verified: true });
    expect(mocks.updates[0]).toMatchObject({
      userId: USER_ID,
      attributes: {
        email_confirm: true,
        app_metadata: {
          signup_verify_nonce: null,
          signup_verify_exp: null,
          other: "keep",
        },
      },
    });
    expect(mocks.auditRows).toHaveLength(2);
    expect(mocks.auditRows[0]).toMatchObject({
      admin_id: ADMIN_ID,
      action: "signup_email_verified_manually",
      target_type: "profile",
      target_id: USER_ID,
      details: {},
    });
    expect(mocks.auditRows[1]).toEqual({
      admin_id: ADMIN_ID,
      action: "signup_alert_reviewed",
      target_type: "signup_alert",
      target_id: "approved-request",
      details: {
        state: "reviewed",
        reason: "email_verified_manually",
      },
    });
    expect(
      typeof (mocks.auditRows[0]?.details as Record<string, unknown>).verified_at,
    ).toBe("string");
  });
});
