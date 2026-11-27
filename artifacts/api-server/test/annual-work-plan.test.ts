import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { GenerateAnnualWorkPlanBody } from "@workspace/api-zod";
import {
  getWorksheetGoalTemplateIds,
  getWorksheetProfessionModule,
  resolveWorksheetProfession,
} from "@workspace/stepup-catalog/worksheet-professions";
import { createAnnualWorkPlanDocx, type AnnualWorkPlan } from "../src/lib/annual-work-plan-docx";
import {
  createAnnualSessionLayout,
  distributeEstimatedSessions,
  formatHebrewSessionCount,
} from "../src/lib/annual-work-plan-session-breakdown";
import { sanitizeAnnualPlanText } from "../src/routes/annual-work-plans";

const samplePlan: AnnualWorkPlan = {
  profession: "ריפוי בעיסוק",
  ageBand: "גיל הרך (5)",
  supportSummary: ["התאמות ותמיכות: זמן נוסף ורמזים חזותיים"],
  overview: "התוכנית מחלקת את העבודה לשלוש תקופות עם התקדמות הדרגתית.",
  principles: [
    "נתחיל במשימות קצרות ובהירות כדי לתמוך בהתמדה.",
    "נשתמש ברמזים חזותיים כחוזקה שמאפשרת התארגנות.",
    "נפחית סיוע בהדרגה ונעודד בחירה עצמאית.",
  ],
  goals: [{
    id: "synthetic-goal-1",
    description: "שיפור תכנון מוטורי עדין",
    category: "מוטוריקה עדינה",
    matchingTemplateTitle: "עוקבים אחרי הגלים",
    periods: [
      {
        label: "תחילת שנה",
        objective: "הילד/ה יתרגל/תתרגל רצף של שתי פעולות.",
        strategies: ["הדגמה קצרה"],
        mediation: ["רמז חזותי"],
        activities: ["מעקב אחר קו"],
        successIndicators: ["השלמת שתי פעולות בעזרת רמז"],
      },
      {
        label: "אמצע שנה",
        objective: "הילד/ה יתרגל/תתרגל רצף של שלוש פעולות.",
        strategies: ["תרגול מדורג"],
        mediation: ["הפחתה הדרגתית של רמזים"],
        activities: ["מעקב אחר מסלול"],
        successIndicators: ["השלמת שלוש פעולות"],
      },
      {
        label: "סוף שנה",
        objective: "הילד/ה יתנסה/תתנסה ברצף חדש.",
        strategies: ["הכללה למשימה נוספת"],
        mediation: ["זמן תגובה"],
        activities: ["משימת תכנון קצרה"],
        successIndicators: ["ניסיון עצמאי או בקשת עזרה"],
      },
    ],
  }],
  sessionBreakdown: createAnnualSessionLayout(35, 1).map((period) => ({
    ...period,
    goalAllocations: period.goalAllocations.map((allocation) => ({
      goalId: "synthetic-goal-1",
      description: "שיפור תכנון מוטורי עדין",
      ...(allocation.sessionCount !== undefined ? { sessionCount: allocation.sessionCount } : {}),
    })),
    blocks: period.blocks.map((block) => ({
      ...block,
      guidance: `הנחיה מעשית מותאמת לשלב ${block.label} ולמטרה המאושרת.`,
      goalAllocations: block.goalAllocations.map((allocation) => ({
        goalId: "synthetic-goal-1",
        description: "שיפור תכנון מוטורי עדין",
        ...(allocation.sessionCount !== undefined ? { sessionCount: allocation.sessionCount } : {}),
      })),
    })),
  })),
  parentRecommendations: [
    "אפשר לשלב משחק קצר של מיון חפצים בבית.",
    "כדאי לתת זמן לתכנון ולבחירה לפני שמציעים עזרה.",
  ],
};

describe("annual work plan generation contract and document", () => {
  it("accepts a missing session estimate and validates a supplied estimate", () => {
    const childId = "4a448e27-5e77-4dd3-a94a-1b2f28f0b111";
    expect(GenerateAnnualWorkPlanBody.safeParse({ childId }).success).toBe(true);
    expect(GenerateAnnualWorkPlanBody.safeParse({ childId, estimatedSessions: 36 }).success).toBe(true);
    expect(GenerateAnnualWorkPlanBody.safeParse({ childId, estimatedSessions: 0 }).success).toBe(false);
    expect(GenerateAnnualWorkPlanBody.strict().safeParse({ childId, unexpected: "ignored?" }).success).toBe(false);
  });

  it("removes child identifiers and contact data from text before it enters the plan", () => {
    const cleaned = sanitizeAnnualPlanText(
      "דנה כהן תרגול, dana@example.test, 050-123-4567, 123456789, 4a448e27-5e77-4dd3-a94a-1b2f28f0b111",
      "דנה כהן",
      ["דנה כהן"],
    );
    expect(cleaned).not.toContain("דנה כהן");
    expect(cleaned).not.toContain("dana@example.test");
    expect(cleaned).not.toContain("050-123-4567");
    expect(cleaned).not.toContain("123456789");
    expect(cleaned).not.toContain("4a448e27-5e77-4dd3-a94a-1b2f28f0b111");
  });

  it("keeps all seven profession goal-to-template mappings inside their own modules", () => {
    const professions = [
      "occupational_therapy",
      "speech_language_pathology",
      "physical_therapy",
      "emotional_therapy",
      "behavior_analysis",
      "special_education",
      "kindergarten_teacher",
    ] as const;
    for (const profession of professions) {
      expect(resolveWorksheetProfession(profession)).toBe(profession);
      const module = getWorksheetProfessionModule(profession);
      expect(module).not.toBeNull();
      const mapping = module!.goalMappings[0];
      const templates = getWorksheetGoalTemplateIds(profession, {
        category: mapping.categories[0] || "",
        description: mapping.phrases[0] || "",
      });
      expect(templates.length).toBeGreaterThan(0);
      expect(templates.every((templateId) => module!.templateIds.includes(templateId))).toBe(true);
    }
  });

  it("distributes annual session estimates across the three periods without losing sessions", async () => {
    expect(distributeEstimatedSessions(36)).toEqual([12, 12, 12]);
    expect(distributeEstimatedSessions(35)).toEqual([12, 12, 11]);
    expect(distributeEstimatedSessions(1)).toEqual([1, 0, 0]);
    expect(distributeEstimatedSessions(1).reduce((sum, count) => sum + count, 0)).toBe(1);
  });

  it("formats singular Hebrew session counts naturally", () => {
    expect(formatHebrewSessionCount(1)).toBe("מפגש אחד");
    expect(formatHebrewSessionCount(2)).toBe("2 מפגשים");
    expect(formatHebrewSessionCount(0)).toBe("0 מפגשים");
  });

  it("numbers periods and sub-blocks continuously with fair remainder handling", () => {
    const cases = [
      { total: 36, ranges: [[1, 12], [13, 24], [25, 36]] },
      { total: 35, ranges: [[1, 12], [13, 24], [25, 35]] },
      { total: 20, ranges: [[1, 7], [8, 14], [15, 20]] },
    ];
    for (const testCase of cases) {
      const layout = createAnnualSessionLayout(testCase.total, 1);
      expect(layout.map((period) => [period.sessionStart, period.sessionEnd])).toEqual(testCase.ranges);
      expect(layout.reduce((sum, period) => sum + (period.sessionEstimate ?? 0), 0)).toBe(testCase.total);
      for (const period of layout) {
        let next = period.sessionStart;
        for (const block of period.blocks) {
          expect(block.sessionStart).toBe(next);
          expect(block.sessionEnd! - block.sessionStart! + 1).toBe(block.sessionEstimate);
          next = block.sessionEnd! + 1;
        }
        expect(next).toBe(period.sessionEnd! + 1);
        expect(period.blocks.length).toBeGreaterThanOrEqual(2);
        expect(period.blocks.length).toBeLessThanOrEqual(3);
      }
    }
  });

  it("balances each block and each period across multiple goals", () => {
    const layout = createAnnualSessionLayout(20, 2);
    const goalTotals = [0, 0];
    for (const period of layout) {
      expect(period.goalAllocations.reduce((sum, allocation) => sum + allocation.sessionCount!, 0))
        .toBe(period.sessionEstimate);
      for (const allocation of period.goalAllocations) {
        goalTotals[allocation.goalIndex] += allocation.sessionCount!;
      }
      for (const block of period.blocks) {
        expect(block.goalAllocations.reduce((sum, allocation) => sum + allocation.sessionCount!, 0))
          .toBe(block.sessionEstimate);
      }
    }
    expect(goalTotals).toEqual([10, 10]);
  });

  it("uses three relative stages without inventing counts when no estimate is entered", () => {
    const layout = createAnnualSessionLayout(undefined, 2);
    expect(layout).toHaveLength(3);
    for (const period of layout) {
      expect(period.blocks).toHaveLength(3);
      expect(period.sessionStart).toBeUndefined();
      expect(period.sessionEnd).toBeUndefined();
      expect(period.sessionEstimate).toBeUndefined();
      expect(period.blocks.every((block) =>
        block.sessionStart === undefined &&
        block.sessionEnd === undefined &&
        block.sessionEstimate === undefined &&
        block.goalAllocations.every((allocation) => allocation.sessionCount === undefined),
      )).toBe(true);
    }
  });

  it("creates a DOCX with A4 dimensions and full RTL paragraph, run, section, and table properties", async () => {
    const docx = await createAnnualWorkPlanDocx(samplePlan);
    const zip = await JSZip.loadAsync(docx);
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain('w:w="11905"');
    expect(xml).toContain('w:h="16837"');
    expect(xml).toMatch(/<w:sectPr>[\s\S]*?<w:bidi w:val="1"\/>[\s\S]*?<\/w:sectPr>/);
    expect(xml).toContain("<w:pPr><w:bidi/>");
    expect(xml).toContain("<w:rtl/>");
    expect(xml).toContain('w:val="he-IL"');
    expect(xml).toContain("<w:bidiVisual");
    expect(xml).toContain("תוכנית עבודה שנתית");
    expect(xml).toContain("המלצות מעשיות להורים לבית");
    expect(xml).toContain("עקרונות התוכנית");
    expect(xml).toContain("חלוקת מפגשים ובלוקים");
    expect(xml).toContain("מפגשים 1–12");
    expect(xml).toContain("חלוקה בין מטרות");
    expect(xml).toContain("הנחיה מעשית מותאמת לשלב");
    expect(xml).not.toContain("התאמות ותמיכות:");
    expect(xml).not.toContain("תמיכה חושית: תמיכה חזותית:");
    expect(xml).not.toContain("דנה כהן");
  });

  it("uses singular wording and a clear middle-dot separator in DOCX goal allocations", async () => {
    const firstPeriod = samplePlan.sessionBreakdown[0];
    const sessionBreakdown = [
      {
        ...firstPeriod,
        sessionStart: 1,
        sessionEnd: 1,
        sessionEstimate: 1,
        goalAllocations: [
          { goalId: "goal-one", description: "מטרה ראשונה", sessionCount: 1 },
          { goalId: "goal-two", description: "מטרה שנייה", sessionCount: 2 },
        ],
        blocks: firstPeriod.blocks.slice(0, 1).map((block) => ({
          ...block,
          sessionStart: 1,
          sessionEnd: 1,
          sessionEstimate: 1,
        })),
      },
      ...samplePlan.sessionBreakdown.slice(1),
    ];
    const docx = await createAnnualWorkPlanDocx({
      ...samplePlan,
      estimatedSessions: 1,
      sessionBreakdown,
    });
    const zip = await JSZip.loadAsync(docx);
    const xml = await zip.file("word/document.xml")!.async("string");

    expect(xml).toContain("מפגש אחד (מס׳ 1)");
    expect(xml).toContain("מטרה ראשונה: מפגש אחד · מטרה שנייה: 2 מפגשים");
    expect(xml).toContain("מפגש אחד בשנה");
  });

  it("keeps the DOCX session plan unnumbered when no annual estimate was provided", async () => {
    const sessionBreakdown = createAnnualSessionLayout(undefined, 1).map((period) => ({
      ...period,
      goalAllocations: period.goalAllocations.map(() => ({
        goalId: "synthetic-goal-1",
        description: "שיפור תכנון מוטורי עדין",
      })),
      blocks: period.blocks.map((block) => ({
        ...block,
        guidance: `הנחיה יחסית לשלב ${block.label}, ללא יעד מספרי.`,
        goalAllocations: block.goalAllocations.map(() => ({
          goalId: "synthetic-goal-1",
          description: "שיפור תכנון מוטורי עדין",
        })),
      })),
    }));
    const docx = await createAnnualWorkPlanDocx({
      ...samplePlan,
      estimatedSessions: undefined,
      sessionBreakdown,
    });
    const zip = await JSZip.loadAsync(docx);
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain("היקף מפגשים לא הוזן");
    expect(xml).not.toMatch(/מפגשים \d/u);
    expect(xml).not.toContain("מפגש 1");
  });
});
