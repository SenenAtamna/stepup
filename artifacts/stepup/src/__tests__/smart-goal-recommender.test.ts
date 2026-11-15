import { describe, expect, it } from "vitest";
import { inferGoalEnvironmentIds, recommendSmartGoals, type SmartGoalCandidate } from "@workspace/stepup-catalog";

const goals: SmartGoalCandidate[] = [
  {
    id: "matched",
    profession: "גננת",
    domain: "מעברים ושגרות",
    goal: "מעבר בין פעילויות בגן",
    minAge: 3,
    maxAge: 6,
    settingTypes: ["special_ed_kindergarten"],
    tags: ["ויסות"],
    environments: ["yard"],
    overarchingGoalIds: ["og-1"],
  },
  {
    id: "school",
    profession: "גננת",
    domain: "למידה",
    goal: "ישתתף בשיעור בכיתה ויעבור במסדרון",
    minAge: 3,
    maxAge: 6,
  },
  {
    id: "too-young",
    profession: "גננת",
    domain: "תקשורת",
    goal: "יבקש עזרה",
    minAge: 7,
    maxAge: 10,
  },
  {
    id: "other-profession",
    profession: "ריפוי בעיסוק",
    domain: "ויסות",
    goal: "מטרה מתחום אחר",
    minAge: 3,
    maxAge: 6,
  },
  {
    id: "visual-schedule",
    profession: "גננת",
    domain: "מעברים",
    goal: "יעבור בין פעילויות לאחר הכנה",
    minAge: 3,
    maxAge: 6,
    accommodations: ["לוח קודם–אחר כך"],
  },
];

describe("recommendSmartGoals", () => {
  it("maps only explicit environment wording from approved goal text", () => {
    expect(inferGoalEnvironmentIds("מעברים ושגרות בגן", true)).toEqual(["transitions"]);
    expect(inferGoalEnvironmentIds("חיזוק אחיזה וכתיבה", true)).toEqual([]);
  });

  it("applies age, profession and early-childhood setting filters before scoring", () => {
    const results = recommendSmartGoals(goals, {
      age: 5,
      settingType: "special_ed_kindergarten",
      profession: "גננת",
      supportFocuses: ["ויסות חושי"],
      observations: [{ environment: "yard", documentsDifficulty: true }],
      activeOverarchingGoalIds: ["og-1"],
    });

    expect(results.map((goal) => goal.id)).toEqual(["matched", "visual-schedule"]);
    expect(results[0]).toMatchObject({
      relevanceScore: 100,
      reasons: [
        "תואם למוקד תמיכה",
        "תואם לסביבה שבה תועד קושי",
        "מקושר למטרת־על פעילה",
      ],
    });
  });

  it("does not treat a visual activity board as a school-only board", () => {
    const results = recommendSmartGoals(goals, {
      age: 5,
      settingType: "special_ed_kindergarten",
      profession: "גננת",
    });
    expect(results.some((goal) => goal.id === "visual-schedule")).toBe(true);
  });

  it("filters school-only wording from every recommendation field in early-childhood settings", () => {
    const results = recommendSmartGoals([
      { ...goals[0], id: "school-in-domain-category", domain: "קריאה בכיתה" },
      { ...goals[0], id: "school-in-objective", objectives: ["איתור התשובה בטקסט"] },
      { ...goals[0], id: "school-in-indicator", indicators: ["יבצע לפי הוראות המורה"] },
      { ...goals[0], id: "school-in-strategy", strategies: ["פתיחת ספר ומציאת עמוד"] },
      { ...goals[0], id: "school-in-domain", domain: "קריאה בכיתה" },
      { ...goals[0], id: "school-in-domain-2", domain: "קריאה", goal: "איך לדעת מה לחפש בשאלה?" },
      { ...goals[0], id: "school-in-strategy-2", strategies: ["דפי שורות מודגשים"] },
      { ...goals[0], id: "valid-kindergarten" },
    ], {
      age: 5,
      settingType: "special_ed_kindergarten",
      profession: "גננת",
    });

    expect(results.map((goal) => goal.id)).toEqual(["valid-kindergarten"]);
  });

  it("returns no suggestions when age is unavailable", () => {
    expect(recommendSmartGoals(goals, { age: null })).toEqual([]);
  });

  it("does not award points for unrecorded environments or inactive overarching goals", () => {
    const [result] = recommendSmartGoals([goals[0]], {
      age: 5,
      settingType: "special_ed_kindergarten",
      profession: "גננת",
      supportFocuses: [],
      observations: [{ environment: "yard", documentsDifficulty: false }],
      activeOverarchingGoalIds: [],
    });
    expect(result.relevanceScore).toBe(0);
    expect(result.reasons).toEqual([]);
  });

  it("filters unsupported setting-specific candidates", () => {
    const result = recommendSmartGoals([{
      ...goals[0],
      settingTypes: ["mainstream_institutional_inclusion"],
    }], {
      age: 5,
      settingType: "special_ed_kindergarten",
    });
    expect(result).toEqual([]);
  });
});
