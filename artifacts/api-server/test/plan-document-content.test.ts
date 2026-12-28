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

  it("requires a complete SMART TAHI goal with exactly three measurable objectives on submission", () => {
    const domains = [
      "לימודי",
      "שפתי / תקשורתי",
      "רגשי / התנהגותי",
      "חברתי",
      "מוטורי / חושי",
      "כישורי חיים והתארגנות",
    ];
    const complete = validatePlanDocumentContent("tachi_inclusion_plan", {
      values: { evaluation_stage: "גיבוש תחילת שנה" },
      repeatSections: {
        functional_profile: domains.map((functional_domain, index) => ({
          id: `profile-${index}`,
          values: { functional_domain, strengths: "", support_focus: "" },
        })),
        tachi_goals: [{
          id: "goal-1",
          values: {
            goal_area: "חברתי והשתתפות בקבוצת השווים",
            annual_goal: "יצטרף למשחק עם קבוצת השווים.",
            class_curriculum_link: "השתתפות בפעילות חברתית במסגרת הלימודים.",
            goal_baseline: "נדרשת הזמנה ותיווך של מבוגר.",
            goal_success_criteria: "יצטרף ל־4 מתוך 5 הזדמנויות.",
            goal_timeframe: "עד הערכת הביניים",
            goal_responsible_role: "מחנכת / גננת",
            goal_responsible_person_id: "00000000-0000-4000-8000-000000000001",
          },
          objectives: Array.from({ length: 3 }, (_, index) => ({
            id: `objective-${index}`,
            values: {
              objective: `יעד קצר ${index + 1}`,
              success_criteria: "ב־4 מתוך 5 הזדמנויות",
              timeframe: "עד ינואר",
              accommodation_types: ["התאמה"],
              accommodations: "תמיכה חזותית במעבר.",
              responsible_role: "מחנכת / גננת",
              responsible_person_id: "00000000-0000-4000-8000-000000000001",
            },
          })),
        }],
      },
    }, { requireComplete: true });

    expect(complete.ok).toBe(true);
    if (complete.ok) {
      expect(complete.content.repeatSections?.tachi_goals?.[0].objectives).toHaveLength(3);
      expect(complete.content.repeatSections?.tachi_goals?.[0].values.annual_goal)
        .toBe("יצטרף למשחק עם קבוצת השווים.");
    }

    const incomplete = validatePlanDocumentContent("tachi_inclusion_plan", {
      values: { evaluation_stage: "גיבוש תחילת שנה" },
      repeatSections: {
        functional_profile: domains.map((functional_domain, index) => ({
          id: `profile-${index}`,
          values: { functional_domain },
        })),
        tachi_goals: [{
          id: "goal-1",
          values: {
            goal_area: "חברתי והשתתפות בקבוצת השווים",
            annual_goal: "יצטרף למשחק.",
            class_curriculum_link: "השתתפות חברתית.",
            goal_baseline: "נדרש תיווך.",
            goal_success_criteria: "4 מתוך 5",
            goal_timeframe: "עד ינואר",
          },
          objectives: [{
            id: "objective-1",
            values: { objective: "יעד קצר", success_criteria: "4 מתוך 5", timeframe: "עד ינואר" },
          }],
        }],
      },
    }, { requireComplete: true });
    expect(incomplete.ok).toBe(false);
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
    if (overarching.ok) {
      expect(overarching.content.repeatSections?.overarching_goals?.[0].id).toBe(goalId);
      expect(overarching.content.repeatSections?.overarching_goals?.[0].values.overarching_goal)
        .toBe("ישתתף באופן עצמאי בפעילויות היום.");
    }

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
