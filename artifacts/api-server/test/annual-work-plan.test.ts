import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { GenerateAnnualWorkPlanBody } from "@workspace/api-zod";
import {
  getWorksheetGoalTemplateIds,
  getWorksheetProfessionModule,
  resolveWorksheetProfession,
} from "@workspace/stepup-catalog/worksheet-professions";
import { createAnnualWorkPlanDocx, type AnnualWorkPlan } from "../src/lib/annual-work-plan-docx";
import { displayAnnualPlanDomainLabel } from "../src/lib/annual-plan-domain-label";
import {
  ANNUAL_WORK_PLAN_PERIOD_LABELS,
  createAnnualSessionLayout,
  distributeEstimatedSessions,
  formatHebrewSessionCount,
} from "../src/lib/annual-work-plan-session-breakdown";
import { createSessionActivities, sanitizeAnnualPlanText } from "../src/routes/annual-work-plans";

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
        sessionActivityBank: [
          { channel: "משחק", activity: "נעקוב במשחק קצר אחרי קו רחב ונבחר צבע להמשך המסלול." },
          { channel: "יצירה", activity: "נעתיק צורה פשוטה על דף גדול ונוסיף לה קו לפי דגם חזותי." },
          { channel: "עזרים וחומרים", activity: "נשתמש בכרטיסי מסלול כדי להעתיק קווים וצורות בקצב מותאם." },
        ],
      },
      {
        label: "אמצע שנה",
        objective: "הילד/ה יתרגל/תתרגל רצף של שלוש פעולות.",
        strategies: ["תרגול מדורג"],
        mediation: ["הפחתה הדרגתית של רמזים"],
        activities: ["מעקב אחר מסלול"],
        successIndicators: ["השלמת שלוש פעולות"],
        sessionActivityBank: [
          { channel: "תנועה", activity: "ננוע בין סימוני רצפה ונעתיק צורה קצרה בכל תחנה." },
          { channel: "שגרה תפקודית", activity: "נעתיק דגם פשוט של חפצים מוכרים לפני סידורם על השולחן." },
          { channel: "תחנות פעילות", activity: "נשלב העתקת צורות בכרטיסים משתנים ונבחר את הסדר להשלמתם." },
        ],
      },
      {
        label: "סוף שנה",
        objective: "הילד/ה יתנסה/תתנסה ברצף חדש.",
        strategies: ["הכללה למשימה נוספת"],
        mediation: ["זמן תגובה"],
        activities: ["משימת תכנון קצרה"],
        successIndicators: ["ניסיון עצמאי או בקשת עזרה"],
        sessionActivityBank: [
          { channel: "שיחה וסיפור", activity: "ניצור רצף תמונות קצר ונעתיק צורות נבחרות כדי להציג אותו." },
          { channel: "משימה יומיומית", activity: "נתכנן סימון אישי ונעתיק דגם חדש לשימוש בלוח הפעילות." },
          { channel: "יצירה", activity: "נרכיב תמונה מקורית מצורות שהועתקו לפי בחירה ותכנון עצמאי." },
        ],
      },
    ],
    practicalGuidance: {
      whatToDo: ["נציג דגם ברור ונחלק את המשימה לשלבים קצרים.", "נמתין לתגובה ונחזק תכנון עצמאי."],
      whatToAvoid: ["נימנע מהצגת דף עמוס מדי בתחילת התרגול.", "לא נחליף את פעולת הילד/ה בביצוע שלנו."],
      realTimeMediationExample: "אם הקו נעצר באמצע, אצביע על נקודת ההמשך ואמתין לפני שאציע רמז נוסף.",
      ifTooHard: "נגדיל את הדגם ונצמצם אותו לשני קווים ברורים עם רמז חזותי אחד.",
      ifTooEasy: "נוסיף שינוי כיוון ונבקש להעתיק את הדגם על משטח או חומר חדש.",
      recommendedMaterials: ["כרטיסי דגם", "טושים רחבים", "דפי מסלול"],
    },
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
  classroomActivities: [
    "ניצור לוח משימות חזותי שבו מעתיקים סימן קצר לפני מעבר בין תחנות בכיתה.",
    "נציע פינת יצירה עם דגמים בדרגות שונות ונאפשר בחירת חומרים לתרגול העתקה.",
  ],
};

function expectAnnualPlanTablesHaveFullRtlLayout(xml: string) {
  const attribute = (tag: string, name: string) =>
    tag.match(new RegExp(`(?:^|\\s)${name}="([^"]+)"`))?.[1];
  const sectionProperties = xml.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/)?.[0];
  const pageSize = sectionProperties?.match(/<w:pgSz\b[^>]*\/?>/)?.[0];
  const pageMargins = sectionProperties?.match(/<w:pgMar\b[^>]*\/?>/)?.[0];
  const pageWidth = Number(pageSize && attribute(pageSize, "w:w"));
  const leftMargin = Number(pageMargins && attribute(pageMargins, "w:left"));
  const rightMargin = Number(pageMargins && attribute(pageMargins, "w:right"));
  const contentWidth = pageWidth - leftMargin - rightMargin;
  const tables = [...xml.matchAll(/<w:tbl\b[\s\S]*?<\/w:tbl>/g)].map(([table]) => table);

  expect(pageWidth).toBe(11905);
  expect(contentWidth).toBe(10091);
  expect(tables.length).toBeGreaterThan(0);

  for (const table of tables) {
    const properties = table.match(/<w:tblPr\b[^>]*>[\s\S]*?<\/w:tblPr>/)?.[0] ?? "";
    const tableWidth = properties.match(/<w:tblW\b[^>]*\/?>/)?.[0] ?? "";
    const tableGrid = table.match(/<w:tblGrid\b[^>]*>[\s\S]*?<\/w:tblGrid>/)?.[0] ?? "";
    const gridWidths = [...tableGrid.matchAll(/<w:gridCol\b[^>]*\/?>/g)]
      .map(([column]) => Number(attribute(column, "w:w")));

    expect(properties).not.toMatch(/<w:bidiVisual\b/);
    expect(properties).toMatch(/<w:jc\b(?=[^>]*w:val="right")[^>]*\/?>/);
    expect(properties).toMatch(/<w:tblLayout\b(?=[^>]*w:type="fixed")[^>]*\/?>/);
    expect(attribute(tableWidth, "w:w")).toBe(String(contentWidth));
    expect(attribute(tableWidth, "w:type")).toBe("dxa");
    expect(gridWidths.length).toBeGreaterThan(0);
    expect(gridWidths.reduce((sum, width) => sum + width, 0)).toBe(contentWidth);

    const rows = [...table.matchAll(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g)].map(([row]) => row);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const cells = [...row.matchAll(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g)].map(([cell]) => cell);
      const cellWidths = cells.map((cell) => {
        const cellWidth = cell.match(/<w:tcW\b[^>]*\/?>/)?.[0] ?? "";
        expect(attribute(cellWidth, "w:type")).toBe("dxa");
        return Number(attribute(cellWidth, "w:w"));
      });
      expect(cellWidths).toEqual(gridWidths);
      expect(cellWidths.reduce((sum, width) => sum + width, 0)).toBe(contentWidth);
      for (const cell of cells) {
        const paragraphs = [...cell.matchAll(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g)].map(([paragraph]) => paragraph);
        expect(paragraphs.length).toBeGreaterThan(0);
        for (const paragraph of paragraphs) {
          expect(paragraph).toMatch(/<w:bidi\s*\/>/);
          for (const [run] of paragraph.matchAll(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/g)) {
            if (!/<w:t\b[^>]*>[^<]*[\u0590-\u05FF]/u.test(run)) continue;
            const runProperties = run.match(/<w:rPr\b[^>]*>[\s\S]*?<\/w:rPr>/)?.[0] ?? "";
            expect(runProperties).toMatch(/<w:rtl\s*\/>/);
            expect(runProperties).toContain('w:bidi="he-IL"');
          }
        }
      }
    }
  }

  const tableRows = tables.map((table) =>
    [...table.matchAll(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g)].map(([row]) => row),
  );
  const rowCellTexts = (row: string) => {
    const cells = [...row.matchAll(/<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g)];
    return cells.map(([, content]) =>
      [...content.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)]
        .map(([, value]) => value)
        .join(""),
    );
  };

  expect(rowCellTexts(tableRows[0][0]).at(-1)).toContain("מקצוע");
  for (const rows of tableRows) {
    const headerCells = rowCellTexts(rows[0]);
    const rowText = headerCells.join(" ");
    if (rowText.includes("יעד, אסטרטגיות ותיווך")) {
      expect(headerCells.at(-1)).toContain("תקופה");
    }
    if (rowText.includes("חלוקה בין מטרות")) {
      expect(headerCells.at(-1)).toContain("בלוק ותחום מפגשים");
    }
    if (rowText.includes("מטרה מרכזית")) {
      expect(headerCells.at(-1)).toContain("מפגש");
    }
  }
}

describe("annual work plan generation contract and document", () => {
  it("accepts a missing session estimate and validates a supplied estimate", () => {
    const childId = "4a448e27-5e77-4dd3-a94a-1b2f28f0b111";
    expect(GenerateAnnualWorkPlanBody.safeParse({ childId }).success).toBe(true);
    expect(GenerateAnnualWorkPlanBody.safeParse({ childId, estimatedSessions: 36 }).success).toBe(true);
    expect(GenerateAnnualWorkPlanBody.safeParse({ childId, replaceBasicDraft: true }).success).toBe(true);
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

  it("strips internal question tags before truncating at a complete word", () => {
    expect(sanitizeAnnualPlanText(
      "התאמה [question:ot_sens_01] חזותית ומתאימה",
      "",
      [],
      80,
    )).toBe("התאמה חזותית ומתאימה");
    expect(sanitizeAnnualPlanText(
      "מטרה ארוכה שממשיכה להסבר נוסף",
      "",
      [],
      10,
    )).toBe("מטרה…");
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

  it("builds a complete, fairly allocated session schedule without adjacent activity repeats", () => {
    const goals = [0, 1].map((goalIndex) => ({
      id: `goal-${goalIndex}`,
      description: `מטרה ${goalIndex + 1}`,
      periods: ANNUAL_WORK_PLAN_PERIOD_LABELS.map((label, periodIndex) => ({
        label,
        sessionActivityBank: [
          { channel: "משחק", activity: `פעילות משחק מטרה ${goalIndex + 1} תקופה ${periodIndex + 1}` },
          { channel: "יצירה", activity: `פעילות יצירה מטרה ${goalIndex + 1} תקופה ${periodIndex + 1}` },
          { channel: "תנועה", activity: `פעילות תנועה מטרה ${goalIndex + 1} תקופה ${periodIndex + 1}` },
        ],
      })),
    })) as any;
    const layout = createAnnualSessionLayout(35, goals.length).map((period) => ({
      ...period,
      goalAllocations: period.goalAllocations.map((allocation) => ({
        goalId: `goal-${allocation.goalIndex}`,
        description: goals[allocation.goalIndex].description,
        ...(allocation.sessionCount !== undefined ? { sessionCount: allocation.sessionCount } : {}),
      })),
      blocks: period.blocks.map((block) => ({
        ...block,
        goalAllocations: block.goalAllocations.map((allocation) => ({
          goalId: `goal-${allocation.goalIndex}`,
          description: goals[allocation.goalIndex].description,
          ...(allocation.sessionCount !== undefined ? { sessionCount: allocation.sessionCount } : {}),
        })),
      })),
    }));

    const schedule = createSessionActivities(layout, goals)!;
    expect(schedule).toHaveLength(35);
    expect(schedule.map((item) => item.sessionNumber)).toEqual(Array.from({ length: 35 }, (_, index) => index + 1));
    expect(schedule.filter((item) => item.goalId === "goal-0")).toHaveLength(18);
    expect(schedule.filter((item) => item.goalId === "goal-1")).toHaveLength(17);
    expect(schedule.every((item, index) => index === 0 || item.activity !== schedule[index - 1].activity)).toBe(true);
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
    const docx = await createAnnualWorkPlanDocx({
      ...samplePlan,
      goals: samplePlan.goals.map((goal) => ({ ...goal, category: "motor_fine" })),
    });
    const zip = await JSZip.loadAsync(docx);
    const xml = await zip.file("word/document.xml")!.async("string");
    expectAnnualPlanTablesHaveFullRtlLayout(xml);
    expect(xml).toContain('w:w="11905"');
    expect(xml).toContain('w:h="16837"');
    expect(xml).toMatch(/<w:sectPr>[\s\S]*?<w:bidi w:val="1"\/>[\s\S]*?<\/w:sectPr>/);
    expect(xml).toContain("<w:pPr><w:bidi/>");
    expect(xml).toContain("<w:rtl/>");
    expect(xml).toContain('w:val="he-IL"');
    expect(xml).not.toContain("<w:bidiVisual");
    expect(xml).toContain("תוכנית עבודה שנתית");
    expect(xml).toContain("תחום: מוטוריקה עדינה");
    expect(xml).toContain("המלצות מעשיות להורים לבית");
    expect(xml).toContain("עקרונות התוכנית");
    expect(xml).toContain("חלוקת מפגשים ובלוקים");
    expect(xml).toContain("מפגשים 1–12");
    expect(xml).toContain("חלוקה בין מטרות");
    expect(xml).toContain("הנחיה מעשית מותאמת לשלב");
    expect(xml).toContain("הנחיות מעשיות למטרה");
    expect(xml).toContain("דוגמה לתיווך ברגע האמת");
    expect(xml).toContain("פעילויות והתאמות ליישום בכיתה / בגן");
    expect(xml).toContain("בנק פעילויות מגוון לפי שלבי השנה");
    expect(xml).toContain("שיחה וסיפור");
    expect(xml).not.toContain("התאמות ותמיכות:");
    expect(xml).not.toContain("תמיכה חושית: תמיכה חזותית:");
    expect(xml).not.toContain("דנה כהן");
  });

  it("maps category slugs to Hebrew and omits empty partial-plan sections", async () => {
    expect(displayAnnualPlanDomainLabel("motor_fine")).toBe("מוטוריקה עדינה");
    expect(displayAnnualPlanDomainLabel("sensory")).toBe("עיבוד חושי");
    expect(displayAnnualPlanDomainLabel("social")).toBe("חברתי");
    const partialPlan: AnnualWorkPlan = {
      ...samplePlan,
      overview: "",
      sessionBreakdown: [],
      principles: [],
      goals: [{
        ...samplePlan.goals[0],
        category: "sensory",
        periods: [],
        practicalGuidance: {
          whatToDo: [],
          whatToAvoid: [],
          realTimeMediationExample: "",
          ifTooHard: "",
          ifTooEasy: "",
          recommendedMaterials: [],
        },
      }],
      parentRecommendations: [],
      classroomActivities: [],
    };
    const docx = await createAnnualWorkPlanDocx(partialPlan);
    const zip = await JSZip.loadAsync(docx);
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain("טיוטה חלקית");
    expect(xml).toContain("תחום: עיבוד חושי");
    expect(xml).not.toContain("תמצית התוכנית");
    expect(xml).not.toContain("עקרונות התוכנית");
    expect(xml).not.toContain("חלוקת מפגשים ובלוקים");
    expect(xml).not.toContain("פעילויות ומדדי הצלחה");
    expect(xml).not.toContain("הנחיות מעשיות למטרה");
    expect(xml).not.toContain("מה נכון לעשות:");
    expect(xml).not.toContain("דוגמה לתיווך ברגע האמת:");
    expect(xml).not.toContain("המלצות מעשיות להורים לבית");
    expect(xml).not.toContain("פעילויות והתאמות ליישום בכיתה / בגן");
  });

  it("removes internal question tags from the DOCX support summary", async () => {
    const plan: AnnualWorkPlan = {
      ...samplePlan,
      supportSummary: ["התאמות ותמיכות: רמזים חזותיים [question:ot_sens_01] בזמן הפעילות"],
    };
    const docx = await createAnnualWorkPlanDocx(plan);
    const zip = await JSZip.loadAsync(docx);
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).not.toContain("[question:");
    expect(xml).toContain("רמזים חזותיים");
    expect(xml).toContain("בזמן הפעילות");
  });

  it("truncates DOCX support text after a whole word", async () => {
    const plan: AnnualWorkPlan = {
      ...samplePlan,
      supportSummary: [`רמזים חזותיים: ${"מילה ".repeat(300)}`],
    };
    const docx = await createAnnualWorkPlanDocx(plan);
    const zip = await JSZip.loadAsync(docx);
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain("מילה…");
    expect(xml).not.toContain("מיל…");
  });

  it("adds one non-repeating concrete activity row for each generated session in DOCX", async () => {
    const docx = await createAnnualWorkPlanDocx({
      ...samplePlan,
      estimatedSessions: 2,
      sessionActivities: [
        {
          sessionNumber: 1,
          periodLabel: "תחילת שנה",
          goalId: "synthetic-goal-1",
          goalDescription: "שיפור תכנון מוטורי עדין",
          channel: "משחק",
          activity: "נעקוב במשחק קצר אחרי קו רחב ונבחר צבע להמשך המסלול.",
        },
        {
          sessionNumber: 2,
          periodLabel: "תחילת שנה",
          goalId: "synthetic-goal-1",
          goalDescription: "שיפור תכנון מוטורי עדין",
          channel: "יצירה",
          activity: "נעתיק צורה פשוטה על דף גדול ונוסיף לה קו לפי דגם חזותי.",
        },
      ],
    });
    const zip = await JSZip.loadAsync(docx);
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain("פעילות מומלצת לכל מפגש");
    expectAnnualPlanTablesHaveFullRtlLayout(xml);
    expect(xml).toContain("מפגש 1");
    expect(xml).toContain("מפגש 2");
    expect(xml).toContain("נעתיק צורה פשוטה על דף גדול");
    expect(xml).not.toContain("דנה כהן");
  });

  it("exports a synthetic 35-session DOCX with physically rightmost primary columns", async () => {
    const sessionActivities = Array.from({ length: 35 }, (_, index) => {
      const sessionNumber = index + 1;
      const period = samplePlan.sessionBreakdown.find((candidate) =>
        candidate.sessionStart !== undefined &&
        candidate.sessionEnd !== undefined &&
        sessionNumber >= candidate.sessionStart &&
        sessionNumber <= candidate.sessionEnd,
      )!;
      const goalPeriod = samplePlan.goals[0].periods.find((candidate) => candidate.label === period.label)!;
      const idea = goalPeriod.sessionActivityBank[(sessionNumber - 1) % goalPeriod.sessionActivityBank.length];
      return {
        sessionNumber,
        periodLabel: period.label,
        goalId: "synthetic-goal-1",
        goalDescription: "שיפור תכנון מוטורי עדין",
        channel: idea.channel,
        activity: `${idea.activity} גיוון סינתטי ${sessionNumber}`,
      };
    });
    const docx = await createAnnualWorkPlanDocx({
      ...samplePlan,
      estimatedSessions: 35,
      sessionActivities,
    });
    const zip = await JSZip.loadAsync(docx);
    const xml = await zip.file("word/document.xml")!.async("string");
    expectAnnualPlanTablesHaveFullRtlLayout(xml);
    expect(sessionActivities).toHaveLength(35);
    expect(xml.match(/מפגש \d+/gu)).toHaveLength(35);
    expect(xml).not.toContain("דנה כהן");

    if (process.env.ANNUAL_WORK_PLAN_SYNTHETIC_OUTPUT === "1") {
      const outputDirectory = fileURLToPath(new URL("../../../generated-artifacts/", import.meta.url));
      await mkdir(outputDirectory, { recursive: true });
      await writeFile(`${outputDirectory}annual-work-plan-universal-rtl-35-synthetic.docx`, docx);
    }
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
