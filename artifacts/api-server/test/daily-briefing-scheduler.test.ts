import express from "express";
import request from "supertest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sendEmailViaProvider: vi.fn(),
}));

vi.mock("../src/lib/email-delivery", () => ({
  isEmailDeliveryDisabled: () => false,
  sendEmailViaProvider: mocks.sendEmailViaProvider,
}));
import {
  isDailyBriefingDue,
  isSaturdayInIsrael,
  runDailyTherapistBriefings,
} from "../src/lib/daily-briefing";
import { createInternalScheduledJobsRouter } from "../src/routes/internal-scheduled-jobs";
import { runDueAdminEmailCampaigns } from "../src/routes/admin-email-messages";

const therapistId = "11111111-1111-4111-8111-111111111111";

function makeDatabase(options: {
  email?: string;
  profileCreatedAt?: string;
  emailConfirmed?: boolean;
} = {}) {
  const preferences = new Map<string, Record<string, unknown>>();
  const tokens = new Map<string, string>();
  const deliveries = new Map<string, Record<string, any>>();
  let nextId = 0;
  const deliveryKey = (userId: string, date: string) => `${userId}:${date}`;
  const therapist = {
    id: therapistId,
    created_at: options.profileCreatedAt ?? "2020-01-01T00:00:00.000Z",
    email: options.email ?? "daily-briefing-test@example.test",
    full_name: "בדיקת תזמון",
    profession: "ריפוי בעיסוק",
    subscription_status: "free",
    organization_role: null,
    is_admin: false,
  };
  const campaignId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const campaignAdminId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const campaignClaims = { due: 0, finished: 0 };

  const admin = {
    auth: {
      admin: {
        getUserById: async (id: string) => ({
          data: {
            user: id === therapistId
              ? {
                  id,
                  email: therapist.email,
                  email_confirmed_at: options.emailConfirmed === false
                    ? null
                    : "2026-01-01T00:00:00.000Z",
                }
              : null,
          },
          error: null,
        }),
        listUsers: async () => ({ data: { users: [] }, error: null }),
      },
    },
    rpc: async (name: string) => {
      if (name === "claim_due_admin_email_campaign") {
        campaignClaims.due += 1;
        return {
          data: campaignClaims.due === 1
            ? [{
                campaign_id: campaignId,
                admin_id: campaignAdminId,
                recipient_count: 1,
                subject: "עדכון בדיקה",
                content: "תוכן בדיקה שאינו נשלח בפועל",
              }]
            : [],
          error: null,
        };
      }
      if (name === "finish_admin_email_campaign") {
        campaignClaims.finished += 1;
        return {
          data: { status: "completed", sent: 1, failed: 0, skipped: 0 },
          error: null,
        };
      }
      return { data: null, error: null };
    },
    from(table: string) {
      const filters: Record<string, unknown> = {};
      let operation: "select" | "insert" | "update" | "upsert" = "select";
      let values: Record<string, unknown> = {};
      const query: any = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          filters[column] = value;
          return query;
        },
        in: (column: string, value: unknown[]) => {
          filters[column] = value;
          return query;
        },
        is: (column: string, value: unknown) => {
          filters[column] = value;
          return query;
        },
        limit: () => query,
        range: () => query,
        gte: () => query,
        lt: () => query,
        gt: () => query,
        insert: (insertValues: Record<string, unknown>) => {
          operation = "insert";
          values = insertValues;
          return query;
        },
        update: (updateValues: Record<string, unknown>) => {
          operation = "update";
          values = updateValues;
          return query;
        },
        upsert: async (upsertValues: Record<string, unknown>) => {
          operation = "upsert";
          values = upsertValues;
          const userId = String(values.user_id);
          if (!preferences.has(userId)) preferences.set(userId, { ...values });
          return { error: null };
        },
        maybeSingle: async () => {
          if (table === "profiles") return { data: { profession: therapist.profession }, error: null };
          if (table === "daily_briefing_preferences") {
            return { data: preferences.get(String(filters.user_id)) ?? null, error: null };
          }
          if (table === "email_marketing_preferences") {
            return { data: null, error: null };
          }
          if (table === "admin_email_campaign_drafts") {
            return { data: null, error: null };
          }
          if (table === "daily_briefing_deliveries") {
            const row = filters.id
              ? [...deliveries.values()].find((candidate) => candidate.id === filters.id)
              : deliveries.get(deliveryKey(String(filters.user_id), String(filters.local_date)));
            if (operation === "insert") {
              const key = deliveryKey(String(values.user_id), String(values.local_date));
              const created = {
                id: `delivery-${++nextId}`,
                ...values,
                attempt_count: 0,
                next_attempt_at: "2020-01-01T00:00:00.000Z",
                updated_at: new Date().toISOString(),
              };
              deliveries.set(key, created);
              return { data: structuredClone(created), error: null };
            }
            if (operation === "update") {
              const current = row;
              if (!current || (filters.status && current.status !== filters.status)) {
                return { data: null, error: null };
              }
              Object.assign(current, values);
              return { data: { id: current.id }, error: null };
            }
            return { data: row ? structuredClone(row) : null, error: null };
          }
          throw new Error(`unexpected maybeSingle on ${table}`);
        },
        then: (resolve: (result: any) => unknown, reject: (error: unknown) => unknown) => {
          let result: any = { data: [], count: 0, error: null };
          if (table === "profiles") result = { data: [therapist], error: null };
          else if (table === "children") result = { data: [], error: null };
          else if (table === "child_collaborators") result = { data: [], error: null };
          else if (table === "calendar_treatment_occurrences") result = { data: [], error: null };
          else if (table === "calendar_events") result = { data: null, count: 0, error: null };
          else if (table === "sessions") result = { data: null, count: 0, error: null };
          else if (table === "system_messages") result = { data: null, count: 0, error: null };
          else if (table === "daily_briefing_preferences") {
            const userIds = Array.isArray(filters.user_id) ? filters.user_id : null;
            result = {
              data: [...preferences.entries()]
                .filter(([id, preference]) =>
                  (!userIds || userIds.includes(id)) &&
                  (filters.enabled === undefined || preference.enabled === filters.enabled),
                )
                .map(([user_id]) => ({ user_id })),
              error: null,
            };
          } else if (table === "email_marketing_preferences") {
            result = { data: [], error: null };
          } else if (table === "admin_email_campaign_recipients") {
            result = { data: [], error: null };
          } else if (table === "daily_briefing_unsubscribe_tokens" && operation === "insert") {
            tokens.set(String(values.token_hash), String(values.user_id));
            result = { error: null };
          } else if (table === "daily_briefing_deliveries" && operation === "update") {
            const row = [...deliveries.values()].find((candidate) => candidate.id === filters.id);
            if (row) Object.assign(row, values);
            result = { error: null };
          }
          return Promise.resolve(result).then(resolve, reject);
        },
      };
      return query;
    },
  };
  return {
    admin: admin as any,
    deliveries,
    preferences,
    tokens,
    campaignClaims,
    campaignId,
  };
}

const originalEnv = {
  mailFrom: process.env.MAIL_FROM,
  sessionSecret: process.env.SESSION_SECRET,
  deliveryDisabled: process.env.EMAIL_DELIVERY_DISABLED,
  sendHour: process.env.DAILY_BRIEFING_SEND_HOUR,
  appUrl: process.env.APP_PUBLIC_URL,
  nodeEnv: process.env.NODE_ENV,
};

beforeEach(() => {
  vi.clearAllMocks();
  process.env.MAIL_FROM = "stepup-test@example.test";
  process.env.SESSION_SECRET = "test-session-secret-that-is-not-a-real-credential";
  process.env.APP_PUBLIC_URL = "https://stepupapp.co";
  delete process.env.EMAIL_DELIVERY_DISABLED;
  delete process.env.DAILY_BRIEFING_SEND_HOUR;
});

afterEach(() => {
  if (originalEnv.mailFrom === undefined) delete process.env.MAIL_FROM;
  else process.env.MAIL_FROM = originalEnv.mailFrom;
  if (originalEnv.sessionSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = originalEnv.sessionSecret;
  if (originalEnv.deliveryDisabled === undefined) delete process.env.EMAIL_DELIVERY_DISABLED;
  else process.env.EMAIL_DELIVERY_DISABLED = originalEnv.deliveryDisabled;
  if (originalEnv.sendHour === undefined) delete process.env.DAILY_BRIEFING_SEND_HOUR;
  else process.env.DAILY_BRIEFING_SEND_HOUR = originalEnv.sendHour;
  if (originalEnv.appUrl === undefined) delete process.env.APP_PUBLIC_URL;
  else process.env.APP_PUBLIC_URL = originalEnv.appUrl;
  if (originalEnv.nodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalEnv.nodeEnv;
});

describe("daily briefing scheduler", () => {
  it("sends normally on Friday morning in Israel", async () => {
    const database = makeDatabase();
    mocks.sendEmailViaProvider.mockResolvedValue({ ok: true, status: 200 });

    const result = await runDailyTherapistBriefings(
      database.admin,
      new Date("2026-12-25T06:00:00.000Z"),
    );

    expect(result).toEqual({ considered: 1, processed: 1 });
    expect(mocks.sendEmailViaProvider).toHaveBeenCalledTimes(1);
    expect([...database.deliveries.values()][0]).toMatchObject({
      local_date: "2026-12-25",
      status: "sent",
    });
  });

  it("skips Saturday morning before querying recipients or sending email", async () => {
    const from = vi.fn(() => {
      throw new Error("Saturday skip must happen before database access");
    });
    const admin = { from } as unknown as SupabaseClient;

    const result = await runDailyTherapistBriefings(
      admin,
      new Date("2026-12-26T06:00:00.000Z"),
    );

    expect(result).toEqual({
      considered: 0,
      processed: 0,
      skipped: true,
      reason: "saturday_disabled",
    });
    expect(from).not.toHaveBeenCalled();
    expect(mocks.sendEmailViaProvider).not.toHaveBeenCalled();
  });

  it("uses the Israel calendar date at both UTC Saturday boundaries", () => {
    const IsraeliSaturdayAfterMidnight = new Date("2026-12-25T22:30:00.000Z");
    const IsraeliSundayAfterMidnight = new Date("2026-12-26T22:30:00.000Z");

    expect(isSaturdayInIsrael(IsraeliSaturdayAfterMidnight)).toBe(true);
    expect(isSaturdayInIsrael(IsraeliSundayAfterMidnight)).toBe(false);
    expect(isDailyBriefingDue(IsraeliSaturdayAfterMidnight)).toBe(false);
    expect(isDailyBriefingDue(IsraeliSundayAfterMidnight)).toBe(false);
  });

  it("returns a clean HTTP 200 skip on Saturday without running the briefing job", async () => {
    const database = makeDatabase();
    const runDailyBriefings = vi.fn(async () => ({ considered: 1, processed: 1 }));
    const app = express();
    app.use("/api", createInternalScheduledJobsRouter({
      env: {
        SCHEDULER_CRON_SECRET:
          "test-only-scheduler-secret-that-is-not-a-credential",
      },
      createAdminClient: () => database.admin,
      runDailyBriefings,
      runEmailCampaigns: async () => 0,
      now: () => new Date("2026-12-26T06:00:00.000Z"),
    }));

    const response = await request(app)
      .post("/api/internal/run-scheduled-jobs")
      .set(
        "x-scheduler-secret",
        "test-only-scheduler-secret-that-is-not-a-credential",
      );

    expect(response.status).toBe(200);
    expect(response.body.jobs.daily_briefing).toEqual({
      status: "skipped",
      reason: "saturday_disabled",
      considered: 0,
      processed: 0,
    });
    expect(runDailyBriefings).not.toHaveBeenCalled();
    expect(mocks.sendEmailViaProvider).not.toHaveBeenCalled();
  });

  it("resumes the normal Sunday send without creating a Saturday backfill", async () => {
    const database = makeDatabase();
    mocks.sendEmailViaProvider.mockResolvedValue({ ok: true, status: 200 });

    const result = await runDailyTherapistBriefings(
      database.admin,
      new Date("2026-12-27T06:00:00.000Z"),
    );

    expect(result).toEqual({ considered: 1, processed: 1 });
    expect(mocks.sendEmailViaProvider).toHaveBeenCalledTimes(1);
    expect([...database.deliveries.values()].map((delivery) => delivery.local_date))
      .toEqual(["2026-12-27"]);
  });

  it("sends once for a local date and skips the already-sent delivery", async () => {
    const database = makeDatabase();
    mocks.sendEmailViaProvider.mockResolvedValue({ ok: true, status: 200 });
    const now = new Date("2026-11-10T06:00:00.000Z");

    await runDailyTherapistBriefings(database.admin, now);
    await runDailyTherapistBriefings(database.admin, now);

    expect(mocks.sendEmailViaProvider).toHaveBeenCalledTimes(1);
    expect(mocks.sendEmailViaProvider.mock.calls[0][0].body.to).toEqual([
      "daily-briefing-test@example.test",
    ]);
    expect(mocks.sendEmailViaProvider.mock.calls[0][0].headers["Idempotency-Key"])
      .toBe(`daily-briefing/${therapistId}/2026-11-10`);
    expect([...database.deliveries.values()][0]).toMatchObject({ status: "sent", attempt_count: 1 });
  });

  it("limits provider failures to three attempts and records a terminal failure", async () => {
    const database = makeDatabase();
    mocks.sendEmailViaProvider.mockResolvedValue({ ok: false, status: 503 });
    const firstAttempt = new Date("2026-11-10T06:00:00.000Z");

    await runDailyTherapistBriefings(database.admin, firstAttempt);
    await runDailyTherapistBriefings(database.admin, new Date(firstAttempt.getTime() + 6 * 60_000));
    await runDailyTherapistBriefings(database.admin, new Date(firstAttempt.getTime() + 37 * 60_000));
    await runDailyTherapistBriefings(database.admin, new Date(firstAttempt.getTime() + 38 * 60_000));

    expect(mocks.sendEmailViaProvider).toHaveBeenCalledTimes(3);
    expect([...database.deliveries.values()][0]).toMatchObject({
      status: "failed",
      attempt_count: 3,
      last_error: "provider_or_snapshot_failure",
    });
  });

  it("does not create or send a briefing to a therapist who signed up today in Israel", async () => {
    const database = makeDatabase({
      profileCreatedAt: "2026-11-10T00:15:00.000Z",
    });
    mocks.sendEmailViaProvider.mockResolvedValue({ ok: true, status: 200 });

    const result = await runDailyTherapistBriefings(
      database.admin,
      new Date("2026-11-10T06:00:00.000Z"),
    );

    expect(result).toEqual({ considered: 1, processed: 0 });
    expect(mocks.sendEmailViaProvider).not.toHaveBeenCalled();
    expect(database.deliveries.size).toBe(0);
  });

  it("does not create or send a briefing to an unverified account", async () => {
    const database = makeDatabase({ emailConfirmed: false });
    mocks.sendEmailViaProvider.mockResolvedValue({ ok: true, status: 200 });

    const result = await runDailyTherapistBriefings(
      database.admin,
      new Date("2026-11-10T06:00:00.000Z"),
    );

    expect(result).toEqual({ considered: 0, processed: 0 });
    expect(mocks.sendEmailViaProvider).not.toHaveBeenCalled();
    expect(database.deliveries.size).toBe(0);
  });

  it("does not run the morning scheduler after its Israel-time window", async () => {
    const database = makeDatabase();
    const result = await runDailyTherapistBriefings(
      database.admin,
      new Date("2026-11-10T11:24:00.000Z"),
    );

    expect(result).toEqual({ considered: 0, processed: 0 });
    expect(mocks.sendEmailViaProvider).not.toHaveBeenCalled();
    expect(database.deliveries.size).toBe(0);
  });

  it("does not send duplicates when the interval and protected endpoint overlap", async () => {
    const database = makeDatabase({ email: "scheduler-recipient@example.org" });
    mocks.sendEmailViaProvider.mockResolvedValue({ ok: true, status: 200 });
    process.env.NODE_ENV = "production";
    const now = new Date("2026-11-10T06:00:00.000Z");
    const app = express();
    app.use("/api", createInternalScheduledJobsRouter({
      env: {
        SCHEDULER_CRON_SECRET:
          "test-only-scheduler-secret-that-is-not-a-credential",
      },
      createAdminClient: () => database.admin,
      runDailyBriefings: (admin) => runDailyTherapistBriefings(admin, now),
      runEmailCampaigns: runDueAdminEmailCampaigns,
    }));

    const first = await request(app)
      .post("/api/internal/run-scheduled-jobs")
      .set(
        "x-scheduler-secret",
        "test-only-scheduler-secret-that-is-not-a-credential",
      );
    const second = await request(app)
      .post("/api/internal/run-scheduled-jobs")
      .set(
        "x-scheduler-secret",
        "test-only-scheduler-secret-that-is-not-a-credential",
      );

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body.jobs).toMatchObject({
      daily_briefing: { status: "completed", processed: 1 },
      scheduled_email_campaigns: { status: "completed", campaigns_processed: 1 },
    });
    expect(second.body.jobs).toMatchObject({
      daily_briefing: { status: "completed", processed: 1 },
      scheduled_email_campaigns: { status: "completed", campaigns_processed: 0 },
    });
    expect(mocks.sendEmailViaProvider).toHaveBeenCalledTimes(1);
    expect(mocks.sendEmailViaProvider.mock.calls[0][0].headers["Idempotency-Key"])
      .toBe(`daily-briefing/${therapistId}/2026-11-10`);
    expect(database.campaignClaims).toMatchObject({
      due: 2,
      finished: 1,
    });
  });
});
