import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
  from: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  sendEmail: vi.fn(),
  profileRows: [] as Array<{ id: string; email: string }>,
  recentAlert: null as null | { id: string; created_at: string; details: Record<string, unknown> },
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    from: (table: string) => {
      fixtures.from(table);
      const builder: Record<string, unknown> = {};
      Object.assign(builder, {
        select: () => builder,
        eq: () => builder,
        contains: () => builder,
        gte: () => builder,
        order: () => builder,
        limit: () => builder,
        maybeSingle: async () => ({ data: fixtures.recentAlert, error: null }),
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve(resolve({ data: fixtures.profileRows, error: null })),
        insert: (row: Record<string, unknown>) => {
          fixtures.insert(row);
          return {
            select: () => ({
              single: async () => ({ data: { id: "audit-1" }, error: null }),
            }),
          };
        },
        update: (row: Record<string, unknown>) => {
          fixtures.update(row);
          return { eq: async () => ({ error: null }) };
        },
      });
      return builder;
    },
    auth: {
      admin: {
        getUserById: async (id: string) => ({
          data: {
            user: {
              id,
              email: "admin@example.org",
              email_confirmed_at: "2026-01-01T00:00:00.000Z",
              banned_until: null,
              deleted_at: null,
            },
          },
          error: null,
        }),
      },
    },
  })),
}));

vi.mock("../src/lib/email-delivery", () => ({
  isEmailDeliveryDisabled: () => process.env.EMAIL_DELIVERY_DISABLED === "1",
  sendEmailViaProvider: fixtures.sendEmail,
}));
vi.mock("../src/lib/admin-email-template", () => ({
  buildAdminEmailHtml: (_subject: string, content: string) => `<html dir="rtl">${content}</html>`,
}));
vi.mock("../src/lib/logger", () => ({
  logger: { warn: vi.fn() },
}));

import {
  recordSystemAlert,
  resetSystemAlertsForTests,
  resolveAdminAlertRecipient,
  sendSystemAlertTestEmail,
} from "../src/lib/system-alerts";

describe("system alert reporting", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VITE_SUPABASE_URL", "https://supabase.invalid");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only-key");
    vi.stubEnv("EMAIL_DELIVERY_DISABLED", "1");
    fixtures.from.mockReset();
    fixtures.insert.mockReset();
    fixtures.update.mockReset();
    fixtures.sendEmail.mockReset().mockResolvedValue({ ok: true });
    fixtures.profileRows = [];
    fixtures.recentAlert = null;
    resetSystemAlertsForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetSystemAlertsForTests();
    vi.unstubAllEnvs();
  });

  it("persists only allowlisted metadata and counts suppressed duplicates", async () => {
    const event = {
      category: "api" as const,
      route: "/api/children/550e8400-e29b-41d4-a716-446655440000/private",
      statusCode: 500,
      errorCode: "api_unhandled_error",
    };
    expect(await recordSystemAlert(event)).toBe(true);
    expect(await recordSystemAlert(event)).toBe(false);

    const inserted = fixtures.insert.mock.calls[0]?.[0] as Record<string, unknown>;
    const insertedDetails = inserted.details as Record<string, unknown>;
    expect(inserted).toMatchObject({
      action: "system_failure",
      target_id: null,
      details: {
        category: "api",
        route: "/api/children/:id/private",
        error_code: "api_unhandled_error",
        suppressed_count: 0,
      },
    });
    expect(Object.keys(insertedDetails).sort()).toEqual([
      "category",
      "error_code",
      "fingerprint",
      "route",
      "status_code",
      "suppressed_count",
      "used_fallback",
    ]);
    expect(fixtures.update.mock.calls[0]?.[0]).toMatchObject({
      details: { suppressed_count: 1 },
    });
    expect(JSON.stringify(inserted)).not.toMatch(/550e8400|@|prompt|clinical|patient name/i);
  });

  it.each([
    { category: "api" as const, route: "/api/admin/items", statusCode: 403, errorCode: "forbidden" },
    { category: "ai" as const, route: "/api/generate-smart-content", statusCode: 503, errorCode: "exhausted" },
  ])("ignores expected permission, prerequisite, and quota failures", async (event) => {
    expect(await recordSystemAlert(event)).toBe(false);
    expect(fixtures.insert).not.toHaveBeenCalled();
  });

  it("deduplicates a prior event persisted before this process started", async () => {
    const event = {
      category: "client" as const,
      route: "/child/jane-smith",
      errorCode: "patient_jane_smith",
    };
    // The fingerprint is deterministic; first record it, then emulate a fresh
    // process while the previous audit entry remains in the 15-minute window.
    await recordSystemAlert(event);
    const row = fixtures.insert.mock.calls[0]?.[0] as Record<string, unknown>;
    const rowDetails = row.details as Record<string, unknown>;
    expect(rowDetails.route).toBe("/child/:id");
    expect(rowDetails.error_code).toBe("system_failure");
    expect(JSON.stringify(rowDetails)).not.toContain("jane");
    fixtures.recentAlert = {
      id: "audit-older",
      created_at: new Date().toISOString(),
      details: { ...rowDetails, suppressed_count: 4 },
    };
    resetSystemAlertsForTests();
    await recordSystemAlert(event);
    expect(fixtures.insert).toHaveBeenCalledTimes(1);
    expect(fixtures.update).toHaveBeenCalledWith({
      details: expect.objectContaining({ suppressed_count: 5 }),
    });
  });

  it("opens a new alert after the full 15-minute suppression window", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-22T12:00:00.000Z"));
    const event = {
      category: "api" as const,
      route: "/api/children/:childId",
      statusCode: 500,
      errorCode: "api_unhandled_error",
    };
    await recordSystemAlert(event);
    vi.advanceTimersByTime(15 * 60_000);
    await recordSystemAlert(event);
    expect(fixtures.insert).toHaveBeenCalledTimes(2);
  });

  it("resolves a confirmed active administrator as the fallback recipient", async () => {
    vi.stubEnv("ADMIN_ALERT_EMAIL", "");
    fixtures.profileRows = [{ id: "admin-id", email: "admin@example.org" }];
    const recipient = await resolveAdminAlertRecipient({
      from: () => ({
        select: () => ({
          eq: () => ({
            limit: async () => ({ data: fixtures.profileRows, error: null }),
          }),
        }),
      }),
      auth: {
        admin: {
          getUserById: async () => ({
            data: {
              user: {
                email: "admin@example.org",
                email_confirmed_at: "2026-01-01T00:00:00.000Z",
                banned_until: null,
                deleted_at: null,
              },
            },
            error: null,
          }),
        },
      },
    } as never);
    expect(recipient).toBe("admin@example.org");
  });

  it("sends the protected test email to the configured administrator only", async () => {
    vi.stubEnv("EMAIL_DELIVERY_DISABLED", "0");
    vi.stubEnv("ADMIN_ALERT_EMAIL", "ops@example.org");
    vi.stubEnv("MAIL_FROM", "alerts@stepupapp.co");
    expect(await sendSystemAlertTestEmail("admin-user")).toBe("sent");
    expect(fixtures.sendEmail).toHaveBeenCalledOnce();
    const request = fixtures.sendEmail.mock.calls[0]?.[0];
    expect(request.body.to).toEqual(["ops@example.org"]);
    expect(request.body.html).toContain('dir="rtl"');
    expect(JSON.stringify(request)).not.toMatch(/patient|therapist|clinical/i);
    expect(await sendSystemAlertTestEmail("admin-user")).toBe("rate_limited");
  });

  it("sends Hebrew alert email and an optional sanitized webhook asynchronously", async () => {
    vi.stubEnv("EMAIL_DELIVERY_DISABLED", "0");
    vi.stubEnv("ADMIN_ALERT_EMAIL", "ops@example.org");
    vi.stubEnv("MAIL_FROM", "alerts@stepupapp.co");
    vi.stubEnv("SYSTEM_ALERT_WEBHOOK_URL", "https://hooks.example.org/stepup");
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    await recordSystemAlert({
      category: "api",
      route: "/api/children/550e8400-e29b-41d4-a716-446655440000",
      statusCode: 500,
      errorCode: "api_unhandled_error",
    });
    await vi.waitFor(() => {
      expect(fixtures.sendEmail).toHaveBeenCalledOnce();
      expect(fetchMock).toHaveBeenCalledOnce();
    });
    const email = fixtures.sendEmail.mock.calls[0]?.[0];
    expect(email.body.to).toEqual(["ops@example.org"]);
    expect(email.body.subject).toContain("התראת מערכת");
    expect(email.body.html).toContain('dir="rtl"');
    const webhookPayload = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string);
    expect(webhookPayload.route).toBe("/api/children/:id");
    expect(JSON.stringify(webhookPayload)).not.toMatch(/550e8400|@|patient|clinical/i);
  });

  it("records soft fallbacks silently and emails only on the third matching event", async () => {
    vi.stubEnv("EMAIL_DELIVERY_DISABLED", "0");
    vi.stubEnv("ADMIN_ALERT_EMAIL", "ops@example.org");
    vi.stubEnv("MAIL_FROM", "alerts@stepupapp.co");
    const fallback = {
      category: "ai" as const,
      route: "/api/goal-recommendations",
      taskType: "goal_recommendations",
      model: "gpt-6-luna",
      statusCode: 200,
      errorCode: "deterministic_fallback",
      usedFallback: true,
      fallbackDiagnostics: {
        bankSize: 18,
        rawItemCount: 2,
        validCount: 0,
        fallbackReasonCategory: "out_of_range_indices" as const,
      },
    };

    expect(await recordSystemAlert(fallback)).toBe(true);
    expect(fixtures.sendEmail).not.toHaveBeenCalled();
    expect(await recordSystemAlert(fallback)).toBe(false);
    expect(fixtures.sendEmail).not.toHaveBeenCalled();
    expect(await recordSystemAlert(fallback)).toBe(false);
    await vi.waitFor(() => expect(fixtures.sendEmail).toHaveBeenCalledOnce());

    const inserted = fixtures.insert.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(inserted.details).toMatchObject({
      bank_size: 18,
      raw_item_count: 2,
      valid_count: 0,
      fallback_reason_category: "out_of_range_indices",
      fallback_email_threshold_reached: false,
    });
    expect(JSON.stringify(inserted)).not.toMatch(/goal text|patient|clinical|@/i);
    expect(fixtures.update.mock.calls.at(-1)?.[0]).toMatchObject({
      details: {
        suppressed_count: 2,
        fallback_email_threshold_reached: true,
      },
    });

    await recordSystemAlert(fallback);
    expect(fixtures.sendEmail).toHaveBeenCalledOnce();
  });
});
