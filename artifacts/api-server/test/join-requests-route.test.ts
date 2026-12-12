import express from "express";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  activatePendingTherapist: vi.fn(),
  inviteAndProvisionUser: vi.fn(),
  sendSignupNotificationEmail: vi.fn(),
  sendWelcomeEmail: vi.fn(),
  resendConfirmation: vi.fn(),
  deleteUser: vi.fn(),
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
    activatePendingTherapist: mocks.activatePendingTherapist,
    inviteAndProvisionUser: mocks.inviteAndProvisionUser,
    sendSignupNotificationEmail: mocks.sendSignupNotificationEmail,
    sendWelcomeEmail: mocks.sendWelcomeEmail,
  };
});

import joinRequestsRouter from "../src/routes/join-requests";

type JoinRequest = {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  profession: string;
  user_id: string | null;
  status: "pending" | "approved";
};

function fakeSupabase(
  request: JoinRequest,
  options: {
    isAdmin?: boolean;
    emailConfirmedAt?: string | null;
    authLookupFails?: boolean;
    userMetadata?: Record<string, unknown>;
    profileContact?: {
      phone?: string | null;
      full_name?: string | null;
      service_updates_consent?: boolean;
    };
    auditRows?: Array<{
      target_id: string;
      action: string;
      created_at?: string;
      [key: string]: unknown;
    }>;
  } = {},
) {
  const auditEntries = [...(options.auditRows ?? [])];
  const admin = {
    auth: {
      admin: {
        getUserById: vi.fn(async (userId: string) => ({
          data: {
            user: userId === request.user_id
              ? {
                  id: userId,
                  email: request.email,
                  email_confirmed_at: options.emailConfirmedAt ?? null,
                  user_metadata: {
                    full_name: request.full_name,
                    ...options.userMetadata,
                  },
                }
              : null,
          },
          error: options.authLookupFails ? { message: "auth lookup failed" } : null,
        })),
      },
    },
    from(table: string) {
      if (table === "profiles") {
        return {
          select() {
            return {
              eq() {
                return {
                  maybeSingle: async () => ({
                    data: {
                      is_admin: options.isAdmin ?? true,
                      phone: options.profileContact?.phone ?? request.phone,
                      full_name: options.profileContact?.full_name ?? request.full_name,
                      service_updates_consent:
                        options.profileContact?.service_updates_consent ?? false,
                    },
                    error: null,
                  }),
                };
              },
              in() {
                return Promise.resolve({
                  data: request.user_id
                    ? [{
                        id: request.user_id,
                        phone: options.profileContact?.phone ?? request.phone,
                        service_updates_consent:
                          options.profileContact?.service_updates_consent ?? false,
                      }]
                    : [],
                  error: null,
                });
              },
            };
          },
        };
      }
      if (table === "join_requests") {
        return {
          select(_columns?: string, options?: { head?: boolean }) {
            if (options?.head) {
              let createdAfter: string | undefined;
              const query: any = {
                eq() {
                  return query;
                },
                not() {
                  return query;
                },
                gte(_column: string, value: string) {
                  createdAfter = value;
                  return query;
                },
                then(
                  resolve: (value: { count: number; error: null }) => unknown,
                  reject?: (reason: unknown) => unknown,
                ) {
                  const days = createdAfter
                    ? (Date.now() - Date.parse(createdAfter)) / 86_400_000
                    : null;
                  const count = days === null ? 24 : days < 2 ? 2 : 8;
                  return Promise.resolve({ count, error: null }).then(resolve, reject);
                },
              };
              return query;
            }
            return {
              order() {
                return this;
              },
              limit: async () => ({
                data: [{
                  ...request,
                  created_at: new Date().toISOString(),
                }],
                error: null,
              }),
              eq(column: string) {
                if (column === "id") {
                  return {
                    eq() {
                      return this;
                    },
                    not() {
                      return this;
                    },
                    gte() {
                      return this;
                    },
                    maybeSingle: async () => ({ data: request, error: null }),
                  };
                }
                return {
                  not() {
                    return {
                      gte() {
                        return {
                          order() {
                            return {
                              limit: async () => ({
                                data: [{
                                  ...request,
                                  created_at: new Date().toISOString(),
                                }],
                                error: null,
                              }),
                            };
                          },
                        };
                      },
                    };
                  },
                };
              },
            };
          },
          update() {
            return {
              eq: async () => ({ error: null }),
            };
          },
        };
      }
      if (table === "audit_log") {
        return {
          select() {
            return {
              eq() {
                return {
                  in() {
                    return {
                      in() {
                        return {
                          gte() {
                            return {
                              order: async () => ({ data: auditEntries, error: null }),
                            };
                          },
                        };
                      },
                    };
                  },
                };
              },
            };
          },
          insert: async (entry: (typeof auditEntries)[number]) => {
            auditEntries.unshift({
              ...entry,
              created_at: new Date().toISOString(),
            });
            return { error: null };
          },
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  };
  const caller = {
    auth: {
      getUser: async () => ({
        data: { user: { id: "admin-user-id" } },
      }),
    },
  };
  const publicAuth = {
    auth: { resend: mocks.resendConfirmation },
  };
  mocks.resendConfirmation.mockResolvedValue({ error: null });

  mocks.createClient.mockImplementation((_url: string, key: string, options?: any) => {
    if (key === "service-role-key") return admin;
    return options?.global?.headers?.Authorization ? caller : publicAuth;
  });
  return auditEntries;
}

async function startRoute(
  request: JoinRequest,
  options: {
    isAdmin?: boolean;
    emailConfirmedAt?: string | null;
    authLookupFails?: boolean;
    profileContact?: {
      phone?: string | null;
      full_name?: string | null;
      service_updates_consent?: boolean;
    };
  } = {},
) {
  const auditEntries = fakeSupabase(request, options);
  process.env.VITE_SUPABASE_URL = "https://supabase.example.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
  process.env.APP_PUBLIC_URL = "https://stepupapp.co";

  const app = express();
  app.use(express.json());
  app.use(joinRequestsRouter);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("test server did not expose a port");
  }
  return {
    server,
    url: `http://127.0.0.1:${address.port}/admin/join-requests`,
    auditEntries,
  };
}

async function stopServer(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

async function startPublicSignupRoute() {
  let insertedSignup: Record<string, unknown> | undefined;
  let insertedContactUpdate: Record<string, unknown> | undefined;
  let insertedEmailMarketingPreference: Record<string, unknown> | undefined;
  const admin = {
    auth: {
      admin: {
        deleteUser: mocks.deleteUser,
      },
    },
    from(table: string) {
      if (table === "profiles") {
        return {
          update(values: Record<string, unknown>) {
            insertedContactUpdate = values;
            const query = {
              eq: () => query,
              select: () => query,
              maybeSingle: async () => ({
                data: { id: "created-user-id" },
                error: null,
              }),
            };
            return query;
          },
        };
      }
      if (table === "email_marketing_preferences") {
        return {
          upsert(values: Record<string, unknown>) {
            insertedEmailMarketingPreference = values;
            return Promise.resolve({ error: null });
          },
        };
      }
      if (table !== "join_requests") throw new Error(`unexpected table ${table}`);
      return {
        select() {
          return {
            eq() {
              return {
                eq() {
                  return {
                    limit: async () => ({ data: [], error: null }),
                  };
                },
              };
            },
          };
        },
        insert(values: Record<string, unknown>) {
          insertedSignup = values;
          return {
            select() {
              return {
                single: async () => ({ data: { id: "signup-request-id" }, error: null }),
              };
            },
          };
        },
      };
    },
  };
  const publicAuth = { auth: { resend: mocks.resendConfirmation } };
  mocks.createClient.mockImplementation((_url: string, key: string) =>
    key === "service-role-key" ? admin : publicAuth,
  );
  mocks.inviteAndProvisionUser.mockResolvedValue({
    userId: "created-user-id",
    emailed: false,
  });
  mocks.sendSignupNotificationEmail.mockResolvedValue(true);
  mocks.resendConfirmation.mockResolvedValue({ error: null });
  mocks.deleteUser.mockResolvedValue({ error: null });
  process.env.APP_PUBLIC_URL = "https://stepup.example.test";
  process.env.VITE_SUPABASE_URL = "https://supabase.example.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";

  const app = express();
  app.use(express.json());
  app.use(joinRequestsRouter);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("test server did not expose a port");
  }
  return {
    server,
    url: `http://127.0.0.1:${address.port}/join-request`,
    resendUrl: `http://127.0.0.1:${address.port}/resend-confirmation`,
    insertedSignup: () => insertedSignup,
    insertedContactUpdate: () => insertedContactUpdate,
    insertedEmailMarketingPreference: () => insertedEmailMarketingPreference,
  };
}

const legacyEntitlementFields = {
  subscription_status: "active",
  subscription_expires_at: "2099-01-01T00:00:00.000Z",
  payment_method: "bit",
  payment_status: "paid",
  payment_notes: "legacy paid value",
};

describe("POST /join-request public signup", () => {
  let server: Server | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(async () => {
    if (server) await stopServer(server);
    server = undefined;
  });

  it("creates an account with no phone and no service-update consent when both are omitted", async () => {
    const started = await startPublicSignupRoute();
    server = started.server;
    const response = await fetch(started.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "10.0.0.30",
      },
      body: JSON.stringify({
        full_name: "נועה כהן",
        email: "noa@example.com",
        profession: "פיזיותרפיה",
        password: "safe-password-123",
      }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      status: "approved",
      emailConfirmationRequired: true,
      emailConfirmationPending: true,
      user_id: "created-user-id",
    });
    expect(mocks.inviteAndProvisionUser).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        full_name: "נועה כהן",
        email: "noa@example.com",
        phone: "",
        profession: "פיזיותרפיה",
      }),
      { callerIsAdmin: false, sendWelcomeMessage: false },
    );
    expect(mocks.resendConfirmation).toHaveBeenCalledWith({
      type: "signup",
      email: "noa@example.com",
      options: { emailRedirectTo: "https://stepup.example.test/auth?type=signup" },
    });
    expect(started.insertedSignup()).toMatchObject({
      full_name: "נועה כהן",
      email: "noa@example.com",
      phone: null,
      profession: "פיזיותרפיה",
      user_id: "created-user-id",
    });
    expect(started.insertedContactUpdate()).toMatchObject({
      phone: null,
      service_updates_consent: false,
    });
    expect(started.insertedContactUpdate()).not.toHaveProperty("service_updates_consent_at");
    expect(mocks.sendSignupNotificationEmail).not.toHaveBeenCalled();

    const immediateResend = await fetch(started.resendUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "10.0.0.32",
      },
      body: JSON.stringify({ email: "noa@example.com" }),
    });
    expect(immediateResend.status).toBe(429);
    expect(mocks.resendConfirmation).toHaveBeenCalledTimes(1);
  });

  it("passes sanitized first-touch attribution to the linked Auth account", async () => {
    const started = await startPublicSignupRoute();
    server = started.server;
    const response = await fetch(started.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "10.0.0.38",
      },
      body: JSON.stringify({
        full_name: "נועה כהן",
        email: "noa-attribution@example.com",
        profession: "פיזיותרפיה",
        password: "safe-password-123",
        signup_attribution: {
          utm_source: "Meta",
          utm_campaign: "StepUp-Signups",
          utm_content: "Hebrew",
          utm_term: "private-clinical-search",
          landing_path: "/child/private-id",
          captured_at: "2026-12-12T09:00:00.000Z",
          email: "private@example.com",
        },
      }),
    });

    expect(response.status).toBe(200);
    expect(mocks.inviteAndProvisionUser).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ email: "noa-attribution@example.com" }),
      {
        callerIsAdmin: false,
        sendWelcomeMessage: false,
        signupAttribution: {
          utm_source: "Meta",
          utm_campaign: "StepUp-Signups",
          utm_content: "Hebrew",
          landing_path: "/",
          captured_at: "2026-12-12T09:00:00.000Z",
        },
      },
    );
  });

  it("finishes account creation while confirmation email delivery is still pending", async () => {
    const started = await startPublicSignupRoute();
    server = started.server;
    let resolveResend!: (result: { error: { code: string } | null }) => void;
    mocks.resendConfirmation.mockImplementationOnce(
      () => new Promise((resolve) => { resolveResend = resolve; }),
    );

    const response = await fetch(started.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "10.0.0.39",
      },
      body: JSON.stringify({
        full_name: "נועה כהן",
        email: "noa-slow-mail@example.com",
        profession: "פיזיותרפיה",
        password: "safe-password-123",
        signup_attribution: {
          utm_source: "Meta",
          utm_campaign: "StepUp",
          landing_path: "/join",
          captured_at: "2026-12-12T09:00:00.000Z",
        },
      }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      emailConfirmationPending: true,
      user_id: "created-user-id",
    });
    expect(started.insertedSignup()).toMatchObject({
      email: "noa-slow-mail@example.com",
      user_id: "created-user-id",
    });
    expect(mocks.inviteAndProvisionUser).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ email: "noa-slow-mail@example.com" }),
      expect.objectContaining({
        callerIsAdmin: false,
        sendWelcomeMessage: false,
        signupAttribution: expect.objectContaining({ utm_source: "Meta" }),
      }),
    );
    expect(mocks.deleteUser).not.toHaveBeenCalled();
    expect(resolveResend).toBeDefined();

    resolveResend({ error: { code: "over_email_send_rate_limit" } });
    await Promise.resolve();
    await Promise.resolve();
  });

  it("stores a supplied phone separately from the explicit service-update consent", async () => {
    const started = await startPublicSignupRoute();
    server = started.server;
    const response = await fetch(started.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "10.0.0.33",
      },
      body: JSON.stringify({
        full_name: "נועה כהן",
        email: "noa-contact@example.com",
        phone: "050-1234567",
        service_updates_consent: true,
        profession: "פיזיותרפיה",
        password: "safe-password-123",
      }),
    });

    expect(response.status).toBe(200);
    expect(mocks.inviteAndProvisionUser).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ phone: "0501234567" }),
      { callerIsAdmin: false, sendWelcomeMessage: false },
    );
    expect(started.insertedSignup()).toMatchObject({ phone: "0501234567" });
    expect(started.insertedContactUpdate()).toMatchObject({
      phone: "0501234567",
      service_updates_consent: true,
    });
    expect(started.insertedContactUpdate()).not.toHaveProperty("service_updates_consent_at");
  });

  it("stores signup email consent separately with a server timestamp and source", async () => {
    const started = await startPublicSignupRoute();
    server = started.server;
    const response = await fetch(started.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "10.0.0.34",
      },
      body: JSON.stringify({
        full_name: "נועה כהן",
        email: "noa-marketing@example.com",
        profession: "פיזיותרפיה",
        email_marketing_consent: true,
        password: "safe-password-123",
      }),
    });

    expect(response.status).toBe(200);
    expect(started.insertedEmailMarketingPreference()).toMatchObject({
      user_id: "created-user-id",
      is_subscribed: true,
      consent_source: "signup",
      unsubscribed_at: null,
    });
    expect(Date.parse(String(started.insertedEmailMarketingPreference()?.consented_at))).not.toBeNaN();
    expect(started.insertedEmailMarketingPreference()?.updated_at).toBe(
      started.insertedEmailMarketingPreference()?.consented_at,
    );
  });

  it("does not create an email preference row when signup opt-in is not selected", async () => {
    const started = await startPublicSignupRoute();
    server = started.server;
    const response = await fetch(started.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "10.0.0.35",
      },
      body: JSON.stringify({
        full_name: "נועה כהן",
        email: "noa-no-marketing@example.com",
        profession: "פיזיותרפיה",
        email_marketing_consent: false,
        password: "safe-password-123",
      }),
    });

    expect(response.status).toBe(200);
    expect(started.insertedEmailMarketingPreference()).toBeUndefined();
  });

  it("keeps the created account when the confirmation provider reports an error", async () => {
    const started = await startPublicSignupRoute();
    server = started.server;
    mocks.resendConfirmation.mockResolvedValue({
      error: { message: "email provider unavailable" },
    });
    const response = await fetch(started.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "10.0.0.31",
      },
      body: JSON.stringify({
        full_name: "נועה כהן",
        email: "noa@example.com",
        profession: "פיזיותרפיה",
        password: "safe-password-123",
      }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      emailConfirmationPending: true,
      user_id: "created-user-id",
    });
    expect(mocks.deleteUser).not.toHaveBeenCalled();
    expect(started.insertedSignup()).toMatchObject({
      email: "noa@example.com",
      user_id: "created-user-id",
    });
    expect(mocks.sendSignupNotificationEmail).not.toHaveBeenCalled();
  });

  it("keeps the created account when the confirmation provider throws", async () => {
    const started = await startPublicSignupRoute();
    server = started.server;
    mocks.resendConfirmation.mockRejectedValue(new Error("provider unavailable"));
    const response = await fetch(started.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "10.0.0.34",
      },
      body: JSON.stringify({
        full_name: "נועה כהן",
        email: "noa-throw@example.com",
        profession: "פיזיותרפיה",
        password: "safe-password-123",
      }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      emailConfirmationPending: true,
      user_id: "created-user-id",
    });
    expect(mocks.deleteUser).not.toHaveBeenCalled();
    expect(started.insertedSignup()).toMatchObject({
      email: "noa-throw@example.com",
      user_id: "created-user-id",
    });
  });
});

describe("POST /resend-confirmation public signup", () => {
  let server: Server | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(async () => {
    if (server) await stopServer(server);
    server = undefined;
  });

  it("resends through the signup confirmation flow with a generic response", async () => {
    const started = await startPublicSignupRoute();
    server = started.server;
    const response = await fetch(started.resendUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "10.0.0.41",
      },
      body: JSON.stringify({ email: "  Person@Example.com " }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      cooldownSeconds: 60,
      message: expect.stringContaining("אם ניתן לשלוח אימות"),
    });
    expect(mocks.resendConfirmation).toHaveBeenCalledWith({
      type: "signup",
      email: "person@example.com",
      options: { emailRedirectTo: "https://stepup.example.test/auth?type=signup" },
    });
  });

  it("applies a per-email cooldown even when the next request comes from another IP", async () => {
    const started = await startPublicSignupRoute();
    server = started.server;
    const submit = (ip: string) =>
      fetch(started.resendUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": ip,
        },
        body: JSON.stringify({ email: "repeat@example.com" }),
      });

    expect((await submit("10.0.0.42")).status).toBe(200);
    const limited = await submit("10.0.0.43");
    expect(limited.status).toBe(429);
    await expect(limited.json()).resolves.toMatchObject({
      retryAfterSeconds: expect.any(Number),
      error: expect.stringContaining("כבר התקבלה בקשת אימות לאחרונה"),
    });
    expect(mocks.resendConfirmation).toHaveBeenCalledTimes(1);
  });

  it("returns a generic error when the confirmation provider fails", async () => {
    const started = await startPublicSignupRoute();
    server = started.server;
    mocks.resendConfirmation.mockResolvedValue({
      error: { message: "provider error for hidden@example.com" },
    });
    const response = await fetch(started.resendUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "10.0.0.44",
      },
      body: JSON.stringify({ email: "hidden@example.com" }),
    });

    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body).toEqual({
      error: "לא ניתן להשלים את הבקשה כרגע. נסו שוב לאחר שההמתנה תסתיים.",
    });
    expect(JSON.stringify(body)).not.toContain("hidden@example.com");
    expect(JSON.stringify(body)).not.toContain("provider error");
  });
});

describe("POST /admin/join-requests approval", () => {
  let server: Server | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.sendWelcomeEmail.mockResolvedValue(true);
  });

  afterEach(async () => {
    if (server) await stopServer(server);
    server = undefined;
  });

  it("activates a self-registered account as permanently free and sends its welcome email", async () => {
    const request: JoinRequest = {
      id: "self-registered-request",
      email: "self-registered@example.com",
      full_name: "מטפל שנרשם",
      phone: "0501234567",
      profession: "פיזיותרפיה",
      user_id: "pending-user-id",
      status: "pending",
    };
    mocks.activatePendingTherapist.mockResolvedValue({
      userId: request.user_id,
      emailed: false,
    });
    const started = await startRoute(request);
    server = started.server;
    const url = started.url;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: "Bearer admin-token",
        "Content-Type": "application/json",
        "x-forwarded-for": "10.0.0.1",
      },
      body: JSON.stringify({
        action: "approve",
        id: request.id,
        license_number: "STALE-LICENSE",
        institution: "מרכז ישן",
        organization_id: "stale-org",
        ...legacyEntitlementFields,
      }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      success: true,
      user_id: request.user_id,
      invited: false,
      emailed: true,
    });
    expect(mocks.activatePendingTherapist).toHaveBeenCalledWith(
      expect.anything(),
      request.user_id,
      expect.objectContaining({
        subscription_status: "free",
        subscription_expires_at: null,
        payment_method: null,
        payment_status: "unpaid",
        payment_notes: null,
      }),
    );
    expect(mocks.activatePendingTherapist.mock.calls[0][2]).not.toEqual(
      expect.objectContaining(legacyEntitlementFields),
    );
    expect(mocks.sendWelcomeEmail).toHaveBeenCalledWith(request.email, request.id);
    expect(mocks.inviteAndProvisionUser).not.toHaveBeenCalled();
  });

  it("invites a newly approved account with permanent free fields and uses the invite result email state", async () => {
    const request: JoinRequest = {
      id: "new-invite-request",
      email: "new-invite@example.com",
      full_name: "מטפל מוזמן",
      phone: "0507654321",
      profession: "ריפוי בעיסוק",
      user_id: null,
      status: "pending",
    };
    mocks.inviteAndProvisionUser.mockResolvedValue({
      userId: "invited-user-id",
      emailed: true,
    });
    const started = await startRoute(request);
    server = started.server;
    const url = started.url;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: "Bearer admin-token",
        "Content-Type": "application/json",
        "x-forwarded-for": "10.0.0.2",
      },
      body: JSON.stringify({
        action: "approve",
        id: request.id,
        license_number: "STALE-LICENSE",
        institution: "מרכז ישן",
        organization_id: "stale-org",
        ...legacyEntitlementFields,
      }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      success: true,
      user_id: "invited-user-id",
      invited: true,
      emailed: true,
    });
    expect(mocks.inviteAndProvisionUser).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        email: request.email,
        full_name: request.full_name,
        phone: request.phone,
        profession: request.profession,
        subscription_status: "free",
        subscription_expires_at: null,
        payment_method: null,
        payment_status: "unpaid",
        payment_notes: null,
      }),
      { callerIsAdmin: true },
    );
    expect(mocks.inviteAndProvisionUser.mock.calls[0][1]).not.toEqual(
      expect.objectContaining(legacyEntitlementFields),
    );
    expect(mocks.sendWelcomeEmail).not.toHaveBeenCalled();
  });
});

describe("GET /admin/signup-alerts", () => {
  let server: Server | undefined;
  const request: JoinRequest = {
    id: "signup-alert-request",
    email: "hidden@example.com",
    full_name: "מטפל שנרשם",
    phone: "0501234567",
    profession: "פיזיותרפיה",
    user_id: "signup-user-id",
    status: "pending",
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(async () => {
    if (server) await stopServer(server);
    server = undefined;
  });

  it("rejects unauthenticated callers from the admin signup-alert list", async () => {
    const started = await startRoute(request);
    server = started.server;

    const response = await fetch(started.url.replace("/admin/join-requests", "/admin/signup-alerts"));

    expect(response.status).toBe(401);
  });

  it.each([
    ["verified", "2026-10-19T12:00:00.000Z", "verified"],
    ["awaiting verification", null, "awaiting_verification"],
  ])("returns the %s status only in the admin alert response", async (_label, confirmedAt, expected) => {
    const started = await startRoute(request, {
      emailConfirmedAt: confirmedAt as string | null,
    });
    server = started.server;
    const response = await fetch(started.url.replace("/admin/join-requests", "/admin/signup-alerts"), {
      headers: { Authorization: "Bearer admin-token" },
    });

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.requests).toHaveLength(1);
    expect(body.requests[0]).toMatchObject({
      id: request.id,
      user_id: request.user_id,
      verification_status: expected,
    });
    expect(body.summary).toEqual({
      total: 24,
      last30Days: 8,
      last24Hours: 2,
    });
    expect(JSON.stringify(body)).not.toContain(request.email);
  });

  it("does not return verification status to a non-admin", async () => {
    const started = await startRoute(request, { isAdmin: false });
    server = started.server;
    const response = await fetch(started.url.replace("/admin/join-requests", "/admin/signup-alerts"), {
      headers: { Authorization: "Bearer therapist-token" },
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: expect.any(String) });
  });

  it("shows an explicit unavailable state if the auth service cannot provide verification status", async () => {
    const started = await startRoute(request, { authLookupFails: true });
    server = started.server;
    const response = await fetch(started.url.replace("/admin/join-requests", "/admin/signup-alerts"), {
      headers: { Authorization: "Bearer admin-token" },
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      requests: [{ verification_status: "unavailable" }],
    });
  });

  it("returns the latest persisted review state for a signup alert", async () => {
    const started = await startRoute(request, {
      auditRows: [{
        target_id: request.id,
        action: "signup_alert_reviewed",
        created_at: new Date().toISOString(),
      }],
    });
    server = started.server;
    const response = await fetch(started.url.replace("/admin/join-requests", "/admin/signup-alerts"), {
      headers: { Authorization: "Bearer admin-token" },
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      requests: [{ id: request.id, alert_state: "reviewed" }],
    });
  });

  it("returns safe signup attribution only when the linked Auth user is readable", async () => {
    const signupAttribution = {
      utm_source: "Meta",
      utm_campaign: "StepUp-Signups",
      utm_content: "Hebrew",
      landing_path: "/join",
      captured_at: "2026-12-12T09:00:00.000Z",
    };
    const started = await startRoute(
      { ...request, status: "approved" },
      {
        userMetadata: {
          signup_attribution: {
            ...signupAttribution,
            utm_term: "clinical-search",
            email: "private@example.com",
          },
        },
      },
    );
    server = started.server;

    const response = await fetch(
      started.url.replace("/admin/join-requests", "/admin/signup-alerts"),
      { headers: { Authorization: "Bearer admin-token" } },
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.requests[0].signupAttribution).toEqual(signupAttribution);
    expect(JSON.stringify(body)).not.toContain("clinical-search");
    expect(JSON.stringify(body)).not.toContain("private@example.com");
  });

  it.each([
    ["review", "signup_alert_reviewed", "reviewed"],
    ["dismiss", "signup_alert_dismissed", "dismissed"],
  ] as const)("lets an admin %s a recent signup alert and records its state", async (action, auditAction, state) => {
    const started = await startRoute({ ...request, status: "approved" });
    server = started.server;
    const response = await fetch(started.url.replace("/admin/join-requests", "/admin/signup-alerts"), {
      method: "POST",
      headers: {
        Authorization: "Bearer admin-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ id: request.id, action }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      alert_state: state,
    });
    expect(started.auditEntries).toContainEqual(expect.objectContaining({
      admin_id: "admin-user-id",
      action: auditAction,
      target_type: "signup_alert",
      target_id: request.id,
      details: { state },
    }));
  });

  it("does not allow non-admins to change signup alert state", async () => {
    const started = await startRoute({ ...request, status: "approved" }, { isAdmin: false });
    server = started.server;
    const response = await fetch(started.url.replace("/admin/join-requests", "/admin/signup-alerts"), {
      method: "POST",
      headers: {
        Authorization: "Bearer therapist-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ id: request.id, action: "review" }),
    });

    expect(response.status).toBe(403);
    expect(started.auditEntries).toHaveLength(0);
  });
});

describe("POST /admin/signup-alerts/verification-whatsapp", () => {
  let server: Server | undefined;
  const request: JoinRequest = {
    id: "signup-whatsapp-request",
    email: "hidden@example.com",
    full_name: "מטפלת חדשה",
    phone: "0501234567",
    profession: "ריפוי בעיסוק",
    user_id: "signup-whatsapp-user",
    status: "approved",
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(async () => {
    if (server) await stopServer(server);
    server = undefined;
  });

  const postVerificationLink = async (options: Parameters<typeof startRoute>[1] = {}) => {
    const started = await startRoute(request, options);
    server = started.server;
    const response = await fetch(
      started.url.replace("/admin/join-requests", "/admin/signup-alerts/verification-whatsapp"),
      {
        method: "POST",
        headers: {
          Authorization: "Bearer admin-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ request_id: request.id }),
      },
    );
    return { response, started };
  };

  it("resends the real verification email and returns the short first-party sign-in URL", async () => {
    const { response, started } = await postVerificationLink({
      profileContact: {
        phone: "050-1234567",
        full_name: "מטפלת חדשה",
        service_updates_consent: true,
      },
    });

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      success: true,
      app_url: "https://stepupapp.co/auth",
      phone: "050-1234567",
      full_name: "מטפלת חדשה",
    });
    expect(body.app_url).not.toContain("supabase.example.test");
    expect(mocks.resendConfirmation).toHaveBeenCalledWith({
      type: "signup",
      email: request.email,
      options: { emailRedirectTo: "https://stepupapp.co/auth?type=signup" },
    });
    expect(started.auditEntries).toContainEqual(expect.objectContaining({
      admin_id: "admin-user-id",
      action: "signup_verification_reminder_email_sent",
      target_type: "signup_alert",
      target_id: request.id,
      details: { follow_up_channel: "whatsapp_draft" },
    }));
  });

  it("requires explicit service-message consent before preparing a WhatsApp link", async () => {
    const { response, started } = await postVerificationLink({
      profileContact: {
        phone: "0501234567",
        service_updates_consent: false,
      },
    });

    expect(response.status).toBe(403);
    expect(started.auditEntries).toHaveLength(0);
  });

  it("rejects non-admins and accounts that are already verified", async () => {
    const nonAdmin = await postVerificationLink({
      isAdmin: false,
      profileContact: {
        phone: "0501234567",
        service_updates_consent: true,
      },
    });
    expect(nonAdmin.response.status).toBe(403);

    await stopServer(nonAdmin.started.server);
    server = undefined;

    const verified = await postVerificationLink({
      emailConfirmedAt: "2026-11-18T12:00:00.000Z",
      profileContact: {
        phone: "0501234567",
        service_updates_consent: true,
      },
    });
    expect(verified.response.status).toBe(409);
    expect(verified.started.auditEntries).toHaveLength(0);
  });
});

describe("POST /admin/join-requests list email verification", () => {
  let server: Server | undefined;
  const request: JoinRequest = {
    id: "join-request-verification",
    email: "therapist@example.com",
    full_name: "מטפלת חדשה",
    phone: "0501234567",
    profession: "ריפוי בעיסוק",
    user_id: "linked-user-id",
    status: "pending",
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(async () => {
    if (server) await stopServer(server);
    server = undefined;
  });

  it.each([
    ["verified", "2026-10-19T12:00:00.000Z", "verified"],
    ["awaiting verification", null, "awaiting_verification"],
  ])("returns %s status for a linked account", async (_label, confirmedAt, expected) => {
    const started = await startRoute(request, {
      emailConfirmedAt: confirmedAt as string | null,
    });
    server = started.server;
    const response = await fetch(started.url, {
      method: "POST",
      headers: {
        Authorization: "Bearer admin-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "list" }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      requests: [{ id: request.id, verification_status: expected }],
    });
  });

  it("returns unavailable when verification cannot be looked up", async () => {
    const started = await startRoute(request, { authLookupFails: true });
    server = started.server;
    const response = await fetch(started.url, {
      method: "POST",
      headers: {
        Authorization: "Bearer admin-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "list" }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      requests: [{ verification_status: "unavailable" }],
    });
  });

  it("omits verification status when no account is linked", async () => {
    const started = await startRoute({ ...request, user_id: null });
    server = started.server;
    const response = await fetch(started.url, {
      method: "POST",
      headers: {
        Authorization: "Bearer admin-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "list" }),
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.requests[0]).not.toHaveProperty("verification_status");
  });

  it("requires admin authorization before returning verification status", async () => {
    const started = await startRoute(request, { isAdmin: false });
    server = started.server;
    const response = await fetch(started.url, {
      method: "POST",
      headers: {
        Authorization: "Bearer therapist-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "list" }),
    });

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ error: expect.any(String) });
  });
});
