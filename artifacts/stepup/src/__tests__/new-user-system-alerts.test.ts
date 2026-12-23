import { describe, expect, it } from "vitest";
import {
  buildAiGenerationFailureAlerts,
  buildNewUserAlerts,
} from "@/hooks/use-system-alerts";

describe("new user system alerts", () => {
  const now = Date.parse("2026-10-19T12:00:00.000Z");

  it("creates a system alert for a recent approved signup without exposing email", () => {
    const alerts = buildNewUserAlerts(
      [
        {
          id: "request-1",
          user_id: "user-1",
          full_name: "מטפלת חדשה",
          profession: "ריפוי בעיסוק",
          status: "approved",
          created_at: "2026-10-19T09:30:00.000Z",
          verification_status: "awaiting_verification",
        },
      ],
      now,
    );

    expect(alerts).toEqual([
      {
        id: "new-user-request-1",
        type: "new_user",
        message: "נרשם משתמש חדש ל‑StepUp · ריפוי בעיסוק",
        target_id: "user-1",
        target_name: "מטפלת חדשה",
        created_at: "2026-10-19T09:30:00.000Z",
        is_read: false,
        verification_status: "awaiting_verification",
        whatsapp_allowed: false,
        whatsapp_phone_available: false,
        has_whatsapp_consent: false,
      },
    ]);
  });

  it("ignores pending, unlinked, old, and future records", () => {
    const alerts = buildNewUserAlerts(
      [
        {
          id: "pending",
          user_id: "user-1",
          full_name: "בקשה ממתינה",
          profession: null,
          status: "pending",
          created_at: "2026-10-19T09:30:00.000Z",
          verification_status: "awaiting_verification",
        },
        {
          id: "unlinked",
          user_id: null,
          full_name: "ללא חשבון",
          profession: null,
          status: "approved",
          created_at: "2026-10-19T09:30:00.000Z",
        },
        {
          id: "old",
          user_id: "user-2",
          full_name: "הרשמה ישנה",
          profession: null,
          status: "approved",
          created_at: "2026-09-01T09:30:00.000Z",
          verification_status: "awaiting_verification",
        },
        {
          id: "future",
          user_id: "user-3",
          full_name: "תאריך עתידי",
          profession: null,
          status: "approved",
          created_at: "2026-10-20T09:30:00.000Z",
          verification_status: "awaiting_verification",
        },
      ],
      now,
    );

    expect(alerts).toEqual([]);
  });

  it("keeps reviewed signups visible but omits dismissed signups", () => {
    const alerts = buildNewUserAlerts(
      [
        {
          id: "reviewed",
          user_id: "user-reviewed",
          full_name: "נבדקה",
          profession: null,
          status: "approved",
          created_at: "2026-10-19T09:30:00.000Z",
          alert_state: "reviewed",
          verification_status: "verified",
        },
        {
          id: "dismissed",
          user_id: "user-dismissed",
          full_name: "הוסרה",
          profession: null,
          status: "approved",
          created_at: "2026-10-19T09:30:00.000Z",
          alert_state: "dismissed",
          verification_status: "verified",
        },
      ],
      now,
    );

    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      id: "new-user-reviewed",
      is_read: true,
      alert_state: "reviewed",
    });
  });

  it("shows all technical AI failures without exposing clinical audit details", () => {
    const alerts = buildAiGenerationFailureAlerts(
      [{
        id: "failure-1",
        target_id: null,
        created_at: "2026-10-19T10:00:00.000Z",
        details: {
          task_type: "organization_parent_update",
          route: "/api/school-clinic/children/:childId/reports",
          status_code: 503,
          error_code: "provider_unavailable",
          model: "gpt-6-luna",
          used_fallback: true,
          clinical_text: "אין להציג את תוכן המטופל",
        },
      }],
      now,
    );

    expect(alerts).toEqual([{
      id: "ai-failure-failure-1",
      type: "ai_generation_failure",
      message: "כשל AI · עדכון הורים ארגוני · /api/school-clinic/children/:childId/reports · fallback כן · gpt-6-luna · provider_unavailable · HTTP 503",
      target_id: "",
      target_name: "שירות AI — עדכון הורים ארגוני",
      created_at: "2026-10-19T10:00:00.000Z",
      is_read: false,
    }]);
    expect(JSON.stringify(alerts)).not.toContain("אין להציג את תוכן המטופל");
  });

  it("labels HTTP 200 deterministic fallbacks separately from AI failures", () => {
    const alerts = buildAiGenerationFailureAlerts(
      [{
        id: "fallback-1",
        target_id: null,
        created_at: "2026-10-19T10:00:00.000Z",
        details: {
          category: "ai",
          task_type: "goal_recommendations",
          route: "/api/goal-recommendations",
          status_code: 200,
          error_code: "deterministic_fallback",
          model: "gpt-6-luna",
          used_fallback: true,
          bank_size: 18,
          raw_item_count: 2,
          valid_count: 0,
          fallback_reason_category: "out_of_range_indices",
        },
      }],
      now,
    );

    expect(alerts[0]).toMatchObject({
      type: "ai_fallback",
      message: expect.stringContaining("מעבר לגיבוי מובנה (Fallback)"),
      target_name: "שירות AI — המלצות מטרות",
    });
    expect(alerts[0]?.message).toContain("אינדקסים מחוץ לטווח");
  });

  it("shows generic API and client failures without requiring AI model metadata", () => {
    const alerts = buildAiGenerationFailureAlerts(
      [
        {
          id: "api-1",
          action: "system_failure",
          target_id: null,
          created_at: "2026-10-19T10:00:00.000Z",
          details: {
            category: "api",
            route: "/api/children/:id",
            error_code: "api_unhandled_error",
            suppressed_count: 3,
          },
        },
        {
          id: "client-1",
          action: "client_crash",
          target_id: null,
          created_at: "2026-10-19T10:00:00.000Z",
          details: {
            category: "client",
            route: "/api/child/:id",
            error_code: "react_boundary_error",
          },
        },
      ],
      now,
    );

    expect(alerts.map((alert) => alert.type)).toEqual(["system_failure", "client_crash"]);
    expect(alerts[0]?.message).toContain("3 מופעים הושתקו");
    expect(alerts[0]?.message).not.toContain("unknown");
    expect(JSON.stringify(alerts)).not.toMatch(/clinical|patient|email/i);
  });
});
