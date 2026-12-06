import { describe, expect, it } from "vitest";
import type { AgreedGoal } from "@/lib/agreed-goals";
import {
  buildGoalProgressHistory,
  buildParentSessionMessage,
  buildWhatsAppShareUrl,
  getPrivateLastSessionGoalContext,
  getLastSessionGoalContext,
  getSmartMetricDefaults,
  buildSessionNoteDraftContext,
  CLINICAL_QUICK_TAGS,
  appendClinicalTag,
  latestGoalPracticeDates,
  latestGoalStatuses,
} from "@/lib/session-loop";

const goals: AgreedGoal[] = [
  { id: "goal-1", description: "ישתתף במשחק קבוצתי", profession: "גננת" },
  { id: "goal-2", description: "יבקש עזרה", profession: "קלינאות תקשורת" },
];

describe("60-second session loop helpers", () => {
  it("provides neutral shared tags that remain editable note text", () => {
    expect(CLINICAL_QUICK_TAGS).toEqual([
      "השתתפות פעילה במשימה",
      "נדרש תיווך להשלמת המשימה",
      "יוזמה עצמאית במהלך המפגש",
      "נדרשה הפסקה להתארגנות",
      "תורגלה מיומנות חדשה",
    ]);
    expect(appendClinicalTag("", CLINICAL_QUICK_TAGS[0])).toBe(CLINICAL_QUICK_TAGS[0]);
  });

  it("passes only the selected goals and session setting into the note draft", () => {
    expect(buildSessionNoteDraftContext("תיאור", [" מטרה ", ""], " מפגש קבוצתי ")).toEqual({
      notes: "תיאור",
      goals: ["מטרה"],
      sessionSetting: "מפגש קבוצתי",
    });
    expect(buildSessionNoteDraftContext("תיאור", [], "")).toEqual({
      notes: "תיאור",
      goals: [],
    });
  });

  it("derives quick chart metric defaults from selected goal statuses", () => {
    expect(getSmartMetricDefaults(["achieved"])).toEqual({
      cooperation: "מצוין",
      focus: "גבוה",
      progress: "משמעותית",
    });
    expect(getSmartMetricDefaults(["not_started", "in_progress"])).toEqual({
      cooperation: "טוב",
      focus: "בינוני",
      progress: "מתונה",
    });
    expect(getSmartMetricDefaults([])).toEqual({});
  });

  it("builds private and organization goal progress histories from saved sessions", () => {
    const privateHistory = buildGoalProgressHistory(goals, [
      {
        id: "private-session-1",
        date: "2026-11-14T09:00:00Z",
        observations: "**מטרות שנעבדו:** goal-1\n**התקדמות מטרות:** goal-1=in_progress",
      },
      {
        id: "private-session-2",
        date: "2026-11-15T09:00:00Z",
        observations: "**מטרות שנעבדו:** goal-1\n**התקדמות מטרות:** goal-1=achieved",
      },
      {
        id: "private-foreign-session",
        date: "2026-11-15T10:00:00Z",
        observations: "**מטרות שנעבדו:** foreign-goal\n**התקדמות מטרות:** foreign-goal=achieved",
      },
    ], "private");
    expect(privateHistory["goal-1"].map((entry) => entry.status)).toEqual(["in_progress", "achieved"]);
    expect(privateHistory["foreign-goal"]).toBeUndefined();

    const organizationSessions = [
      {
        id: "org-session-1",
        session_date: "2026-11-14",
        form_data: { worked_goals: [{ id: "goal-1", status: "in_progress" }] },
      },
      {
        id: "org-session-2",
        session_date: "2026-11-15",
        form_data: { worked_goals: [{ id: "goal-1", status: "achieved" }, { id: "unknown", status: "achieved" }] },
      },
    ];
    expect(latestGoalStatuses(goals, organizationSessions, "organization")).toEqual({ "goal-1": "achieved" });
    expect(latestGoalPracticeDates(goals, organizationSessions, "organization")).toEqual({
      "goal-1": "2026-11-15",
    });
  });

  it("returns the newest recorded goal and status for the session reminder", () => {
    const context = getLastSessionGoalContext(goals, [
      {
        id: "older-session",
        date: "2026-11-14",
        observations: "**מטרות שנעבדו:** goal-1\n**התקדמות מטרות:** goal-1=in_progress",
      },
      {
        id: "newer-session",
        date: "2026-11-15",
        form_data: { worked_goals: [{ id: "goal-2", status: "achieved" }] },
      },
    ], "organization");

    expect(context).toEqual({
      goalDescription: "יבקש עזרה",
      status: "achieved",
      date: "2026-11-15",
    });
  });

  it("uses private session context when the database row has no therapist_id", () => {
    const context = getPrivateLastSessionGoalContext(
      [goals[0]],
      [{
        id: "private-session-without-therapist-id",
        date: "2026-11-16",
        observations: "**מטרות שנעבדו:** goal-1\n**התקדמות מטרות:** goal-1=in_progress",
      }],
    );

    expect(context).toEqual({
      goalDescription: "ישתתף במשחק קבוצתי",
      status: "in_progress",
      date: "2026-11-16",
    });
  });

  it("creates a concise, editable parent message from saved session facts", () => {
    const message = buildParentSessionMessage({
      childName: "נועה",
      goals: [{ description: "ישתתף במשחק קבוצתי", status: "in_progress" }],
      metrics: { cooperation: "טוב", focus: "בינוני", progress: "מתונה" },
      sessionDescription: "נועה בחרה משחק תור והתמידה בפעילות.",
    });
    expect(message).toContain("נועה");
    expect(message).toContain("במפגש נצפה: נועה בחרה משחק תור והתמידה בפעילות.");
    expect(message).toContain("ישתתף במשחק קבוצתי");
    expect(message).toContain("בתהליך");
    expect(message).toContain("התקדמות במפגש: מתונה");
    expect(message).toContain("אפשר להמשיך לתרגל");
    expect(buildWhatsAppShareUrl(message)).toContain("https://wa.me/?text=");
    expect(decodeURIComponent(buildWhatsAppShareUrl(message).split("text=")[1])).toBe(message);
  });
});
