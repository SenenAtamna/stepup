import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createInternalScheduledJobsRouter } from "../src/routes/internal-scheduled-jobs";

const schedulerSecret = "test-only-scheduler-secret-that-is-not-a-credential";

function createTestApp(options: {
  secret?: string;
  createAdminClient?: ReturnType<typeof vi.fn>;
  runDailyBriefings?: ReturnType<typeof vi.fn>;
  runEmailCampaigns?: ReturnType<typeof vi.fn>;
} = {}) {
  const createAdminClient = options.createAdminClient ?? vi.fn(() => ({}));
  const runDailyBriefings = options.runDailyBriefings ??
    vi.fn().mockResolvedValue({ considered: 0, processed: 0 });
  const runEmailCampaigns = options.runEmailCampaigns ??
    vi.fn().mockResolvedValue(0);
  const app = express();
  app.use("/api", createInternalScheduledJobsRouter({
    env: options.secret === undefined
      ? {}
      : { SCHEDULER_CRON_SECRET: options.secret },
    createAdminClient,
    runDailyBriefings,
    runEmailCampaigns,
  }));
  return {
    app,
    createAdminClient,
    runDailyBriefings,
    runEmailCampaigns,
  };
}

describe("POST /api/internal/run-scheduled-jobs", () => {
  it("rejects requests without the secret and with an incorrect secret", async () => {
    const setup = createTestApp({ secret: schedulerSecret });

    const missingSecret = await request(setup.app)
      .post("/api/internal/run-scheduled-jobs");
    const incorrectSecret = await request(setup.app)
      .post("/api/internal/run-scheduled-jobs")
      .set("x-scheduler-secret", `${schedulerSecret}-incorrect`);

    expect(missingSecret.status).toBe(401);
    expect(incorrectSecret.status).toBe(401);
    expect(missingSecret.body.error).toBe("הבקשה אינה מורשית.");
    expect(incorrectSecret.body.error).toBe("הבקשה אינה מורשית.");
    expect(setup.createAdminClient).not.toHaveBeenCalled();
    expect(setup.runDailyBriefings).not.toHaveBeenCalled();
    expect(setup.runEmailCampaigns).not.toHaveBeenCalled();
  });

  it("fails closed when the scheduler secret is not configured", async () => {
    const setup = createTestApp();
    const response = await request(setup.app)
      .post("/api/internal/run-scheduled-jobs")
      .set("x-scheduler-secret", schedulerSecret);

    expect(response.status).toBe(503);
    expect(response.body.error).toBe("שירות התזמון אינו זמין כרגע.");
    expect(setup.createAdminClient).not.toHaveBeenCalled();
    expect(setup.runDailyBriefings).not.toHaveBeenCalled();
    expect(setup.runEmailCampaigns).not.toHaveBeenCalled();
  });

  it("runs both existing jobs and returns only aggregate results", async () => {
    const setup = createTestApp({
      secret: schedulerSecret,
      runDailyBriefings: vi.fn().mockResolvedValue({
        considered: 12,
        processed: 3,
      }),
      runEmailCampaigns: vi.fn().mockResolvedValue(2),
    });
    const response = await request(setup.app)
      .post("/api/internal/run-scheduled-jobs")
      .set("x-scheduler-secret", schedulerSecret);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: "completed",
      jobs: {
        daily_briefing: {
          status: "completed",
          considered: 12,
          processed: 3,
        },
        scheduled_email_campaigns: {
          status: "completed",
          campaigns_processed: 2,
        },
      },
    });
    expect(setup.createAdminClient).toHaveBeenCalledTimes(1);
    expect(setup.runDailyBriefings).toHaveBeenCalledTimes(1);
    expect(setup.runEmailCampaigns).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(response.body)).not.toContain(schedulerSecret);
  });

  it("returns a sanitized partial result if one job fails", async () => {
    const setup = createTestApp({
      secret: schedulerSecret,
      runDailyBriefings: vi.fn().mockRejectedValue(
        new Error(`private failure ${schedulerSecret}`),
      ),
      runEmailCampaigns: vi.fn().mockResolvedValue(1),
    });
    const response = await request(setup.app)
      .post("/api/internal/run-scheduled-jobs")
      .set("x-scheduler-secret", schedulerSecret);

    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      status: "partial",
      jobs: {
        daily_briefing: {
          status: "failed",
          error: "חלק מהמשימות לא הושלמו. אפשר לנסות שוב.",
        },
        scheduled_email_campaigns: {
          status: "completed",
          campaigns_processed: 1,
        },
      },
    });
    expect(JSON.stringify(response.body)).not.toContain(schedulerSecret);
  });
});
