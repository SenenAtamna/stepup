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
  affectedProfileIds?: string[];
  fallbackMemberships?: Array<{
    user_id: string;
    organization_id: string;
    organization_role?: string | null;
    created_at?: string;
  }>;
} = {}) {
  const profileQuery = {
    eq: vi.fn(() => profileQuery),
    maybeSingle: vi.fn(async () => ({
      data: options.isAdmin === false ? { is_admin: false } : { is_admin: true },
      error: null,
    })),
  };
  const affectedProfilesQuery = {
    eq: vi.fn(async () => ({
      data: (options.affectedProfileIds || []).map((id) => ({ id })),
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
  const fallbackMembershipsQuery = {
    in: vi.fn(() => fallbackMembershipsQuery),
    eq: vi.fn(() => fallbackMembershipsQuery),
    neq: vi.fn(() => fallbackMembershipsQuery),
    order: vi.fn(async () => ({
      data: options.fallbackMemberships || [],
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
          select: vi.fn((columns: string) =>
            columns === "id" ? affectedProfilesQuery : profileQuery,
          ),
          update: vi.fn(() => profileUpdate),
        };
      }
      if (table === "organization_memberships") {
        return {
          select: vi.fn(() => fallbackMembershipsQuery),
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
  affectedProfileIds?: string[];
  fallbackMemberships?: Array<{
    user_id: string;
    organization_id: string;
    organization_role?: string | null;
    created_at?: string;
  }>;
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

  it("keeps another approved organization active for users with multiple memberships", async () => {
    const response = await request({
      affectedProfileIds: ["therapist-1"],
      fallbackMemberships: [
        {
          user_id: "therapist-1",
          organization_id: "org-2",
          organization_role: "manager",
          created_at: "2026-01-01T00:00:00.000Z",
        },
      ],
    });

    expect(response.status).toBe(200);
    expect(mocks.profileUpdate).toHaveBeenCalledWith("organization_id", "org-1");
    expect(mocks.profileUpdate).toHaveBeenCalledWith("id", "therapist-1");
    expect(mocks.profileUpdate).toHaveBeenCalledTimes(2);
  });

  it("leaves a user without another membership unassigned", async () => {
    const response = await request({
      affectedProfileIds: ["therapist-without-another-org"],
    });

    expect(response.status).toBe(200);
    expect(mocks.profileUpdate).toHaveBeenCalledWith("organization_id", "org-1");
    expect(mocks.profileUpdate).not.toHaveBeenCalledWith("id", "therapist-without-another-org");
    expect(mocks.profileUpdate).toHaveBeenCalledTimes(1);
  });
});