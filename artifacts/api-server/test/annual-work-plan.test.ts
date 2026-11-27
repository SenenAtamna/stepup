import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { GenerateAnnualWorkPlanBody } from "@workspace/api-zod";
import {
  getWorksheetGoalTemplateIds,
  getWorksheetProfessionModule,
  resolveWorksheetProfession,
} from "@workspace/stepup-catalog/worksheet-professions";
import { createAnnualWorkPlanDocx, type AnnualWorkPlan } from "../src/lib/annual-work-plan-docx";
import { sanitizeAnnualPlanText } from "../src/routes/annual-work-plans";

const samplePlan: AnnualWorkPlan = {
  profession: "ריפוי בעיסוק",
  ageBand: "גיל הרך (5)",
  supportSummary: ["התאמות ותמיכות: זמן נוסף ורמזים חזותיים"],
  overview: "התוכנית מחלקת את העבודה לשלוש תקופות עם התקדמות הדרגתית.",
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
    expect(xml).not.toContain("דנה כהן");
  });
});
