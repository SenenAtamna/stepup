import { describe, expect, it } from "vitest";
import {
  buildGoalRecommendationsPrompt,
  buildGoalRecommendationsResponseFormat,
  buildIEPPrompt,
  filterGoalBankForProfessionAndAge,
  fallbackGoalRecommendations,
  getGoalBankProfessionLookupValues,
  isGoalBankEntryAgeEligible,
  normalizeProfession,
  normalizeGoalRecommendations,
  normalizeGoalRecommendationsWithDiagnostics,
  getGoalRecommendationFitReason,
  salvageJsonResponse,
} from "../src/routes/smart-content/engine";
import { getLibraryProfessionQuestionnaire } from "../src/routes/smart-content/library";
import {
  getApprovedGoalDiagnosisClusters,
  mapGoalBankItemToProfileDomains,
  mergeApprovedGoalBankWithCatalog,
} from "../src/lib/approved-clinical-goal-catalog";
import { KINDERGARTEN_TEACHER_GOAL_BANK } from "../src/routes/smart-content/library/generated/kindergarten-teacher-goal-bank";
import {
  APPROVED_CLINICAL_GOAL_CATALOG,
  APPROVED_GROUP_A_GOAL_CATALOG,
  APPROVED_GROUP_B_GOAL_CATALOG,
  APPROVED_KINDERGARTEN_GOAL_CATALOG,
  PROFILE_GOAL_DOMAIN_IDS,
  getApprovedClinicalGoals,
  getApprovedGroupAGoals,
  normalizeApprovedCatalogProfession,
  normalizeApprovedGoalText,
} from "@workspace/stepup-catalog/approved-clinical-goal-catalog";

const goalBank = [
  {
    profession: "מנתח/ת התנהגות",
    category: "קשיי התנהגות והתנהגות מאתגרת",
    base_goal: "שיפור היענות להוראות מבוגר והפחתת סרבנות",
  },
  {
    profession: "מנתח/ת התנהגות",
    category: "תקשורת פונקציונלית והבעת צרכים",
    base_goal: "שימוש עצמאי בתקשורת תפקודית להבעת צורך",
  },
  {
    profession: "מנתח/ת התנהגות",
    category: "מיומנויות חברתיות",
    base_goal: "יזימת אינטראקציה חברתית חיובית עם בני הגיל",
  },
  {
    profession: "מנתח/ת התנהגות",
    category: "ויסות עצמי והרגעה",
    base_goal: "שימוש באסטרטגיות הרגעה עצמית בעת הופעת סימני מוצפות",
  },
];

describe("safe goal recommendations", () => {
  it("explains profile-domain matches without exposing the saved notes", () => {
    const reason = getGoalRecommendationFitReason(
      { category: "עיבוד חושי" },
      {
        sensory_status: "זקוק/ה לתמיכה",
        sensory_notes: "מידע קליני פרטי",
        motor_gross_status: "",
        motor_gross_notes: "",
        motor_fine_status: "",
        motor_fine_notes: "",
        social_status: "",
        social_notes: "",
        cognitive_status: "",
        cognitive_notes: "",
        adl_status: "",
        adl_notes: "",
      },
    );

    expect(reason).toContain("העיבוד החושי");
    expect(reason).not.toContain("מידע קליני פרטי");
  });

  it("uses an age/profession bank explanation when the category has no saved matching profile field", () => {
    const reason = getGoalRecommendationFitReason(
      { category: "ניידות" },
      {
        sensory_status: "",
        sensory_notes: "",
        motor_gross_status: "",
        motor_gross_notes: "",
        motor_fine_status: "",
        motor_fine_notes: "",
        social_status: "",
        social_notes: "",
        cognitive_status: "",
        cognitive_notes: "",
        adl_status: "",
        adl_notes: "",
      },
    );

    expect(reason).toContain("לפי המקצוע והגיל");
    expect(reason).toContain("ניידות");
  });

  it("matches legacy special-education bank rows without changing normalized prompt names", () => {
    expect(getGoalBankProfessionLookupValues("חינוך מיוחד והוראה מותאמת")).toEqual([
      "חינוך (חינוך מיוחד)",
      "מחנך",
    ]);
  });

  it("keeps other profession bank lookups exact", () => {
    expect(getGoalBankProfessionLookupValues("קלינאות תקשורת")).toEqual([
      "קלינאית תקשורת",
    ]);
  });

  it("normalizes the newly supported professions to canonical bank names", () => {
    expect(normalizeProfession("פיזיותרפיסטית")).toBe("פיזיותרפיה");
    expect(normalizeProfession("טיפול רגשי והבעתי")).toBe("טיפול רגשי");
    expect(normalizeProfession("מנתחת התנהגות (ABA)")).toBe("מנתח/ת התנהגות");
    expect(normalizeProfession("kindergarten_teacher")).toBe("גננת");
  });

  it("filters approved bank entries by canonical profession and inclusive age range", () => {
    const sourcedGoals = [
      {
        profession: "פיזיותרפיה",
        category: "ניידות",
        base_goal: "מטרה פיזיותרפית לילדים",
        age_min: 4,
        age_max: 12,
      },
      {
        profession: "פיזיותרפיה",
        category: "ניידות",
        base_goal: "מטרה פיזיותרפית למתבגרים",
        age_min: 13,
        age_max: 18,
      },
      {
        profession: "טיפול רגשי",
        category: "ויסות רגשי",
        base_goal: "מטרה רגשית לילדים",
        age_min: 4,
        age_max: 12,
      },
    ];

    expect(
      filterGoalBankForProfessionAndAge(
        sourcedGoals,
        "פיזיותרפיסטית",
        12,
      ).map((goal) => goal.base_goal),
    ).toEqual(["מטרה פיזיותרפית לילדים"]);
    expect(
      filterGoalBankForProfessionAndAge(
        sourcedGoals,
        "טיפול רגשי והבעתי",
        12,
      ).map((goal) => goal.base_goal),
    ).toEqual(["מטרה רגשית לילדים"]);
    expect(
      filterGoalBankForProfessionAndAge(
        sourcedGoals,
        "פיזיותרפיסטית",
        13,
      ).map((goal) => goal.base_goal),
    ).toEqual(["מטרה פיזיותרפית למתבגרים"]);
  });

  it("maps existing goal-bank topics onto the ten profile domains", () => {
    expect(mapGoalBankItemToProfileDomains({
      category: "גרפומוטוריקה, עיצוב אותיות ואחיזה",
      base_goal: "שיפור כתיבה",
    })).toEqual(expect.arrayContaining([
      "motor_function",
      "learning_academic_participation",
    ]));
    expect(mapGoalBankItemToProfileDomains({
      category: "ויסות חושי ומוכנות לישיבה ולמידה",
      base_goal: "הפחתת עומס חושי בזמן למידה",
    })).toEqual(expect.arrayContaining([
      "sensory_processing",
      "learning_academic_participation",
    ]));
    expect(mapGoalBankItemToProfileDomains({
      category: "תפקוד קוגניטיבי-ניהולי",
      base_goal: "תכנון וארגון שלבי עבודה",
    })).toContain("cognitive_executive");
  });

  it("keeps the runtime catalog profession-scoped and maps all ten therapist profile domains", () => {
    const therapistDomains = PROFILE_GOAL_DOMAIN_IDS.slice(0, 10);
    const mappedDomains = new Set(
      APPROVED_GROUP_A_GOAL_CATALOG.flatMap((goal) => goal.domainIds),
    );
    expect(therapistDomains.every((domainId) => mappedDomains.has(domainId))).toBe(true);
    expect(new Set(APPROVED_GROUP_A_GOAL_CATALOG.map((goal) => goal.id)).size)
      .toBe(APPROVED_GROUP_A_GOAL_CATALOG.length);
    expect(APPROVED_GROUP_A_GOAL_CATALOG.every((goal) =>
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(goal.id),
    )).toBe(true);
    expect(new Set(APPROVED_GROUP_A_GOAL_CATALOG.map((goal) => goal.profession))).toEqual(
      new Set(["ריפוי בעיסוק", "קלינאות תקשורת", "פיזיותרפיה"]),
    );
  });

  it.each([
    { profession: "טיפול רגשי", clusters: ["emotional_behavioral", "asd_communication", "adhd_executive"] },
    { profession: "מנתח/ת התנהגות", clusters: ["asd_communication", "emotional_behavioral", "adhd_executive"] },
    { profession: "חינוך מיוחד והוראה מותאמת", clusters: ["learning_disability", "adhd_executive", "language_developmental_delay"] },
  ])("adds 48 age-banded goals covering every profile domain for $profession", ({ profession, clusters }) => {
    const groupDomains = PROFILE_GOAL_DOMAIN_IDS.slice(0, 10);
    const canonical = normalizeApprovedCatalogProfession(profession);
    const goals = APPROVED_GROUP_B_GOAL_CATALOG.filter((goal) => goal.profession === canonical);
    expect(goals).toHaveLength(48);
    expect(new Set(goals.map((goal) => goal.id)).size).toBe(48);
    expect(goals.every((goal) =>
      goal.diagnosisClusters?.some((cluster) => clusters.includes(cluster)),
    ))
      .toBe(true);

    for (const [age, band] of [[4, [3, 6]], [9, [6, 12]], [15, [13, 18]]] as const) {
      const ageGoals = getApprovedClinicalGoals(profession, age);
      expect(ageGoals).toHaveLength(16);
      expect(ageGoals.every((goal) => goal.minAge === band[0] && goal.maxAge === band[1])).toBe(true);
      const covered = new Set(ageGoals.flatMap((goal) => goal.domainIds));
      expect(groupDomains.every((domainId) => covered.has(domainId))).toBe(true);
    }
  });

  it.each([
    "ריפוי בעיסוק",
    "קלינאות תקשורת",
    "פיזיותרפיה",
    "טיפול רגשי",
    "מנתח/ת התנהגות",
    "חינוך מיוחד והוראה מותאמת",
  ])("pairs legacy future-tense catalog entries with a general parent title for %s", (profession) => {
    const source = getApprovedClinicalGoals(profession, 4).find(
      (goal) => goal.overarching_goal && goal.suggestedObjectives?.includes(goal.base_goal),
    );
    expect(source).toBeDefined();
    const mapped = mergeApprovedGoalBankWithCatalog([], profession, 4)
      .find((goal) => goal.id === source!.id);

    expect(mapped).toBeDefined();
    expect(mapped?.base_goal).toBe(source?.overarching_goal);
    expect(mapped?.suggestedObjectives).toContain(source?.base_goal);
    expect(mapped?.indicators).toContain(source?.base_goal);
    expect(new Set(mapped?.domainIds)).toEqual(new Set(source?.domainIds));
    expect(mapped?.id).toBe(source?.id);
  });

  it("adds sixteen kindergarten goals across four domains and keeps them diagnosis-free", () => {
    expect(APPROVED_KINDERGARTEN_GOAL_CATALOG).toHaveLength(16);
    expect(new Set(APPROVED_KINDERGARTEN_GOAL_CATALOG.map((goal) => goal.id)).size).toBe(16);
    for (const domainId of PROFILE_GOAL_DOMAIN_IDS.slice(10)) {
      expect(APPROVED_KINDERGARTEN_GOAL_CATALOG.filter((goal) =>
        goal.domainIds.includes(domainId),
      )).toHaveLength(4);
    }
    expect(APPROVED_CLINICAL_GOAL_CATALOG.filter((goal) => goal.profession === "גננת"))
      .toEqual(APPROVED_KINDERGARTEN_GOAL_CATALOG);

    const goals = mergeApprovedGoalBankWithCatalog(
      [],
      "גננת",
      5,
      {
        selectedDomainIds: ["kindergarten_routines"],
        diagnosis: "אבחנה רשמית: diagnosis-leak-marker",
        diagnosisStatus: "confirmed",
      },
    );
    expect(goals.length).toBeGreaterThanOrEqual(26);
    expect(goals.every((goal) => goal.diagnosisClusters.length === 0)).toBe(true);
    const recommendations = fallbackGoalRecommendations(
      goals,
      { diagnosis: "diagnosis-leak-marker", background: "שגרות הגן" },
      { selectedDomainIds: ["kindergarten_routines"], diagnosisClusters: [] },
    );
    expect(recommendations.length).toBeGreaterThanOrEqual(3);
    expect(recommendations.length).toBeLessThanOrEqual(6);
    expect(recommendations.every((item) =>
      goals.find((goal) => goal.base_goal === item.description)?.domainIds.includes("kindergarten_routines"),
    )).toBe(true);
  });

  it("merges the existing kindergarten source goals without duplicate text", () => {
    const existing = KINDERGARTEN_TEACHER_GOAL_BANK.goals.find((goal) =>
      goal.min_age <= 5 && goal.max_age >= 5,
    );
    expect(existing).toBeDefined();
    const databaseGoal = {
      id: "00000000-0000-4000-8000-000000000777",
      profession: "גננת",
      category: existing!.domain,
      base_goal: existing!.goal,
      age_min: existing!.min_age,
      age_max: existing!.max_age,
    };
    const merged = mergeApprovedGoalBankWithCatalog(
      [databaseGoal],
      "גננת",
      5,
      {
        diagnosis: "DIAGNOSIS_LEAK_SENTINEL",
        diagnosisStatus: "confirmed",
        selectedDomainIds: ["kindergarten_routines"],
      },
    );

    expect(merged).toHaveLength(26);
    expect(merged.filter((goal) =>
      goal.suggestedObjectives?.some((objective) =>
        normalizeApprovedGoalText(objective) === normalizeApprovedGoalText(existing!.goal),
      ),
    )).toHaveLength(1);
    expect(merged.find((goal) =>
      goal.suggestedObjectives?.includes(existing!.goal),
    )?.id)
      .toBe(databaseGoal.id);
    expect(getApprovedGoalDiagnosisClusters("גננת", "DIAGNOSIS_LEAK_SENTINEL", "confirmed"))
      .toEqual([]);
  });

  it("merges database and runtime goals by normalized text while retaining the database identity", () => {
    const catalogGoal = getApprovedGroupAGoals("ריפוי בעיסוק", 9)
      .find((goal) => goal.domainIds.includes("adaptive_daily_living"));
    expect(catalogGoal).toBeDefined();
    const merged = mergeApprovedGoalBankWithCatalog(
      [{
        id: "database-goal-id",
        profession: "ריפוי בעיסוק",
        category: catalogGoal!.category,
        base_goal: `${catalogGoal!.base_goal}.`,
        age_min: 6,
        age_max: 12,
        short_term_objectives: [
          { objective: "יבצע רצף מותאם של שלבי התארגנות." },
        ],
      }],
      "ריפוי בעיסוק",
      9,
      { selectedDomainIds: ["adaptive_daily_living"] },
    );
    const normalizedGoal = normalizeApprovedGoalText(catalogGoal!.base_goal);
    const duplicate = merged.filter((goal) =>
      goal.suggestedObjectives?.some(
        (objective) => normalizeApprovedGoalText(objective) === normalizedGoal,
      ),
    );
    expect(duplicate).toHaveLength(1);
    expect(duplicate[0]?.id).toBe("database-goal-id");
    expect(duplicate[0]?.domainIds).toContain("adaptive_daily_living");
    expect(duplicate[0]?.suggestedObjectives).toContain(
      "יבצע רצף מותאם של שלבי התארגנות.",
    );
  });

  it.each([
    {
      profession: "ריפוי בעיסוק",
      domainId: "adaptive_daily_living",
      diagnosis: "אבחנה רשמית: ADHD",
      status: "confirmed" as const,
      ages: [4, 9, 15],
    },
    {
      profession: "קלינאות תקשורת",
      domainId: "communication_language",
      diagnosis: "אבחנה רשמית: אפרקסיה של הדיבור",
      status: "confirmed" as const,
      ages: [4, 9, 15],
    },
    {
      profession: "פיזיותרפיה",
      domainId: "learning_academic_participation",
      diagnosis: "אבחנה רשמית: שיתוק מוחין",
      status: "confirmed" as const,
      ages: [4, 9, 15],
    },
  ])("prioritizes four age- and diagnosis-matched approved goals for $profession", ({
    profession,
    domainId,
    diagnosis,
    status,
    ages,
  }) => {
    for (const age of ages) {
      const diagnosisClusters = getApprovedGoalDiagnosisClusters(diagnosis, status, profession);
      const bank = mergeApprovedGoalBankWithCatalog([], profession, age, {
        selectedDomainIds: [domainId],
        diagnosis,
        diagnosisStatus: status,
      });
      expect(bank.length).toBeGreaterThanOrEqual(4);
      expect(bank.slice(0, 4).every((goal) =>
        goal.domainIds.includes(domainId)
        && age >= goal.age_min
        && age <= goal.age_max
        && goal.diagnosisClusters.some((cluster) => diagnosisClusters.includes(cluster)),
      )).toBe(true);
      const fallback = fallbackGoalRecommendations(
        bank,
        { diagnosis, background: "תיאור כללי של השתתפות" },
        { selectedDomainIds: [domainId], diagnosisClusters },
      );
      expect(fallback.length).toBeGreaterThanOrEqual(3);
      expect(fallback.filter((recommendation) =>
        bank.find((goal) => goal.base_goal === recommendation.description)?.domainIds.includes(domainId),
      ).length).toBeGreaterThanOrEqual(3);
    }
  });

  it("fails closed for missing ages, missing bounds, and invalid ranges", () => {
    expect(
      filterGoalBankForProfessionAndAge(goalBank, "מנתח/ת התנהגות", null),
    ).toEqual([]);
    expect(isGoalBankEntryAgeEligible({ age_min: null, age_max: 12 }, 7)).toBe(false);
    expect(isGoalBankEntryAgeEligible({ age_min: 13, age_max: 12 }, 12)).toBe(false);
    expect(isGoalBankEntryAgeEligible({ age_min: 4, age_max: 12 }, 12)).toBe(true);
  });

  it("asks the model for bank indexes and limits it to profile evidence", () => {
    const prompt = buildGoalRecommendationsPrompt(
      {
        name: "ילד שלא נשלח",
        gender: "זכר",
        age: 7,
      diagnosis: "ASD",
        strengths: "אוהב פאזלים",
      },
      "מנתחת התנהגות",
      goalBank,
    );

    expect(prompt).toContain('"bank_index":1');
    expect(prompt).toContain("exactly a 1-based integer from 1 to 4");
    expect(prompt).toContain("Return no more than 4 distinct indexes");
    expect(prompt).toContain("Do not infer a diagnosis");
    expect(prompt).toContain("אוהב פאזלים");
    expect(prompt).not.toContain("ילד שלא נשלח");
  });

  it("keeps parent titles and linked objective suggestions distinct in recommendation prompts", () => {
    const prompt = buildGoalRecommendationsPrompt(
      { name: "", gender: "לא צוין", age: 5 },
      "ריפוי בעיסוק",
      [{
        profession: "ריפוי בעיסוק",
        category: "השתתפות",
        base_goal: "קידום השתתפות במשחק",
        overarching_goal: "קידום השתתפות במשחק",
        suggestedObjectives: ["התלמיד/ה ישתתף/תשתתף במשחק משותף."],
        indicators: [],
        strategies: [],
      }],
    );

    expect(prompt).toContain("קידום השתתפות במשחק");
    expect(prompt).toContain("Suggested objective(s), not the Goal title");
    expect(prompt).toContain("התלמיד/ה ישתתף/תשתתף במשחק משותף.");
    expect(prompt).toContain("general verbal-noun title");
    expect(prompt).toContain("suggested future-tense action sentences belong only under Objectives");
  });

  it("keeps the IEP prompt's verbal-noun Goal and future-action Objective distinction", () => {
    const prompt = buildIEPPrompt(
      { name: "", gender: "לא צוין", age: 6 },
      "ריפוי בעיסוק",
      [{
        profession: "ריפוי בעיסוק",
        category: "השתתפות",
        base_goal: "קידום השתתפות במשחק",
        overarching_goal: "קידום השתתפות במשחק",
        suggestedObjectives: ["התלמיד/ה ישתתף/תשתתף במשחק משותף."],
        indicators: [],
        strategies: [],
      }],
      undefined,
      undefined,
      undefined,
      undefined,
      ["קידום השתתפות ותקשורת במפגש"],
    );
    expect(prompt).toContain("שם פעולה");
    expect(prompt).toContain("פעולה נצפית בעתיד");
    expect(prompt).toContain("Suggested objectives, not the Goal title");
    expect(prompt).toContain("התלמיד/ה ישתתף/תשתתף במשחק משותף.");
    expect(prompt).toContain("Keep each therapist-approved existing description exactly as provided");
  });

  it("includes every selected-domain expansion and validated question note as weighted evidence", () => {
    const questionnaire = getLibraryProfessionQuestionnaire("מנתח/ת התנהגות");
    const category = questionnaire.categories[0];
    const question = category.questions[0];
    const domainExpansion = "זקוק לתזכורת חזותית בתחילת פעילות קבוצתית";
    const questionNote = "מתחיל לאחר הדגמה קצרה וממשיך באופן עצמאי";
    const storedNotes = [
      `[stepup:selected-domains:v1] ${category.id}`,
      `[category:${questionnaire.key}:${category.id}]`,
      domainExpansion,
      `[question-note:${question.id}]`,
      `שאלה: ${question.text}`,
      questionNote,
      "[/question-note]",
      "[/category]",
    ].join("\n");
    const storageField = `${category.notesStorageKey}_notes`;
    const prompt = buildGoalRecommendationsPrompt(
      {
        name: "ילד שלא נשלח",
        gender: "לא צוין",
        age: 7,
        [storageField]: storedNotes,
      },
      "מנתח/ת התנהגות",
      goalBank,
      undefined,
      [category.id],
    );

    expect(prompt).toContain(domainExpansion);
    expect(prompt).toContain(questionNote);
    expect(prompt).toContain(question.text);
    expect(prompt).toContain("Give full clinical weight to every therapist-authored domain expansion and question-specific note");
    expect(prompt).not.toContain("[question-note:");
    expect(prompt).not.toContain("[/category]");
    expect(prompt).not.toContain("ילד שלא נשלח");
  });

  it("builds a strict structured-output schema bounded by the current bank", () => {
    expect(buildGoalRecommendationsResponseFormat(goalBank.length)).toMatchObject({
      type: "json_schema",
      json_schema: {
        name: "goal_recommendations",
        strict: true,
        schema: {
          properties: {
            recommendations: {
              minItems: 3,
              maxItems: 4,
              items: {
                properties: {
                  bank_index: { type: "integer", minimum: 1, maximum: goalBank.length },
                },
              },
            },
          },
        },
      },
    });
  });

  it("restores exact bank wording and ignores invented descriptions", () => {
    const result = normalizeGoalRecommendations(
      {
        recommendations: [
          { bank_index: 1, description: "מטרה שהמודל המציא" },
          { bank_index: 1 },
          { bank_index: 99 },
          { bank_index: 2 },
        ],
      },
      goalBank,
      { diagnosis: "בדיקה" },
    );

    expect(result).toEqual([
      {
        id: "bank-1",
        description: goalBank[0].base_goal,
        category: goalBank[0].category,
      },
      {
        id: "bank-2",
        description: goalBank[1].base_goal,
        category: goalBank[1].category,
      },
      {
        id: "bank-3",
        description: goalBank[2].base_goal,
        category: goalBank[2].category,
      },
    ]);
  });

  it("accepts numeric strings and unique bank identifiers while continuing past duplicates and bad indexes", () => {
    const bankWithIds = goalBank.map((goal, index) => ({
      ...goal,
      id: `approved-goal-${index + 1}`,
    }));
    const result = normalizeGoalRecommendationsWithDiagnostics(
      {
        recommendations: [
          { bank_index: "2" },
          { bank_index: 2 },
          { bank_index: 99 },
          { goal_id: "approved-goal-3" },
          { bank_index: "not-an-index" },
          { bank_index: 1 },
        ],
      },
      bankWithIds,
      { diagnosis: "בדיקה" },
    );

    expect(result.recommendations.map((goal) => goal.id)).toEqual([
      "bank-2",
      "bank-3",
      "bank-1",
    ]);
    expect(result.diagnostics).toEqual({
      bankSize: 4,
      rawItemCount: 6,
      validCount: 3,
    });
  });

  it.each([
    { value: { recommendations: [] }, reason: "empty_model_array" },
    { value: { recommendations: [{ bank_index: 0 }, { bank_index: "99" }] }, reason: "out_of_range_indices" },
    { value: { recommendations: [{ unexpected: true }] }, reason: "unparseable_items" },
  ] as const)("fills to the minimum approved count and classifies $reason", ({ value, reason }) => {
    const result = normalizeGoalRecommendationsWithDiagnostics(
      value,
      goalBank,
      { diagnosis: "" },
    );
    expect(result.recommendations).toHaveLength(3);
    expect(result.recommendations.every((goal) =>
      goalBank.some((bankGoal) => bankGoal.base_goal === goal.description),
    )).toBe(true);
    expect(result.diagnostics).toMatchObject({
      bankSize: goalBank.length,
      validCount: 0,
      fallbackReasonCategory: reason,
    });
  });

  it("reports an empty bank without manufacturing a recommendation", () => {
    const result = normalizeGoalRecommendationsWithDiagnostics(
      { recommendations: [{ bank_index: 1 }] },
      [],
      { diagnosis: "" },
    );
    expect(result.recommendations).toEqual([]);
    expect(result.diagnostics).toEqual({
      bankSize: 0,
      rawItemCount: 1,
      validCount: 0,
      fallbackReasonCategory: "empty_bank",
    });
  });

  it("adds a communication/social bank goal only for formally confirmed ASD", () => {
    const result = normalizeGoalRecommendations(
      { recommendations: [{ bank_index: 1 }, { bank_index: 4 }] },
      goalBank,
      { diagnosis: "אבחנה רשמית: אוטיזם" },
    );

    expect(result).toHaveLength(3);
    expect(result.some((goal) => /תקשור|חבר/.test(goal.category))).toBe(true);
    expect(result.every((goal) => goalBank.some((bankGoal) => bankGoal.base_goal === goal.description))).toBe(true);
  });

  it("does not apply the ASD goal rule to evaluation or legacy text", () => {
    for (const diagnosis of ["בבירור אבחוני: ASD", "ASD"]) {
      const result = normalizeGoalRecommendations(
        { recommendations: [{ bank_index: 1 }, { bank_index: 4 }, { bank_index: 2 }] },
        goalBank,
        { diagnosis },
      );
      expect(result.map((goal) => goal.id)).toEqual(["bank-1", "bank-4", "bank-2"]);
    }
  });

  it("salvages a malformed recommendation envelope without trusting text", () => {
    const salvaged = salvageJsonResponse(
      '{"recommendations":[{"bank_index":2},]}',
      "goal_recommendations",
    );

    expect(salvaged?.recommendations).toEqual([{ bank_index: 2 }]);
  });

  it("returns up to six exact bank goals when AI has no usable answer", () => {
    const result = fallbackGoalRecommendations(goalBank, {
      diagnosis: "",
      background: "קושי בתקשורת",
      strengths: "",
      adaptations: "",
      sensory_status: "",
      sensory_notes: "",
      motor_gross_status: "",
      motor_gross_notes: "",
      motor_fine_status: "",
      motor_fine_notes: "",
      social_status: "",
      social_notes: "",
      cognitive_status: "",
      cognitive_notes: "",
      adl_status: "",
      adl_notes: "",
    });

    expect(result).toHaveLength(4);
    expect(result.every((goal) =>
      goalBank.some((bankGoal) => bankGoal.base_goal === goal.description),
    )).toBe(true);
  });
});