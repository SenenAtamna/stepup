import { describe, expect, it } from "vitest";
import { buildNewUserAlerts } from "@/hooks/use-system-alerts";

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
});
