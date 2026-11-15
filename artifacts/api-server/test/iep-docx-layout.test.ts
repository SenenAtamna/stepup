import { describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { buildChildDossierDocx, buildIepDocxBuffer } from "../src/routes/smart-content/iep-docx";
import { renderIepPdfTemplate } from "../src/routes/generate-pdf";

function readVisibleDocxText(buffer: Buffer): string {
  const directory = mkdtempSync(join(tmpdir(), "private-tala-docx-content-"));
  try {
    const file = join(directory, "plan.docx");
    writeFileSync(file, buffer);
    const xml = execFileSync("unzip", ["-p", file, "word/document.xml"], { encoding: "utf8" });
    return [...xml.matchAll(/<w:t(?:\s[^>]*)?>(.*?)<\/w:t>/g)]
      .map((match) => match[1])
      .join(" ");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

describe("private TALA Word layout", () => {
  it("uses the same Hebrew headings, a text-only StepUp footer, and left-positioned tables", async () => {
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
      simulation_note: "נתוני סימולציה בלבד",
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
        "ריכוז המטרות המוסכמות לתוכנית",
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
      expect(xml).toContain("תחום / מקצוע");
      expect(xml).toContain("המטרה המוסכמת");
      expect(xml).toContain("סביבת יישום");
      expect(xml).toContain("מדד הצלחה");
      expect(xml.indexOf("ריכוז המטרות המוסכמות לתוכנית"))
        .toBeLessThan(xml.indexOf("פרטי המטופל"));
      expect(xml).toContain("המלצה מקצועית");
      expect(xml).toContain("המלצה לבית");
      expect(xml).toContain("<w:jc w:val=\"left\"/>");
      expect(xml).toContain("הופק ע״י STEPUP");
      expect(xml).not.toContain("<w:drawing");
      const visibleText = [...xml.matchAll(/<w:t(?:\s[^>]*)?>(.*?)<\/w:t>/g)].map((match) => match[1]).join(" ");
      expect(visibleText).toMatch(/STEPUP/);
      expect(visibleText).toContain("נתוני סימולציה בלבד");
      const images = execFileSync("unzip", ["-Z1", file], { encoding: "utf8" })
        .split("\n")
        .filter((name) => /word\/media\/.+\.png$/.test(name));
      expect(images).toHaveLength(0);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("removes duplicated strengths, fills missing timelines, and labels educators correctly", async () => {
    const buffer = await buildIepDocxBuffer({
      school_year: "2026-2027",
      summary: [
        "רקע תמציתי על הילד והמטרה.",
        "חוזקות, הצלחות ומשאבים תומכים:",
        "- משתתף בפעילות מוכרת.",
        "תפקוד נוכחי לפי תחומים:",
        "תיאור תפקוד ישן שאינו חלק מהרקע.",
      ].join("\n"),
      strengths_and_successes: ["משתתף בפעילות מוכרת."],
      present_level: "תפקוד נוכחי לפי תחומים:\nמשתתף בפעילות מוכרת.\nזקוק לתמיכה ברצף הפעילות.",
      goals: [
        { description: "מטרה ללא מועד", timeline: "" },
        { description: "מטרה עם ערך ישן", timeline: "לא צוין" },
        "מטרה ישנה ללא פרטי מועד",
      ],
    }, {
      childName: "ילד לדוגמה",
      age: 6,
      diagnosis: "אוטיזם",
      therapistProfession: "kindergarten_teacher",
    });
    const text = readVisibleDocxText(buffer);

    expect(text).toContain("רקע תמציתי על הילד והמטרה.");
    expect(text).not.toContain("תיאור תפקוד ישן שאינו חלק מהרקע.");
    expect(text.match(/משתתף בפעילות מוכרת/g)).toHaveLength(1);
    expect(text).toContain("זקוק לתמיכה ברצף הפעילות.");
    expect(text.match(/שנת לימודים 2026–2027/g)).toHaveLength(3);
    expect(text).not.toContain("לא צוין");
    expect(text).toContain("תחום חינוכי: גננת");
    expect(text).toContain("אבחנה: עם הרצף האוטיסטי");
    expect(text).not.toContain("תחום טיפול: kindergarten_teacher");
  });

  it("uses an educational field label for class teachers", async () => {
    const buffer = await buildIepDocxBuffer({}, {
      childName: "ילד לדוגמה",
      therapistProfession: "class_teacher",
    });

    expect(readVisibleDocxText(buffer)).toContain("תחום חינוכי: מחנכת כיתה");
  });

  it("includes the three required signature rows in a private age-four TALA", async () => {
    const buffer = await buildIepDocxBuffer({
      school_year: "2026-2027",
      summary: "רקע תמציתי על הילד.",
      strengths_and_successes: ["משתתף במשחק מוכר."],
      present_level: "זקוק לתמיכה בהבנת הוראות קצרות.",
      goals: [{
        description: "יבקש עזרה במהלך משחק.",
        indicators: ["ב־4 מתוך 5 הזדמנויות"],
        objectives: ["יפנה למבוגר במילה או במחווה"],
        strategies: ["בחירה חזותית"],
      }],
      parent_recommendations: ["לתרגל בקשת עזרה במשחק בבית."],
    }, {
      childName: "ילד בדיקה",
      age: 4,
      diagnosis: "בדיקת מסמך",
      therapistProfession: "קלינאות תקשורת",
    });
    const text = readVisibleDocxText(buffer);

    expect(text).toContain("גיל: 4");
    expect(text).toContain("ב־4 מתוך 5 הזדמנויות");
    expect(text).toContain("לתרגל בקשת עזרה במשחק בבית.");
    expect(text).toContain("חתימות");
    for (const role of ["מטפל/ת אחראי/ת", "הורה / אפוטרופוס", "הורה / אפוטרופוס נוסף"]) {
      expect(text).toContain(role);
    }
    expect(text).toContain("הופק ע״י STEPUP");
  });
});

describe("private child dossier Word export", () => {
  it("includes the clinical record in Hebrew tables without kindergarten rewrites", async () => {
    const buffer = await buildChildDossierDocx({
      child: {
        name: "ילד לדוגמה",
        age: 6,
        simulation_note: "כל הפרטים נוצרו לצורך בדיקת המערכת",
        gender: "זכר",
        diagnosis: "אוטיזם",
        background: "רקע אישי",
        initial_observation: "תצפית ראשונית: פעילות בכיתה",
        strengths: "חוזקות אישיות",
        sensory_status: "תקין",
        sensory_notes: "משתתף בפעילות בכיתה",
        yearly_goals: [{
          description: "ישתתף בפעילות בכיתה",
          category: "social",
          status: "in_progress",
        }],
      },
      reports: [{
        id: "current-plan",
        title: "תל״א אישית",
        type: "iep",
        created_at: "2026-11-14T00:00:00.000Z",
        content: {
          school_year: "2026-2027",
          goals: [{
            description: "ישתתף בפעילות בכיתה",
            category: "השתתפות",
            environment: "פעילות קבוצתית",
            indicators: ["ב־4 מתוך 5 הזדמנויות"],
          }],
        },
      }, {
        title: "סיכום טיפול",
        type: "summary",
        created_at: "2026-11-14T00:00:00.000Z",
        content: {
          summary: "הילד מתנסה בפעילות בכיתה.",
          present_level: "תצפית שנשמרה במרחב הכיתה.",
        },
      }],
      sessions: [{
        date: "2026-11-13",
        worksheet_name: "משחק תורות",
        observations: [
          "השתתף בפעילות בכיתה.",
          "**מטרות שנעבדו:** iep-current-plan-0",
          "**מטרות מוסכמות:** ישתתף בפעילות בכיתה",
        ].join("\n"),
      }],
      files: [{
        file_name: "סיכום קודם.pdf",
        created_at: "2026-11-12T00:00:00.000Z",
        extracted_text: "מסמך מצורף: פעילות בכיתה.",
      }],
      therapistProfession: "ריפוי בעיסוק",
    });
    const text = readVisibleDocxText(buffer);
    const directory = mkdtempSync(join(tmpdir(), "private-child-dossier-"));
    try {
      const file = join(directory, "dossier.docx");
      writeFileSync(file, buffer);
      const xml = execFileSync("unzip", ["-p", file, "word/document.xml"], { encoding: "utf8" });

      expect(text).toContain("תיק מטופל/ת");
      expect(text).toContain("פרופיל תפקודי");
      expect(text).toContain("מטרות שנתיות");
      expect(text).toContain("ריכוז המטרות המוסכמות לתוכנית");
      expect(text).toContain("ב־4 מתוך 5 הזדמנויות");
      expect(text.indexOf("ריכוז המטרות המוסכמות לתוכנית"))
        .toBeLessThan(text.indexOf("פרטי המטופל/ת"));
      expect(text).toContain("ישתתף בפעילות בכיתה");
      expect(text).toContain("תוכניות וסיכומים מקצועיים");
      expect(text).toContain("תיעוד מפגשים");
      expect(text).toContain("מסמכים שהועלו לתיק");
      expect(text).toContain("כל הפרטים נוצרו לצורך בדיקת המערכת");
      expect(text).toContain("אבחנה עם הרצף האוטיסטי");
      expect(text).toContain("ישתתף בפעילות בכיתה");
      expect(text).toContain("הילד מתנסה בפעילות בכיתה.");
      expect(text).toContain("תצפית שנשמרה במרחב הכיתה.");
      expect(text).toContain("השתתף בפעילות בכיתה.");
      expect(text).toContain("מטרות שתורגלו: ישתתף בפעילות בכיתה");
      expect(text).not.toContain("**מטרות שנעבדו:**");
      expect(text).toContain("מסמך מצורף: פעילות בכיתה.");
      expect(text).not.toContain("בגן");
      expect(xml.match(/<w:tbl>/g)?.length).toBeGreaterThanOrEqual(4);
      expect(xml).toContain("<w:bidi");
      expect(xml).toContain('<w:jc w:val="left"/>');
      expect(xml).toContain("הופק ע״י STEPUP");
      expect(xml).not.toContain("<w:drawing");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe("private TALA PDF layout", () => {
  it("uses the same headings and left-positioned goals table", () => {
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
