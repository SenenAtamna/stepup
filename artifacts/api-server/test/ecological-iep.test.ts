import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { ECO_QUESTIONNAIRES, KINDERGARTEN_ENVIRONMENTS } from "@workspace/stepup-catalog/ecological-questionnaires";
import {
  adaptEcologicalGoalForContext,
  adaptEcologicalTextForAge,
  adaptEcologicalTextTree,
  EARLY_CHILDHOOD_OUTPUT,
  ECOLOGICAL_PROFESSION_GUIDANCE,
  duplicateGoalMeasurementIndexes,
  hasQuantitativeSuccessIndicator,
  measurementExamplesForProfession,
  measurementExampleNotice,
  requiresQuantitativeSuccessIndicators,
  requiresDistinctGoalMeasurements,
  adaptEcologicalCandidateForAge,
} from "@workspace/stepup-catalog/ecological-output-guidance";
import { emptyEcoContext, emptyEcoContribution, type EcoContribution, type EcoWorkspace } from "@workspace/stepup-catalog/ecological-types";
import { organizationPlanSchemas } from "@workspace/stepup-catalog/plan-documents";
import {
  buildEcologicalDraft,
  candidatesFor,
  clinicalDomains,
  ecologicalGoalsFromModelSelection,
  selectedSources,
  validateModelSelection,
} from "../src/lib/ecological-knowledge";
import { validateContribution, validateContext, validateEnvironments, validateGoals } from "../src/lib/ecological-validation";
import { buildEcologicalDocx } from "../src/lib/ecological-docx";
import { applySharedEcologicalGoalRules, matchingApprovedOverarchingGoal } from "../src/lib/ecological-plan-rules";

import { ECOLOGICAL_APPROVED_CLINICAL_GOALS } from "@workspace/stepup-catalog/ecological-approved-clinical-goals";

const contribution: EcoContribution = {
  id: "source", organization_id: "org", child_id: "child", school_year: "2026", period: "beginning",
  author_id: "therapist", author_name: "מרפאה בעיסוק לדוגמה", profession: "occupational_therapist",
  version: 2, created_at: "2026-11-12T00:00:00Z",
  content: { ...emptyEcoContribution(), domainEvidence: {
    ot_sensory_regulation: "תועדה תנועתיות בכיסא במפגש",
    ot_graphomotor_writing: "תועדה השתתפות בפעילות שולחן",
  } },
};
const state = (): EcoWorkspace => ({
  manager: true, canContribute: true, profession: "occupational_therapist", currentUserId: "therapist",
  organizationId: "org", child: { name: "ילד/ה לדוגמה", age: 6 },
  questionnaire: ECO_QUESTIONNAIRES.occupational_therapist, domains: [],
  contributions: [structuredClone(contribution)], plans: [], environments: [...KINDERGARTEN_ENVIRONMENTS],
  overarchingGoals: [], configVersion: 0, team: [],
});
describe("ecological JSON-only source boundaries", () => {
  it("contains seven separate roles without markdown questionnaire fallback", () => {
    expect(Object.keys(ECO_QUESTIONNAIRES)).toHaveLength(7);
    expect(ECO_QUESTIONNAIRES.kindergarten_teacher.profession_key).toBe("kindergarten_teacher");
    expect(ECO_QUESTIONNAIRES.class_teacher.profession_key).not.toBe("kindergarten_teacher");
    expect(Object.keys(ECOLOGICAL_PROFESSION_GUIDANCE)).toHaveLength(7);
    expect(Object.values(ECOLOGICAL_PROFESSION_GUIDANCE).every((guidance) => guidance.measurement_examples.length >= 3)).toBe(true);
    expect(ECOLOGICAL_PROFESSION_GUIDANCE.speech_language_pathologist.measurement_guidance).not.toEqual(
      ECOLOGICAL_PROFESSION_GUIDANCE.occupational_therapist.measurement_guidance,
    );
    expect(EARLY_CHILDHOOD_OUTPUT.max_age).toBe(6);
    expect(EARLY_CHILDHOOD_OUTPUT.support_options.map((support) => support.id)).toContain("first_then_board");
    expect(requiresDistinctGoalMeasurements(5)).toBe(true);
    expect(EARLY_CHILDHOOD_OUTPUT.goal_measurement_rules.distinct_across_goals).toBe(true);
    expect(requiresQuantitativeSuccessIndicators("special_ed_kindergarten")).toBe(true);
    expect(requiresQuantitativeSuccessIndicators("special_ed_school")).toBe(false);
    expect(hasQuantitativeSuccessIndicator("ב־4 מתוך 5 הזדמנויות")).toBe(true);
    expect(hasQuantitativeSuccessIndicator("השתתפות טובה")).toBe(false);
    expect(organizationPlanSchemas.shared_ecological_tala.version).toBe(2);
    expect(organizationPlanSchemas.shared_ecological_tala.generation_requirements.force_all_professions_on_every_goal).toBe(false);
    expect(clinicalDomains("kindergarten_teacher", 6)).toHaveLength(9);
    expect(clinicalDomains(null, 6)).toEqual([]);
    expect(clinicalDomains("occupational_therapist", null)).toEqual([]);
  });
  it("requires explicit observed domain evidence and eligible age/profession", () => {
    expect(candidatesFor([contribution], 6).length).toBeGreaterThan(0);
    expect(candidatesFor([contribution], 3).length).toBeGreaterThan(0);
    expect(candidatesFor([contribution], 18)).toEqual([]);
    expect(candidatesFor([{ ...contribution, content: emptyEcoContribution() }], 6)).toEqual([]);
    expect(candidatesFor([{ ...contribution, profession: "speech_language_pathologist" }], 6)).toEqual([]);
  });
  it("polishes the approved early-childhood adaptations only for the two requested settings", async () => {
    const physicalContribution: EcoContribution = {
      ...contribution,
      id: "physical-source",
      profession: "physical_therapist",
      content: { ...emptyEcoContribution(), domainEvidence: { pt_mobility_stairs: "תועדה הליכה במסדרון" } },
    };
    const replacements = [
      "יציאה 2 דקות לפני שאר ילדי הגן למניעת עומס בפתח היציאה לחצר",
      "הפסקות תנועה מובנות (חלוקת חומרים לילדים או הבאת סלסילת ציוד בגן)",
    ];
    for (const setting of ["special_ed_kindergarten", "rehabilitative_daycare"]) {
      const candidates = candidatesFor([contribution, physicalContribution], 6, setting);
      expect(candidates.flatMap((candidate) => candidate.adaptations)).toEqual(
        expect.arrayContaining(replacements),
      );
      const s = state();
      s.educationalSettingType = setting;
      const content = buildEcologicalDraft(s, [contribution, physicalContribution]);
      content.environments = [{ id: "yard", label: "חצר" }];
      const sourceCandidates = replacements.map((replacement) =>
        content.candidates.find((candidate) => candidate.adaptations.includes(replacement)));
      expect(sourceCandidates.every(Boolean)).toBe(true);
      content.goals = sourceCandidates.map((candidate) => ({
        candidateId: candidate!.id,
        environmentIds: ["yard"],
        timeline: "עד אמצע השנה",
        evaluation: "ב־4 מתוך 5 הזדמנויות",
        objectives: [],
      }));
      const buffer = await buildEcologicalDocx({
        id: "adaptation-polish", version: 1, status: "draft", school_year: "2026",
        period: "beginning", author_name: "מנהלת", created_at: "2026-11-15", content,
      });
      const dir = mkdtempSync(join(tmpdir(), "eco-adaptation-polish-"));
      try {
        const file = join(dir, "plan.docx");
        writeFileSync(file, buffer);
        const xml = execFileSync("unzip", ["-p", file, "word/document.xml"], { encoding: "utf8" });
        expect(xml).toContain(replacements[0]);
        expect(xml).toContain(replacements[1]);
        expect(xml).not.toContain("עומס התלמידים במסדרון");
        expect(xml).not.toContain("שליחות למזכירות");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
    const schoolCandidates = candidatesFor([contribution, physicalContribution], 6, "special_ed_school");
    expect(schoolCandidates.flatMap((candidate) => candidate.adaptations)).not.toEqual(
      expect.arrayContaining(replacements),
    );
  });
  it("shows only profession-approved preschool goals from ages 3 through 6", () => {
    const approvedProfessions = [
      "occupational_therapist",
      "speech_language_pathologist",
      "physical_therapist",
      "emotional_therapist",
      "behavior_analyst",
      "class_teacher",
    ] as const;
    for (const profession of approvedProfessions) {
      const approvedGoals = ECOLOGICAL_APPROVED_CLINICAL_GOALS[profession].goals
        .map((goal) => goal.goal).sort();
      const age3Goals = clinicalDomains(profession, 3)
        .flatMap((domain) => domain.activities.map((activity) => activity.goal)).sort();
      const age4Goals = clinicalDomains(profession, 4)
        .flatMap((domain) => domain.activities.map((activity) => activity.goal));
      expect(age3Goals).toEqual(approvedGoals);
      expect(age4Goals).toEqual(expect.arrayContaining(approvedGoals));
    }

    const age3 = candidatesFor([contribution], 3);
    expect(age3.length).toBeGreaterThan(0);
    expect(age3.every((candidate) =>
      candidate.profession === "occupational_therapist"
      && candidate.ageMin === 3
      && candidate.ageMax === 6,
    )).toBe(true);

    const age4 = candidatesFor([contribution], 4);
    expect(age4.map((candidate) => candidate.goal).sort()).toEqual(age3.map((candidate) => candidate.goal).sort());
    const age6 = candidatesFor([contribution], 6);
    expect(age6.length).toBe(age3.length);

    const age7 = candidatesFor([contribution], 7);
    expect(age7.length).toBeGreaterThan(0);
    expect(age7.every((candidate) => candidate.ageMin >= 4 && candidate.ageMax >= 7)).toBe(true);

    const speechContribution = {
      ...contribution,
      profession: "speech_language_pathologist",
      content: {
        ...emptyEcoContribution(),
        domainEvidence: { slp_articulation_phonology: "תועדה מובנות דיבור" },
      },
    };
    const speechAge3 = candidatesFor([speechContribution], 3);
    expect(speechAge3.length).toBeGreaterThan(0);
    expect(speechAge3.every((candidate) => candidate.profession === "speech_language_pathologist")).toBe(true);
    expect(candidatesFor([contribution], 3).every((candidate) =>
      candidate.profession !== "speech_language_pathologist",
    )).toBe(true);
  });
  it("keeps ages four through six inside each selected profession's approved age range", () => {
    const approvedProfessions = [
      "occupational_therapist",
      "speech_language_pathologist",
      "physical_therapist",
      "emotional_therapist",
      "behavior_analyst",
      "class_teacher",
      "kindergarten_teacher",
    ] as const;
    for (const profession of approvedProfessions) {
      const ageThreeDomains = clinicalDomains(profession, 3, "special_ed_kindergarten");
      const evidence = Object.fromEntries(ageThreeDomains.map((domain) => [
        domain.domain_id,
        `תצפית מאושרת למקצוע ${profession}`,
      ]));
      const source = {
        ...contribution,
        profession,
        content: { ...emptyEcoContribution(), domainEvidence: evidence },
      };

      for (const age of [4, 5, 6]) {
        const expected = clinicalDomains(profession, age, "special_ed_kindergarten")
          .filter((domain) => Boolean(evidence[domain.domain_id]))
          .flatMap((domain) => domain.activities
            .filter((activity) => {
              const [min, max] = activity.age_group.split("-").map(Number);
              return age >= min && age <= max;
            })
            .map((activity) => adaptEcologicalTextForAge(
              activity.goal,
              age,
              "special_ed_kindergarten",
            )))
          .sort();
        const candidates = candidatesFor([source], age, "special_ed_kindergarten");

        expect(candidates.every((candidate) =>
          candidate.profession === profession
          && candidate.ageMin <= age
          && candidate.ageMax >= age,
        )).toBe(true);
        expect(candidates.map((candidate) => candidate.goal).sort()).toEqual(expected);
      }
    }
  });
  it("offers the approved kindergarten teacher goals and objectives only with selected domain evidence", () => {
    const teacherDomains = clinicalDomains("kindergarten_teacher", 3);
    expect(teacherDomains).toHaveLength(8);
    expect(clinicalDomains("kindergarten_teacher", 4)).toHaveLength(8);
    expect(clinicalDomains("kindergarten_teacher", 5)).toHaveLength(9);
    expect(clinicalDomains("kindergarten_teacher", 6)).toHaveLength(9);
    expect(clinicalDomains("kindergarten_teacher", 3, "special_ed_kindergarten")).toHaveLength(8);
    expect(clinicalDomains("kindergarten_teacher", 3, "special_ed_elementary")).toEqual([]);
    expect(clinicalDomains("kindergarten_teacher", 7)).toEqual([]);

    const teacherContribution = {
      ...contribution,
      profession: "kindergarten_teacher",
      content: {
        ...emptyEcoContribution(),
        domainEvidence: {
          kt_goal_04: "נצפה משחק משותף בחצר הגן",
        },
      },
    };
    const candidates = candidatesFor([teacherContribution], 3);
    expect(candidatesFor([teacherContribution], 4).map((candidate) => candidate.goal))
      .toEqual(candidates.map((candidate) => candidate.goal));
    expect(candidates).toHaveLength(3);
    expect(candidates.every((candidate) =>
      candidate.profession === "kindergarten_teacher"
      && candidate.domainId === "kt_goal_04"
      && candidate.ageMin === 3
      && candidate.ageMax === 6,
    )).toBe(true);
    expect(candidates.map((candidate) => candidate.goal)).toEqual([
      "ישתתף במשחק משותף קצר עם בן גיל אחד או שניים במרחבי הגן ובחצר, תוך שמירה על תורות.",
      "ייענה להזמנה למשחק משותף (כגון מסילה, מטבח או גלגול כדור) למשך 3–5 דקות.",
      "ימתין לתורו במשחק מובנה בעזרת סימון חזותי ותיווך הגננת.",
    ]);
    expect(candidates[0].objectives).toEqual(candidates.slice(1).map((candidate) => candidate.goal));
    expect(candidates.slice(1).map((candidate) => candidate.parentCandidateId))
      .toEqual([candidates[0].id, candidates[0].id]);
    expect(candidates[0].indicators).toEqual([
      "ב-3 מתוך 4 הזדמנויות משחק חופשי או בחצר בשבוע, ישתתף במשחק תורות עם בן גיל למשך 4 דקות רצופות.",
    ]);
    expect(candidates[0].measurementGuidance).toEqual([
      "ב-3 מתוך 4 הזדמנויות משחק חופשי או בחצר בשבוע, ישתתף במשחק תורות עם בן גיל למשך 4 דקות רצופות.",
    ]);
    expect(candidates[1].indicators).toEqual([
      "ב־3 מתוך 4 הזדמנויות משחק בשבוע, יצטרף למשחק משותף או ייענה להזמנה למשך 3 דקות לפחות, עם תיווך מותאם לפי הצורך, עד הערכת אמצע שנה (ינואר 2027).",
    ]);
    expect(candidatesFor([{ ...teacherContribution, content: emptyEcoContribution() }], 3)).toEqual([]);
    expect(candidatesFor([teacherContribution], 7)).toEqual([]);
    expect(validateModelSelection({ candidateIds: [candidates[0].id] }, candidates)).toEqual([candidates[0].id]);
    expect(() => validateModelSelection({ candidateIds: [candidates[1].id] }, candidates)).toThrow();
    expect(ecologicalGoalsFromModelSelection({ candidateIds: [candidates[0].id] }, candidates)).toEqual([
      {
        candidateId: candidates[0].id,
        timeline: "עד הערכת אמצע שנה (ינואר 2027)",
        evaluation: candidates[0].indicators?.[0],
        objectives: candidates.slice(1).map((candidate) => ({
          candidateId: candidate.id,
          timeline: "עד הערכת אמצע שנה (ינואר 2027)",
          evaluation: candidate.indicators?.[0],
        })),
      },
    ]);
  });
  it("reports missing kindergarten-teacher evidence instead of recommending goals", () => {
    const s = state();
    s.profession = "kindergarten_teacher";
    s.questionnaire = ECO_QUESTIONNAIRES.kindergarten_teacher;
    const teacherSource = {
      ...contribution,
      profession: "kindergarten_teacher",
      content: {
        ...emptyEcoContribution(),
        environmentAnswers: { yard: { participation_description: "השתתפות בחצר" } },
      },
    };
    s.contributions = [teacherSource];
    const draft = buildEcologicalDraft(s, [teacherSource]);
    expect(draft.candidates).toEqual([]);
    expect(draft.gaps.some((gap) => gap.includes("לא תועדו ראיות לתחום מקצועי"))).toBe(true);
  });
  it("adapts preschool candidates without school-only wording", () => {
    const forbiddenTerms = [
      "בית הספר", "בכיתה", "כיתה", "שיעור", "שיעורים", "מבחן", "מבחנים", "תלמיד", "מורה",
    ];
    const professions = [
      "occupational_therapist",
      "speech_language_pathologist",
      "physical_therapist",
      "emotional_therapist",
      "behavior_analyst",
      "class_teacher",
      "kindergarten_teacher",
    ];
    for (const profession of professions) {
      const domains = clinicalDomains(profession, 3);
      const source = {
        ...contribution,
        profession,
        content: {
          ...emptyEcoContribution(),
          domainEvidence: Object.fromEntries(
            domains.map((domain) => [domain.domain_id, "תועדה השתתפות במרחב הגן"]),
          ),
        },
      };
      const candidates = candidatesFor([source], 3);
      expect(candidates.length).toBeGreaterThan(0);
      for (const candidate of candidates) {
        const shown = adaptEcologicalCandidateForAge(candidate, 3, "special_ed_kindergarten");
        const text = [
          shown.domainLabel, shown.goal, shown.activity, shown.materials, ...shown.adaptations,
        ].join(" ");
        for (const term of forbiddenTerms) expect(text).not.toContain(term);
      }
    }
  });
  it("uses the early-childhood JSON for garden wording, age variants and profession-specific measures", () => {
    const preschool = candidatesFor([contribution], 6);
    const writing = preschool.find((candidate) => candidate.domainId === "ot_graphomotor_writing");
    expect(writing).toBeDefined();
    expect(writing?.activity).toContain("ציור קווים, מבוכים והדבקת מדבקות על קיר");
    expect(writing?.measurementGuidance?.length).toBeGreaterThan(0);
    const displayedText = [
      writing?.goal, writing?.activity, writing?.materials, ...(writing?.adaptations || []),
    ].join(" ");
    for (const term of ["חצר בית הספר", "שולחן התלמיד", "העתקה ממושכת מהלוח", "צילומי סיכומים", "במבחנים", "בכיתה"]) {
      expect(displayedText).not.toContain(term);
    }
    const schoolAge = candidatesFor([contribution], 7).find((candidate) => candidate.domainId === "ot_graphomotor_writing");
    expect(schoolAge?.adaptations.join(" ")).toContain("שולחן התלמיד");
    const kindergartenAge = candidatesFor([contribution], 7, "special_ed_kindergarten")
      .find((candidate) => candidate.domainId === "ot_graphomotor_writing");
    expect(kindergartenAge?.adaptations.join(" ")).not.toContain("שולחן התלמיד");
    const adaptedGoal = adaptEcologicalGoalForContext({
      candidateId: "approved", timeline: "במהלך השיעורים בכיתה", evaluation: "הצלחה במבחנים",
      objectives: [{ candidateId: "approved", timeline: "שיעור אחד", evaluation: "המורה תבדוק בכיתה" }],
    }, 5);
    expect(adaptedGoal.timeline).toContain("פעילויות מובנות בגן");
    expect(adaptedGoal.evaluation).toContain("פעילויות מובנות בגן");
    expect(adaptedGoal.objectives?.[0].evaluation).toContain("איש/אשת צוות הגן");
    const adaptedQuestionnaireAndObservations = adaptEcologicalTextTree({
      question: "מה קורה בפעילות משולבת בכיתה?",
      environment: "חצר בית הספר",
      observation: "הילד משתתף בשיעורים בכיתה",
      integratedActivity: "בפעילות משולבת בכיתה",
      support: "שולחן התלמיד וכרטיסיות תומכות פעילות",
    }, 5);
    expect(adaptedQuestionnaireAndObservations).toEqual({
      question: "מה קורה בפעילות משולבת בגן?",
      environment: "חצר הגן",
      observation: "הילד משתתף בפעילויות מובנות בגן",
      integratedActivity: "בפעילות משולבת בגן",
      support: "שולחן הפעילות / שולחן היצירה וכרטיסיות תומכות פעילות",
    });
    const legacySchoolTerms = adaptEcologicalTextForAge([
      "בחצר בית הספר", "מהכיתה", "בכיתה", "לכיתה", "שולחן התלמיד",
      "צילומי סיכומים במקום העתקה ממושכת מהלוח", "במשימות כתיבה ובמבחנים",
      "בחלק מהשיעור", "שטיח הכיתה", "פתח ספר ← מצא עמוד ← קרא שאלה 1",
      "מערכת שעות עם קידוד צבעים (עברית = אדום, חשבון = כחול)",
      "דפי עבודה", "בבי\"ס", "בבי״ס",
    ].join(" · "), 5);
    for (const replacement of [
      "בחצר הגן", "מקבוצת הגן", "בגן", "למרחב הגן",
      "שולחן הפעילות / שולחן היצירה", "הדגמה חזותית קרובה וכרטיסיות תומכות פעילות",
      "בפעילויות מובנות ויצירה בגן", "במפגש הגן", "שטיח הגן",
      "בחר משחק/פעילות ← סדר את האביזרים ← בצע שלב ראשון",
      "סדר יום חזותי בגן (מפגש, ארוחה, יצירה, חצר)",
      "כרטיסיות פעילות / לוח משחק מובנה",
    ]) expect(legacySchoolTerms).toContain(replacement);
    expect(measurementExamplesForProfession("speech_language_pathologist")).toHaveLength(3);
    expect(measurementExamplesForProfession("kindergarten_teacher")).toHaveLength(3);
    expect(measurementExampleNotice()).toContain("דוגמאות בלבד");
    expect(duplicateGoalMeasurementIndexes([
      { evaluation: "משך השתתפות בפעילות." },
      { evaluation: "משך השתתפות בפעילות!" },
      { evaluation: "מספר תחנות פעילות" },
    ])).toEqual([1]);
  });
  it("uses adolescent emotional JSON only for its eligible ages", () => {
    expect(clinicalDomains("emotional_therapist", 15).every((domain) => domain.domain_id.startsWith("adolescent_"))).toBe(true);
    expect(clinicalDomains("emotional_therapist", 6).every((domain) => !domain.domain_id.startsWith("adolescent_"))).toBe(true);
  });
  it("rejects model-authored prose, arbitrary IDs and duplicate IDs", () => {
    const candidates = candidatesFor([contribution], 6);
    expect(validateModelSelection({ candidateIds: [candidates[0].id] }, candidates)).toEqual([candidates[0].id]);
    for (const output of [
      { candidateIds: ["invented"] }, { candidateIds: [], findings: "invented" },
      { candidateIds: [candidates[0].id, candidates[0].id] }, null, [],
    ]) expect(() => validateModelSelection(output, candidates)).toThrow();
  });
  it("never falls back to private or unrelated source IDs", () => {
    expect(() => selectedSources(state(), ["private-report"])).toThrow();
    expect(() => selectedSources(state(), [])).toThrow();
    expect(() => selectedSources(state(), ["source", "source"])).toThrow();
    expect(selectedSources(state(), ["source"])[0].id).toBe("source");
  });
  it("returns explicit gaps and never converts JSON examples into observed findings", () => {
    const s = state(); s.child.age = null;
    const draft = buildEcologicalDraft(s, s.contributions);
    expect(draft.candidates).toEqual([]);
    expect(draft.goals).toEqual([]);
    expect(draft.gaps.length).toBeGreaterThan(0);
    expect(draft.context).toEqual(emptyEcoContext());
    expect(draft.sources[0].content.domainEvidence).toEqual(contribution.content.domainEvidence);
  });
});
describe("ecological contribution validation", () => {
  it("rejects another role's answer IDs and made-up answer options", () => {
    const input = emptyEcoContribution();
    input.answers.parent_requests = "not this role";
    expect(() => validateContribution(input, state())).toThrow();
    input.answers = { setting_environment: "invented choice" };
    expect(() => validateContribution(input, state())).toThrow();
  });
  it("keeps teacher evidence separate and permits partial answers and notes", () => {
    const s = state(); s.profession = "kindergarten_teacher";
    const input = emptyEcoContribution();
    input.answers.child_preferences = "בחר/ה במשחק";
    input.notes.child_preferences = "תצפית ישירה";
    input.environmentAnswers.yard = { participation_description: "השתתפות בחצר" };
    input.domainEvidence.kt_goal_01 = "השתתף במפגש קצר לאחר בחירה חזותית";
    expect(validateContribution(input, s)).toEqual(input);
    input.domainEvidence.ot_sensory_regulation = "not a teacher domain";
    expect(() => validateContribution(input, s)).toThrow();
  });
  it("rejects unknown selections alongside actual teacher observations", () => {
    const s = state(); s.profession = "kindergarten_teacher";
    const input = emptyEcoContribution();
    input.answers.peer_participation = ["לא נאסף מידע", "יזם/ה פנייה לילד/ה אחר/ת"];
    expect(() => validateContribution(input, s)).toThrow();
  });
  it("rejects permission removal and environment injection", () => {
    const input = emptyEcoContribution();
    expect(() => validateContribution(input, { ...state(), canContribute: false })).toThrow();
    input.environmentAnswers.other_organization = {};
    expect(() => validateContribution(input, state())).toThrow();
  });
  it("validates dynamic goal selections against finalized ecological plans without requiring them", () => {
    const s = state();
    s.profession = "class_teacher";
    s.questionnaire = ECO_QUESTIONNAIRES.class_teacher;
    s.plans = [{
      id: "final", version: 1, school_year: "2026-2027", period: "beginning",
      status: "final", created_at: "2026-09-01T00:00:00Z", author_name: "מנהלת",
      content: {
        schemaVersion: 1, configVersion: 1, context: emptyEcoContext(),
        goals: [{ candidateId: "approved-goal" }],
        candidates: [{ id: "approved-goal", profession: "class_teacher", domainId: "learning", domainLabel: "למידה",
          goal: "השתתפות בפעילות", activity: "משימה קבוצתית", materials: "", adaptations: [], source: "approved",
          ageMin: 3, ageMax: 6, evidenceContributionIds: ["source"] }],
        sources: [], environments: [...KINDERGARTEN_ENVIRONMENTS], child: { name: "תלמיד/ה", age: 6 }, gaps: [],
      },
    } as any];
    const input = emptyEcoContribution();
    expect(validateContribution(input, s).answers.worked_goals).toBeUndefined();
    input.answers.worked_goals = ["approved-goal"];
    input.goalProgressStatuses = { "approved-goal": "בתהליך רכישה (דורש תיווך צמוד)" };
    expect(validateContribution(input, s)).toMatchObject({
      answers: { worked_goals: ["approved-goal"] },
      goalProgressStatuses: { "approved-goal": "בתהליך רכישה (דורש תיווך צמוד)" },
    });
    input.answers.worked_goals = ["not-in-approved-plan"];
    expect(() => validateContribution(input, s)).toThrow();
  });
  it("preserves original environments while permitting scoped labels and additions", () => {
    const envs = [...KINDERGARTEN_ENVIRONMENTS];
    expect(validateEnvironments(envs.map((env) => ({ ...env, label: `בית ספר ${env.label}` })), envs)).toHaveLength(10);
    expect(validateEnvironments([...envs, { id: "env_library", label: "ספרייה" }], envs)).toHaveLength(11);
    expect(() => validateEnvironments(envs.slice(1), envs)).toThrow();
  });
  it("validates goals and objectives against source IDs, without PDF row limits", () => {
    const overarchingId = "2de8d9f7-48ad-4c58-a8fd-3d2b6e8243da";
    const goals = Array.from({ length: 6 }, () => ({ candidateId: "valid", timeline: "", evaluation: "",
      objectives: Array.from({ length: 8 }, () => ({ candidateId: "valid", timeline: "", evaluation: "" })) }));
    expect(validateGoals(goals, ["valid"])).toHaveLength(6);
    const preschoolGoal = {
      ...goals[0],
      environmentIds: ["yard"],
      evaluation: "תיעוד התנהגות נצפית",
      objectives: goals[0].objectives.map((objective) => ({ ...objective, evaluation: "תיעוד יעד" })),
      earlyChildhoodSupportIds: ["first_then_board"],
    };
    expect(validateGoals([preschoolGoal], ["valid"], [], ["yard"], true, ["first_then_board"], true)[0].earlyChildhoodSupportIds)
      .toEqual(["first_then_board"]);
    expect(() => validateGoals([preschoolGoal], ["valid"], [], ["yard"], true, [], true)).toThrow();
    expect(() => validateGoals([{ ...preschoolGoal, evaluation: "" }], ["valid"], [], ["yard"], true, ["first_then_board"], true)).toThrow();
    expect(validateGoals([{ ...goals[0], overarchingGoalIds: [overarchingId] }], ["valid"], [overarchingId])[0].overarchingGoalIds).toEqual([overarchingId]);
    expect(validateGoals([{ ...goals[0], environmentIds: ["yard"] }], ["valid"], [], ["yard"], true)[0].environmentIds).toEqual(["yard"]);
    expect(() => validateGoals([goals[0]], ["valid"], [], ["yard"], true)).toThrow();
    expect(() => validateGoals([{ ...goals[0], environmentIds: ["unknown"] }], ["valid"], [], ["yard"])).toThrow();
    expect(() => validateGoals([{ ...goals[0], overarchingGoalIds: ["unknown"] }], ["valid"], [overarchingId])).toThrow();
    expect(() => validateGoals([{ ...goals[0], overarchingGoalIds: [overarchingId] }], ["valid"], [])).toThrow();
    expect(() => validateGoals([{ ...goals[0], description: "invented" }], ["valid"])).toThrow();
    expect(() => validateGoals([{ ...goals[0], objectives: [{ candidateId: "bad", timeline: "", evaluation: "" }] }], ["valid"])).toThrow();
    const repeatedMeasures = [
      { ...preschoolGoal, evaluation: "משך השתתפות בפעילות.", objectives: [] },
      { ...preschoolGoal, evaluation: "משך השתתפות בפעילות!", objectives: [] },
    ];
    expect(() => validateGoals(repeatedMeasures, ["valid"], [], ["yard"], true, ["first_then_board"], true, true))
      .toThrow("מדד הצלחה נפרד");
    expect(validateGoals([
      repeatedMeasures[0],
      { ...repeatedMeasures[1], evaluation: "מספר תחנות פעילות" },
    ], ["valid"], [], ["yard"], true, ["first_then_board"], true, true)).toHaveLength(2);
    const quantifiedGoal = {
      candidateId: "valid",
      timeline: "עד אמצע השנה",
      evaluation: "ב־4 מתוך 5 הזדמנויות",
      environmentIds: ["yard"],
      objectives: Array.from({ length: 3 }, (_, index) => ({
        candidateId: "valid",
        timeline: `עד אבן דרך ${index + 1}`,
        evaluation: `ב־${index + 2} מתוך 4 ימים`,
      })),
    };
    expect(validateGoals([quantifiedGoal], ["valid"], [], ["yard"], true, [], true, false, true)).toHaveLength(1);
    expect(() => validateGoals([{ ...quantifiedGoal, objectives: [] }], ["valid"], [], ["yard"], true, [], true, false, true))
      .toThrow("יעד קצר");
    expect(() => validateGoals([
      { ...quantifiedGoal, objectives: quantifiedGoal.objectives.slice(0, 2) },
    ], ["valid"], [], ["yard"], true, [], true, false, true, true)).toThrow("בדיוק שלושה יעדים");
    expect(() => validateGoals([
      { ...quantifiedGoal, objectives: [...quantifiedGoal.objectives, quantifiedGoal.objectives[0]] },
    ], ["valid"], [], ["yard"], true, [], true, false, true, true)).toThrow("בדיוק שלושה יעדים");
    expect(validateGoals([quantifiedGoal], ["valid"], [], ["yard"], true, [], true, false, true, true)).toHaveLength(1);
    expect(() => validateGoals([{ ...quantifiedGoal, evaluation: "משתתף היטב" }], ["valid"], [], ["yard"], true, [], true, false, true))
      .toThrow("מדד הצלחה מספרי");
    expect(() => validateGoals([{ ...quantifiedGoal, timeline: "" }], ["valid"], [], ["yard"], true, [], true, false, true))
      .toThrow("לוח זמנים");
    expect(() => validateGoals([{
      ...quantifiedGoal,
      objectives: quantifiedGoal.objectives.map((objective, index) =>
        index === 0 ? { ...objective, timeline: "" } : objective),
    }], ["valid"], [], ["yard"], true, [], true, false, true))
      .toThrow("לוח זמנים לכל אחד");
    expect(() => validateGoals([{ ...quantifiedGoal, objectives: [{ ...quantifiedGoal.objectives[0], evaluation: "ישתתף יותר" }] }], ["valid"], [], ["yard"], true, [], true, false, true))
      .toThrow("לכל יעד קצר");
    expect(validateContext(emptyEcoContext()).signOff).toBe("");
    const updatedContext = validateContext({ accessibilityPhysical: "כניסה נגישה", evaluationDate: "2026-11-13" });
    expect(updatedContext.accessibilityPhysical).toBe("כניסה נגישה");
    expect(updatedContext.evaluationDate).toBe("2026-11-13");
    expect(updatedContext.accessibilityTrips).toBe("");
  });
});
it("exports a general TALA in the shared format while preserving sources, environments and objectives", async () => {
  const s = state(); s.educationalSettingType = "special_ed_kindergarten";
  const content = buildEcologicalDraft(s, s.contributions);
  content.context = {
    ...emptyEcoContext(),
    institution: "גן לדוגמה",
    meetingDate: "2026-11-13",
    documentsUsed: "תצפית פדגוגית לדוגמה",
    childWishes: "דוגמה בלבד — השתתפות במשחק",
    parentRequests: "דוגמה בלבד — בקשת המשפחה",
    team: "גננת לדוגמה — גננת; מטפלת לדוגמה — ריפוי בעיסוק",
    accessibilityPhysical: "נבדק לצורך הדגמה בלבד",
    evaluationDate: "2026-11-13",
    evaluationTeam: "מנהלת לדוגמה; גננת לדוגמה",
    formativeEvaluation: "תיעוד דוגמה בלבד",
    continuationRecommendations: "המלצות לדוגמה בלבד",
  };
  Object.assign(content, { fictionalDemo: true });
  content.sources[0].content.environmentAnswers.yard = {
    participation_description: "השתתפות במשחק בחצר",
    environment_strengths: "ניגש/ת למתקנים מוכרים",
    environment_barriers: "ההמולה מקשה על ההצטרפות",
    supports_used: "הכנה מראש עם תמונה",
  };
  content.sources[0].content.environmentNotes.yard = { supports_used: "הערה נפרדת לדוגמה" };
  const fullGoalSet = Array.from({ length: 5 }, () => ({
    candidateId: content.candidates[0].id, environmentIds: ["yard"], timeline: "שלושה חודשים", evaluation: "בדיקה מתועדת",
    objectives: Array.from({ length: 6 }, () => ({ candidateId: content.candidates[0].id, timeline: "חודש", evaluation: "בדיקה" })),
  }));
  content.goals = process.env.ECO_BROWSER_FIXTURE === "1"
    ? [{ ...fullGoalSet[0], objectives: fullGoalSet[0].objectives.slice(0, 2) }]
    : fullGoalSet;
  if (content.goals.length > 1) content.goals[1].timeline = "";
  content.goals[0].evaluation = "הצלחה במבחנים";
  content.goals[0].objectives[0].evaluation = "המורה תבדוק בכיתה";
  content.goals[0].earlyChildhoodSupportIds = ["first_then_board"];
  content.environments = content.environments.map((environment) =>
    environment.id === "yard" ? { ...environment, label: "חצר בית הספר" } : environment);
  content.context.accessibilityFurniture = "הישיבה ליד שולחן התלמיד בסביבת הכיתה";
  content.context.formativeEvaluation = "תצפית על פעילות בכיתה";
  const overarchingId = "2de8d9f7-48ad-4c58-a8fd-3d2b6e8243da";
  content.overarchingGoals = [{ id: overarchingId, label: "השתתפות ועצמאות · השתתפות בשגרת הגן", status: "פעילה" }];
  content.goals[0].overarchingGoalIds = [overarchingId];
  const buffer = await buildEcologicalDocx({ id: "plan", version: 3, status: "final", school_year: "2026",
    period: "beginning", author_name: "מנהלת לדוגמה", created_at: "2026-11-12", content });
  if (process.env.ECO_BROWSER_FIXTURE === "1") writeFileSync(new URL("../../stepup/test/ecological-fixture.docx", import.meta.url), buffer);
  const dir = mkdtempSync(join(tmpdir(), "eco-docx-"));
  try {
    const file = join(dir, "plan.docx"); writeFileSync(file, buffer);
    const xml = execFileSync("unzip", ["-p", file, "word/document.xml"], { encoding: "utf8" });
    expect(xml).toContain("תוכנית לימודים אישית (תל״א)");
    expect(xml).toContain("ריכוז המטרות המוסכמות לתוכנית");
    expect(xml).toContain("תחום / מקצוע");
    expect(xml).toContain("המטרה המוסכמת");
    expect(xml).toContain("סביבת יישום");
    expect(xml).toContain("מדד הצלחה");
    expect(xml).toContain("פרטי הילד/ה");
    expect(xml.indexOf("ריכוז המטרות המוסכמות לתוכנית"))
      .toBeLessThan(xml.indexOf("פרטי הילד/ה"));
    expect(xml).toContain("רקע ותקציר");
    expect(xml).not.toContain("חוזקות, הצלחות ומשאבים תומכים");
    expect(xml).not.toContain("תפקוד נוכחי לפי תחומים");
    expect(xml).toContain("מטרות שנתיות");
    expect(xml).toContain("המלצות מקצועיות");
    expect(xml).not.toContain("המלצות להורים/בית");
    expect(xml).not.toContain("מסגרת: חצר");
    expect(xml).toContain("חתימות");
    expect(xml).toContain("מדדי הצלחה");
    expect(xml).toContain("מטרות לפי סביבות השתתפות");
    expect(xml).toContain("חוזקות ומשאבים תומכים");
    expect(xml).toContain("ניגש/ת למתקנים מוכרים");
    expect(xml).toContain("ההמולה מקשה על ההצטרפות");
    expect(xml).toContain("דרכי למידה ופעולה לפי מקצוע רלוונטי");
    expect(xml).toContain("שנת לימודים 2026");
    expect(xml).not.toContain("השתתפות במשחק בחצר");
    expect(xml).not.toContain("הערה — סיוע או שינוי שניתנו");
    expect(xml).toContain("תחילת שנה");
    expect(xml).toContain("הערכה וסיכום");
    expect(xml).not.toContain("תיעוד דוגמה בלבד");
    expect(xml).not.toContain("המלצות לדוגמה בלבד");
    expect(xml).toContain("בדיקה מתועדת");
    expect([...xml.matchAll(/בדיקה מתועדת/g)]).toHaveLength(2);
    expect(xml).toContain("נדרש מדד ייחודי על בסיס תיעוד המטרה");
    expect(xml).toContain("הצלחה בפעילויות מובנות בגן");
    expect(xml).not.toContain("תצפית על פעילות בגן");
    expect(xml).toContain("איש/אשת צוות הגן תבדוק בגן");
    expect(xml).toContain("חצר הגן");
    expect(xml).toContain("שולחן הפעילות / שולחן היצירה במרחב הגן");
    expect(xml).not.toContain("חצר בית הספר");
    expect(xml).not.toContain("סביבת הכיתה");
    expect(xml).toContain("לוח חזותי מסוג „קודם–אחר כך“");
    expect(xml).not.toContain("שולחן התלמיד");
    expect(xml).not.toContain("מרפאה בעיסוק לדוגמה");
    expect(xml).toContain("נתוני בדיקה — כל השמות והפרטים במסמך בדיוניים");
    expect(xml).toContain("כל השמות והפרטים במסמך בדיוניים");
    expect(xml).not.toContain(content.candidates[0].id);
    expect(xml).toContain("השתתפות ועצמאות");
    expect(xml).toContain("<w:bidi");
    expect(xml).toContain('w:orient="portrait"');
    expect(xml).toContain('<w:jc w:val="right"/>');
    expect(xml).not.toContain("<w:drawing");
    expect(xml).toContain("הופק ע״י STEPUP");
    expect(xml).not.toContain("אקולוגית");
    expect(xml).not.toContain("משותפת");
    const visibleText = [...xml.matchAll(/<w:t(?:\s[^>]*)?>(.*?)<\/w:t>/g)].map((match) => match[1]).join(" ");
    expect(visibleText.replaceAll("STEPUP", "")).not.toMatch(/[A-Za-z]/);
    expect(visibleText).not.toContain("source");
    expect(visibleText).not.toContain("attached_assets");
    expect(xml).not.toContain("מתי&quot;א");
    expect(xml).not.toContain("שפתי");
    const names = execFileSync("unzip", ["-Z1", file], { encoding: "utf8" }).split("\n").filter((name) => /word\/media\/.+\.png$/.test(name));
    expect(names).toHaveLength(0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

it.each(["special_ed_kindergarten", "rehabilitative_daycare"])(
  "merges shared environments, removes duplicate goals and keeps annual indicators only for %s",
  async (settingType) => {
    const s = state();
    s.educationalSettingType = settingType;
    const content = buildEcologicalDraft(s, s.contributions);
    content.environments = [
      { id: "table_games", label: "משחקי שולחן" },
      { id: "workshop_art", label: "סדנה ויצירה" },
      { id: "yard", label: "חצר" },
      { id: "free_play", label: "משחק חופשי" },
    ];
    content.sources[0].content.environmentAnswers = {
      table_games: { environment_strengths: "חוזקה שנאספה בשתי הסביבות" },
      workshop_art: { environment_strengths: "חוזקה שנאספה בשתי הסביבות" },
      free_play: { environment_strengths: "תצפית בסביבה ללא מטרה" },
    };
    const candidateIds = content.candidates.map((candidate) => candidate.id);
      content.candidates.forEach((candidate) => {
        candidate.adaptations = ["התאמה מקצועית חוזרת", "התאמה ייחודית"];
      });
      content.professionalProfileFallbacks = [{
        sourceId: content.sources[0].id,
        profession: content.sources[0].profession,
        strengths: ["חוזקה מפרופיל מקצועי"],
        supportFocuses: ["מוקד תמיכה מפרופיל מקצועי"],
        homeRecommendations: ["המלצה לבית מתוך התיק המקצועי"],
      }];
    content.goals = [
      {
        candidateId: candidateIds[0],
        environmentIds: ["table_games", "workshop_art"],
        timeline: "עד אמצע השנה",
        evaluation: "מדד שנתי ב־4 מתוך 5 הזדמנויות",
        objectives: [{
          candidateId: candidateIds[1],
          timeline: "עד אמצע השנה",
          evaluation: "מדד יעד קצר ב־3 מתוך 4 הזדמנויות",
        }],
      },
      {
        candidateId: candidateIds[1],
        environmentIds: ["yard"],
        timeline: "עד אמצע השנה",
        evaluation: "מדד שנתי נוסף ב־4 מתוך 5 הזדמנויות",
        objectives: [],
      },
    ];
    const buffer = await buildEcologicalDocx({
      id: "environment-polish", version: 1, status: "draft", school_year: "2026",
      period: "beginning", author_name: "מנהלת", created_at: "2026-11-15", content,
    });
    const dir = mkdtempSync(join(tmpdir(), "eco-environment-polish-"));
    try {
      const file = join(dir, "plan.docx");
      writeFileSync(file, buffer);
      const xml = execFileSync("unzip", ["-p", file, "word/document.xml"], { encoding: "utf8" });
      const visibleText = [...xml.matchAll(/<w:t(?:\s[^>]*)?>(.*?)<\/w:t>/g)].map((match) => match[1]).join(" ");
      expect(visibleText).toContain("סדנה ויצירה ומשחקי שולחן");
      expect(visibleText).not.toContain("תצפית בסביבה ללא מטרה");
      expect(visibleText).toContain("חוזקה מפרופיל מקצועי");
      expect(visibleText).toContain("מוקד תמיכה מפרופיל מקצועי");
      expect(visibleText).toContain("המלצה לבית מתוך התיק המקצועי");
      expect(visibleText).not.toContain("לא קושרה מטרת־על מאושרת");
      expect(visibleText).not.toContain("לא תועד מידע על חוזקות בסביבה זו.");
      expect(visibleText).not.toContain("לא תועד מידע על מוקדי תמיכה בסביבה זו.");
      expect(visibleText).not.toContain("לא תועדו המלצות נפרדות לבית.");
      const firstGoalBlock = visibleText.slice(visibleText.indexOf("מטרה 1 —"), visibleText.indexOf("מטרה 2 —"));
      expect([...firstGoalBlock.matchAll(/התאמה מקצועית חוזרת/g)]).toHaveLength(1);
      expect([...visibleText.matchAll(/מטרה 1 —/g)]).toHaveLength(1);
      expect([...visibleText.matchAll(/מדד יעד קצר ב־3 מתוך 4 הזדמנויות/g)]).toHaveLength(1);
      expect([...visibleText.matchAll(/מדד שנתי ב־4 מתוך 5 הזדמנויות/g)]).toHaveLength(1);
      expect(visibleText).not.toContain("מדד הצלחה כולל");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

it("maps approved overarching goals and assigns goals to their primary kindergarten environment", () => {
  const environments = [
    { id: "meeting", label: "מפגש קבוצתי" },
    { id: "workshop_art", label: "סדנה ויצירה" },
    { id: "table_games", label: "משחקי שולחן" },
    { id: "yard", label: "חצר" },
  ];
  const candidates = [
    { ...buildEcologicalDraft(state(), [contribution]).candidates[0], id: "meeting-goal",
      domainLabel: "השתתפות במפגש ולמידה בקבוצה", goal: "השתתפות במפגש" },
    { ...buildEcologicalDraft(state(), [contribution]).candidates[0], id: "craft-goal",
      domainLabel: "תפקודים ניהוליים והתארגנות במשימה", goal: "יבצע רצף פעילות בסדנה, ביצירה או במשחקי שולחן." },
    { ...buildEcologicalDraft(state(), [contribution]).candidates[0], id: "sensory-goal",
      domainLabel: "ויסות חושי ומוכנות לישיבה ולמידה", goal: "ויסות חושי" },
    { ...buildEcologicalDraft(state(), [contribution]).candidates[0], id: "mobility-goal",
      domainLabel: "ניידות, יציבות ומדרגות במרחב הגן", goal: "ניידות" },
  ];
  const approvedGoals = [
    { id: "overarching-1", label: "השתתפות · השתתפות במשחק, בקבוצה ובפעילויות הגן", status: "פעילה" },
    { id: "overarching-2", label: "עצמאות · עצמאות בשגרות יום־יום ובמעברים", status: "פעילה" },
    { id: "overarching-3", label: "ויסות · ויסות והבעת צרכים במצבי שינוי ועומס", status: "פעילה" },
  ];
  expect(matchingApprovedOverarchingGoal(candidates[0].domainLabel, approvedGoals)?.id).toBe("overarching-1");
  expect(matchingApprovedOverarchingGoal(candidates[2].domainLabel, approvedGoals)?.id).toBe("overarching-3");
  const mapped = applySharedEcologicalGoalRules([
    { candidateId: "meeting-goal", environmentIds: ["yard"], timeline: "", evaluation: "" },
    { candidateId: "craft-goal", environmentIds: ["yard"], timeline: "", evaluation: "" },
    { candidateId: "sensory-goal", environmentIds: ["yard"], timeline: "", evaluation: "" },
    { candidateId: "mobility-goal", environmentIds: ["yard"], timeline: "", evaluation: "" },
  ], candidates, approvedGoals, environments, "special_ed_kindergarten");
  expect(mapped[0].environmentIds).toEqual(["meeting"]);
  expect(mapped[0].overarchingGoalIds).toEqual(["overarching-1"]);
  expect(mapped[1].environmentIds).toEqual(["workshop_art", "table_games"]);
  expect(mapped[2].overarchingGoalIds).toEqual(["overarching-3"]);
  expect(mapped[3].overarchingGoalIds).toEqual(["overarching-2"]);
});

it("renders a mapped meeting goal under its primary environment in the Word document", async () => {
  const content = buildEcologicalDraft(state(), [contribution]);
  content.educationalSettingType = "special_ed_kindergarten";
  const candidate = content.candidates[0];
  candidate.domainLabel = "השתתפות במפגש ולמידה בקבוצה";
  candidate.goal = "ישתתף במפגש קבוצתי קצר בגן.";
  content.environments = [
    { id: "group_meeting", label: "מפגש קבוצתי" },
    { id: "yard", label: "חצר" },
  ];
  content.overarchingGoals = [{
    id: "approved-group-goal",
    label: "השתתפות · השתתפות במשחק, בקבוצה ובפעילויות הגן",
    status: "פעילה",
  }];
  content.goals = [{
    candidateId: content.candidates[1].id,
    environmentIds: ["yard"],
    timeline: "עד אמצע שנה",
    evaluation: "ב־4 מתוך 5 הזדמנויות",
  }, {
    candidateId: candidate.id,
    environmentIds: ["yard"],
    timeline: "עד אמצע שנה",
    evaluation: "ב־3 מתוך 5 הזדמנויות",
  }];
  const buffer = await buildEcologicalDocx({
    id: "mapped-meeting-goal",
    version: 1,
    status: "draft",
    school_year: "2026",
    period: "beginning",
    author_name: "מנהלת",
    created_at: "2026-11-15",
    content,
  });
  const dir = mkdtempSync(join(tmpdir(), "eco-mapped-goal-"));
  try {
    const file = join(dir, "plan.docx");
    writeFileSync(file, buffer);
    const xml = execFileSync("unzip", ["-p", file, "word/document.xml"], { encoding: "utf8" });
    const visibleText = [...xml.matchAll(/<w:t(?:\s[^>]*)?>(.*?)<\/w:t>/g)]
      .map((match) => match[1])
      .join(" ");
    expect(visibleText).toContain("מטרה 1 —");
    expect(visibleText).toContain("מטרה 2 —");
    expect(visibleText.indexOf("מטרה 1 —")).toBeLessThan(visibleText.indexOf("מטרה 2 —"));
    expect(visibleText.slice(visibleText.indexOf("מטרה 1 —"), visibleText.indexOf("מטרה 2 —")))
      .toContain("השתתפות במפגש ולמידה בקבוצה");
    expect(visibleText).toContain("מפגש קבוצתי");
    expect(visibleText).toContain("השתתפות במשחק, בקבוצה ובפעילויות הגן");
    expect(visibleText).not.toContain("סביבות: חצר");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it("prints participating professionals, separates home recommendations, and removes duplicate material labels", async () => {
  const content = buildEcologicalDraft(state(), [contribution]);
  content.educationalSettingType = "special_ed_kindergarten";
  content.candidates[0].materials = "אמצעים: כלי ציור · אמצעים: דף פעילות";
  content.sources.push({
    ...content.sources[0],
    id: "speech-source",
    author_id: "speech-therapist",
    author_name: "קלינאית תקשורת",
    profession: "speech_language_pathologist",
  });
  content.professionalProfileFallbacks = [
    {
      sourceId: content.sources[0].id,
      profession: "occupational_therapist",
      strengths: [],
      supportFocuses: [],
      homeRecommendations: ["מומלץ להציע פעילות קצרה בבית."],
    },
    {
      sourceId: "speech-source",
      profession: "speech_language_pathologist",
      strengths: [],
      supportFocuses: [],
      homeRecommendations: ["מומלץ לתרגל בחירה בזמן משחק."],
    },
  ];
  const speechCandidate = {
    ...content.candidates[0],
    id: "speech-objective-candidate",
    profession: "speech_language_pathologist",
    domainLabel: "תקשורת תפקודית",
    goal: "יביע בקשה בדרך תקשורת מוסכמת בזמן משחק.",
    activity: "בחירה במהלך משחק",
    materials: "",
  };
  content.candidates.push(speechCandidate);
  content.goals = [{
    candidateId: content.candidates[0].id,
    environmentIds: ["yard"],
    timeline: "עד אמצע השנה",
    evaluation: "ב־4 מתוך 5 הזדמנויות",
    objectives: [{
      candidateId: speechCandidate.id,
      timeline: "עד אמצע השנה",
      evaluation: "ב־3 מתוך 4 הזדמנויות",
    }],
  }];
  const buffer = await buildEcologicalDocx({
    id: "team-signatures-and-formatting",
    version: 1,
    status: "draft",
    school_year: "2026",
    period: "mid",
    author_name: "מנהלת",
    created_at: "2026-11-15",
    content,
  });
  const directory = mkdtempSync(join(tmpdir(), "eco-team-signatures-"));
  try {
    const file = join(directory, "plan.docx");
    writeFileSync(file, buffer);
    const xml = execFileSync("unzip", ["-p", file, "word/document.xml"], { encoding: "utf8" });
    const visibleText = [...xml.matchAll(/<w:t(?:\s[^>]*)?>(.*?)<\/w:t>/g)]
      .map((match) => match[1])
      .join(" ");
    expect(visibleText).toContain("מרפאה בעיסוק");
    expect(visibleText).toContain("קלינאית תקשורת");
    expect(visibleText).toContain("יביע בקשה בדרך תקשורת מוסכמת בזמן משחק.");
    expect([...visibleText.matchAll(/אמצעים:/g)]).toHaveLength(1);
    expect(visibleText).toContain("אמצעים: כלי ציור · דף פעילות");
    expect(xml).toContain("ריפוי בעיסוק: מומלץ להציע פעילות קצרה בבית.");
    expect(xml).toContain("קלינאות תקשורת: מומלץ לתרגל בחירה בזמן משחק.");
    expect(xml).not.toContain("בית.קלינאות תקשורת");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it("keeps classroom wording in an explicitly non-kindergarten organization plan", async () => {
  const s = state();
  s.child.age = 8;
  s.educationalSettingType = "special_ed_school";
  const content = buildEcologicalDraft(s, s.contributions);
  content.context.formativeEvaluation = "תצפית על פעילות בכיתה";
  content.context.accessibilityFurniture = "הישיבה ליד שולחן התלמיד בסביבת הכיתה";
  const buffer = await buildEcologicalDocx({
    id: "school-plan",
    version: 1,
    status: "final",
    school_year: "2026",
    period: "beginning",
    author_name: "מנהלת לדוגמה",
    created_at: "2026-11-12",
    content,
  });
  const dir = mkdtempSync(join(tmpdir(), "eco-school-docx-"));
  try {
    const file = join(dir, "plan.docx");
    writeFileSync(file, buffer);
    const xml = execFileSync("unzip", ["-p", file, "word/document.xml"], { encoding: "utf8" });
    expect(xml).not.toContain("תצפית על פעילות בכיתה");
    expect(xml).toContain("הישיבה ליד שולחן התלמיד בסביבת הכיתה");
    expect(xml).not.toContain("תצפית על פעילות בגן");
    expect(xml).not.toContain("שולחן הפעילות / שולחן היצירה");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
