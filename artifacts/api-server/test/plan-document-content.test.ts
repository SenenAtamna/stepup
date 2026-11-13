import { describe, expect, it } from "vitest";
import { validatePlanDocumentContent } from "@workspace/stepup-catalog/plan-documents";

describe("organization plan document content", () => {
  it("accepts an individual discipline plan with separately repeated, measurable goals", () => {
    const result = validatePlanDocumentContent("individual_discipline_tala", {
      values: {
        discipline_role: "קלינאי/ת תקשורת",
        service_delivery_model: ["התערבות בתוך מרחב הגן/הכיתה"],
        domain_strengths: "יוזם תקשורת במהלך משחק.",
      },
      repeatSections: {
        discipline_goals: [{
          id: "goal-1",
          values: {
            goal_domain_category: "תקשורת פרגמטית",
            long_term_goal: "יבקש להצטרף לפעילות קבוצתית.",
            measurable_objectives: "בארבע מתוך חמש הזדמנויות, עם רמז חזותי.",
          },
          fieldNotes: { measurable_objectives: "מבוסס על תצפית בחצר." },
        }],
      },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.content.values.discipline_role).toBe("קלינאי/ת תקשורת");
      expect(result.content.repeatSections?.discipline_goals).toHaveLength(1);
    }
  });

  it("rejects invented fields and options outside the approved JSON", () => {
    expect(validatePlanDocumentContent("individual_discipline_tala", {
      values: {
        discipline_role: "קלינאי/ת תקשורת",
        diagnosis: "שדה שלא מופיע בשאלון",
      },
    }).ok).toBe(false);

    expect(validatePlanDocumentContent("tachi_inclusion_plan", {
      values: { committee_reference_type: "זכאות שאינה מופיעה ברשימה" },
    }).ok).toBe(false);
  });

  it("accepts TAHI information and its own repeated goal section without mixing plan types", () => {
    const result = validatePlanDocumentContent("tachi_inclusion_plan", {
      values: {
        committee_reference_type: "לא תועד",
        student_strengths_and_interests: "אוהב/ת פעילות עם חברים.",
      },
      repeatSections: {
        tachi_goals: [{
          id: "tachi-goal-1",
          values: {
            goal_area: "חברתי והשתתפות בקבוצת השווים",
            annual_goal: "ישתתף במשחק עם קבוצת השווים.",
          },
        }],
      },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.content.repeatSections?.tachi_goals).toHaveLength(1);
      expect(result.content.values.discipline_role).toBeUndefined();
    }
  });

  it("keeps annual child-level goals separate and permits explicit links only in plan goal sections", () => {
    const goalId = "2de8d9f7-48ad-4c58-a8fd-3d2b6e8243da";
    const overarching = validatePlanDocumentContent("child_overarching_goals", {
      values: {},
      repeatSections: {
        overarching_goals: [{
          id: goalId,
          values: {
            goal_domain: "השתתפות ועצמאות",
            overarching_goal: "ישתתף באופן עצמאי בפעילויות היום.",
            evidence_basis: "תצפיות צוות במהלך השבוע.",
          },
        }],
      },
    });
    expect(overarching.ok).toBe(true);
    if (overarching.ok) expect(overarching.content.repeatSections?.overarching_goals?.[0].id).toBe(goalId);

    const linkedIndividual = validatePlanDocumentContent("individual_discipline_tala", {
      values: { discipline_role: "קלינאי/ת תקשורת" },
      repeatSections: {
        discipline_goals: [{
          id: "discipline-goal",
          linkedGoalIds: [goalId],
          values: { long_term_goal: "יפנה לעזרה בעת הצורך." },
        }],
      },
    });
    expect(linkedIndividual.ok).toBe(true);
    if (linkedIndividual.ok) expect(linkedIndividual.content.repeatSections?.discipline_goals?.[0].linkedGoalIds).toEqual([goalId]);

    expect(validatePlanDocumentContent("individual_discipline_tala", {
      values: { discipline_role: "קלינאי/ת תקשורת" },
      repeatSections: {
        discipline_goals: [{ id: "bad-link", linkedGoalIds: ["not-a-uuid"], values: {} }],
      },
    }).ok).toBe(false);
    expect(validatePlanDocumentContent("child_overarching_goals", {
      values: {},
      repeatSections: {
        overarching_goals: [{ id: "not-a-uuid", values: { overarching_goal: "מטרה" } }],
      },
    }).ok).toBe(false);
  });
});
