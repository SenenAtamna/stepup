import express from "express";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

import childrenRouter, { parseCreateChildBody } from "../src/routes/children";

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
        error: "החשבון החינמי מוגבל לעד 3 מטופלים פעילים. לשימוש ביותר מטופלים, פנו למנהל המערכת.",
        code: "child_limit_reached",
      });
      expect(createdCount).toBe(3);
    });
  });
});
