import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  signInWithPassword: vi.fn(),
  organizationDeleteRpc: vi.fn(),
  deletionGateRpc: vi.fn(),
  userDelete: vi.fn(),
  storageList: vi.fn(),
  storageRemove: vi.fn(),
  reportPaths: [] as Array<{ document_storage_path: string | null }>,
  deliveryPaths: [] as Array<{ storage_path: string | null }>,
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
  const pathQuery = (table: string) => ({
    select: vi.fn(() => ({
      eq: vi.fn(async (_column: string, organizationId: string) => ({
        data: organizationId === "org-1"
          ? table === "school_clinic_reports" ? mocks.reportPaths : mocks.deliveryPaths
          : [],
        error: null,
      })),
    })),
  });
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
      if (table === "school_clinic_reports" || table === "school_clinic_document_deliveries") {
        return pathQuery(table);
      }
      throw new Error(`unexpected table ${table}`);
    }),
    rpc: vi.fn((name: string, args: Record<string, any>) => {
      if (name === "begin_school_clinic_organization_deletion"
        || name === "finish_school_clinic_organization_deletion") {
        return mocks.deletionGateRpc(name, args);
      }
      return mocks.organizationDeleteRpc(name, args);
    }),
    storage: {
      from: vi.fn((bucket: string) => {
        if (bucket !== "school-clinic-documents") throw new Error(`unexpected bucket ${bucket}`);
        return {
          list: mocks.storageList,
          remove: mocks.storageRemove,
        };
      }),
    },
  };
}

async function request(options: {
  password?: string;
  isAdmin?: boolean;
  passwordError?: Error | null;
  organization?: { id: string; name: string } | null;
  rpcError?: Error | null;
  storageError?: Error | null;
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
  mocks.organizationDeleteRpc.mockResolvedValue({ error: options.rpcError ?? null });
  mocks.storageList.mockImplementation(async (folder: string) => ({
    data: folder === "org-1"
      ? [
          { id: null, name: "child-1" },
          { id: "orphan-file", name: "unreferenced.docx" },
        ]
      : folder === "org-1/child-1"
        ? [{ id: null, name: "reports" }]
        : folder === "org-1/child-1/reports"
          ? [{ id: "report-file", name: "report-1.docx" }]
          : [],
    error: null,
  }));
  mocks.storageRemove.mockResolvedValue({ error: options.storageError ?? null });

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
  mocks.deletionGateRpc.mockReset();
  mocks.userDelete.mockReset();
  mocks.storageList.mockReset();
  mocks.storageRemove.mockReset();
  mocks.reportPaths = [];
  mocks.deliveryPaths = [];
  mocks.deletionGateRpc.mockResolvedValue({ data: true, error: null });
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
    mocks.reportPaths = [
      { document_storage_path: "org-1/child-1/reports/report-1.docx" },
      { document_storage_path: "other-org/child-1/reports/do-not-delete.docx" },
    ];
    mocks.deliveryPaths = [
      { storage_path: "org-1/child-1/reports/report-1.docx" },
      { storage_path: "org-1/child-2/reports/older-report.docx" },
    ];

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
    expect(mocks.deletionGateRpc).toHaveBeenCalledWith(
      "begin_school_clinic_organization_deletion",
      { p_organization_id: "org-1", p_admin_id: "admin-1" },
    );
    expect(mocks.storageRemove).toHaveBeenCalledWith([
      "org-1/child-1/reports/report-1.docx",
      "org-1/child-2/reports/older-report.docx",
      "org-1/unreferenced.docx",
    ]);
    expect(mocks.storageRemove.mock.invocationCallOrder[0])
      .toBeLessThan(mocks.organizationDeleteRpc.mock.invocationCallOrder[0]);
    expect(mocks.userDelete).not.toHaveBeenCalled();
  });

  it("keeps the organization records when storage cleanup fails", async () => {
    const response = await request({ storageError: new Error("storage unavailable") });

    expect(response.status).toBe(500);
    expect(mocks.organizationDeleteRpc).not.toHaveBeenCalled();
    expect(mocks.deletionGateRpc).toHaveBeenNthCalledWith(
      2,
      "finish_school_clinic_organization_deletion",
      { p_organization_id: "org-1", p_admin_id: "admin-1" },
    );
  });

  it("reopens the work gate so storage cleanup can be retried", async () => {
    let deletionInProgress = false;
    mocks.deletionGateRpc.mockImplementation(async (name: string) => {
      if (name === "begin_school_clinic_organization_deletion") {
        if (deletionInProgress) return { data: false, error: null };
        deletionInProgress = true;
        return { data: true, error: null };
      }
      deletionInProgress = false;
      return { data: null, error: null };
    });

    const failedCleanup = await request({ storageError: new Error("storage unavailable") });
    expect(failedCleanup.status).toBe(500);
    expect(deletionInProgress).toBe(false);

    mocks.storageRemove.mockResolvedValue({ error: null });
    const retry = await request();
    expect(retry.status).toBe(200);
    expect(mocks.deletionGateRpc).toHaveBeenCalledWith(
      "begin_school_clinic_organization_deletion",
      { p_organization_id: "org-1", p_admin_id: "admin-1" },
    );
    expect(mocks.organizationDeleteRpc).toHaveBeenCalledTimes(1);
  });

  it("does not collect storage paths while clinic document work is active", async () => {
    mocks.deletionGateRpc.mockResolvedValue({ data: false, error: null });

    const response = await request();

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      code: "organization_document_work_in_progress",
    });
    expect(mocks.storageList).not.toHaveBeenCalled();
    expect(mocks.organizationDeleteRpc).not.toHaveBeenCalled();
  });

  it("allows a retry when the database deletion fails after storage cleanup", async () => {
    mocks.reportPaths = [{ document_storage_path: "org-1/child-1/reports/report-1.docx" }];

    const firstResponse = await request({ rpcError: new Error("database unavailable") });
    expect(firstResponse.status).toBe(500);
    expect(mocks.storageRemove).toHaveBeenCalledTimes(1);

    const retryResponse = await request();
    expect(retryResponse.status).toBe(200);
    expect(mocks.storageRemove).toHaveBeenCalledTimes(2);
    expect(mocks.organizationDeleteRpc).toHaveBeenCalledTimes(2);
  });
});
