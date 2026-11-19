import { describe, expect, it } from "vitest";
import { buildTachiPracticeSummary } from "../src/lib/tachi-practice-summary";

const agreedGoal = {
  id: "tachi-plan-1-goal-annual-1-objective-0",
  description: "ת.מ. תאתר פרט מפורש בטקסט.",
  profession: "מחנכת הכיתה",
  environment: "מסגרת הלמידה",
  successIndicator: "4 מתוך 5",
  sourceLabel: "תח״י",
  parentGoal: "תשפר הבנת הנקרא.",
  sourceTrack: "tachi" as const,
  sourcePlanId: "plan-1",
  sourceGoalId: "annual-1",
  sourceObjectiveId: "objective-1",
};

describe("TACHI DOCX practice summary", () => {
  it("joins active-pool UUIDs to source objective IDs and aggregates only linked team sessions", () => {
    const summary = buildTachiPracticeSummary({
      goals: [agreedGoal],
      activePoolGoals: [{
        id: "active-pool-uuid-1",
        source_track: "tachi",
        source_plan_id: "plan-1",
        source_goal_id: "annual-1",
        source_objective_id: "objective-1",
      }],
      sessions: [
        {
          session_date: "2027-01-05",
          note: "תרגול קודם",
          therapist_id: "team-1",
          form_data: { worked_goals: [{ id: "active-pool-uuid-1", description: agreedGoal.description, status: "in_progress" }] },
        },
        {
          session_date: "2027-01-12",
          note: "ניסתה לאתר פרט בעזרת סימון חזותי.",
          therapist_id: "team-2",
          form_data: { worked_goals: [
            { id: "active-pool-uuid-1", description: agreedGoal.description, status: "achieved" },
            { id: "active-pool-uuid-1", description: agreedGoal.description, status: "achieved" },
          ] },
        },
        {
          session_date: "2027-01-12",
          created_at: "2027-01-12T18:00:00.000Z",
          note: "בתרגול המאוחר ביקשה רמז אחד והשלימה בעצמה.",
          therapist_id: "team-1",
          form_data: { worked_goals: [{ id: "active-pool-uuid-1", description: agreedGoal.description, status: "in_progress" }] },
        },
        {
          session_date: "2027-01-14",
          note: "תיעוד של איש צוות שאינו משויך",
          therapist_id: "outside-team",
          form_data: { worked_goals: [{ id: "active-pool-uuid-1", description: agreedGoal.description, status: "achieved" }] },
        },
      ],
      activePersonIds: new Set(["team-1", "team-2"]),
      profileNameById: new Map([["team-1", "מחנכת הכיתה"], ["team-2", "מורת שילוב"]]),
    });

    expect(summary).toEqual([{
      parentGoal: "תשפר הבנת הנקרא.",
      objective: "ת.מ. תאתר פרט מפורש בטקסט.",
      sessionCount: 3,
      lastPracticeDate: "2027-01-12",
      lastStatus: "in_progress",
      lastNote: "בתרגול המאוחר ביקשה רמז אחד והשלימה בעצמה.",
      teamMemberNames: ["מחנכת הכיתה", "מורת שילוב"],
    }]);
  });
});
