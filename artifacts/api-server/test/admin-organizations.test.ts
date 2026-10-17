import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  signInWithPassword: vi.fn(),
  organizationDeleteRpc: vi.fn(),
  userDelete: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

import adminOrganizationsRouter from "../src/routes/admin-organizations";

function createAdminClient(options: {
  isAdmin?: boolean;
  organization?: { id: string; name: string } | null;
} = {}) {
  const profileQuery = {
    eq: vi.fn(() => profileQuery),
    maybeSingle: vi.fn(async () => ({
      data: options.isAdmin === false ? { is_admin: false } : { is_admin: true },
      error: null,
    })),
  };
  const organizationQuery = {
    eq: vi.fn(() => organizationQuery),
    maybeSingle: vi.fn(async () => ({
      data: options.organization === undefined
        ? { id: "org-1", name: "ארגון בדיקה" }
        : options.organization,
      error: null,
    })),
  };
  return {
    auth: {
      admin: {
        deleteUser: mocks.userDelete,
      },
    },
    from: vi.fn((table: string) => {
      if (table === "profiles") {
        return {
          select: vi.fn(() => profileQuery),
        };
      }
      if (table === "organizations") {
        return {
          select: vi.fn(() => organizationQuery),
        };
      }
      throw new Error(`unexpected table ${table}`);
    }),
    rpc: mocks.organizationDeleteRpc,
  };
}

async function request(options: {
  password?: string;
  isAdmin?: boolean;
  passwordError?: Error | null;
  organization?: { id: string; name: string } | null;
} = {}) {
  process.env.VITE_SUPABASE_URL = "https://supabase.test";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";

  const caller = {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: { id: "admin-1", email: "admin@example.com" } },
        error: null,
      })),
      signInWithPassword: mocks.signInWithPassword,
    },
  };
  const admin = createAdminClient(options);
  mocks.createClient.mockImplementation((_url: string, key: string) =>
    key === "anon-key" ? caller : admin,
  );
  mocks.signInWithPassword.mockResolvedValue({ error: options.passwordError ?? null });
  mocks.organizationDeleteRpc.mockResolvedValue({ error: null });

  const app = express();
  app.use(express.json());
  app.use(adminOrganizationsRouter);
  const server = app.listen(0);
  try {
    const address = server.address() as { port: number };
    return await fetch(`http://127.0.0.1:${address.port}/admin/force-delete-organization`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer test-token",
      },
      body: JSON.stringify({
        organization_id: "org-1",
        password: options.password ?? "correct-password",
      }),
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

beforeEach(() => {
  mocks.createClient.mockReset();
  mocks.signInWithPassword.mockReset();
  mocks.organizationDeleteRpc.mockReset();
  mocks.userDelete.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("admin force-delete-organization", () => {
  it("rejects a wrong password before touching organization data", async () => {
    const response = await request({ passwordError: new Error("invalid password") });

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "סיסמת המנהל/ת שגויה" });
    expect(mocks.organizationDeleteRpc).not.toHaveBeenCalled();
  });

  it("runs the transactional organization delete as the reauthenticated admin", async () => {
    const response = await request();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      success: true,
      organization_id: "org-1",
    });
    expect(mocks.signInWithPassword).toHaveBeenCalledWith({
      email: "admin@example.com",
      password: "correct-password",
    });
    expect(mocks.organizationDeleteRpc).toHaveBeenCalledWith("admin_delete_organization", {
      p_organization_id: "org-1",
      p_admin_id: "admin-1",
    });
    expect(mocks.userDelete).not.toHaveBeenCalled();
  });
});
