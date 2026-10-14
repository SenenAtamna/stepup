import express from "express";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

import schoolClinicRouter from "../src/routes/school-clinic";

async function requestWorkspace(options: {
  auth?: boolean;
  user?: { id: string } | null;
  profile?: Record<string, unknown> | null;
}) {
  process.env.VITE_SUPABASE_URL = "https://supabase.test";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
  mocks.createClient.mockImplementation((_url: string, key: string) => {
    if (key === "anon-key") {
      return {
        auth: {
          getUser: async () => ({
            data: { user: options.user === undefined ? { id: "user-1" } : options.user },
            error: options.user === null ? new Error("invalid") : null,
          }),
        },
      };
    }
    return {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: options.profile ?? null, error: null }),
          }),
        }),
      }),
    };
  });

  const app = express();
  app.use(express.json());
  app.use(schoolClinicRouter);
  const server = app.listen(0);
  try {
    const address = server.address() as { port: number };
    return await fetch(`http://127.0.0.1:${address.port}/school-clinic/workspace`, {
      headers: options.auth === false ? {} : { Authorization: "Bearer test-token" },
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function requestWorkspaceWithOrganization(organization: {
  id: string;
  name: string;
  type: string;
  join_code?: string | null;
}, schemaError?: { table: string; error: { code: string; message: string } }) {
  const profile = {
    id: "user-1",
    full_name: "מנהלת הארגון",
    email: "manager@example.com",
    profession: "קלינאית תקשורת",
    organization_id: organization.id,
    organization_role: "manager",
    is_admin: false,
  };
  const membership = {
    user_id: "user-1",
    organization_id: organization.id,
    organization_role: "manager",
    status: "approved",
  };
  let updatedJoinCode: string | undefined;

  process.env.VITE_SUPABASE_URL = "https://supabase.test";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
  mocks.createClient.mockImplementation((_url: string, key: string) => {
    if (key === "anon-key") {
      return {
        auth: {
          getUser: async () => ({
            data: { user: { id: "user-1", email: profile.email } },
            error: null,
          }),
        },
      };
    }

    return {
      from: (table: string) => {
        const filters = new Map<string, unknown>();
        let updatePayload: Record<string, unknown> | null = null;
        const resolveRows = () => {
          if (table === "profiles") {
            return filters.has("id") && filters.get("id") !== profile.id ? [] : [profile];
          }
          if (table === "organization_memberships") {
            if (filters.has("user_id") && filters.get("user_id") !== membership.user_id) return [];
            if (filters.has("organization_id") && filters.get("organization_id") !== organization.id) return [];
            return [membership];
          }
          if (table === "organizations") {
            if (filters.has("id") && filters.get("id") !== organization.id) return [];
            return [{
              ...organization,
              ...(updatedJoinCode ? { join_code: updatedJoinCode } : {}),
            }];
          }
          return [];
        };
        const builder: any = {
          select: () => builder,
          eq: (column: string, value: unknown) => {
            filters.set(column, value);
            return builder;
          },
          in: () => builder,
          order: () => builder,
          limit: () => builder,
          update: (payload: Record<string, unknown>) => {
            updatePayload = payload;
            return builder;
          },
          upsert: () => builder,
          maybeSingle: async () => {
            const rows = resolveRows();
            return { data: rows[0] ?? null, error: null };
          },
          then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
            Promise.resolve().then(() => {
              if (table === "organizations" && updatePayload?.join_code) {
                updatedJoinCode = String(updatePayload.join_code);
              }
              if (schemaError?.table === table) {
                return { data: null, error: schemaError.error };
              }
              return { data: resolveRows(), error: null };
            }).then(resolve, reject),
        };
        return builder;
      },
    };
  });

  const app = express();
  app.use(express.json());
  app.use(schoolClinicRouter);
  const server = app.listen(0);
  try {
    const address = server.address() as { port: number };
    return {
      response: await fetch(`http://127.0.0.1:${address.port}/school-clinic/workspace?organization_id=${encodeURIComponent(organization.id)}`, {
        headers: { Authorization: "Bearer test-token" },
      }),
      getUpdatedJoinCode: () => updatedJoinCode,
    };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe("school/clinic workspace authorization", () => {
  it("rejects requests without a bearer token", async () => {
    const response = await requestWorkspace({ auth: false });
    expect(response.status).toBe(401);
  });

  it("rejects invalid sessions", async () => {
    const response = await requestWorkspace({ user: null });
    expect(response.status).toBe(401);
  });

  it("rejects a valid user without an organization", async () => {
    const response = await requestWorkspace({ profile: { id: "user-1", organization_id: null, is_admin: false } });
    expect(response.status).toBe(403);
  });

  it("asks a system admin to choose an organization before opening a workspace", async () => {
    const organizations = [
      { id: "org-a", name: "בית ספר א", type: "school", join_code: "SCHOOL01" },
      { id: "org-b", name: "קליניקה ב", type: "clinic", join_code: "CLINIC02" },
    ];
    const profile = {
      id: "admin-1",
      full_name: "מנהל מערכת",
      email: "admin@example.com",
      organization_id: "stale-org",
      organization_role: null,
      is_admin: true,
    };
    process.env.VITE_SUPABASE_URL = "https://supabase.test";
    process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
    mocks.createClient.mockImplementation((_url: string, key: string) => {
      if (key === "anon-key") {
        return {
          auth: {
            getUser: async () => ({ data: { user: { id: "admin-1" } }, error: null }),
          },
        };
      }
      return {
        from: (table: string) => {
          const filters = new Map<string, unknown>();
          const rows = () => {
            if (table === "profiles") return filters.get("id") === profile.id ? [profile] : [];
            if (table === "organization_memberships") return [];
            if (table === "organizations") return organizations;
            return [];
          };
          const builder: any = {
            select: () => builder,
            eq: (column: string, value: unknown) => {
              filters.set(column, value);
              return builder;
            },
            in: () => builder,
            order: () => builder,
            limit: () => builder,
            maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
            then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
              Promise.resolve({ data: rows(), error: null }).then(resolve, reject),
          };
          return builder;
        },
      };
    });

    const app = express();
    app.use(express.json());
    app.use(schoolClinicRouter);
    const server = app.listen(0);
    try {
      const address = server.address() as { port: number };
      const response = await fetch(`http://127.0.0.1:${address.port}/school-clinic/workspace`, {
        headers: { Authorization: "Bearer test-token" },
      });
      const body = await response.json();
      expect(response.status).toBe(409);
      expect(body.code).toBe("organization_selection_required");
      expect(body.organizations).toEqual(organizations);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe("school/clinic workspace organization join codes", () => {
  it("forwards an existing join code through the available-organizations list", async () => {
    const { response } = await requestWorkspaceWithOrganization({
      id: "org-with-code",
      name: "ארגון קיים",
      type: "school",
      join_code: "STAFF123",
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.organizations).toEqual([
      expect.objectContaining({ id: "org-with-code", join_code: "STAFF123" }),
    ]);
  });

  it("generates and returns a join code for a legacy organization", async () => {
    const { response, getUpdatedJoinCode } = await requestWorkspaceWithOrganization({
      id: "legacy-org",
      name: "ארגון ישן",
      type: "clinic",
      join_code: null,
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.organization.join_code).toEqual(expect.any(String));
    expect(body.organization.join_code).not.toBe("");
    expect(body.organizations).toEqual([
      expect.objectContaining({
        id: "legacy-org",
        join_code: body.organization.join_code,
      }),
    ]);
    expect(getUpdatedJoinCode()).toBe(body.organization.join_code);
  });
});

describe("school/clinic workspace schema setup errors", () => {
  it("keeps the organization workspace available while the new profile table is not installed", async () => {
    const { response } = await requestWorkspaceWithOrganization(
      { id: "org-profile-schema-missing", name: "ארגון בדיקה", type: "clinic" },
      {
        table: "school_clinic_child_profiles",
        error: {
          code: "PGRST205",
          message: "Could not find the table 'public.school_clinic_child_profiles' in the schema cache",
        },
      },
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.clinicalProfileSetupRequired).toBe(true);
    expect(body.clinicalProfiles).toEqual([]);
  });

  it.each([
    {
      table: "school_clinic_ieps",
      error: {
        code: "PGRST205",
        message: "Could not find the table 'public.school_clinic_ieps' in the schema cache",
      },
    },
    {
      table: "school_clinic_observations",
      error: {
        code: "42703",
        message: "column school_clinic_observations.observation_time does not exist",
      },
    },
  ])("returns a stable setup-required response for missing schema in $table", async ({ table, error }) => {
    const { response } = await requestWorkspaceWithOrganization(
      { id: "org-missing-schema", name: "ארגון בדיקה", type: "clinic" },
      { table, error },
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "נדרשת השלמת הגדרת הנתונים עבור תיקי הארגון. יש לפנות למנהל/ת המערכת.",
      code: "organization_schema_setup_required",
    });
  });
});