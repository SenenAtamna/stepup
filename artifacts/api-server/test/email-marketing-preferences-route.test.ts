import express from "express";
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

function startRoute(initialPreference: Preference | null) {
  let preference = initialPreference;
  const admin = {
    from(table: string) {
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
          preference = values;
          return Promise.resolve({ error: null });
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
  return { server, ready, currentPreference: () => preference };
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
    await expect(response.json()).resolves.toEqual({
      subscribed: false,
      preferenceSet: false,
    });
  });

  it("preserves the last unsubscribe timestamp when a user opts in again", async () => {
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
    await expect(response.json()).resolves.toEqual({
      subscribed: true,
      preferenceSet: true,
    });
    expect(started.currentPreference()).toMatchObject({
      is_subscribed: true,
      consent_source: "profile_settings",
      unsubscribed_at: previousOptOut,
    });
    expect(Date.parse(String(started.currentPreference()?.consented_at))).not.toBeNaN();
  });
});
