import { describe, expect, it } from "vitest";
import type { EcoPlan } from "@workspace/stepup-catalog/ecological-types";
import { buildOrganizationAgreedGoals } from "../src/lib/organization-agreed-goals";

describe("organization agreed goals", () => {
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
