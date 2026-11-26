import { describe, expect, it } from "vitest";
import {
  chooseSessionPreparationGoal,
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
});
