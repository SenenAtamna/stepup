import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  provisionManager: vi.fn(),
  rpc: vi.fn(),
  upsertMembership: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));
vi.mock("../src/lib/invite-user", async (original) => ({
  ...await original<object>(),
  inviteAndProvisionUser: mocks.provisionManager,
}));

import router from "../src/routes/admin-organization-manager";

async function request(options: {
  organizationType?: string;
  enabledSettingTypes?: unknown;
} = {}) {
  process.env.VITE_SUPABASE_URL = "https://supabase.test";
  process.env.VITE_SUPABASE_ANON_KEY = "anon";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service";

  const caller = {
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: "admin-1" } }, error: null })) },
  };
  const queryResult = (data: unknown) => ({
    eq: vi.fn(() => ({
      maybeSingle: vi.fn(async () => ({ data, error: null })),
    })),
  });
  const admin = {
    auth: { admin: { deleteUser: vi.fn() } },
    from: vi.fn((table: string) => {
      if (table === "profiles") return {
        select: vi.fn(() => queryResult({ is_admin: true })),
        update: vi.fn(() => ({ eq: vi.fn(async () => ({ error: null })) })),
      };
      if (table === "organizations") return {
        select: vi.fn(() => queryResult({
          id: "org-1",
          name: "גן בדיקה",
          join_code: "ABC12345",
          type: options.organizationType ?? "school",
        })),
        update: vi.fn(() => ({ eq: vi.fn(async () => ({ error: null })) })),
      };
      if (table === "organization_memberships") return {
        upsert: mocks.upsertMembership,
      };
      throw new Error(`unexpected table ${table}`);
    }),
    rpc: mocks.rpc,
  };
  mocks.createClient.mockImplementation((_url: string, key: string) => key === "anon" ? caller : admin);
  mocks.provisionManager.mockResolvedValue({ userId: "manager-1", emailed: true });
  mocks.rpc.mockResolvedValue({ error: null });
  mocks.upsertMembership.mockResolvedValue({ error: null });

  const app = express();
  app.use(express.json());
  app.use(router);
  const server = app.listen(0);
  try {
    const { port } = server.address() as { port: number };
    return await fetch(`http://127.0.0.1:${port}/admin/create-organization-manager`, {
      method: "POST",
      headers: { Authorization: "Bearer test", "Content-Type": "application/json" },
      body: JSON.stringify({
        organization_id: "org-1",
        full_name: "מנהלת בדיקה",
        email: "manager@example.com",
        initial_password: "Password123",
        enabled_setting_types: options.enabledSettingTypes,
      }),
    });
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

beforeEach(() => {
  mocks.createClient.mockReset();
  mocks.provisionManager.mockReset();
  mocks.rpc.mockReset();
  mocks.upsertMembership.mockReset();
});

afterEach(() => vi.restoreAllMocks());

describe("admin organization manager setup", () => {
  it("requires a valid initial education setting list for a school", async () => {
    const response = await request({ enabledSettingTypes: [] });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "educational_setting_required" });
    expect(mocks.provisionManager).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("saves the selected organization settings after creating the manager membership", async () => {
    const enabledSettingTypes = ["special_ed_kindergarten", "mainstream_institutional_inclusion"];
    const response = await request({ enabledSettingTypes });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, organization_id: "org-1" });
    expect(mocks.upsertMembership.mock.invocationCallOrder[0])
      .toBeLessThan(mocks.rpc.mock.invocationCallOrder[0]);
    expect(mocks.rpc).toHaveBeenCalledWith("set_organization_educational_settings", {
      p_organization_id: "org-1",
      p_actor_id: "manager-1",
      p_enabled_setting_types: enabledSettingTypes,
    });
  });

  it("keeps clinic creation unchanged without education settings", async () => {
    const response = await request({ organizationType: "clinic" });
    expect(response.status).toBe(200);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
