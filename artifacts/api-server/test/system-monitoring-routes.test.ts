import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  recordAlert: vi.fn(),
  sendTestEmail: vi.fn(),
  adminContext: vi.fn(),
}));

vi.mock("../src/lib/system-alerts", () => ({
  recordSystemAlert: mocks.recordAlert,
  sendSystemAlertTestEmail: mocks.sendTestEmail,
  systemAlertExpectedErrorCodes: new Set(["child_access_denied", "exhausted"]),
}));
vi.mock("../src/middleware/auth", () => ({
  requireAdmin: (_req: unknown, _res: unknown, next: () => void) => next(),
  getAdminAuthenticatedContext: mocks.adminContext,
}));

import systemMonitoringRouter from "../src/routes/system-monitoring";

function createApp() {
  const app = express();
  app.use(express.json());
  app.use(systemMonitoringRouter);
  return app;
}

describe("system monitoring routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.recordAlert.mockResolvedValue(true);
    mocks.sendTestEmail.mockResolvedValue("sent");
  });

  it("accepts only safe client crash metadata and masks patient identifiers", async () => {
    const app = createApp();
    const response = await request(app).post("/client-crashes").send({
      route: "/child/550e8400-e29b-41d4-a716-446655440000",
      boundary: "route",
    });
    expect(response.status).toBe(202);
    expect(mocks.recordAlert).toHaveBeenCalledWith({
      category: "client",
      route: "/child/550e8400-e29b-41d4-a716-446655440000",
      errorCode: "react_boundary_error",
    });

    const rejected = await request(app).post("/client-crashes").send({
      route: "/admin",
      boundary: "route",
      message: "תוכן שגיאה אישי",
    });
    expect(rejected.status).toBe(400);
    expect(JSON.stringify(rejected.body)).not.toContain("תוכן שגיאה אישי");
    expect(mocks.recordAlert).toHaveBeenCalledOnce();
  });

  it("applies a low public crash-report rate limit", async () => {
    const app = createApp();
    const responses = [];
    for (let index = 0; index < 6; index += 1) {
      responses.push(await request(app).post("/client-crashes").send({
        route: "/",
        boundary: "app",
      }));
    }
    expect(responses.map((response) => response.status)).toEqual([202, 202, 202, 429, 429, 429]);
  });

  it("returns aggregate health counts without user-level identifiers", async () => {
    const jobs = [
      { created_at: new Date().toISOString(), status: "done", error_code: null, therapist_id: "private-id" },
      { created_at: new Date().toISOString(), status: "error", error_code: "child_access_denied" },
      { created_at: new Date(Date.now() - 30 * 60_000).toISOString(), status: "running", error_code: null },
    ];
    const auditRows = [{ created_at: new Date().toISOString(), action: "system_failure", target_id: "private-id" }];
    mocks.adminContext.mockReturnValue({
      admin: {
        from: (table: string) => {
          const rows = table === "ai_generation_jobs" ? jobs : auditRows;
          const builder: Record<string, unknown> = {};
          Object.assign(builder, {
            select: () => builder,
            gte: () => builder,
            in: () => builder,
            limit: () => builder,
            then: (resolve: (value: unknown) => unknown) => Promise.resolve(resolve({ data: rows, error: null })),
          });
          return builder;
        },
      },
    });
    const response = await request(createApp()).get("/admin/system-health");
    expect(response.status).toBe(200);
    expect(response.body.last24Hours).toMatchObject({
      successful: 1,
      prerequisites: 1,
      systemFailures: 1,
      stuck: 1,
    });
    expect(JSON.stringify(response.body)).not.toContain("private-id");
  });

  it("sends the test email only through the administrator-protected route", async () => {
    mocks.adminContext.mockReturnValue({ user: { id: "admin-id" }, admin: {} });
    const response = await request(createApp()).post("/admin/system-alerts/test-email").send({});
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ success: true });
    expect(mocks.sendTestEmail).toHaveBeenCalledWith("admin-id");
  });

  it("records allowlisted client AI timeout telemetry and rejects unknown routes or extra fields", async () => {
    const app = createApp();
    const accepted = await request(app).post("/client-ai-timeouts").send({
      route: "/api/generate-smart-content",
    });
    expect(accepted.status).toBe(202);
    expect(mocks.recordAlert).toHaveBeenCalledWith({
      category: "client",
      route: "/api/generate-smart-content",
      errorCode: "client_ai_request_timeout",
    });

    const rejectedRoute = await request(app).post("/client-ai-timeouts").send({
      route: "/api/unknown-route",
    });
    expect(rejectedRoute.status).toBe(400);

    const rejectedExtra = await request(app).post("/client-ai-timeouts").send({
      route: "/api/goal-recommendations",
      clinicalNote: "פרט אישי",
    });
    expect(rejectedExtra.status).toBe(400);
    expect(mocks.recordAlert).toHaveBeenCalledTimes(1);
  });
});
