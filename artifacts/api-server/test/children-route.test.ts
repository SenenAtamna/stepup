import express from "express";
import { describe, expect, it, vi } from "vitest";
import { getFreeChildLimitMessage } from "@workspace/stepup-catalog";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

import childrenRouter, {
  parseCreateChildBody,
  parseUpdateChildBody,
} from "../src/routes/children";

async function withChildrenServer(
  rpc: (
    functionName: string,
    args: Record<string, unknown>,
  ) => Promise<unknown>,
  callback: (baseUrl: string) => Promise<void>,
) {
  process.env.VITE_SUPABASE_URL = "https://supabase.test";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
  mocks.createClient.mockReturnValue({
    auth: {
      getUser: async () => ({ data: { user: { id: "free-therapist" } }, error: null }),
    },
    rpc: (functionName: string, args: Record<string, unknown>) =>
      rpc(functionName, args),
  });

  const app = express();
  app.use(express.json());
  app.use(childrenRouter);
  const server = app.listen(0);
  try {
    const address = server.address() as { port: number };
    await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe("create-child API input", () => {
  it("normalizes a valid child payload", () => {
    expect(
      parseCreateChildBody({ name: "  יעל  ", age: "7", gender: "נקבה" }),
    ).toEqual({
      ok: true,
      value: { name: "יעל", age: 7, gender: "נקבה" },
    });
  });

  it("rejects invalid or out-of-range ages", () => {
    expect(parseCreateChildBody({ name: "יעל", age: 0 })).toMatchObject({
      ok: false,
    });
    expect(parseCreateChildBody({ name: "יעל", age: 151 })).toMatchObject({
      ok: false,
    });
  });

  it("requires a non-empty name", () => {
    expect(parseCreateChildBody({ name: "  ", age: 7 })).toMatchObject({
      ok: false,
    });
  });

  it("normalizes an organization assignment for updates", () => {
    expect(
      parseUpdateChildBody({
        name: "יעל",
        age: "7",
        gender: "נקבה",
        organization_id: " org-1 ",
      }),
    ).toEqual({
      ok: true,
      value: {
        name: "יעל",
        age: 7,
        gender: "נקבה",
        organizationId: "org-1",
      },
    });
  });

  it("treats an empty organization assignment as private work", () => {
    expect(
      parseUpdateChildBody({ name: "יעל", age: 7, organization_id: "" }),
    ).toEqual({
      ok: true,
      value: {
        name: "יעל",
        age: 7,
        gender: "זכר",
        organizationId: null,
      },
    });
  });

  it("allows three free-account creations and rejects only the fourth", async () => {
    let createdCount = 0;
    const rpc = async (
      functionName: string,
      args: Record<string, unknown>,
    ) => {
      expect(functionName).toBe("create_child_for_current_user");
      expect(args).toEqual({
        p_child_id: expect.any(String),
        p_name: expect.stringMatching(/^מטופל [1-4]$/),
        p_age: 7,
        p_gender: "זכר",
      });
      if (createdCount >= 3) {
        return {
          data: null,
          error: { message: "child_limit_reached" },
        };
      }
      createdCount += 1;
      return {
        data: [{ id: `child-${createdCount}`, name: args.p_name }],
        error: null,
      };
    };

    await withChildrenServer(rpc, async (baseUrl) => {
      for (let index = 1; index <= 3; index += 1) {
        const response = await fetch(`${baseUrl}/children`, {
          method: "POST",
          headers: {
            Authorization: "Bearer free-user-token",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ name: `מטופל ${index}`, age: 7 }),
        });

        expect(response.status).toBe(201);
        expect(await response.json()).toMatchObject({
          success: true,
          child: { id: `child-${index}` },
        });
      }

      const fourthResponse = await fetch(`${baseUrl}/children`, {
        method: "POST",
        headers: {
          Authorization: "Bearer free-user-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: "מטופל 4", age: 7 }),
      });

      expect(fourthResponse.status).toBe(409);
      expect(await fourthResponse.json()).toEqual({
        error: getFreeChildLimitMessage(),
        code: "child_limit_reached",
      });
      expect(createdCount).toBe(3);
    });
  });

  it("rejects assigning a patient to an unapproved organization", async () => {
    process.env.VITE_SUPABASE_URL = "https://supabase.test";
    process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
    const update = vi.fn();
    mocks.createClient.mockReturnValue({
      auth: {
        getUser: async () => ({ data: { user: { id: "therapist-1" } }, error: null }),
      },
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { organization_id: "approved-org", is_admin: false },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "organization_memberships") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  eq: () => ({
                    maybeSingle: async () => ({ data: null, error: null }),
                  }),
                }),
              }),
            }),
          };
        }
        return { update };
      },
    });

    const app = express();
    app.use(express.json());
    app.use(childrenRouter);
    const server = app.listen(0);
    try {
      const address = server.address() as { port: number };
      const response = await fetch(`http://127.0.0.1:${address.port}/children/child-1`, {
        method: "PATCH",
        headers: {
          Authorization: "Bearer therapist-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: "מטופל",
          age: 8,
          organization_id: "different-org",
        }),
      });

      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({
        error: "רק מנהל/ת הארגון יכול/ה לשייך מטופל/ת למסגרת הארגון.",
        code: "organization_manager_required",
      });
      expect(update).not.toHaveBeenCalled();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("does not let a system admin assign a child to an organization without manager membership", async () => {
    process.env.VITE_SUPABASE_URL = "https://supabase.test";
    process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
    const update = vi.fn();
    mocks.createClient.mockReturnValue({
      auth: {
        getUser: async () => ({ data: { user: { id: "admin-therapist-1" } }, error: null }),
      },
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { organization_id: null, is_admin: true },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "organization_memberships") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  eq: () => ({
                    maybeSingle: async () => ({ data: null, error: null }),
                  }),
                }),
              }),
            }),
          };
        }
        return { update };
      },
    });

    const app = express();
    app.use(express.json());
    app.use(childrenRouter);
    const server = app.listen(0);
    try {
      const address = server.address() as { port: number };
      const response = await fetch(`http://127.0.0.1:${address.port}/children/child-1`, {
        method: "PATCH",
        headers: {
          Authorization: "Bearer admin-therapist-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: "מטופל",
          age: 8,
          organization_id: "organization-1",
        }),
      });

      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({
        error: "רק מנהל/ת הארגון יכול/ה לשייך מטופל/ת למסגרת הארגון.",
        code: "organization_manager_required",
      });
      expect(update).not.toHaveBeenCalled();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe("private child records stay out of the organization tables", () => {
  it("creates a private child through the therapist-owned record only", async () => {
    const tables: string[] = [];
    process.env.VITE_SUPABASE_URL = "https://supabase.test";
    process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
    mocks.createClient.mockReturnValue({
      auth: {
        getUser: async () => ({ data: { user: { id: "private-therapist" } }, error: null }),
      },
      from: (table: string) => {
        tables.push(table);
        throw new Error(`private child route touched ${table}`);
      },
      rpc: async (functionName: string) => {
        expect(functionName).toBe("create_child_for_current_user");
        return { data: { id: "private-child", name: "ילד פרטי" }, error: null };
      },
    });
    const app = express();
    app.use(express.json());
    app.use(childrenRouter);
    const server = app.listen(0);
    try {
      const address = server.address() as { port: number };
      const response = await fetch(`http://127.0.0.1:${address.port}/children`, {
        method: "POST",
        headers: {
          Authorization: "Bearer private-therapist",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: "ילד פרטי", age: 6, gender: "זכר" }),
      });
      expect(response.status).toBe(201);
      expect(tables).toEqual([]);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
