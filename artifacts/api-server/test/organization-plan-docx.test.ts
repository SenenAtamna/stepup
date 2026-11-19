import { describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { buildOrganizationPlanDocx } from "../src/lib/tachi-docx";

describe("organization plan Word export", () => {
  it("exports an individual TALA using the requested document structure", async () => {
    const buffer = await buildOrganizationPlanDocx({
      documentType: "individual_discipline_tala",
      childName: "ילד בדיקה",
      age: 5,
      schoolYear: "2026-2027",
      period: "תחילת שנה",
      status: "draft",
      version: 2,
      authorName: "מטפלת בדיקה",
      professionLabel: "ריפוי בעיסוק",
      updatedAt: "2026-11-13T00:00:00Z",
      content: {
        values: {
          discipline_role: "מרפא/ה בעיסוק",
          service_delivery_model: ["טיפול פרטני בחדר טיפולים"],
          weekly_allocation_hours: 1,
          assessment_sources: ["תצפית ישירה של איש המקצוע"],
          domain_strengths: "משתתף בפעילות יצירה.",
          domain_challenges: "זקוק לתיווך במטלה חדשה.",
          review_date: "2027-01-15",
          progress_status: "טרם הוערך (תוכנית התחלתית)",
          evaluation_evidence: "טרם נאספו נתונים.",
        },
        repeatSections: {
          discipline_goals: [{
            id: "goal-1",
            values: {
              goal_domain_category: "מוטוריקה עדינה",
              long_term_goal: "יבצע רצף קצר של פעולות.",
              measurable_objectives: "בשלוש מתוך ארבע הזדמנויות.",
              intervention_strategies: "תרגול במשחק יצירה.",
              carryover_recommendations: "לתרגל פעילות קצרה בתיאום עם המשפחה.",
            },
          }],
        },
      },
      overarchingGoalLabels: {},
      demoLabel: "המידע נוצר לצורך בדיקת המערכת בלבד ואינו מתעד ילד אמיתי.",
    });
    const directory = mkdtempSync(join(tmpdir(), "organization-plan-docx-"));
    try {
      const file = join(directory, "plan.docx");
      writeFileSync(file, buffer);
      const xml = execFileSync("unzip", ["-p", file, "word/document.xml"], { encoding: "utf8" });
      const headings = [
        "תוכנית לימודים אישית (תל״א)",
        "שנת לימודים:",
        "ריכוז המטרות המוסכמות לתוכנית",
        "פרטי הילד/ה",
        "רקע ותקציר",
        "חוזקות, הצלחות ומשאבים תומכים",
        "תפקוד נוכחי לפי תחומים",
        "מטרות שנתיות",
        "המלצות מקצועיות",
        "המלצות להורים/בית",
      ];
      for (let index = 0; index < headings.length - 1; index += 1) {
        expect(xml.indexOf(headings[index])).toBeGreaterThanOrEqual(0);
        expect(xml.indexOf(headings[index])).toBeLessThan(xml.indexOf(headings[index + 1]));
      }
      expect(xml).toContain("מס׳");
      expect(xml).toContain("אינדיקטורים");
      expect(xml).toContain("אסטרטגיות");
      expect(xml).toContain("לוח זמנים");
      expect(xml).toContain("תחום / מקצוע");
      expect(xml).toContain("המטרה המוסכמת");
      expect(xml).toContain("סביבת יישום");
      expect(xml).toContain("מדד הצלחה");
      expect(xml).not.toContain("מטפלת בדיקה");
      expect(xml).toContain("ריפוי בעיסוק");
      expect(xml).not.toContain("טיוטה");
      expect(xml).toContain("טרם הוגש לבדיקה");
      expect(xml).toContain("נתוני בדיקה — המידע נוצר לצורך בדיקת המערכת בלבד ואינו מתעד ילד אמיתי.");
      expect(xml).toContain("הקובץ נוצר על ידי מערכת סטפאפ");
      expect(xml).toContain("משתתף בפעילות יצירה.");
      expect(xml).toContain("יבצע רצף קצר של פעולות.");
      expect(xml).not.toContain("דוגמה");
      expect(xml).toContain("גיל");
      expect(xml).toContain("5");
      expect(xml).not.toContain("תל״א דיסציפלינרית נפרדת");
      expect(xml).not.toContain("StepUp");
      expect(xml).not.toContain("<w:drawing");
      expect(xml).toContain('<w:jc w:val="right"/>');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
