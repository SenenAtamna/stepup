import express from "express";
import { createHash } from "node:crypto";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

import emailMarketingPreferencesRouter from "../src/routes/email-marketing-preferences";

type Preference = {
  user_id: string;
  is_subscribed: boolean;
  consented_at: string | null;
  consent_source: string | null;
  unsubscribed_at: string | null;
  updated_at?: string;
};

function startRoute(
  initialPreference: Preference | null,
  upsertError: { code?: string; message?: string } | null = null,
) {
  let preference = initialPreference;
  const unsubscribeToken = "test-unsubscribe-token-with-enough-length-123456";
  const unsubscribeTokenHash = createHash("sha256").update(unsubscribeToken).digest("hex");
  const admin = {
    from(table: string) {
      if (table === "email_marketing_unsubscribe_tokens") {
        return {
          select() {
            return {
              eq(_column: string, value: string) {
                return {
                  maybeSingle: async () => ({
                    data:
                      value === unsubscribeTokenHash
                        ? { user_id: "signed-in-user" }
                        : null,
                    error: null,
                  }),
                };
              },
            };
          },
        };
      }
      if (table !== "email_marketing_preferences") {
        throw new Error(`unexpected table ${table}`);
      }
      return {
        select() {
          return {
            eq() {
              return {
                maybeSingle: async () => ({ data: preference, error: null }),
              };
            },
          };
        },
        upsert(values: Preference) {
          return {
            select() {
              return {
                single: async () => {
                  if (upsertError) return { data: null, error: upsertError };
                  preference = values;
                  return { data: preference, error: null };
                },
              };
            },
          };
        },
        update(values: Partial<Preference>) {
          const query = {
            eq: async () => {
              preference = preference ? { ...preference, ...values } : null;
              return { error: null };
            },
          };
          return query;
        },
      };
    },
  };
  const caller = {
    auth: {
      getUser: async () => ({
        data: {
          user: {
            id: "signed-in-user",
            email_confirmed_at: "2026-01-01T00:00:00.000Z",
          },
        },
        error: null,
      }),
    },
  };
  mocks.createClient.mockImplementation((_url: string, key: string) =>
    key === "service-role-key" ? admin : caller,
  );
  process.env.VITE_SUPABASE_URL = "https://supabase.example.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";

  const app = express();
  app.use(express.json());
  app.use(emailMarketingPreferencesRouter);
  const server = app.listen(0);
  const ready = new Promise<string>((resolve, reject) => {
    server.once("listening", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("test server did not expose a port"));
        return;
      }
      resolve(`http://127.0.0.1:${address.port}`);
    });
  });
  return { server, ready, currentPreference: () => preference, unsubscribeToken };
}

async function stopServer(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

describe("email marketing preference route", () => {
  let server: Server | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(async () => {
    if (server) await stopServer(server);
    server = undefined;
  });

  it("distinguishes an unset preference from an explicit choice", async () => {
    const started = startRoute(null);
    server = started.server;
    const baseUrl = await started.ready;
    const response = await fetch(`${baseUrl}/email-marketing-preferences`, {
      headers: { authorization: "Bearer test-session" },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    await expect(response.json()).resolves.toEqual({
      subscribed: false,
      preferenceSet: false,
    });
  });

  it("resets the unsubscribe timestamp and returns the current consent after resubscribe", async () => {
    const previousOptOut = "2026-02-03T09:00:00.000Z";
    const started = startRoute({
      user_id: "signed-in-user",
      is_subscribed: false,
      consented_at: "2026-01-02T09:00:00.000Z",
      consent_source: "profile_settings",
      unsubscribed_at: previousOptOut,
    });
    server = started.server;
    const baseUrl = await started.ready;
    const response = await fetch(`${baseUrl}/email-marketing-preferences`, {
      method: "PUT",
      headers: {
        authorization: "Bearer test-session",
        "content-type": "application/json",
      },
      body: JSON.stringify({ subscribed: true }),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    await expect(response.json()).resolves.toEqual({
      subscribed: true,
      preferenceSet: true,
    });
    expect(started.currentPreference()).toMatchObject({
      is_subscribed: true,
      consent_source: "profile_settings",
      unsubscribed_at: null,
    });
    expect(Date.parse(String(started.currentPreference()?.consented_at))).not.toBeNaN();
    expect(Date.parse(String(started.currentPreference()?.updated_at))).not.toBeNaN();

    const refreshed = await fetch(`${baseUrl}/email-marketing-preferences`, {
      headers: { authorization: "Bearer test-session" },
    });
    expect(refreshed.headers.get("cache-control")).toContain("no-store");
    await expect(refreshed.json()).resolves.toEqual({
      subscribed: true,
      preferenceSet: true,
    });
  });

  it("creates an active preference for a confirmed user when none exists", async () => {
    const started = startRoute(null);
    server = started.server;
    const baseUrl = await started.ready;
    const response = await fetch(`${baseUrl}/email-marketing-preferences`, {
      method: "PUT",
      headers: {
        authorization: "Bearer test-session",
        "content-type": "application/json",
      },
      body: JSON.stringify({ subscribed: true }),
    });

    expect(response.status).toBe(200);
    expect(started.currentPreference()).toMatchObject({
      user_id: "signed-in-user",
      is_subscribed: true,
      consent_source: "profile_settings",
      unsubscribed_at: null,
    });
    expect(Date.parse(String(started.currentPreference()?.consented_at))).not.toBeNaN();
    expect(Date.parse(String(started.currentPreference()?.updated_at))).not.toBeNaN();
    expect(mocks.createClient).toHaveBeenCalledWith(
      "https://supabase.example.test",
      "service-role-key",
      expect.any(Object),
    );
  });

  it("returns a visible error when the preference upsert fails", async () => {
    const started = startRoute(null, {
      code: "42501",
      message: "permission denied",
    });
    server = started.server;
    const baseUrl = await started.ready;
    const response = await fetch(`${baseUrl}/email-marketing-preferences`, {
      method: "PUT",
      headers: {
        authorization: "Bearer test-session",
        "content-type": "application/json",
      },
      body: JSON.stringify({ subscribed: true }),
    });

    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toContain("no-store");
    await expect(response.json()).resolves.toEqual({
      error: "לא ניתן לשמור את העדפת הדיוור כרגע",
    });
    expect(started.currentPreference()).toBeNull();
  });

  it("sets the active preference off and records unsubscribe timestamps without login", async () => {
    const started = startRoute({
      user_id: "signed-in-user",
      is_subscribed: true,
      consented_at: "2026-01-02T09:00:00.000Z",
      consent_source: "profile_settings",
      unsubscribed_at: null,
    });
    server = started.server;
    const baseUrl = await started.ready;
    const response = await fetch(
      `${baseUrl}/email-marketing-unsubscribe?token=${encodeURIComponent(started.unsubscribeToken)}`,
      { method: "POST" },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ success: true });
    const saved = started.currentPreference();
    expect(saved).toMatchObject({
      is_subscribed: false,
      consented_at: "2026-01-02T09:00:00.000Z",
      consent_source: "profile_settings",
    });
    expect(saved?.unsubscribed_at).toBeTruthy();
    expect(saved?.updated_at).toBe(saved?.unsubscribed_at);
  });

  it("does not mutate consent when the unsubscribe URL is only fetched", async () => {
    const started = startRoute({
      user_id: "signed-in-user",
      is_subscribed: true,
      consented_at: "2026-01-02T09:00:00.000Z",
      consent_source: "profile_settings",
      unsubscribed_at: null,
    });
    server = started.server;
    const baseUrl = await started.ready;
    const response = await fetch(
      `${baseUrl}/email-marketing-unsubscribe?token=${encodeURIComponent(started.unsubscribeToken)}`,
    );

    expect(response.status).toBe(404);
    expect(started.currentPreference()?.is_subscribed).toBe(true);
    expect(started.currentPreference()?.unsubscribed_at).toBeNull();
  });
});
