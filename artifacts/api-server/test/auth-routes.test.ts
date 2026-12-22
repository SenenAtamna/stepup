import express from "express";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  generateLink: vi.fn(),
  getUserById: vi.fn(),
  updateUserById: vi.fn(),
  signInWithPassword: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  sendPostVerificationWelcomeEmail: vi.fn(),
  profileEmail: "therapist@example.test" as string | null,
  profileFullName: "מטפל לבדיקה" as string | null,
  logInfo: vi.fn(),
  verificationUser: {
    id: "signup-user-id",
    email: "signup@example.test",
    email_confirmed_at: null as string | null,
    app_metadata: {} as Record<string, unknown>,
  },
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

vi.mock("../src/lib/invite-user", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/invite-user")>(
    "../src/lib/invite-user",
  );
  return {
    ...actual,
    sendPasswordResetEmail: mocks.sendPasswordResetEmail,
  };
});

vi.mock("../src/lib/post-verification-welcome-email", () => ({
  sendPostVerificationWelcomeEmail: mocks.sendPostVerificationWelcomeEmail,
}));

import authRouter from "../src/routes/auth";
import { issueSignupVerificationToken } from "../src/lib/signup-verification-token";

function fakeSupabase() {
  const admin = {
    auth: {
      admin: {
        generateLink: mocks.generateLink,
        getUserById: mocks.getUserById,
        updateUserById: mocks.updateUserById,
      },
    },
    from(table: string) {
      if (table !== "profiles") throw new Error("unexpected table");
      return {
        select() {
          let column = "";
          let value = "";
          const query = {
            eq(nextColumn: string, nextValue: string) {
              column = nextColumn;
              value = nextValue;
              return query;
            },
            async maybeSingle() {
              return {
                data: column === "email" && value === mocks.profileEmail
                  ? { full_name: mocks.profileFullName }
                  : null,
                error: null,
              };
            },
            async limit() {
              if (column === "id_number" && value === "123456789") {
                return {
                  data: mocks.profileEmail
                    ? [{ email: mocks.profileEmail, full_name: mocks.profileFullName }]
                    : [],
                  error: null,
                };
              }
              return { data: [], error: null };
            },
          };
          return query;
        },
      };
    },
  };
  const anon = {
    auth: { signInWithPassword: mocks.signInWithPassword },
  };
  mocks.createClient.mockImplementation((_url: string, key: string) =>
    key === "service-role-key" ? admin : anon,
  );
  mocks.getUserById.mockImplementation(async (userId: string) => ({
    data: { user: userId === mocks.verificationUser.id ? mocks.verificationUser : null },
    error: null,
  }));
}

async function startRoute() {
  fakeSupabase();
  process.env.VITE_SUPABASE_URL = "https://supabase.example.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
  process.env.APP_PUBLIC_URL = "https://stepupapp.co";
  process.env.MAIL_FROM = "StepUp <noreply@example.test>";

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, {
      log: { warn: vi.fn(), info: mocks.logInfo },
    });
    next();
  });
  app.use(authRouter);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("test server did not expose a port");
  return { server, baseUrl: `http://127.0.0.1:${address.port}/auth` };
}

async function stopServer(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

describe("public auth routes", () => {
  let server: Server | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.profileEmail = "therapist@example.test";
    mocks.profileFullName = "מטפל לבדיקה";
    mocks.verificationUser = {
      id: "signup-user-id",
      email: "signup@example.test",
      email_confirmed_at: null,
      app_metadata: {},
    };
    mocks.generateLink.mockResolvedValue({
      data: { properties: { hashed_token: "one-time-reset-hash" } },
      error: null,
    });
    mocks.signInWithPassword.mockResolvedValue({
      data: {
        session: { access_token: "access-test", refresh_token: "refresh-test" },
      },
      error: null,
    });
    mocks.sendPasswordResetEmail.mockResolvedValue(true);
    mocks.sendPostVerificationWelcomeEmail.mockResolvedValue(undefined);
    mocks.updateUserById.mockResolvedValue({ data: { user: mocks.verificationUser }, error: null });
  });

  afterEach(async () => {
    if (server) await stopServer(server);
    server = undefined;
  });

  it("acknowledges reset immediately and sends a token-hash recovery link through Resend", async () => {
    const route = await startRoute();
    server = route.server;
    const startedAt = Date.now();
    const response = await fetch(`${route.baseUrl}/password-reset`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: "THERAPIST@EXAMPLE.TEST" }),
    });

    expect(response.status).toBe(202);
    expect(Date.now() - startedAt).toBeLessThan(200);
    await expect(response.json()).resolves.toMatchObject({
      message: expect.stringContaining("אם הפרטים מתאימים לחשבון"),
    });
    await vi.waitFor(() => expect(mocks.sendPasswordResetEmail).toHaveBeenCalledTimes(1));
    expect(mocks.generateLink).toHaveBeenCalledWith({
      type: "recovery",
      email: "therapist@example.test",
      options: { redirectTo: "https://stepupapp.co/auth?type=recovery" },
    });
    expect(mocks.sendPasswordResetEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "therapist@example.test",
        resetLink: "https://stepupapp.co/auth?type=recovery&token_hash=one-time-reset-hash",
      }),
    );
  });

  it("returns an ID-matched session only after Supabase verifies the password", async () => {
    const route = await startRoute();
    server = route.server;
    const response = await fetch(`${route.baseUrl}/id-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idNumber: "123456789", password: "test-password" }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      access_token: "access-test",
      refresh_token: "refresh-test",
    });
    expect(mocks.signInWithPassword).toHaveBeenCalledWith({
      email: "therapist@example.test",
      password: "test-password",
    });
  });

  it("confirms email with a valid signature and matching nonce without changing the password", async () => {
    const issued = issueSignupVerificationToken(mocks.verificationUser.id);
    mocks.verificationUser.app_metadata = {
      signup_verify_nonce: issued.nonce,
      signup_verify_exp: issued.expiresAt,
      kept: "metadata",
    };
    const route = await startRoute();
    server = route.server;
    const response = await fetch(`${route.baseUrl}/verify-signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: issued.token }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      status: "verified",
      email: "signup@example.test",
    });
    expect(mocks.getUserById).toHaveBeenCalledWith("signup-user-id");
    expect(mocks.updateUserById).toHaveBeenCalledWith("signup-user-id", {
      email_confirm: true,
      app_metadata: {
        signup_verify_nonce: null,
        signup_verify_exp: null,
        kept: "metadata",
      },
    });
    expect(mocks.updateUserById.mock.calls[0]?.[1]).not.toHaveProperty("password");
    expect(mocks.sendPostVerificationWelcomeEmail).toHaveBeenCalledTimes(1);
    expect(mocks.sendPostVerificationWelcomeEmail).toHaveBeenCalledWith(
      "signup@example.test",
      "signup-user-id",
    );
  });

  it("returns a safe already-verified response on a repeat email click", async () => {
    const issued = issueSignupVerificationToken(mocks.verificationUser.id);
    mocks.verificationUser.email_confirmed_at = "2026-12-12T12:00:00.000Z";
    const route = await startRoute();
    server = route.server;
    const response = await fetch(`${route.baseUrl}/verify-signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: issued.token }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      status: "already_verified",
      email: "signup@example.test",
    });
    expect(mocks.updateUserById).not.toHaveBeenCalled();
    expect(mocks.sendPostVerificationWelcomeEmail).not.toHaveBeenCalled();
  });

  it("keeps verification successful when the welcome provider rejects", async () => {
    const issued = issueSignupVerificationToken(mocks.verificationUser.id);
    mocks.verificationUser.app_metadata = {
      signup_verify_nonce: issued.nonce,
      signup_verify_exp: issued.expiresAt,
    };
    mocks.sendPostVerificationWelcomeEmail.mockRejectedValueOnce(
      new Error("provider unavailable"),
    );
    const route = await startRoute();
    server = route.server;
    const response = await fetch(`${route.baseUrl}/verify-signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: issued.token }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      status: "verified",
      email: "signup@example.test",
    });
    expect(mocks.updateUserById).toHaveBeenCalledTimes(1);
    expect(mocks.sendPostVerificationWelcomeEmail).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["forged", "not.a.valid-signature"],
    ["expired", issueSignupVerificationToken("signup-user-id", Date.now() - 24 * 60 * 60 * 1000).token],
  ])("rejects a %s token before changing the account", async (_caseName, token) => {
    const route = await startRoute();
    server = route.server;
    const response = await fetch(`${route.baseUrl}/verify-signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ code: "token_expired_or_used" });
    expect(mocks.updateUserById).not.toHaveBeenCalled();
  });

  it("rejects a reused token when its nonce no longer matches an unverified user", async () => {
    const issued = issueSignupVerificationToken(mocks.verificationUser.id);
    mocks.verificationUser.app_metadata = {
      signup_verify_nonce: null,
      signup_verify_exp: null,
    };
    const route = await startRoute();
    server = route.server;
    const response = await fetch(`${route.baseUrl}/verify-signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: issued.token }),
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ code: "token_expired_or_used" });
    expect(mocks.updateUserById).not.toHaveBeenCalled();
  });

  it("returns no session and no account email for an unverified identity login", async () => {
    mocks.signInWithPassword.mockResolvedValue({
      data: { session: null },
      error: { code: "email_not_confirmed", message: "Email not confirmed" },
    });
    const route = await startRoute();
    server = route.server;
    const response = await fetch(`${route.baseUrl}/id-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idNumber: "123456789", password: "test-password" }),
    });

    expect(response.status).toBe(403);
    const result = await response.json();
    expect(result).toMatchObject({ code: "email_not_confirmed" });
    expect(JSON.stringify(result)).not.toContain("therapist@example.test");
  });

  it("records an allowlisted auth client error without identifying data", async () => {
    const route = await startRoute();
    server = route.server;
    const response = await fetch(`${route.baseUrl}/client-event`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        flow: "email_login",
        outcome: "error",
        error_code: "invalid_credentials",
        http_status: 400,
      }),
    });

    expect(response.status).toBe(204);
    expect(mocks.logInfo).toHaveBeenCalledTimes(1);
    expect(mocks.logInfo).toHaveBeenCalledWith(
      {
        event: "auth_client_error",
        flow: "email_login",
        outcome: "error",
        errorCode: "invalid_credentials",
        httpStatus: 400,
      },
      "Auth client error reported",
    );
  });

  it.each([
    ["an email field", { email: "therapist@example.test" }],
    ["a token hash", { token_hash: "one-time-reset-hash" }],
    ["a user id", { user_id: "00000000-0000-4000-8000-000000000000" }],
    ["a password", { password: "test-password" }],
    ["a free-text message", { message: "Invalid login for therapist@example.test" }],
  ])("rejects auth client events that include %s", async (_label, extra) => {
    const route = await startRoute();
    server = route.server;
    const response = await fetch(`${route.baseUrl}/client-event`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        flow: "signup_verify",
        outcome: "error",
        error_code: "otp_expired",
        ...extra,
      }),
    });

    expect(response.status).toBe(400);
    expect(mocks.logInfo).not.toHaveBeenCalled();
  });

  it.each([
    ["an unknown flow", { flow: "admin_login", outcome: "error", error_code: "unknown" }],
    ["a success outcome", { flow: "email_login", outcome: "success", error_code: "unknown" }],
    ["a non-allowlisted error code", { flow: "email_login", outcome: "error", error_code: "therapist@example.test" }],
    ["an out-of-range status", { flow: "recovery_verify", outcome: "error", error_code: "otp_expired", http_status: 9999 }],
  ])("rejects auth client events with %s", async (_label, body) => {
    const route = await startRoute();
    server = route.server;
    const response = await fetch(`${route.baseUrl}/client-event`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(response.status).toBe(400);
    expect(mocks.logInfo).not.toHaveBeenCalled();
  });
});
