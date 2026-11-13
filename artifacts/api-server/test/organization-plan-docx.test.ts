import { describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { buildOrganizationPlanDocx } from "../src/lib/tachi-docx";

describe("organization plan Word export", () => {
  it("exports a role plan with author, status, role, content, and fictional demo label", async () => {
    const buffer = await buildOrganizationPlanDocx({
      documentType: "individual_discipline_tala",
      childName: "ילד לדוגמה",
      schoolYear: "2026-2027",
      period: "תחילת שנה",
      status: "draft",
      version: 2,
      authorName: "מטפלת לדוגמה",
      professionLabel: "ריפוי בעיסוק",
      updatedAt: "2026-11-13T00:00:00Z",
      content: {
        values: {
          discipline_role: "מרפא/ה בעיסוק",
          domain_strengths: "דוגמה בלבד: משתתף בפעילות יצירה.",
        },
        repeatSections: {
          discipline_goals: [{
            id: "goal-1",
            values: { long_term_goal: "דוגמה בלבד: יבצע רצף קצר של פעולות." },
          }],
        },
      },
      overarchingGoalLabels: {},
      demoLabel: "כל השמות והפרטים במסמך בדיוניים",
    });
    const directory = mkdtempSync(join(tmpdir(), "organization-plan-docx-"));
    try {
      const file = join(directory, "plan.docx");
      writeFileSync(file, buffer);
      const xml = execFileSync("unzip", ["-p", file, "word/document.xml"], { encoding: "utf8" });
      expect(xml).toContain("תל״א דיסציפלינרית נפרדת");
      expect(xml).toContain("מטפלת לדוגמה");
      expect(xml).toContain("ריפוי בעיסוק");
      expect(xml).toContain("טיוטה");
      expect(xml).toContain("דוגמה בדיונית");
      expect(xml).toContain("כל השמות והפרטים במסמך בדיוניים");
      expect(xml).toContain("דוגמה בלבד: משתתף בפעילות יצירה.");
      expect(xml).toContain("דוגמה בלבד: יבצע רצף קצר של פעולות.");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
