import { describe, expect, it } from "vitest";
import {
  applyGoalProgressUpdates,
  formatSessionSummaryForDisplay,
  formatGoalProgressLines,
  mergeGoalProgressIntoTrackingGoals,
  normalizeApprovedGoals,
  parseNotAssessedGoalIds,
  parseGoalProgress,
  parseWorkedGoalIds,
  readStoredParentSummary,
  stripWorkedGoalMarker,
  validateGoalProgressUpdates,
  withStoredParentSummary,
} from "@/lib/goal-progress";

describe("goal progress contract", () => {
  const goals = normalizeApprovedGoals([
    { id: "g1", description: "מטרה ראשונה", status: "not_started" },
    { id: "g2", description: "מטרה שנייה", status: "in_progress" },
  ]);

  it("normalizes legacy strings with stable IDs", () => {
    expect(normalizeApprovedGoals(["מטרה ישנה"])[0]).toMatchObject({
      id: "legacy-goal-0",
      description: "מטרה ישנה",
      status: "not_started",
    });
  });

  it("rejects unknown or malformed goal updates", () => {
    expect(validateGoalProgressUpdates(goals, ["foreign"], { foreign: "achieved" })).toEqual({
      ok: false,
      error: expect.any(String),
    });
    expect(validateGoalProgressUpdates(goals, ["g1"], { g1: "bad" as never })).toMatchObject({
      ok: false,
    });
  });

  it("round-trips session-linked goal IDs and statuses", () => {
    const line = formatGoalProgressLines([
      { goalId: "g1", status: "achieved" },
      { goalId: "g2", status: "in_progress" },
    ]);
    expect(parseWorkedGoalIds(line)).toEqual(["g1", "g2"]);
    expect(parseGoalProgress(line)).toEqual({ g1: "achieved", g2: "in_progress" });
  });

  it("keeps an unassessed selected goal out of goal progress updates and history", () => {
    const validation = validateGoalProgressUpdates(goals, ["g1"], { g1: "not_assessed" });
    expect(validation).toEqual({ ok: true, updates: [] });
    const marker = "**מטרות שנעבדו:** g1\n**מטרות שלא הוערכו:** g1";
    expect(parseNotAssessedGoalIds(marker)).toEqual(["g1"]);
    expect(parseGoalProgress(marker)).toEqual({});
  });

  it("stores a parent summary in the existing session note and restores it without exposing metadata", () => {
    const observations = withStoredParentSummary(
      "**מה הצליח היום:** השלים את המשימה",
      "היום תרגלנו עצמאות והילד/ה השלים/ה את המשימה.",
    );
    expect(readStoredParentSummary(observations)).toBe("היום תרגלנו עצמאות והילד/ה השלים/ה את המשימה.");
    expect(stripWorkedGoalMarker(observations)).toBe("**מה הצליח היום:** השלים את המשימה");

    const revised = withStoredParentSummary(observations, "נוסח מעודכן להורים");
    expect(readStoredParentSummary(revised)).toBe("נוסח מעודכן להורים");
    expect(revised.match(/STEPUP_PARENT_SUMMARY_V1/g)).toHaveLength(1);
  });

  it("renders session summary labels without raw markdown markers", () => {
    const display = formatSessionSummaryForDisplay(
      "**מה הצליח היום:** השלים את הפעילות\n**מטרות שנעבדו:** goal-1\n**הצעד הבא:** לתרגל שוב",
    );
    expect(display).toBe("מה הצליח היום: השלים את הפעילות\nהצעד הבא: לתרגל שוב");
    expect(display).not.toContain("**");
  });

  it("updates only approved goal records", () => {
    expect(
      applyGoalProgressUpdates(
        [
          { id: "g1", description: "א", status: "not_started" },
          { id: "g2", description: "ב", status: "not_started" },
        ],
        [{ goalId: "g1", status: "achieved" }],
      ),
    ).toEqual([
      { id: "g1", description: "א", status: "achieved" },
      { id: "g2", description: "ב", status: "not_started" },
    ]);
  });

  it("merges approved plan statuses into saved child tracking without dropping existing goals", () => {
    expect(mergeGoalProgressIntoTrackingGoals(
      [{ id: "legacy", description: "מטרה ישנה", status: "achieved" }],
      [{ id: "iep-goal", description: "מטרה חדשה" }],
      [{ goalId: "iep-goal", status: "in_progress" }],
    )).toEqual([
      { id: "legacy", description: "מטרה ישנה", status: "achieved" },
      { id: "iep-goal", description: "מטרה חדשה", status: "in_progress" },
    ]);
  });
});