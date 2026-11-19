import { describe, expect, it } from "vitest";
import { buildActiveGoalPoolRows } from "../src/lib/active-goal-pool";

describe("active goal pool source projection", () => {
  const common = {
    organizationId: "org-1",
    childId: "child-1",
    actorId: "manager-1",
    schoolYear: "2026-2027",
    activeTrack: "ecological_tala" as const,
    activeMemberIds: ["teacher-1", "therapist-1"],
    memberProfessionById: {
      "teacher-1": "kindergarten_teacher",
      "therapist-1": "occupational_therapy",
    },
  };

  it("projects approved TACHI objectives with stable source keys and SMART metadata", () => {
    const input = {
      ...common,
      activeTrack: "tachi" as const,
      tachiPlans: [{
        id: "plan-tachi",
        document_type: "tachi_inclusion_plan",
        status: "approved",
        archived_at: null,
        author_id: "teacher-1",
        content: {
          repeatSections: {
            tachi_goals: [{
              id: "annual-1",
              values: { annual_goal: "תשתתף בפעילות קבוצתית." },
              objectives: [{
                id: "objective-1",
                values: {
                  objective: "יבחר פעילות בתוך דקה.",
                  success_criteria: "ב־4 מתוך 5 הזדמנויות.",
                  timeframe: "עד ינואר",
                  responsible_person_id: "therapist-1",
                  responsible_role: "מרפאה בעיסוק",
                  accommodations: "לוח חזותי",
                },
              }],
            }],
          },
        },
      }],
    };
    const rows = buildActiveGoalPoolRows(input);
    const repeatedRows = buildActiveGoalPoolRows(input);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      title: "יבחר פעילות בתוך דקה.",
      source_track: "tachi",
      source_plan_id: "plan-tachi",
      source_goal_id: "annual-1",
      source_objective_id: "objective-1",
      owner_therapist_id: "therapist-1",
      source_metadata: {
        sourceLabel: "תח״י",
        parentGoal: "תשתתף בפעילות קבוצתית.",
        successIndicator: "ב־4 מתוך 5 הזדמנויות.",
        timeframe: "עד ינואר",
        responsiblePersonId: "therapist-1",
        modifications: { details: "לוח חזותי" },
      },
    });
    expect(rows[0].source_key).toBe(repeatedRows[0].source_key);
  });

  it("projects final ecological short objectives with their environment and source profession", () => {
    const rows = buildActiveGoalPoolRows({
      ...common,
      ecologicalPlans: [{
        id: "plan-eco",
        status: "final",
        content: {
          sources: [{ id: "source-1", author_id: "therapist-1" }],
          candidates: [
            {
              id: "annual",
              profession: "occupational_therapist",
              domainLabel: "השתתפות",
              goal: "ישתתף בפעילות.",
              evidenceContributionIds: ["source-1"],
            },
            {
              id: "objective",
              profession: "occupational_therapist",
              domainLabel: "השתתפות",
              goal: "יעקוב אחר רצף של שלושה שלבים.",
              parentCandidateId: "annual",
              adaptations: ["כרטיס חזותי"],
              evidenceContributionIds: ["source-1"],
            },
          ],
          environments: [{ id: "art", label: "סדנה ויצירה" }],
          goals: [{
            candidateId: "annual",
            environmentIds: ["art"],
            objectives: [{
              candidateId: "objective",
              timeline: "עד ינואר",
              evaluation: "ב־4 מתוך 5 הזדמנויות",
            }],
          }],
        },
      }],
    });

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      title: "יעקוב אחר רצף של שלושה שלבים.",
      category: "השתתפות",
      source_track: "ecological_tala",
      source_goal_id: "annual",
      source_objective_id: "objective",
      owner_therapist_id: "therapist-1",
      source_metadata: {
        sourceLabel: "תל״א משותפת",
        parentGoal: "ישתתף בפעילות.",
        environment: "סדנה ויצירה",
        successIndicator: "ב־4 מתוך 5 הזדמנויות",
        timeframe: "עד ינואר",
        modifications: { accommodations: ["כרטיס חזותי"] },
      },
    });
  });

  it("projects submitted standalone discipline objectives and ignores drafts and inactive authors", () => {
    const rows = buildActiveGoalPoolRows({
      ...common,
      individualPlans: [
        {
          id: "submitted",
          document_type: "individual_discipline_tala",
          discipline_key: "occupational_therapy",
          status: "submitted",
          author_id: "therapist-1",
          updated_at: "2026-11-01T00:00:00Z",
          content: {
            repeatSections: {
              discipline_goals: [{
                id: "goal-1",
                values: {
                  goal_domain_category: "מוטוריקה עדינה",
                  long_term_goal: "ישתמש בכלי כתיבה.",
                  measurable_objectives: "יאחז בעיפרון ביד אחת.\nיצייר קו בתוך מסלול.",
                  success_indicators: "ב־4 מתוך 5 הזדמנויות.\nבשתי פעילויות רצופות.",
                  intervention_strategies: "הדגמה ותרגול",
                  carryover_recommendations: "תרגול קצר בבית",
                  primary_environment: "שולחן יצירה",
                },
              }],
            },
          },
        },
        {
          id: "draft",
          document_type: "individual_discipline_tala",
          discipline_key: "occupational_therapy",
          status: "draft",
          author_id: "therapist-1",
          content: { repeatSections: { discipline_goals: [{ values: { measurable_objectives: "לא מאושר" } }] } },
        },
        {
          id: "inactive",
          document_type: "individual_discipline_tala",
          discipline_key: "speech_language_therapy",
          status: "submitted",
          author_id: "former-therapist",
          content: { repeatSections: { discipline_goals: [{ values: { measurable_objectives: "לא פעיל" } }] } },
        },
      ],
    });

    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.title)).toEqual([
      "יאחז בעיפרון ביד אחת.",
      "יצייר קו בתוך מסלול.",
    ]);
    expect(rows[0]).toMatchObject({
      source_track: "therapist_standalone",
      source_plan_id: "submitted",
      owner_therapist_id: "therapist-1",
      source_metadata: {
        sourceLabel: "תוכנית תחומית",
        parentGoal: "ישתמש בכלי כתיבה.",
        successIndicator: "ב־4 מתוך 5 הזדמנויות.",
        environment: "שולחן יצירה",
        modifications: {
          strategies: ["הדגמה ותרגול"],
          carryover: ["תרגול קצר בבית"],
        },
      },
    });
  });
});
