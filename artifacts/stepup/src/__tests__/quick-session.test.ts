import { describe, expect, it } from "vitest";
import {
  parseGoalProgress,
  parseWorkedGoalIds,
  mergeGoalProgressIntoTrackingGoals,
} from "@/lib/goal-progress";
import {
  buildQuickSessionInsert,
  buildQuickSessionObservations,
} from "@/lib/quick-session";
import { buildGoalProgressHistory } from "@/lib/session-loop";

describe("quick session persistence", () => {
  it("writes only live session columns and preserves goal progress markers", () => {
    const observations = buildQuickSessionObservations(
      "תרגלו המתנה לתור במשחק.",
      "great",
      [{ goalId: "goal-1", status: "in_progress" }],
    );
    const session = buildQuickSessionInsert({
      id: "session-1",
      childId: "child-1",
      date: "2026-11-17T09:15:00.000Z",
      observations,
    });

    expect(Object.keys(session)).toEqual(["id", "child_id", "date", "observations"]);
    expect(session.observations).toContain("תרגלו המתנה לתור במשחק.");
    expect(parseWorkedGoalIds(session.observations)).toEqual(["goal-1"]);
    expect(parseGoalProgress(session.observations)).toEqual({ "goal-1": "in_progress" });
    expect(
      buildGoalProgressHistory(
        [{ id: "goal-1", description: "המתנה לתור" }],
        [session],
        "private",
      )["goal-1"].map((event) => event.status),
    ).toEqual(["in_progress"]);
  });

  it("updates only the selected goal in the child's stored plan", () => {
    const storedGoals = [
      { id: "goal-1", description: "המתנה לתור", status: "not_started" },
      { id: "goal-2", description: "בקשת עזרה", status: "achieved" },
    ];
    const updated = mergeGoalProgressIntoTrackingGoals(
      storedGoals,
      [
        { id: "goal-1", description: "המתנה לתור" },
        { id: "goal-2", description: "בקשת עזרה" },
      ],
      [{ goalId: "goal-1", status: "in_progress" }],
    );

    expect(updated).toEqual([
      { id: "goal-1", description: "המתנה לתור", status: "in_progress" },
      { id: "goal-2", description: "בקשת עזרה", status: "achieved" },
    ]);
  });
});
