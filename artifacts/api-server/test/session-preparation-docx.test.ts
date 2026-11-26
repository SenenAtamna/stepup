import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { buildWorksheetImageSpec } from "@workspace/stepup-catalog/worksheet-professions";
import {
  createSessionPreparationDocx,
  type SessionPreparationDocxData,
} from "../src/lib/visual-worksheet-docx";
import { VISUAL_WORKSHEET_CATALOG } from "../src/lib/visual-worksheets";

function guideData(): SessionPreparationDocxData {
  const template = VISUAL_WORKSHEET_CATALOG["cut-paste-shapes"];
  const visualSpec = buildWorksheetImageSpec({
    profession: "occupational_therapy",
    templateId: "cut-paste-shapes",
    difficulty: "easy",
  });
  if (!visualSpec) throw new Error("Expected an approved occupational-therapy image spec");

  return {
    guide: {
      professionLabel: "ריפוי בעיסוק",
      ageBand: "4–7",
      goalDescription: "מיקוד סינתטי עבור שם בדיקה: גזירה והתאמת צורות",
      goalOrigin: "approved_goal",
      activityName: "גוזרים וממיינים צורות",
      points: [
        "הדגימו גזירה קצרה והניחו את החומרים בהישג יד.",
        "התחילו בשתי צורות, והוסיפו אפשרות רק כשהשלב הראשון ברור.",
        "אפשרו בחירה בין מספריים מותאמים או קריעה לפי הצורך.",
      ],
      materials: ["מספריים בטיחותיים", "דבק", "דף צורות"],
      childNameToRedact: "שם בדיקה",
    },
    worksheet: {
      worksheet: {
        templateId: "cut-paste-shapes",
        activityType: template.activityType,
        skill: template.skill,
        difficulty: "easy",
        ageRange: template.ageRange,
        approvedGoalId: "approved-goal-synthetic",
      },
      templateTitle: template.title,
      skill: template.skill,
      instructions: template.instructions,
      professionLabel: "ריפוי בעיסוק",
      visualSpec,
    },
  };
}

describe("session preparation combined DOCX", () => {
  it("combines one focused RTL A4 guide with reviewed SVG and PNG worksheet art", async () => {
    const archive = await JSZip.loadAsync(await createSessionPreparationDocx(guideData()));
    const xml = await archive.file("word/document.xml")!.async("string");
    const media = Object.keys(archive.files).filter((name) => name.startsWith("word/media/"));

    expect(xml).toContain("הכנה ממוקדת למפגש הבא");
    expect(xml).toContain("ריפוי בעיסוק");
    expect(xml).toContain("מיקוד אחד");
    expect(xml).toContain("מטרה מאושרת אחת");
    expect(xml).toContain("צעדים ותיווך");
    expect(xml).toContain("הדגימו גזירה קצרה");
    expect(xml).toContain("חומרים");
    expect(xml).toContain("גוזרים וממיינים צורות");
    expect(xml).toContain('<w:br w:type="page"/>');
    expect(xml).not.toContain("שם בדיקה");
    expect(xml).toMatch(/<w:sectPr\b[\s\S]*?<w:bidi w:val="1"\/>[\s\S]*?<\/w:sectPr>/);
    expect(xml).toContain("<w:bidi/>");
    expect(xml).toContain("<w:jc w:val=\"right\"/>");
    expect(xml).toContain("<w:rtl/>");
    expect(xml).toContain('w:w="11905"');
    expect(xml).toContain('w:h="16837"');
    expect(media.some((name) => name.endsWith(".svg"))).toBe(true);
    expect(media.some((name) => name.endsWith(".png"))).toBe(true);
  });

  it("falls back to an instructions-only document when no compatible worksheet is supplied", async () => {
    const data = guideData();
    const archive = await JSZip.loadAsync(
      await createSessionPreparationDocx({ guide: data.guide }),
    );
    const xml = await archive.file("word/document.xml")!.async("string");

    expect(xml).toContain("המיקוד מבוסס על מטרה מאושרת אחת");
    expect(xml).toContain("הקובץ כולל הנחיות בלבד");
    expect(xml).toContain("פעילות מוצעת: גוזרים וממיינים צורות");
    expect(Object.keys(archive.files).some((name) => name.startsWith("word/media/"))).toBe(false);
    expect(xml).not.toContain("שם בדיקה");
  });
});
