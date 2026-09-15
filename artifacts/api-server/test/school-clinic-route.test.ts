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
});