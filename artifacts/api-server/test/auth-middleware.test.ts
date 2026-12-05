import express, { type Request, type Response } from "express";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import {
  authorizeAdminCaller,
  createRequireAdmin,
  createRequireAuth,
  getAdminAuthenticatedContext,
  getAuthenticatedContext,
  isAdminProfile,
  type AuthMiddlewareDependencies,
} from "../src/middleware/auth";

const authenticatedUser = {
  id: "audit-user-id",
  app_metadata: {},
  user_metadata: {},
  aud: "authenticated",
  created_at: "2026-01-01T00:00:00.000Z",
} as User;

function createCaller(user: User | null): SupabaseClient {
  return {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user },
        error: null,
      })),
    },
  } as unknown as SupabaseClient;
}

function createAdmin(isAdmin: boolean): SupabaseClient {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    maybeSingle: vi.fn(async () => ({
      data: { is_admin: isAdmin },
      error: null,
    })),
  };
  return {
    from: vi.fn(() => query),
  } as unknown as SupabaseClient;
}

function createDependencies(options: {
  user?: User | null;
  isAdmin?: boolean;
} = {}): {
  dependencies: AuthMiddlewareDependencies;
  createCallerClient: ReturnType<typeof vi.fn>;
  createAdminClient: ReturnType<typeof vi.fn>;
} {
  const caller = createCaller(options.user === undefined ? authenticatedUser : options.user);
  const admin = createAdmin(options.isAdmin ?? true);
  const createCallerClient = vi.fn(() => caller);
  const createAdminClient = vi.fn(() => admin);
  return {
    dependencies: { createCallerClient, createAdminClient },
    createCallerClient,
    createAdminClient,
  };
}

function createTestApp(
  middleware: ReturnType<typeof createRequireAuth>,
  onAuthenticated: (req: Request, res: Response) => void,
) {
  const app = express();
  app.get("/protected", middleware, (req, res) => onAuthenticated(req, res));
  return app;
}

describe("shared API authentication middleware", () => {
  it("returns 401 without an authenticated caller", async () => {
    await expect(authorizeAdminCaller(createAdmin(true), null)).resolves.toMatchObject({
      ok: false,
      status: 401,
      error: "Unauthorized",
    });
  });

  it("returns 401 for an invalid caller session", async () => {
    await expect(
      authorizeAdminCaller(createAdmin(true), createCaller(null)),
    ).resolves.toMatchObject({
      ok: false,
      status: 401,
      error: "Unauthorized",
    });
  });

  it("returns 403 for a valid caller without the admin flag", async () => {
    await expect(
      authorizeAdminCaller(createAdmin(false), createCaller(authenticatedUser)),
    ).resolves.toMatchObject({
      ok: false,
      status: 403,
      error: "הפעולה מותרת למנהלים בלבד",
    });
  });

  it("returns the authenticated administrator for an authorized caller", async () => {
    await expect(
      authorizeAdminCaller(createAdmin(true), createCaller(authenticatedUser)),
    ).resolves.toMatchObject({
      ok: true,
      user: { id: authenticatedUser.id },
      userId: authenticatedUser.id,
    });
  });

  it("checks the admin flag through the shared profile lookup", async () => {
    const admin = createAdmin(true);

    await expect(isAdminProfile(admin, authenticatedUser.id)).resolves.toBe(true);
    expect(admin.from).toHaveBeenCalledWith("profiles");
  });

  it("rejects a profile lookup error instead of treating it as an admin decision", async () => {
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      maybeSingle: vi.fn(async () => ({
        data: null,
        error: new Error("profile lookup failed"),
      })),
    };
    const admin = {
      from: vi.fn(() => query),
    } as unknown as SupabaseClient;

    await expect(isAdminProfile(admin, authenticatedUser.id)).rejects.toThrow(
      "profile lookup failed",
    );
  });

  it("returns a Hebrew 401 without creating a Supabase client when no token is supplied", async () => {
    const setup = createDependencies();
    const app = createTestApp(createRequireAuth(setup.dependencies), (req, res) => {
      res.sendStatus(204);
    });

    const response = await request(app).get("/protected");

    expect(response.status).toBe(401);
    expect(response.body.error).toBe("יש להתחבר כדי להמשיך.");
    expect(setup.createCallerClient).not.toHaveBeenCalled();
  });

  it("returns 401 for an invalid session and does not reach the handler", async () => {
    const setup = createDependencies({ user: null });
    const app = createTestApp(createRequireAuth(setup.dependencies), (_req, res) => {
      res.sendStatus(204);
    });

    const response = await request(app)
      .get("/protected")
      .set("Authorization", "Bearer invalid-test-token");

    expect(response.status).toBe(401);
    expect(response.body.error).toBe("החיבור אינו תקף. יש להתחבר מחדש.");
    expect(setup.createCallerClient).toHaveBeenCalledTimes(1);
  });

  it("attaches a typed authenticated context for the downstream handler", async () => {
    const setup = createDependencies();
    const app = createTestApp(createRequireAuth(setup.dependencies), (req, res) => {
      const context = getAuthenticatedContext(req);
      res.status(200).json({
        userId: context.user.id,
        callerAttached: Boolean(context.caller),
      });
    });

    const response = await request(app)
      .get("/protected")
      .set("Authorization", "Bearer valid-test-token");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      userId: authenticatedUser.id,
      callerAttached: true,
    });
    expect(setup.createCallerClient).toHaveBeenCalledWith("Bearer valid-test-token");
  });

  it("returns 403 for an authenticated non-admin and stops before the handler", async () => {
    const setup = createDependencies({ isAdmin: false });
    const app = createTestApp(createRequireAdmin(setup.dependencies), (_req, res) => {
      res.sendStatus(204);
    });

    const response = await request(app)
      .get("/protected")
      .set("Authorization", "Bearer therapist-test-token");

    expect(response.status).toBe(403);
    expect(response.body.error).toBe("הפעולה מותרת למנהלים בלבד.");
    expect(setup.createAdminClient).toHaveBeenCalledTimes(1);
  });

  it("attaches a privileged client only after the database confirms admin status", async () => {
    const setup = createDependencies({ isAdmin: true });
    const app = createTestApp(createRequireAdmin(setup.dependencies), (req, res) => {
      const context = getAdminAuthenticatedContext(req);
      res.status(200).json({
        userId: context.user.id,
        adminAttached: Boolean(context.admin),
      });
    });

    const response = await request(app)
      .get("/protected")
      .set("Authorization", "Bearer admin-test-token");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      userId: authenticatedUser.id,
      adminAttached: true,
    });
  });
});
