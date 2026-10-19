import { describe, expect, it } from "vitest";
import {
  buildGoalRecommendationsPrompt,
  fallbackGoalRecommendations,
  getGoalBankProfessionLookupValues,
  normalizeGoalRecommendations,
  salvageJsonResponse,
} from "../src/routes/smart-content/engine";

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
    expect(prompt).toContain("at most three");
    expect(prompt).toContain("Do not infer a diagnosis");
    expect(prompt).toContain("אוהב פאזלים");
    expect(prompt).not.toContain("ילד שלא נשלח");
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
    ]);
  });

  it("adds a communication/social bank goal for ASD without exceeding three", () => {
    const result = normalizeGoalRecommendations(
      { recommendations: [{ bank_index: 1 }, { bank_index: 4 }] },
      goalBank,
      { diagnosis: "אוטיזם" },
    );

    expect(result).toHaveLength(3);
    expect(result.some((goal) => /תקשור|חבר/.test(goal.category))).toBe(true);
    expect(result.every((goal) => goalBank.some((bankGoal) => bankGoal.base_goal === goal.description))).toBe(true);
  });

  it("salvages a malformed recommendation envelope without trusting text", () => {
    const salvaged = salvageJsonResponse(
      '{"recommendations":[{"bank_index":2},]}',
      "goal_recommendations",
    );

    expect(salvaged?.recommendations).toEqual([{ bank_index: 2 }]);
  });

  it("returns up to three exact bank goals when AI has no usable answer", () => {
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

    expect(result).toHaveLength(3);
    expect(result.every((goal) =>
      goalBank.some((bankGoal) => bankGoal.base_goal === goal.description),
    )).toBe(true);
  });
});