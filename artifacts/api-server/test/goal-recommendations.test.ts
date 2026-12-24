import { describe, expect, it } from "vitest";
import {
  buildGoalRecommendationsPrompt,
  buildGoalRecommendationsResponseFormat,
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