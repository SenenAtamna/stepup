import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  signInWithPassword: vi.fn(),
  profileUpdate: vi.fn(),
  organizationDelete: vi.fn(),
  auditInsert: vi.fn(),
  userDelete: vi.fn(),
  operationOrder: [] as string[],
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

import adminOrganizationsRouter from "../src/routes/admin-organizations";

function createAdminClient(options: {
  isAdmin?: boolean;
  passwordError?: Error | null;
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
  const profileUpdate = {
    eq: mocks.profileUpdate,
  };
  const organizationDelete = {
    eq: mocks.organizationDelete,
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
          update: vi.fn(() => profileUpdate),
        };
      }
      if (table === "organizations") {
        return {
          select: vi.fn(() => organizationQuery),
          delete: vi.fn(() => organizationDelete),
        };
      }
      if (table === "audit_log") {
        return { insert: mocks.auditInsert };
      }
      throw new Error(`unexpected table ${table}`);
    }),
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
  mocks.profileUpdate.mockImplementation(async () => {
    mocks.operationOrder.push("profile-reset");
    return { error: null };
  });
  mocks.organizationDelete.mockImplementation(async () => {
    mocks.operationOrder.push("organization-delete");
    return { error: null };
  });
  mocks.auditInsert.mockResolvedValue({ error: null });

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
  mocks.profileUpdate.mockReset();
  mocks.organizationDelete.mockReset();
  mocks.auditInsert.mockReset();
  mocks.userDelete.mockReset();
  mocks.operationOrder.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("admin force-delete-organization", () => {
  it("rejects a wrong password before touching organization data", async () => {
    const response = await request({ passwordError: new Error("invalid password") });

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "סיסמת המנהל/ת שגויה" });
    expect(mocks.organizationDelete).not.toHaveBeenCalled();
    expect(mocks.profileUpdate).not.toHaveBeenCalled();
  });

  it("allows an admin to force delete the organization after password reauthentication", async () => {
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
    expect(mocks.operationOrder).toEqual(["profile-reset", "organization-delete"]);
    expect(mocks.organizationDelete).toHaveBeenCalledWith("id", "org-1");
    expect(mocks.profileUpdate).toHaveBeenCalledWith("organization_id", "org-1");
    expect(mocks.userDelete).not.toHaveBeenCalled();
    expect(mocks.auditInsert).toHaveBeenCalled();
  });
});