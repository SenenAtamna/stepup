import { describe, expect, it } from "vitest";
import type { EcoPlan } from "@workspace/stepup-catalog/ecological-types";
import { buildOrganizationAgreedGoals } from "../src/lib/organization-agreed-goals";

describe("organization agreed goals", () => {
  it("exposes only short objectives from an approved, active-track TACHI plan", () => {
    const approvedPlan = {
      id: "plan-1",
      document_type: "tachi_inclusion_plan",
      school_year: "2026-2027",
      status: "approved",
      archived_at: null,
      author_id: "teacher-1",
      content: {
        repeatSections: {
          tachi_goals: [{
            id: "annual-goal-1",
            values: {
              annual_goal: "תצטרף לפעילות קבוצתית.",
              goal_responsible_person_id: "teacher-1",
              goal_responsible_role: "מחנכת / גננת",
            },
            objectives: [
              {
                id: "objective-1",
                values: {
                  objective: "תבחר פעילות מתוך שתי אפשרויות.",
                  success_criteria: "בארבע מתוך חמש הזדמנויות.",
                  timeframe: "עד דצמבר",
                  responsible_person_id: "therapist-1",
                  responsible_role: "צוות פרא־רפואי / טיפולי",
                },
              },
              {
                id: "objective-2",
                values: {
                  objective: "תישאר בפעילות שלוש דקות.",
                  success_criteria: "בארבע מתוך חמש הזדמנויות.",
                },
              },
            ],
          }],
        },
      },
    };
    const goals = buildOrganizationAgreedGoals({
      activeMemberIds: ["teacher-1", "therapist-1"],
      individualPlans: [],
      ecologicalPlans: [],
      tachiPlans: [
        approvedPlan,
        { ...approvedPlan, id: "draft-plan", status: "draft" },
        { ...approvedPlan, id: "submitted-plan", status: "submitted" },
        { ...approvedPlan, id: "archived-plan", archived_at: "2026-11-01T00:00:00Z" },
      ],
      memberProfessionById: { "therapist-1": "occupational_therapy" },
    });

    expect(goals).toHaveLength(2);
    expect(goals[0]).toEqual(expect.objectContaining({
      id: "tachi-plan-1-goal-annual-goal-1-0-objective-0",
      description: "תבחר פעילות מתוך שתי אפשרויות.",
      parentGoal: "תצטרף לפעילות קבוצתית.",
      profession: "ריפוי בעיסוק",
      sourceLabel: "תח״י",
      successIndicator: "בארבע מתוך חמש הזדמנויות. · עד דצמבר",
    }));
    expect(goals[1].description).toBe("תישאר בפעילות שלוש דקות.");
  });

  it("includes only submitted plans from active team members", () => {
    const goals = buildOrganizationAgreedGoals({
      activeMemberIds: ["teacher-1"],
      ecologicalPlans: [],
      individualPlans: [
        {
          id: "submitted-plan",
          document_type: "individual_discipline_tala",
          discipline_key: "kindergarten_teacher",
          status: "submitted",
          author_id: "teacher-1",
          content: {
            repeatSections: {
              discipline_goals: [{
                id: "goal-1",
                values: {
                  long_term_goal: "יצטרף לפעילות קבוצתית.",
                  primary_environment: "מפגש קבוצתי",
                  measurable_objectives: "ב־4 מתוך 5 הזדמנויות.",
                },
              }],
            },
          },
        },
        {
          id: "draft-plan",
          document_type: "individual_discipline_tala",
          discipline_key: "kindergarten_teacher",
          status: "draft",
          author_id: "teacher-1",
          content: {
            repeatSections: {
              discipline_goals: [{ values: { long_term_goal: "מטרה שטרם אושרה." } }],
            },
          },
        },
        {
          id: "inactive-plan",
          document_type: "individual_discipline_tala",
          discipline_key: "speech_language_therapy",
          status: "submitted",
          author_id: "former-therapist",
          content: {
            repeatSections: {
              discipline_goals: [{ values: { long_term_goal: "מטרה של איש צוות לא פעיל." } }],
            },
          },
        },
      ],
    });

    expect(goals).toEqual([expect.objectContaining({
      profession: "גננת",
      description: "יצטרף לפעילות קבוצתית.",
      environment: "מפגש קבוצתי",
      successIndicator: "ב־4 מתוך 5 הזדמנויות.",
      sourceLabel: "תל״א אישית",
    })]);
  });

  it("uses final ecological goals only when their source belongs to the active team", () => {
    const plan = {
      id: "eco-final",
      status: "final",
      content: {
        sources: [
          { id: "active-source", author_id: "teacher-1" },
          { id: "inactive-source", author_id: "former-therapist" },
        ],
        candidates: [
          {
            id: "active-candidate",
            profession: "kindergarten_teacher",
            goal: "ישתתף במפגש קבוצתי.",
            evidenceContributionIds: ["active-source"],
          },
          {
            id: "inactive-candidate",
            profession: "occupational_therapist",
            goal: "מטרה של איש צוות לא פעיל.",
            evidenceContributionIds: ["inactive-source"],
          },
        ],
        environments: [{ id: "circle", label: "מפגש קבוצתי" }],
        goals: [{
          candidateId: "active-candidate",
          environmentIds: ["circle"],
          evaluation: "ב־4 מתוך 5 הזדמנויות.",
          objectives: [],
        }, {
          candidateId: "inactive-candidate",
          environmentIds: ["circle"],
          evaluation: "מדד לא פעיל.",
          objectives: [],
        }],
      },
    } as unknown as EcoPlan;
    const draft = { ...plan, id: "eco-draft", status: "draft" } as EcoPlan;

    const goals = buildOrganizationAgreedGoals({
      activeMemberIds: ["teacher-1"],
      individualPlans: [],
      ecologicalPlans: [plan, draft],
    });

    expect(goals).toEqual([expect.objectContaining({
      description: "ישתתף במפגש קבוצתי.",
      environment: "מפגש קבוצתי",
      successIndicator: "ב־4 מתוך 5 הזדמנויות.",
      sourceLabel: "תל״א אקולוגית",
    })]);
    expect(goals[0].profession).toContain("גננת");
  });
});
