import { describe, expect, it, vi } from "vitest";
import {
  chooseSessionPreparationGoal,
  loadSessionPreparationGoals,
  type SessionPreparationGoal,
} from "../src/lib/session-preparation-goals";

const goals: SessionPreparationGoal[] = [
  { id: "goal-a", description: "מטרה א", status: "in_progress" },
  { id: "goal-b", description: "מטרה ב", status: "not_started" },
  { id: "goal-c", description: "מטרה ג", status: "in_progress" },
];

describe("chooseSessionPreparationGoal", () => {
  it("selects one active approved goal and prefers goals not worked in recent sessions", () => {
    const selected = chooseSessionPreparationGoal(goals, [
      { observations: "**מטרות שנעבדו:** goal-a; goal-c" },
    ]);

    expect(selected).toEqual(goals[1]);
  });

  it("revisits the least recently worked goal when all goals appear in recent sessions", () => {
    const selected = chooseSessionPreparationGoal(goals, [
      { observations: "**מטרות שנעבדו:** goal-a" },
      { observations: "**מטרות שנעבדו:** goal-c" },
      { observations: "**מטרות שנעבדו:** goal-b" },
    ]);

    expect(selected).toEqual(goals[1]);
  });

  it("returns no approved goal when the approved-goal list is empty", () => {
    expect(chooseSessionPreparationGoal([], [])).toBeNull();
  });

  it("logs safe technical diagnostics when ai_reports fails and falls back to yearly_goals", async () => {
    const logFallback = vi.fn();
    const supabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              order: () => ({
                limit: async () => ({
                  data: null,
                  error: { code: "42501", message: "permission denied" },
                }),
              }),
            }),
          }),
        }),
      }),
    };

    const resolved = await loadSessionPreparationGoals(
      supabase,
      "child-1",
      {
        yearly_goals: [
          {
            id: "g1",
            description: "התלמיד יבצע רצף קצר של פעולות.",
            category: "מוטוריקה עדינה",
            objectives: ["יבצע שלב אחד לפי רצף חזותי."],
          },
        ],
      },
      "ריפוי בעיסוק",
      logFallback,
    );

    expect(logFallback).toHaveBeenCalledWith({
      stage: "session_preparation_goals_ai_reports",
      postgrestCode: "42501",
    });
    expect(resolved).toHaveLength(1);
    expect(resolved[0].id).toBe("g1");
    expect(resolved[0].description).toBe("התלמיד יבצע רצף קצר של פעולות.");
    expect(resolved[0].suggestedObjectives).toEqual(["יבצע שלב אחד לפי רצף חזותי."]);
  });
});
