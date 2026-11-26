import { describe, expect, it } from "vitest";
import {
  buildTemplatePreparationFallback,
  normalizeWorksheetInput,
  normalizeVisualWorksheet,
  VISUAL_WORKSHEET_CATALOG,
} from "../src/lib/visual-worksheets";
import {
  getWorksheetGoalSkills,
  getWorksheetTemplateSkills,
  isWorksheetTemplateCompatibleWithGoal,
} from "@workspace/stepup-catalog/worksheet-goal-compatibility";
import {
  renderSafeWorksheetVisual,
  renderSessionPreparationWorksheetPdf,
} from "../src/routes/generate-pdf";

import {
  VISUAL_WORKSHEET_TEMPLATES,
} from "../../stepup/src/lib/visual-worksheets";

const worksheets = [
  ["coloring-garden", "coloring"],
  ["cut-paste-shapes", "cut-paste"],
  ["maze-garden", "maze"],
  ["matching-shapes", "matching"],
  ["tracing-curves", "tracing"],
] as const;

describe("safe visual worksheet rendering", () => {
  it("keeps the therapist and server compatibility rules aligned", () => {
    expect(
      Object.fromEntries(
        VISUAL_WORKSHEET_TEMPLATES.map(({ templateId, goalSkills }) => [templateId, goalSkills]),
      ),
    ).toEqual(
      Object.fromEntries(
        Object.entries(VISUAL_WORKSHEET_CATALOG).map(([templateId, template]) => [
          templateId,
          template.goalSkills,
        ]),
      ),
    );
    for (const template of VISUAL_WORKSHEET_TEMPLATES) {
      expect([...template.goalSkills].sort()).toEqual(
        [...getWorksheetTemplateSkills(template.templateId)].sort(),
      );
      const serverTemplate = VISUAL_WORKSHEET_CATALOG[
        template.templateId as keyof typeof VISUAL_WORKSHEET_CATALOG
      ] as { professionKey?: string };
      expect(serverTemplate.professionKey).toBe(template.professionKey);
    }
  });

  it("builds a library fallback only for an age-matched template and an approved goal", () => {
    const fallback = buildTemplatePreparationFallback({
      profession: "occupational_therapy",
      templateId: "matching-shapes",
      childAge: 5,
      approvedGoal: { id: "goal-1", description: "ישפר הבחנה חזותית", category: "תפיסה חזותית" },
      themeInterest: "animals",
      scaffoldingLevel: "partial_support",
    });
    expect(fallback?.goal_links).toEqual([
      { id: "goal-1", description: "ישפר הבחנה חזותית" },
    ]);
    expect(fallback?.worksheet.visual).toMatchObject({
      templateId: "matching-shapes",
      approvedGoalId: "goal-1",
      difficulty: "medium",
    });
    expect(fallback?.therapist_plan.therapist_notes).toContain("בעלי חיים");
    expect(fallback?.therapist_plan.therapist_notes).toContain("ללא יצירת תוכן באמצעות AI");

    expect(buildTemplatePreparationFallback({
      profession: "occupational_therapy",
      templateId: "maze-home",
      childAge: 5,
      approvedGoal: { id: "goal-1", description: "ישפר הבחנה חזותית", category: "תפיסה חזותית" },
      scaffoldingLevel: "partial_support",
    })).toBeNull();
    expect(buildTemplatePreparationFallback({
      profession: "occupational_therapy",
      templateId: "matching-shapes",
      childAge: 5,
      approvedGoal: { id: "goal-1", description: "ישפר אחיזת עיפרון", category: "מוטוריקה עדינה" },
      scaffoldingLevel: "partial_support",
    })).toBeNull();
    expect(buildTemplatePreparationFallback({
      profession: "occupational_therapy",
      templateId: "slp-vocabulary-network",
      childAge: 5,
      approvedGoal: { id: "goal-slp", description: "הרחבת אוצר מילים בשגרות הגן" },
      scaffoldingLevel: "partial_support",
    })).toBeNull();
    expect(buildTemplatePreparationFallback({
      profession: "occupational_therapy",
      templateId: "matching-shapes",
      childAge: 5,
      approvedGoal: { id: "", description: "ישפר הבחנה חזותית", category: "תפיסה חזותית" },
      scaffoldingLevel: "partial_support",
    })).toBeNull();
    expect(buildTemplatePreparationFallback({
      profession: "occupational_therapy",
      templateId: "matching-shapes",
      childAge: 5,
      approvedGoal: { id: "goal-1", description: "ישפר הבחנה חזותית", category: "תפיסה חזותית" },
      themeInterest: "toString",
      scaffoldingLevel: "partial_support",
    })).toBeNull();

    expect(buildTemplatePreparationFallback({
      profession: "speech_language_pathology",
      templateId: "slp-vocabulary-network",
      childAge: 5,
      approvedGoal: {
        id: "slp-goal",
        description: "הרחבת אוצר מילים ושליפת מילים",
        category: "slp_vocabulary_semantics",
      },
      scaffoldingLevel: "partial_support",
    })).not.toBeNull();
    expect(buildTemplatePreparationFallback({
      profession: "occupational_therapy",
      templateId: "slp-vocabulary-network",
      childAge: 5,
      approvedGoal: {
        id: "slp-goal",
        description: "הרחבת אוצר מילים ושליפת מילים",
        category: "slp_vocabulary_semantics",
      },
      scaffoldingLevel: "partial_support",
    })).toBeNull();
  });

  it("matches curated fallback activities only to explicit goal skills", () => {
    const fineMotorGoal = {
      category: "מוטוריקה עדינה",
      description: "ישפר אחיזת עיפרון",
    };
    const socialGoal = {
      category: "מיומנויות חברתיות",
      description: "ישתתף במשחק משותף",
    };

    expect([...getWorksheetGoalSkills(fineMotorGoal)]).toEqual(
      expect.arrayContaining(["fine_motor", "visual_motor"]),
    );
    expect(isWorksheetTemplateCompatibleWithGoal("tracing-curves", fineMotorGoal)).toBe(true);
    expect(isWorksheetTemplateCompatibleWithGoal("maze-home", fineMotorGoal)).toBe(false);
    expect(isWorksheetTemplateCompatibleWithGoal("matching-shapes", socialGoal)).toBe(false);
    expect(isWorksheetTemplateCompatibleWithGoal("unknown-template", fineMotorGoal)).toBe(false);
  });

  it.each(worksheets)("prints a real %s activity rather than only instructions", (templateId, activityType) => {
    const html = renderSafeWorksheetVisual({
      templateId,
      activityType,
      skill: "תרגול חזותי",
      difficulty: "medium",
      ageRange: "5–8",
    });
    expect(html).toContain("תרגול חזותי");
    expect(html).toContain("יצירה מקורית של StepUp");
    expect(html).toMatch(activityType === "maze" || activityType === "matching" ? /<table/ : /<svg/);
    if (activityType === "cut-paste") expect(html).toContain("גוזרים כאן");
  });

  it.each(worksheets)("includes %s graphics in the full worksheet export", (templateId, activityType) => {
    const html = renderSessionPreparationWorksheetPdf({
      title: "דף מותאם",
      instructions: "הנחיה שנערכה",
      prompts: ["משימה נוספת"],
      visual: {
        templateId,
        activityType,
        skill: "מיומנות",
        difficulty: "easy",
        ageRange: "4–6",
      },
      therapist_notes: "הערות פרטיות",
    });
    expect(html).toContain("הנחיה שנערכה");
    expect(html).toContain("משימה נוספת");
    expect(html).toContain(
      "התוכן המופק באמצעות כלי ה-AI של STEPUP נועד לשמש ככלי עזר מקצועי בלבד ואינו מחליף שיקול דעת פדגוגי או טיפולי של איש המקצוע. האחריות לבדיקת התוכן ואישורו הסופי חלה על המשתמש. הנתונים מעובדים לצורך הפקת המסמך בלבד ואינם משמשים לאימון מודלי בינה מלאכותית ציבוריים.",
    );
    expect(html).toMatch(activityType === "maze" || activityType === "matching" ? /<table/ : /<svg/);
    expect(html).not.toContain("הערות פרטיות");
  });

  it("uses only catalogued SVG geometry and escapes editable labels", () => {
    const html = renderSafeWorksheetVisual({
      templateId: "coloring-garden",
      activityType: "coloring",
      skill: '<svg onload="alert(1)">',
      difficulty: "easy",
      ageRange: "4–6",
      svg: '<script>alert(1)</script>',
    });
    expect(html).toContain("&lt;svg onload=&quot;alert(1)&quot;&gt;");
    expect(html).not.toContain('<svg onload="alert(1)">');
    expect(html).not.toContain("<script>");
    expect(renderSafeWorksheetVisual({
      templateId: "not-a-template",
      activityType: "coloring",
      skill: "x",
      difficulty: "easy",
      ageRange: "4–6",
    })).toBe("");
  });

  it("rejects invalid visual records and strips private or free-form worksheet fields", () => {
    expect(normalizeVisualWorksheet({
      templateId: "coloring-garden",
      activityType: "maze",
      skill: "x",
      difficulty: "easy",
      ageRange: "4–6",
    })).toBeNull();
    expect(normalizeWorksheetInput({
      title: "דף לילד",
      instructions: "הנחיה",
      prompts: ["משימה"],
      therapist_notes: "פרטי מטפל",
      raw_svg: "<svg/>",
    })).toEqual({
      title: "דף לילד",
      instructions: "הנחיה",
      prompts: ["משימה"],
    });
  });
});
