import { describe, expect, it } from "vitest";
import { safeOrganizationSessionFormData } from "../src/lib/organization-session-form-data";

describe("organization session form data", () => {
  it("preserves selected goal IDs and only accepts known progress statuses", () => {
    expect(safeOrganizationSessionFormData({
      profession: "גננת",
      worked_goals: [
        { id: "approved-goal-1", description: "תשתתף בפעילות קבוצתית", status: "achieved" },
        { id: "approved-goal-2", description: "יבקש עזרה", status: "unexpected" },
      ],
    }).worked_goals).toEqual([
      { id: "approved-goal-1", description: "תשתתף בפעילות קבוצתית", status: "achieved" },
      { id: "approved-goal-2", description: "יבקש עזרה", status: "in_progress" },
    ]);
  });

  it("limits oversized or malformed goal entries safely", () => {
    const result = safeOrganizationSessionFormData({
      worked_goals: [
        { id: 4, description: "   ", status: "achieved" },
        { id: "goal", description: "א".repeat(600), status: "not_started" },
      ],
    });
    expect(result.worked_goals).toHaveLength(1);
    expect(result.worked_goals[0]).toMatchObject({
      id: "goal",
      status: "not_started",
    });
    expect(result.worked_goals[0].description).toHaveLength(500);
  });

  it("preserves a bounded TACHI annual-goal link with the selected objective", () => {
    expect(safeOrganizationSessionFormData({
      worked_goals: [{
        id: "tachi-plan-goal-objective",
        description: "תצטרף למשחק לאחר הזמנה אחת.",
        parent_goal: "תשתתף בפעילות חברתית.",
        status: "achieved",
      }],
    }).worked_goals).toEqual([{
      id: "tachi-plan-goal-objective",
      description: "תצטרף למשחק לאחר הזמנה אחת.",
      parent_goal: "תשתתף בפעילות חברתית.",
      status: "achieved",
    }]);
  });
});
