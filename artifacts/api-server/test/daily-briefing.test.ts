import { readFile } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildDailyBriefingEmail,
  calculateTodayMeetingCount,
  getDailyBriefingLocalDate,
  generateUnsubscribeToken,
  hashUnsubscribeToken,
  isDailyBriefingDue,
  isProfileCreatedOnLocalDate,
} from "../src/lib/daily-briefing";

const previousSessionSecret = process.env.SESSION_SECRET;

afterEach(() => {
  if (previousSessionSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = previousSessionSecret;
});

describe("daily therapist briefings", () => {
  it("sends only in the configured Israel morning window and follows Jerusalem DST", () => {
    expect(isDailyBriefingDue(new Date("2026-11-10T04:29:00.000Z"))).toBe(false);
    expect(isDailyBriefingDue(new Date("2026-11-10T04:30:00.000Z"))).toBe(false);
    expect(isDailyBriefingDue(new Date("2026-11-10T04:59:00.000Z"))).toBe(false);
    expect(isDailyBriefingDue(new Date("2026-11-10T05:00:00.000Z"))).toBe(true);
    expect(isDailyBriefingDue(new Date("2026-11-10T08:00:00.000Z"))).toBe(false);
    expect(isDailyBriefingDue(new Date("2026-11-10T11:24:00.000Z"))).toBe(false);
    expect(isDailyBriefingDue(new Date("2026-06-10T03:59:00.000Z"))).toBe(false);
    expect(isDailyBriefingDue(new Date("2026-06-10T04:00:00.000Z"))).toBe(true);
    expect(getDailyBriefingLocalDate(new Date("2026-11-09T22:30:00.000Z"))).toBe("2026-11-10");
    expect(isDailyBriefingDue(new Date("2026-11-10T05:00:00.000Z"), "8")).toBe(false);
    expect(isDailyBriefingDue(new Date("2026-11-10T06:00:00.000Z"), "8")).toBe(true);
  });

  it("identifies profiles created on the Israel calendar day, including UTC date boundaries", () => {
    expect(isProfileCreatedOnLocalDate(
      "2026-11-09T22:30:00.000Z",
      "2026-11-10",
    )).toBe(true);
    expect(isProfileCreatedOnLocalDate(
      "2026-11-10T22:30:00.000Z",
      "2026-11-10",
    )).toBe(false);
    expect(isProfileCreatedOnLocalDate("invalid", "2026-11-10")).toBe(false);
  });

  it("counts today's calendar items without exposing patient data", () => {
    const meetings = calculateTodayMeetingCount(
      [
        {
          id: "child-private-id",
          schedule: [
            { day: "שלישי", occurrence_id: "slot-cancelled" },
            { day: "שלישי", occurrence_id: "slot-held" },
            { day: "רביעי", occurrence_id: "slot-other-day" },
          ],
        },
      ],
      [
        {
          child_id: "child-private-id",
          schedule_slot_id: "slot-cancelled",
          attendance_status: "cancelled",
        },
        {
          child_id: "child-private-id",
          schedule_slot_id: "slot-held",
          attendance_status: "held",
        },
        {
          child_id: "another-child",
          schedule_slot_id: "one-off",
          attendance_status: "scheduled",
        },
      ],
      2,
      "שלישי",
    );

    expect(meetings).toBe(4);
  });

  it("builds a branded RTL email containing only aggregate, non-clinical data", () => {
    const mail = buildDailyBriefingEmail({
      snapshot: {
        profileComplete: false,
        todayMeetings: 2,
        pendingDocumentation: 1,
        serviceUpdatesThisWeek: 1,
        homePracticePendingParents: 2,
      },
      unsubscribeUrl: "https://stepupapp.co/api/daily-briefing-unsubscribe?token=fake-token",
      appUrl: "https://stepupapp.co/",
      localDate: "2026-11-10",
    });

    expect(mail.subject).toContain("תקציר הבוקר");
    expect(mail.html).toContain('<html lang="he" dir="rtl">');
    expect(mail.html).toContain("סטטוס הפרופיל");
    expect(mail.html).toContain("2 מפגשים");
    expect(mail.html).toContain("1 תיעוד פתוח");
    expect(mail.html).toContain("2 משפחות עם קישור תרגול פעיל");
    expect(mail.html).toContain("עדכוני שירות כלליים");
    expect(mail.html).toContain("daily-briefing-unsubscribe");
    expect(mail.html).toContain("כניסה מאובטחת ל-StepUp");
    expect(mail.text).toContain("פרטים אישיים וקליניים זמינים רק לאחר כניסה מאובטחת");
    expect(mail.html).not.toMatch(/שם מטופל|אבחנה|הערות טיפול|child-private-id/i);
  });

  it("adds the compact PWA reminder only when the caller marks the recipient eligible", () => {
    const mail = buildDailyBriefingEmail({
      snapshot: {
        profileComplete: true,
        todayMeetings: 0,
        pendingDocumentation: 0,
        serviceUpdatesThisWeek: 0,
        homePracticePendingParents: 0,
      },
      unsubscribeUrl: "https://stepupapp.co/email-unsubscribe#token=preview",
      appUrl: "https://stepupapp.co/",
      localDate: "2026-11-10",
      includePwaReminder: true,
    });
    const withoutReminder = buildDailyBriefingEmail({
      snapshot: {
        profileComplete: true,
        todayMeetings: 0,
        pendingDocumentation: 0,
        serviceUpdatesThisWeek: 0,
        homePracticePendingParents: 0,
      },
      unsubscribeUrl: "https://stepupapp.co/email-unsubscribe#token=preview",
      appUrl: "https://stepupapp.co/",
      localDate: "2026-11-10",
    });

    expect(mail.html).toContain("STEPUP_COMPACT_PWA_INSTALL_REMINDER");
    expect(mail.text).toContain("https://stepupapp.co/install");
    expect(mail.text.indexOf("כדי להקל על העבודה שלכם")).toBeLessThan(
      mail.text.indexOf("לביטול התקציר היומי"),
    );
    expect(mail.html).toContain(
      "כדי להקל על העבודה שלכם — בלי לחפש את StepUp בכל פעם מחדש",
    );
    expect(mail.html).toContain('<span dir="ltr">Add to Home Screen</span>');
    expect(withoutReminder.html).not.toContain("STEPUP_COMPACT_PWA_INSTALL_REMINDER");
    expect(withoutReminder.text).not.toContain("https://stepupapp.co/install");
  });

  it("marks preview briefings as synthetic without presenting a working unsubscribe action", () => {
    const mail = buildDailyBriefingEmail({
      snapshot: {
        profileComplete: false,
        todayMeetings: 0,
        pendingDocumentation: 0,
        serviceUpdatesThisWeek: 0,
        homePracticePendingParents: 0,
      },
      unsubscribeUrl: "",
      appUrl: "https://stepupapp.co/",
      localDate: "2026-12-23",
      includePwaReminder: true,
      isPreview: true,
    });

    expect(mail.subject).toContain("תקציר הבוקר");
    expect(mail.html).toContain("הודעת בדיקה בלבד");
    expect(mail.text).toContain("הודעת בדיקה בלבד");
    expect(mail.html).not.toContain("לחצו כאן לביטול");
    expect(mail.text).not.toContain("לביטול התקציר היומי");
    expect(mail.text).toContain("https://stepupapp.co/install");
  });

  it("uses a stable per-user unsubscribe token but stores only its hash", () => {
    process.env.SESSION_SECRET = "test-session-secret-that-is-not-a-real-credential";
    const token = generateUnsubscribeToken("therapist-a");

    expect(token).toBe(generateUnsubscribeToken("therapist-a"));
    expect(token).not.toBe(generateUnsubscribeToken("therapist-b"));
    expect(hashUnsubscribeToken(token)).not.toBe(token);
    expect(hashUnsubscribeToken(token)).toMatch(/^[a-f0-9]{64}$/);
  });

  it("keeps delivery status and recipient data service-role only", async () => {
    const migration = await readFile(
      new URL("../../../supabase/migrations/20261110100000_daily_therapist_briefings.sql", import.meta.url),
      "utf8",
    );
    expect(migration).toContain("UNIQUE (user_id, local_date)");
    expect(migration).toContain("daily_briefing_unsubscribe_tokens");
    expect(migration).toContain("REVOKE ALL ON TABLE public.daily_briefing_deliveries FROM PUBLIC, anon, authenticated");
    expect(migration).toContain("GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.daily_briefing_deliveries TO service_role");
  });
});
