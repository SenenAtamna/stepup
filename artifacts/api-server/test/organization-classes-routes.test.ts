import express from "express";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));

import schoolClinicRouter from "../src/routes/school-clinic";

const organizationId = "11111111-1111-4111-8111-111111111111";
const otherOrganizationId = "22222222-2222-4222-8222-222222222222";
const managerId = "33333333-3333-4333-8333-333333333333";
const therapistId = "44444444-4444-4444-8444-444444444444";
const childId = "55555555-5555-4555-8555-555555555555";
const managerClassId = "66666666-6666-4666-8666-666666666666";
const foreignClassId = "77777777-7777-4777-8777-777777777777";

function setupApi(role: "manager" | "therapist" = "manager") {
  process.env.VITE_SUPABASE_URL = "https://supabase.test";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
  const classRows: Array<Record<string, any>> = [
    {
      id: managerClassId,
      organization_id: organizationId,
      name: "גן א",
      normalized_name: "גן א",
      kind: "class",
      school_year: null,
      is_active: true,
      created_at: "2026-12-02T00:00:00.000Z",
      updated_at: "2026-12-02T00:00:00.000Z",
    },
    {
      id: foreignClassId,
      organization_id: otherOrganizationId,
      name: "קבוצה זרה",
      normalized_name: "קבוצה זרה",
      kind: "group",
      school_year: null,
      is_active: true,
      created_at: "2026-12-02T00:00:00.000Z",
      updated_at: "2026-12-02T00:00:00.000Z",
    },
  ];
  const childRows: Array<Record<string, any>> = [{
    id: childId,
    organization_id: organizationId,
    name: "ילד בדיקה",
    age: 6,
    class_id: managerClassId,
    class_name: "גן א",
    status: "פעיל",
    active_track: "ecological_tala",
    active_track_manually_set: false,
    updated_at: "2026-12-02T00:00:00.000Z",
  }];
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const logs: unknown[] = [];
  const selectedMembership = {
    user_id: role === "manager" ? managerId : therapistId,
    organization_id: organizationId,
    organization_role: role,
    status: "approved",
  };
  const profiles = [
    { id: managerId, is_admin: false, organization_id: organizationId, organization_role: "manager" },
    { id: therapistId, is_admin: false, organization_id: organizationId, organization_role: "therapist" },
  ];

  const client = (key: string) => key === "anon-key"
    ? {
        auth: {
          getUser: async () => ({
            data: { user: { id: selectedMembership.user_id } },
            error: null,
          }),
        },
      }
    : {
        from: (table: string) => {
          const filters = new Map<string, unknown>();
          const inFilters = new Map<string, unknown[]>();
          let rowLimit: number | undefined;
          let operation: "select" | "insert" | "update" = "select";
          let payload: Record<string, unknown> | null = null;
          const sourceRows = () => {
            if (table === "profiles") return profiles;
            if (table === "organization_memberships") return [selectedMembership];
            if (table === "organizations") return [{ id: organizationId, name: "ארגון בדיקה", type: "school" }];
            if (table === "organization_classes") return classRows;
            if (table === "school_clinic_children") return childRows;
            return [];
          };
          const matchingRows = () => {
            if (rowLimit === 0) return [];
            return sourceRows().filter((row) => {
              for (const [column, value] of filters) {
                if (row[column] !== value) return false;
              }
              for (const [column, values] of inFilters) {
                if (!values.includes(row[column])) return false;
              }
              return true;
            });
          };
          const applyMutation = () => {
            const rows = matchingRows();
            if (operation === "update" && payload) {
              for (const row of rows) Object.assign(row, payload);
            }
            if (operation === "insert" && payload) {
              const row = { ...payload };
              if (table === "school_clinic_children" && !row.id) row.id = childId;
              sourceRows().push(row);
              return [row];
            }
            return rows;
          };
          const builder: any = {
            select: () => builder,
            eq: (column: string, value: unknown) => {
              filters.set(column, value);
              return builder;
            },
            in: (column: string, values: unknown[]) => {
              inFilters.set(column, values);
              return builder;
            },
            is: () => builder,
            order: () => builder,
            limit: (value: number) => {
              rowLimit = value;
              return builder;
            },
            insert: (value: Record<string, unknown>) => {
              operation = "insert";
              payload = value;
              return builder;
            },
            update: (value: Record<string, unknown>) => {
              operation = "update";
              payload = value;
              return builder;
            },
            maybeSingle: async () => ({ data: applyMutation()[0] ?? null, error: null }),
            single: async () => ({ data: applyMutation()[0] ?? null, error: null }),
            then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
              Promise.resolve({ data: applyMutation(), error: null }).then(resolve, reject),
          };
          return builder;
        },
        rpc: async (name: string, args: Record<string, unknown>) => {
          rpcCalls.push({ name, args });
          if (name === "save_organization_class") {
            const existing = args.p_class_id
              ? classRows.find((row) => row.id === args.p_class_id && row.organization_id === args.p_organization_id)
              : undefined;
            const row = existing ?? {
              id: "99999999-9999-4999-8999-999999999999",
              organization_id: args.p_organization_id,
              created_at: "2026-12-02T00:00:00.000Z",
            };
            Object.assign(row, {
              name: args.p_name,
              normalized_name: String(args.p_name).trim().replace(/\s+/gu, " ").toLocaleLowerCase("he"),
              kind: args.p_kind,
              school_year: args.p_school_year,
              is_active: args.p_is_active,
              updated_at: "2026-12-02T00:00:00.000Z",
            });
            if (!existing) classRows.push(row);
            return { data: row, error: null };
          }
          return { data: null, error: null };
        },
      };

  mocks.createClient.mockImplementation((_url: string, key: string) => client(key));

  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    req.log = { error: (...args: unknown[]) => logs.push(args) };
    next();
  });
  app.use(schoolClinicRouter);
  const server = app.listen(0);
  const request = async (path: string, options: {
    method?: string;
    body?: Record<string, unknown>;
    query?: string;
  } = {}) => {
    const address = server.address() as { port: number };
    const query = options.query || "";
    return fetch(`http://127.0.0.1:${address.port}${path}${query}`, {
      method: options.method ?? "GET",
      headers: {
        Authorization: "Bearer test-token",
        "x-organization-id": organizationId,
        ...(options.body ? { "content-type": "application/json" } : {}),
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    });
  };

  return { request, server, classRows, childRows, rpcCalls, logs };
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("managed organization classes routes", () => {
  it("lists organization-scoped classes, including an empty class for managers", async () => {
    const api = setupApi();
    try {
      const response = await api.request("/school-clinic/classes", { query: `?organization_id=${organizationId}` });
      const body = await response.json();
      expect(response.status, `${JSON.stringify(body)} ${JSON.stringify(api.logs)}`).toBe(200);
      expect(body.setupRequired).toBe(false);
      expect(body.classes.map((item: any) => item.id)).toEqual([managerClassId]);
    } finally {
      await new Promise<void>((resolve) => api.server.close(() => resolve()));
    }
  });

  it("allows a manager to create a class and rejects a therapist", async () => {
    const api = setupApi();
    try {
      const response = await api.request("/school-clinic/classes", {
        method: "POST",
        body: { name: "כיתה חדשה", kind: "class", schoolYear: "2026-2027" },
      });
      const body = await response.json();
      expect(response.status, `${JSON.stringify(body)} ${JSON.stringify(api.logs)}`).toBe(201);
      expect(body.class.name).toBe("כיתה חדשה");
      expect(body.class.schoolYear).toBe("2026-2027");
      expect(api.rpcCalls.some((call) => call.name === "save_organization_class")).toBe(true);
    } finally {
      await new Promise<void>((resolve) => api.server.close(() => resolve()));
    }

    const memberApi = setupApi("therapist");
    try {
      const response = await memberApi.request("/school-clinic/classes", {
        method: "POST",
        body: { name: "לא מורשה" },
      });
      expect(response.status).toBe(403);
      expect(memberApi.rpcCalls).toHaveLength(0);
    } finally {
      await new Promise<void>((resolve) => memberApi.server.close(() => resolve()));
    }
  });

  it("allows managers to rename and archive classes, while denying class edits to therapists", async () => {
    const api = setupApi();
    try {
      const renameResponse = await api.request(`/school-clinic/classes/${managerClassId}`, {
        method: "PATCH",
        body: { name: "גן מעודכן", schoolYear: "2026-2027" },
      });
      const renamed = await renameResponse.json();
      expect(renameResponse.status, JSON.stringify(renamed)).toBe(200);
      expect(renamed.class.name).toBe("גן מעודכן");
      expect(renamed.class.schoolYear).toBe("2026-2027");

      const archiveResponse = await api.request(`/school-clinic/classes/${managerClassId}`, {
        method: "PATCH",
        body: { isActive: false },
      });
      const archived = await archiveResponse.json();
      expect(archiveResponse.status, JSON.stringify(archived)).toBe(200);
      expect(archived.class.isActive).toBe(false);
    } finally {
      await new Promise<void>((resolve) => api.server.close(() => resolve()));
    }

    const memberApi = setupApi("therapist");
    try {
      const response = await memberApi.request(`/school-clinic/classes/${managerClassId}`, {
        method: "PATCH",
        body: { name: "לא מורשה" },
      });
      expect(response.status).toBe(403);
      expect(memberApi.rpcCalls).toHaveLength(0);
    } finally {
      await new Promise<void>((resolve) => memberApi.server.close(() => resolve()));
    }
  });

  it("saves the managed class id and mirrors its name on child updates", async () => {
    const api = setupApi();
    try {
      const response = await api.request(`/school-clinic/children/${childId}`, {
        method: "PATCH",
        body: {
          name: "ילד בדיקה",
          age: 6,
          classId: managerClassId,
          status: "פעיל",
        },
      });
      const body = await response.json();
      expect(response.status, JSON.stringify(body)).toBe(200);
      expect(body.child.classId).toBe(managerClassId);
      expect(body.child.className).toBe("גן א");
      expect(api.childRows[0].class_id).toBe(managerClassId);
      expect(api.childRows[0].class_name).toBe("גן א");
    } finally {
      await new Promise<void>((resolve) => api.server.close(() => resolve()));
    }
  });

  it("rejects a cross-organization class id and does not replace omitted assignments on child patch", async () => {
    const api = setupApi();
    try {
      const crossOrganizationResponse = await api.request(`/school-clinic/children/${childId}`, {
        method: "PATCH",
        body: {
          name: "ילד בדיקה",
          age: 6,
          classId: foreignClassId,
          status: "פעיל",
        },
      });
      expect(crossOrganizationResponse.status).toBe(400);
      expect(api.childRows[0].class_id).toBe(managerClassId);
      expect(api.rpcCalls.some((call) => call.name === "replace_school_clinic_child_assignments")).toBe(false);

      const unassignResponse = await api.request(`/school-clinic/children/${childId}`, {
        method: "PATCH",
        body: {
          name: "ילד בדיקה",
          age: 6,
          classId: null,
          status: "פעיל",
        },
      });
      expect(unassignResponse.status).toBe(200);
      expect(api.childRows[0].class_id).toBeNull();
      expect(api.rpcCalls.some((call) => call.name === "replace_school_clinic_child_assignments")).toBe(false);
    } finally {
      await new Promise<void>((resolve) => api.server.close(() => resolve()));
    }
  });
});
