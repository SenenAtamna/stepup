import express from "express";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  createClient: vi.fn(),
  preferences: new Map<string, Record<string, unknown>>(),
  tokens: new Map<string, string>(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: state.createClient,
}));

import dailyBriefingRouter from "../src/routes/daily-briefing";
import { generateUnsubscribeToken, hashUnsubscribeToken } from "../src/lib/daily-briefing";

let server: Server | undefined;
let baseUrl = "";

async function startServer() {
  const caller = {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: { id: "therapist-1" } },
        error: null,
      })),
    },
  };
  const admin = {
    from(table: string) {
      const filters: Record<string, unknown> = {};
      let updateValues: Record<string, unknown> = {};
      const query: any = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          filters[column] = value;
          return query;
        },
        maybeSingle: async () => {
          if (table === "daily_briefing_preferences") {
            return { data: state.preferences.get(String(filters.user_id)) ?? null, error: null };
          }
          if (table === "daily_briefing_unsubscribe_tokens") {
            const userId = state.tokens.get(String(filters.token_hash));
            return { data: userId ? { user_id: userId } : null, error: null };
          }
          throw new Error(`unexpected table ${table}`);
        },
        upsert: async (values: Record<string, unknown>) => {
          const userId = String(values.user_id);
          state.preferences.set(userId, {
            ...(state.preferences.get(userId) ?? {}),
            ...values,
          });
          return { error: null };
        },
        update: (values: Record<string, unknown>) => {
          updateValues = values;
          return query;
        },
        insert: async (values: Record<string, unknown>) => {
          state.tokens.set(String(values.token_hash), String(values.user_id));
          return { error: null };
        },
        then: (resolve: (result: { error: null }) => unknown) => {
          if (table === "daily_briefing_preferences" && filters.user_id) {
            const userId = String(filters.user_id);
            state.preferences.set(userId, {
              ...(state.preferences.get(userId) ?? {}),
              ...updateValues,
            });
          }
          return Promise.resolve({ error: null }).then(resolve);
        },
      };
      return query;
    },
  };
  state.createClient.mockImplementation((_url: string, key: string) =>
    key === "service-role-key" ? admin : caller,
  );
  process.env.VITE_SUPABASE_URL = "https://supabase.example.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
  process.env.APP_PUBLIC_URL = "https://stepupapp.co";
  process.env.SESSION_SECRET = "test-session-secret-that-is-not-a-real-credential";

  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(dailyBriefingRouter);
  server = app.listen(0);
  await new Promise<void>((resolve) => server?.once("listening", resolve));
  const address = server?.address();
  if (!address || typeof address === "string") throw new Error("test server did not expose a port");
  baseUrl = `http://127.0.0.1:${address.port}`;
}

async function stopServer() {
  if (!server) return;
  await new Promise<void>((resolve, reject) => {
    server!.close((error) => (error ? reject(error) : resolve()));
  });
  server = undefined;
}

describe("daily briefing preferences", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.preferences.clear();
    state.tokens.clear();
  });

  afterEach(async () => {
    await stopServer();
  });

  it("defaults to enabled and saves an independent opt-out immediately", async () => {
    await startServer();
    const defaultResponse = await fetch(`${baseUrl}/daily-briefing-preferences`, {
      headers: { Authorization: "Bearer therapist-token" },
    });
    expect(defaultResponse.status).toBe(200);
    expect(await defaultResponse.json()).toEqual({ enabled: true, sendHour: 7 });

    const updateResponse = await fetch(`${baseUrl}/daily-briefing-preferences`, {
      method: "PUT",
      headers: {
        Authorization: "Bearer therapist-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ enabled: false }),
    });
    expect(updateResponse.status).toBe(200);
    expect(await updateResponse.json()).toEqual({ enabled: false });
    expect(state.preferences.get("therapist-1")?.enabled).toBe(false);

    const reloadResponse = await fetch(`${baseUrl}/daily-briefing-preferences`, {
      headers: { Authorization: "Bearer therapist-token" },
    });
    expect(await reloadResponse.json()).toEqual({ enabled: false, sendHour: 7 });
  });

  it("cancels via the emailed confirmation form without touching other consent settings", async () => {
    await startServer();
    const token = generateUnsubscribeToken("therapist-1");
    state.preferences.set("therapist-1", {
      user_id: "therapist-1",
      enabled: true,
      service_updates_consent: true,
      marketing_subscribed: true,
    });
    state.tokens.set(hashUnsubscribeToken(token), "therapist-1");

    const page = await fetch(
      `${baseUrl}/daily-briefing-unsubscribe?token=${encodeURIComponent(token)}`,
    );
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("אישור ביטול התקציר");

    const response = await fetch(`${baseUrl}/daily-briefing-unsubscribe`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("התקציר היומי בוטל");
    expect(state.preferences.get("therapist-1")).toMatchObject({
      enabled: false,
      service_updates_consent: true,
      marketing_subscribed: true,
    });
  });

  it("does not change preferences for an invalid unsubscribe token", async () => {
    await startServer();
    state.preferences.set("therapist-1", { user_id: "therapist-1", enabled: true });
    const response = await fetch(`${baseUrl}/daily-briefing-unsubscribe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "x".repeat(40) }),
    });

    expect(response.status).toBe(200);
    expect(state.preferences.get("therapist-1")?.enabled).toBe(true);
  });
});
