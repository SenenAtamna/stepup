import express from "express";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  listUsers: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

import adminUsersRouter from "../src/routes/admin-users";

async function startRoute(isAdmin = true) {
  const admin = {
    auth: {
      admin: {
        listUsers: mocks.listUsers,
      },
    },
    from() {
      return {
        select() {
          return {
            eq() {
              return {
                maybeSingle: async () => ({
                  data: { is_admin: isAdmin },
                  error: null,
                }),
              };
            },
          };
        },
      };
    },
  };
  const caller = {
    auth: {
      getUser: async () => ({
        data: { user: { id: "admin-user-id" } },
      }),
    },
  };
  mocks.createClient.mockImplementation((_url: string, key: string) =>
    key === "service-role-key" ? admin : caller,
  );
  process.env.VITE_SUPABASE_URL = "https://supabase.example.test";
  process.env.VITE_SUPABASE_ANON_KEY = "anon-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";

  const app = express();
  app.use(adminUsersRouter);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("test server did not expose a port");
  }
  return {
    server,
    url: `http://127.0.0.1:${address.port}/admin/user-attributions`,
  };
}

async function stopServer(server: Server): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

describe("GET /admin/user-attributions", () => {
  let server: Server | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listUsers.mockResolvedValue({
      data: {
        users: [
          {
            id: "user-with-source",
            email: "not-returned@example.com",
            user_metadata: {
              full_name: "לא מוחזר",
              signup_attribution: {
                utm_source: "Meta",
                utm_campaign: "StepUp-Signups",
                utm_content: "Hebrew",
                utm_term: "clinical-search",
                landing_path: "/join",
                captured_at: "2026-12-12T09:00:00.000Z",
                email: "private@example.com",
              },
            },
          },
          {
            id: "user-without-source",
            user_metadata: { full_name: "ללא מקור" },
          },
        ],
      },
      error: null,
    });
  });

  afterEach(async () => {
    if (server) await stopServer(server);
    server = undefined;
  });

  it("returns only sanitized attribution for admin callers", async () => {
    const started = await startRoute();
    server = started.server;

    const response = await fetch(started.url, {
      headers: { Authorization: "Bearer admin-token" },
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.listUsers).toHaveBeenCalledWith({ page: 1, perPage: 1000 });
    expect(body).toEqual({
      attributions: [
        {
          user_id: "user-with-source",
          signupAttribution: {
            utm_source: "Meta",
            utm_campaign: "StepUp-Signups",
            utm_content: "Hebrew",
            landing_path: "/join",
            captured_at: "2026-12-12T09:00:00.000Z",
          },
        },
      ],
    });
    expect(JSON.stringify(body)).not.toContain("not-returned@example.com");
    expect(JSON.stringify(body)).not.toContain("private@example.com");
    expect(JSON.stringify(body)).not.toContain("clinical-search");
  });

  it("rejects non-admin callers before reading Auth metadata", async () => {
    const started = await startRoute(false);
    server = started.server;

    const response = await fetch(started.url, {
      headers: { Authorization: "Bearer therapist-token" },
    });

    expect(response.status).toBe(403);
    expect(mocks.listUsers).not.toHaveBeenCalled();
  });
});
