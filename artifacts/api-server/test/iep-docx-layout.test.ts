import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { buildIepDocxBuffer } from "../src/routes/smart-content/iep-docx";
import { renderIepPdfTemplate } from "../src/routes/generate-pdf";

describe("private TALA Word layout", () => {
  it("uses the same Hebrew headings, brand, and left-positioned tables", async () => {
    const buffer = await buildIepDocxBuffer({
      school_year: "2026-2027",
      summary: "רקע לדוגמה",
      strengths_and_successes: ["משתתף בפעילות"],
      present_level: "תפקוד לדוגמה",
      goals: [{
        description: "מטרה לדוגמה",
        category: "מוטוריקה",
        indicators: ["ישתמש בכלי כתיבה"],
        strategies: ["תרגול מותאם"],
        timeline: "במהלך השנה",
      }],
      recommendations: ["המלצה מקצועית"],
      parent_recommendations: ["המלצה לבית"],
    }, {
      childName: "ילד לדוגמה",
      age: 6,
      diagnosis: "בדיקת מסמך",
      therapistProfession: "ריפוי בעיסוק",
      createdAt: "2026-11-14T00:00:00Z",
    });
    const directory = mkdtempSync(join(tmpdir(), "private-tala-docx-"));
    try {
      const file = join(directory, "plan.docx");
      writeFileSync(file, buffer);
      const xml = execFileSync("unzip", ["-p", file, "word/document.xml"], { encoding: "utf8" });
      const headings = [
        "תוכנית לימודים אישית (תל״א)",
        "פרטי המטופל",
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
      expect(xml).toContain("מטרה לדוגמה");
      expect(xml).toContain("המלצה מקצועית");
      expect(xml).toContain("המלצה לבית");
      expect(xml).toContain("<w:jc w:val=\"left\"/>");
      expect(xml).not.toContain("StepUp");
      const visibleText = [...xml.matchAll(/<w:t(?:\s[^>]*)?>(.*?)<\/w:t>/g)].map((match) => match[1]).join(" ");
      expect(visibleText).not.toMatch(/[A-Za-z]/);
      const images = execFileSync("unzip", ["-Z1", file], { encoding: "utf8" })
        .split("\n")
        .filter((name) => /word\/media\/.+\.png$/.test(name));
      expect(images).toHaveLength(1);
      expect(execFileSync("unzip", ["-p", file, images[0]])).toEqual(
        readFileSync(new URL("../../stepup/public/favicon-192.png", import.meta.url)),
      );
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe("private TALA PDF layout", () => {
  it("uses the same headings, logo, and left-positioned goals table", () => {
    const html = renderIepPdfTemplate({
      childName: "ילד לדוגמה",
      school_year: "2026-2027",
      summary: "רקע לדוגמה",
      strengths_and_successes: ["משתתף בפעילות"],
      present_level: "תפקוד לדוגמה",
      goals: [{
        description: "מטרה לדוגמה",
        category: "מוטוריקה",
        indicators: ["ישתמש בכלי כתיבה"],
        strategies: ["תרגול מותאם"],
        timeline: "במהלך השנה",
      }],
      recommendations: ["המלצה מקצועית"],
      parent_recommendations: ["המלצה לבית"],
    });
    const headings = [
      "תוכנית לימודים אישית (תל״א)",
      "פרטי המטופל",
      "רקע ותקציר",
      "חוזקות, הצלחות ומשאבים תומכים",
      "תפקוד נוכחי לפי תחומים",
      "מטרות שנתיות",
      "המלצות מקצועיות",
      "המלצות להורים/בית",
    ];
    for (let index = 0; index < headings.length - 1; index += 1) {
      expect(html.indexOf(headings[index])).toBeGreaterThanOrEqual(0);
      expect(html.indexOf(headings[index])).toBeLessThan(html.indexOf(headings[index + 1]));
    }
    expect(html).toContain("margin-left:0;margin-right:auto");
    expect(html).toContain("data:image/png;base64,");
    expect(html).toContain("מטרה לדוגמה");
    expect(html).not.toContain("StepUp");
    const visibleText = html.replace(/<[^>]+>/g, " ").replace(/&(?:amp|lt|gt|quot|#39);/g, " ");
    expect(visibleText).not.toMatch(/[A-Za-z]/);
  });
});
