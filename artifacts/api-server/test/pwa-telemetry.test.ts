import express from "express";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  rpc: vi.fn(),
  callerUserId: "therapist-a" as string | null,
  callerIsAdmin: true,
  profileRows: [] as Array<Record<string, unknown>>,
  authUsers: [] as Array<Record<string, unknown>>,
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

import pwaRouter from "../src/routes/pwa";

async function startRoute() {
  const admin = {
    auth: {
      admin: {
        listUsers: vi.fn(async () => ({
          data: { users: mocks.authUsers },
          error: null,
        })),
      },
    },
    from(table: string) {
      if (table !== "profiles") throw new Error(`unexpected table ${table}`);
      return {
        select(selection: string) {
          if (selection === "is_admin") {
            const chain = {
              eq: () => chain,
              maybeSingle: async () => ({ data: { is_admin: mocks.callerIsAdmin }, error: null }),
            };
            return chain;
          }
          const chain = {
            range: async (from: number, to: number) => ({
              data: mocks.profileRows.slice(from, to + 1),
              error: null,
            }),
          };
          return chain;
        },
      };
    },
    rpc: mocks.rpc,
  };
  const caller = {
    auth: {
      getUser: async () => ({
        data: { user: mocks.callerUserId ? { id: mocks.callerUserId } : null },
        error: null,
      }),
    },
  };
  mocks.createClient.mockImplementation((_url: string, key: string) =>
    key === "service-role-key" ? admin : caller,
  );
  process.env.VITE_SUPABASE_URL = "https://supabase.example.test";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";

  const app = express();
  app.use(express.json());
  app.use(pwaRouter);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("test server did not expose a port");
  return { server, origin: `http://127.0.0.1:${address.port}` };
}

async function stopServer(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

describe("PWA telemetry API", () => {
  let server: Server | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.callerUserId = "therapist-a";
    mocks.callerIsAdmin = true;
    mocks.profileRows = [];
    mocks.authUsers = [];
    mocks.rpc.mockResolvedValue({ error: null });
  });

  afterEach(async () => {
    if (server) await stopServer(server);
    server = undefined;
  });

  it("requires an authenticated caller", async () => {
    const started = await startRoute();
    server = started.server;
    const response = await fetch(`${started.origin}/pwa/telemetry`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event: "standalone_launch",
        platform: "ios",
        isStandalone: true,
      }),
    });
    expect(response.status).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("validates event and platform before recording", async () => {
    const started = await startRoute();
    server = started.server;
    const response = await fetch(`${started.origin}/pwa/telemetry`, {
      method: "POST",
      headers: {
        Authorization: "Bearer therapist-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        event: "unknown",
        platform: "ios",
        isStandalone: true,
      }),
    });
    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("uses only the authenticated user id and records a standalone session", async () => {
    const started = await startRoute();
    server = started.server;
    const response = await fetch(`${started.origin}/pwa/telemetry`, {
      method: "POST",
      headers: {
        Authorization: "Bearer therapist-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        event: "standalone_launch",
        platform: "android",
        isStandalone: true,
        user_id: "spoofed-user",
      }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(mocks.rpc).toHaveBeenCalledWith("record_pwa_install_telemetry", {
      p_user_id: "therapist-a",
      p_platform: "android",
      p_is_standalone: true,
    });
  });

  it("returns a retryable server error when the telemetry RPC returns an error", async () => {
    mocks.rpc.mockResolvedValue({ error: new Error("storage unavailable") });
    const started = await startRoute();
    server = started.server;
    const response = await fetch(`${started.origin}/pwa/telemetry`, {
      method: "POST",
      headers: {
        Authorization: "Bearer therapist-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        event: "appinstalled",
        platform: "android",
        isStandalone: false,
      }),
    });
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: "לא ניתן לשמור כרגע את נתוני התקנת האפליקציה",
    });
  });

  it("returns a retryable server error when the telemetry RPC throws", async () => {
    mocks.rpc.mockRejectedValue(new Error("storage unavailable"));
    const started = await startRoute();
    server = started.server;
    const response = await fetch(`${started.origin}/pwa/telemetry`, {
      method: "POST",
      headers: {
        Authorization: "Bearer therapist-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        event: "standalone_launch",
        platform: "ios",
        isStandalone: true,
      }),
    });
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: "לא ניתן לשמור כרגע את נתוני התקנת האפליקציה",
    });
  });

  it("restricts PWA installation records to administrators", async () => {
    mocks.callerIsAdmin = false;
    const started = await startRoute();
    server = started.server;
    const response = await fetch(`${started.origin}/admin/pwa-installations`, {
      headers: { Authorization: "Bearer therapist-token" },
    });
    expect(response.status).toBe(403);
  });

  it("keeps therapist totals separate and returns every installed account", async () => {
    mocks.profileRows = [
      {
        id: "therapist-a",
        is_admin: false,
        profession: "speech",
        pwa_installed_at: "2026-12-20T10:00:00.000Z",
        pwa_platform: "ios",
        pwa_last_standalone_at: "2026-12-21T10:00:00.000Z",
      },
      {
        id: "therapist-b",
        is_admin: false,
        profession: "occupational",
        pwa_installed_at: null,
        pwa_platform: null,
        pwa_last_standalone_at: null,
      },
      {
        id: "admin-user",
        is_admin: true,
        profession: "speech",
        pwa_installed_at: "2026-12-20T10:00:00.000Z",
        pwa_platform: "android",
        pwa_last_standalone_at: null,
      },
      {
        id: "user-without-profession",
        is_admin: false,
        profession: null,
        pwa_installed_at: "2026-12-19T10:00:00.000Z",
        pwa_platform: "desktop",
        pwa_last_standalone_at: null,
      },
    ];
    mocks.authUsers = [
      { id: "therapist-a", email_confirmed_at: "2026-12-01T00:00:00.000Z" },
      { id: "therapist-b", email_confirmed_at: null },
      { id: "admin-user", email_confirmed_at: "2026-12-01T00:00:00.000Z" },
      { id: "user-without-profession", email_confirmed_at: null },
    ];
    const started = await startRoute();
    server = started.server;
    const response = await fetch(`${started.origin}/admin/pwa-installations`, {
      headers: { Authorization: "Bearer admin-token" },
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.summary).toEqual({
      totalPwaInstalledUsers: 1,
      verifiedTherapists: 1,
      iosCount: 1,
      androidCount: 0,
      desktopCount: 0,
      installationRatePercent: 100,
      adminInstalledCount: 1,
    });
    expect(body.installations).toHaveLength(3);
    expect(body.installations.map((entry: { user_id: string }) => entry.user_id)).toEqual([
      "therapist-a",
      "admin-user",
      "user-without-profession",
    ]);
    expect(body.installations.map((entry: { user_id: string }) => entry.user_id)).not.toContain(
      "therapist-b",
    );
  });

  it("uses nullable additive columns and preserves the original install timestamp", () => {
    const migration = readFileSync(
      resolve(process.cwd(), "../../supabase/migrations/20261221120000_pwa_install_telemetry.sql"),
      "utf8",
    );
    expect(migration).toContain("ADD COLUMN IF NOT EXISTS pwa_installed_at TIMESTAMPTZ");
    expect(migration).toContain("ADD COLUMN IF NOT EXISTS pwa_platform TEXT");
    expect(migration).toContain("ADD COLUMN IF NOT EXISTS pwa_last_standalone_at TIMESTAMPTZ");
    expect(migration).toContain("pwa_installed_at = COALESCE(pwa_installed_at, now())");
    expect(migration).toContain("WHEN p_is_standalone THEN now()");
  });
});
