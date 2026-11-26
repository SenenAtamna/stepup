import { describe, expect, it } from "vitest";
import {
  WORKSHEET_PROFESSION_KEYS,
  WORKSHEET_PROFESSION_MODULES,
  buildWorksheetImageSpec,
  getWorksheetGoalTemplateIds,
  getWorksheetInterestFallbackTemplateId,
  getWorksheetProfessionModule,
  resolveWorksheetProfession,
} from "@workspace/stepup-catalog/worksheet-professions";

describe("profession-isolated worksheet specifications", () => {
  it("registers seven isolated professions with occupational therapy and SLP implemented", () => {
    expect(WORKSHEET_PROFESSION_KEYS).toEqual([
      "occupational_therapy",
      "speech_language_pathology",
      "physical_therapy",
      "emotional_therapy",
      "behavior_analysis",
      "special_education",
      "kindergarten_teacher",
    ]);
    expect(Object.values(WORKSHEET_PROFESSION_MODULES)
      .filter((module) => module.implementation === "implemented")
      .map((module) => module.key)).toEqual([
        "occupational_therapy",
        "speech_language_pathology",
      ]);

    for (const key of WORKSHEET_PROFESSION_KEYS.filter((key) =>
      key !== "occupational_therapy" && key !== "speech_language_pathology",
    )) {
      const module = WORKSHEET_PROFESSION_MODULES[key];
      expect(module.templateIds).toEqual([]);
      expect(module.defaultFallbackTemplateId).toBeNull();
      expect(module.goalMappings).toEqual([]);
      expect(module.interestThemes).toEqual({});
      expect(module.interestFallbackTemplateIds).toEqual({});
    }
  });

  it("normalizes the existing profession labels without changing the isolated keys", () => {
    expect(resolveWorksheetProfession("ריפוי בעיסוק")).toBe("occupational_therapy");
    expect(resolveWorksheetProfession("occupational_therapist")).toBe("occupational_therapy");
    expect(resolveWorksheetProfession("speech_language_pathologist")).toBe("speech_language_pathology");
    expect(resolveWorksheetProfession("פיזיותרפיה")).toBe("physical_therapy");
    expect(resolveWorksheetProfession("טיפול רגשי")).toBe("emotional_therapy");
    expect(resolveWorksheetProfession("behavior_analyst")).toBe("behavior_analysis");
    expect(resolveWorksheetProfession("class_teacher")).toBe("special_education");
    expect(resolveWorksheetProfession("גננת")).toBe("kindergarten_teacher");
    expect(resolveWorksheetProfession("unknown profession")).toBeNull();
  });

  it("maps approved OT motor and visual goals, but does not force unrelated OT domains into a worksheet", () => {
    expect(getWorksheetGoalTemplateIds("occupational_therapy", {
      category: "מוטוריקה עדינה",
      description: "שיפור אחיזת עיפרון לאחיזה פונקציונלית",
    })).toContain("tracing-curves");
    expect(getWorksheetGoalTemplateIds("occupational_therapy", {
      category: "motor_fine",
      description: "השתמש במספריים לאורך קו קצר",
    })).toContain("cut-paste-shapes");
    expect(getWorksheetGoalTemplateIds("occupational_therapy", {
      category: "עצמאות (ADL)",
      description: "רכישת מיומנות רכיסת כפתורים ורוכסנים",
    })).toEqual([]);
    expect(getWorksheetGoalTemplateIds("occupational_therapy", {
      description: "התארגנות עצמאית עם ציוד אישי",
    })).toEqual([]);
    expect(getWorksheetGoalTemplateIds("speech_language_pathology", {
      category: "מוטוריקה עדינה",
      description: "אחיזת עיפרון",
    })).toEqual([]);
  });

  it("maps supported speech-language goals and leaves unsupported goals unmapped", () => {
    expect(getWorksheetGoalTemplateIds("speech_language_pathology", {
      category: "דיבור ומבנה",
      description: "הפקת הגה יציב בהברות ובמילים",
    })).toContain("slp-speech-sounds");
    expect(getWorksheetGoalTemplateIds("speech_language_pathology", {
      category: "cognitive",
      description: "הרחבת אוצר מילים והבעה בשגרות הגן",
    })).toContain("slp-vocabulary-network");
    expect(getWorksheetGoalTemplateIds("speech_language_pathology", {
      description: "שיפור שליפת מילים בשיח שוטף",
    })).toContain("slp-vocabulary-network");
    expect(getWorksheetGoalTemplateIds("speech_language_pathology", {
      description: "הבנת הוראות וסיפורים בשגרת הגן",
    })).toContain("slp-listening-sequence");
    expect(getWorksheetGoalTemplateIds("speech_language_pathology", {
      category: "slp_pragmatics_aac",
      description: "השתתפות בשלושה תורות רצופים במשחק משותף",
    })).toEqual(["slp-dialogue-turns", "slp-aac-choice-board"]);
    expect(getWorksheetGoalTemplateIds("speech_language_pathology", {
      description: "שימוש עצמאי בתקשורת תומכת וחליפית (תת״ח) בכיתה",
    })).toContain("slp-aac-choice-board");

    expect(getWorksheetGoalTemplateIds("speech_language_pathology", {
      category: "דיבור ומבנה",
      description: "שיפור שטף הדיבור והפחתת גמגום",
    })).toEqual([]);
    expect(getWorksheetGoalTemplateIds("speech_language_pathology", {
      description: "חיזוק שרירי הפה והלשון",
    })).toEqual([]);
    expect(getWorksheetGoalTemplateIds("speech_language_pathology", {
      category: "sensory",
      description: "חשיפה הדרגתית למרקמי מזון",
    })).toEqual([]);
    expect(getWorksheetGoalTemplateIds("speech_language_pathology", {
      category: "יציבה ויישור",
      description: "שיפור סימטריה יציבתית",
    })).toEqual([]);
  });

  it("keeps both implemented modules and every placeholder isolated", () => {
    expect(getWorksheetInterestFallbackTemplateId("occupational_therapy", "dinosaurs"))
      .toBe("maze-garden");
    expect(getWorksheetInterestFallbackTemplateId("speech_language_pathology", "music"))
      .toBe("slp-speech-sounds");

    const spec = buildWorksheetImageSpec({
      profession: "occupational_therapy",
      templateId: "cut-paste-shapes",
      difficulty: "medium",
      interestId: "dinosaurs",
    });
    expect(spec?.prompt).toContain("A4 portrait");
    expect(spec?.prompt).toContain("dinosaur silhouettes");
    expect(spec?.prompt).toContain("Do not include child records");
    expect(spec?.altDescription).toContain("ריפוי בעיסוק");
    expect(spec?.prompt).not.toContain("שם חסוי");
    const slpSpec = buildWorksheetImageSpec({
      profession: "speech_language_pathology",
      templateId: "slp-aac-choice-board",
      difficulty: "medium",
      interestId: "animals",
    });
    expect(slpSpec?.prompt).toContain("A4 portrait");
    expect(slpSpec?.prompt).toContain("blank picture cells");
    expect(slpSpec?.prompt).toContain("friendly animal silhouettes");
    expect(slpSpec?.prompt).toContain("Do not include child records");
    expect(slpSpec?.prompt).not.toContain("שם חסוי");
    expect(slpSpec?.altDescription).toContain("קלינאות תקשורת");
    expect(buildWorksheetImageSpec({
      profession: "speech_language_pathology",
      templateId: "coloring-garden",
      difficulty: "easy",
    })).toBeNull();
    expect(buildWorksheetImageSpec({
      profession: "physical_therapy",
      templateId: "cut-paste-shapes",
      difficulty: "easy",
    })).toBeNull();
    expect(buildWorksheetImageSpec({
      profession: "occupational_therapy",
      templateId: "cut-paste-shapes",
      difficulty: "easy",
      interestId: "not-an-interest",
    })).toBeNull();
  });

  it("keeps a separate empty module for each non-OT profession", () => {
    const keys = WORKSHEET_PROFESSION_KEYS.filter((key) =>
      key !== "occupational_therapy" && key !== "speech_language_pathology",
    );
    expect(new Set(keys.map((key) => getWorksheetProfessionModule(key)?.key)).size).toBe(5);
    expect(keys.every((key) => getWorksheetProfessionModule(key)?.implementation === "placeholder"))
      .toBe(true);
  });
});
