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
  it("registers seven isolated professions with all seven implementations", () => {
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
        "physical_therapy",
        "emotional_therapy",
        "behavior_analysis",
        "special_education",
      "kindergarten_teacher",
      ]);

    for (const key of WORKSHEET_PROFESSION_KEYS.filter((key) =>
      key !== "occupational_therapy" &&
      key !== "speech_language_pathology" &&
      key !== "physical_therapy" &&
      key !== "emotional_therapy" &&
      key !== "behavior_analysis" &&
      key !== "special_education" &&
      key !== "kindergarten_teacher",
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
    expect(resolveWorksheetProfession("חינוך מיוחד והוראה מותאמת")).toBe("special_education");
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

  it("maps only visual PT supplements and leaves hands-on motor goals unmapped", () => {
    expect(getWorksheetGoalTemplateIds("physical_therapy", {
      description: "ביצוע רצף תנועתי מורכב במסלול מכשולים",
    })).toEqual(["maze-garden", "maze-home", "tracing-paths"]);
    expect(getWorksheetGoalTemplateIds("physical_therapy", {
      description: "שיפור מודעות גוף ותכנון תנועה במרחב",
    })).toEqual(["maze-garden", "maze-home", "tracing-paths"]);
    expect(getWorksheetGoalTemplateIds("physical_therapy", {
      description: "חיזוק קו האמצע ויישור הגו",
    })).toEqual(["tracing-curves", "tracing-paths"]);
    expect(getWorksheetGoalTemplateIds("physical_therapy", {
      description: "מעבר מעלייה בצעד רודף לעלייה לסירוגין במדרגות",
    })).toEqual([]);
    expect(getWorksheetGoalTemplateIds("physical_therapy", {
      description: "ייצוב מפרקי הליבה והגפיים באמצעות נשיאת משקל דינמית",
    })).toEqual([]);
    expect(getWorksheetGoalTemplateIds("physical_therapy", {
      description: "שיפור תגובות שיווי משקל והגנה בעת הפרעה ליציבה",
    })).toEqual([]);
    expect(getWorksheetGoalTemplateIds("physical_therapy", {
      description: "שיפור תבנית ההליכה והימנעות מנפילות",
    })).toEqual([]);
  });

  it("maps calm, open-ended emotional creative goals and excludes goals needing therapy", () => {
    expect(getWorksheetGoalTemplateIds("emotional_therapy", {
      description: "חוויית עשייה שאין בה נכון או לא נכון לשחרור צורך בשליטה וביקורת",
    })).toEqual(["coloring-garden"]);
    expect(getWorksheetGoalTemplateIds("טיפול רגשי", {
      description: "שימוש מבוקר בחומרים לצורך ויסות רגשי והפחתת הצפה",
    })).toEqual(["coloring-garden"]);
    expect(getWorksheetGoalTemplateIds("emotional_therapy", {
      description: "חיזוק תחושת המסוגלות ועגינת נקודות חוזק",
    })).toEqual(["coloring-garden"]);

    expect(getWorksheetGoalTemplateIds("emotional_therapy", {
      description: "זיהוי סימנים גופניים של כעס לפני התפרצות ובחירת אסטרטגיית ויסות",
    })).toEqual([]);
    expect(getWorksheetGoalTemplateIds("emotional_therapy", {
      description: "חוויית תסכול מבוקר בתוך מרחב מוגן עם ליווי המטפל",
    })).toEqual([]);
    expect(getWorksheetGoalTemplateIds("emotional_therapy", {
      description: "גיבוש תוכנית פעולה עצמאית ליישום ברגעי מתח והצפה",
    })).toEqual([]);
    expect(getWorksheetGoalTemplateIds("emotional_therapy", {
      description: "זיהוי עמדות של ביקורת עצמית ותרגול חמלה עצמית",
    })).toEqual([]);
  });

  it("maps only visual behavior choices and short steps, not outcome measurement or risk goals", () => {
    expect(getWorksheetGoalTemplateIds("behavior_analysis", {
      description: "הכנה צפויה למעבר מפעילות מועדפת",
    })).toEqual(["matching-shapes"]);
    expect(getWorksheetGoalTemplateIds("מנתח/ת התנהגות", {
      description: "החלפת התנהגות מאתגרת בפנייה מילולית/חזותית תקנית לקבלת הפוגה",
    })).toEqual(["matching-shapes"]);
    expect(getWorksheetGoalTemplateIds("behavior_analysis", {
      description: "יצירת מומנטום חיובי (3 בקשות קלות ומהנות לפני בקשת המטרה)",
    })).toEqual(["cut-paste-pattern"]);
    expect(getWorksheetGoalTemplateIds("behavior_analysis", {
      description: "השלמת שני שלבים מוכרים לפני בחירה אם לנסות שלב נוסף",
    })).toEqual(["cut-paste-pattern"]);

    expect(getWorksheetGoalTemplateIds("behavior_analysis", {
      description: "הפחתת תדירות התפרצויות הזעם והבכי במהלך היום",
    })).toEqual([]);
    expect(getWorksheetGoalTemplateIds("behavior_analysis", {
      description: "הפחתת גילויי אלימות פיזית מול אחרים",
    })).toEqual([]);
    expect(getWorksheetGoalTemplateIds("behavior_analysis", {
      description: "דחיית סיפוקים והמתנה לקבלת חיזוק למשך זמן מוגדר",
    })).toEqual([]);
    expect(getWorksheetGoalTemplateIds("behavior_analysis", {
      description: "שיתוף פעולה במשחק משותף תוך קבלת כללי המשחק",
    })).toEqual([]);
  });

  it("maps special-education task steps and organization without forcing academic goals", () => {
    expect(getWorksheetGoalTemplateIds("special_education", {
      description: "פירוק משימה מורכבת לשלבים ברורים: פתח ספר, מצא עמוד וקרא שאלה",
    })).toEqual(["cut-paste-pattern"]);
    expect(getWorksheetGoalTemplateIds("חינוך מיוחד", {
      description: "שיפור תפקודי ניהול: תכנון וארגון שלבי עבודה",
    })).toEqual(["cut-paste-pattern"]);
    expect(getWorksheetGoalTemplateIds("class_teacher", {
      description: "הבנת הוראות לימודיות רב-שלביות וביצוען באופן עצמאי",
    })).toEqual(["cut-paste-pattern"]);
    expect(getWorksheetGoalTemplateIds("special_education", {
      description: "סידור עצמאי של הילקוט בהתאם למערכת השעות",
    })).toEqual(["matching-objects"]);
    expect(getWorksheetGoalTemplateIds("special_education", {
      description: "התארגנות עצמאית עם הציוד האישי בתחילת שיעור ובסופו",
    })).toEqual(["matching-objects"]);

    expect(getWorksheetGoalTemplateIds("special_education", {
      description: "הבנת הנקרא מתוך טקסטים קצרים ומענה על שאלות",
    })).toEqual([]);
    expect(getWorksheetGoalTemplateIds("special_education", {
      description: "רכישת מושגים מתמטיים בסיסיים ופתרון תרגילים",
    })).toEqual([]);
    expect(getWorksheetGoalTemplateIds("special_education", {
      description: "שיפור יכולת זיהוי אותיות וקריאת מילים ומשפטים",
    })).toEqual([]);
  });

  it("maps only kindergarten visual supports to approved early-childhood goals", () => {
    expect(getWorksheetGoalTemplateIds("גננת", {
      description: "יעבור בין פעילויות ושגרות הגן לאחר הכנה חזותית",
    })).toEqual(["kt-transition-board"]);
    expect(getWorksheetGoalTemplateIds("kindergarten_teacher", {
      description: "ישלים רצף של 2–3 שלבי עבודה בעזרת כרטיסיית שלבים",
    })).toEqual(["kt-activity-steps"]);
    expect(getWorksheetGoalTemplateIds("kindergarten_teacher", {
      description: "יביע צורך, בחירה, בקשת עזרה או בקשת הפסקה מול צוות הגן",
    })).toEqual(["kt-choice-board"]);
    expect(getWorksheetGoalTemplateIds("kindergarten_teacher", {
      description: "ימתין לתורו במשחק מובנה בעזרת סימון חזותי ותיווך הגננת",
    })).toEqual(["kt-turn-taking"]);
    expect(getWorksheetGoalTemplateIds("kindergarten_teacher", {
      description: "ישלים את רצף שטיפת הידיים וניגובן בעזרת רצף תמונות",
    })).toEqual(["kt-personal-routine"]);
    expect(getWorksheetGoalTemplateIds("kindergarten_teacher", {
      description: "ישתתף בחצר וישתמש בבטחה במתקנים",
    })).toEqual([]);
    expect(getWorksheetGoalTemplateIds("kindergarten_teacher", {
      description: "יבחר פתרון מוסכם מתוך לוח פתרונות חזותי בעת קושי חברתי",
    })).toEqual([]);
    expect(getWorksheetGoalTemplateIds("kindergarten_teacher", {
      description: "ישפר הישגים אקדמיים בקריאה ובחשבון",
    })).toEqual([]);
  });

  it("keeps all seven implemented modules profession-specific", () => {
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
    const behaviorChoiceSpec = buildWorksheetImageSpec({
      profession: "behavior_analysis",
      templateId: "matching-shapes",
      difficulty: "easy",
      interestId: "animals",
    });
    expect(behaviorChoiceSpec?.prompt).toContain("two equally prominent");
    expect(behaviorChoiceSpec?.prompt).toContain("reward symbols");
    expect(behaviorChoiceSpec?.prompt).toContain("Do not imply that a worksheet replaces functional behavior assessment");
    expect(behaviorChoiceSpec?.prompt).toContain("friendly animal outlines as optional decoration");
    expect(behaviorChoiceSpec?.altDescription).toContain("ניתוח התנהגות");
    const behaviorSequenceSpec = buildWorksheetImageSpec({
      profession: "behavior_analysis",
      templateId: "cut-paste-pattern",
      difficulty: "medium",
    });
    expect(behaviorSequenceSpec?.prompt).toContain("two or three large empty step cards");
    expect(behaviorSequenceSpec?.prompt).not.toContain("child records");
    const specialEducationSpec = buildWorksheetImageSpec({
      profession: "special_education",
      templateId: "matching-objects",
      difficulty: "medium",
      interestId: "building",
    });
    expect(specialEducationSpec?.prompt).toContain("two large empty sorting areas");
    expect(specialEducationSpec?.prompt).toContain("Do not pretend the template assesses reading");
    expect(specialEducationSpec?.prompt).toContain("simple block outlines as optional decoration");
    expect(specialEducationSpec?.altDescription).toContain("חינוך מיוחד והוראה מותאמת");
    expect(buildWorksheetImageSpec({
      profession: "special_education",
      templateId: "slp-vocabulary-network",
      difficulty: "easy",
    })).toBeNull();
    for (const templateId of [
      "kt-transition-board",
      "kt-activity-steps",
      "kt-choice-board",
      "kt-turn-taking",
      "kt-personal-routine",
    ]) {
      const kindergartenSpec = buildWorksheetImageSpec({
        profession: "kindergarten_teacher",
        templateId,
        difficulty: "easy",
        interestId: "animals",
      });
      expect(kindergartenSpec?.prompt).toContain("A4 portrait");
      expect(kindergartenSpec?.prompt).toContain("Do not include names");
      expect(kindergartenSpec?.prompt).toContain("Do not suggest that a visual aid replaces group routines");
      expect(kindergartenSpec?.prompt).toContain("friendly animal outlines as optional decoration");
      expect(kindergartenSpec?.altDescription).toContain("גננת");
    }
    expect(buildWorksheetImageSpec({
      profession: "kindergarten_teacher",
      templateId: "slp-listening-sequence",
      difficulty: "easy",
    })).toBeNull();
    expect(buildWorksheetImageSpec({
      profession: "behavior_analysis",
      templateId: "tracing-curves",
      difficulty: "easy",
    })).toBeNull();
    const emotionalSpec = buildWorksheetImageSpec({
      profession: "טיפול רגשי",
      templateId: "coloring-garden",
      difficulty: "easy",
      interestId: "nature",
    });
    expect(emotionalSpec?.prompt).toContain("do not imply a right answer");
    expect(emotionalSpec?.prompt).toContain("Do not guess, label, or represent the learner's feelings");
    expect(emotionalSpec?.prompt).toContain("simple leaves and flowers");
    expect(emotionalSpec?.prompt).toContain("does not replace therapy");
    expect(emotionalSpec?.altDescription).toContain("טיפול רגשי");
    expect(buildWorksheetImageSpec({
      profession: "speech_language_pathology",
      templateId: "coloring-garden",
      difficulty: "easy",
    })).toBeNull();
    expect(buildWorksheetImageSpec({
      profession: "physical_therapy",
      templateId: "tracing-curves",
      difficulty: "easy",
    })?.prompt).toContain("does not replace physical movement practice");
    expect(buildWorksheetImageSpec({
      profession: "physical_therapy",
      templateId: "tracing-curves",
      difficulty: "easy",
    })?.prompt).toContain("cross a subtle vertical center guide");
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

  it("keeps all seven implemented modules profession-specific", () => {
    expect(WORKSHEET_PROFESSION_KEYS.every((key) =>
      getWorksheetProfessionModule(key)?.implementation === "implemented",
    )).toBe(true);
    expect(WORKSHEET_PROFESSION_KEYS.every((key) =>
      WORKSHEET_PROFESSION_MODULES[key].templateIds.length > 0,
    )).toBe(true);
  });
});
