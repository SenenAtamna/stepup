import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from "docx";
import {
  isRepeatSection,
  organizationPlanSchemas,
  type PlanDocumentContent,
  type PlanFieldSchema,
} from "@workspace/stepup-catalog/plan-documents";

type TachiDocxInput = {
  documentType?: "individual_discipline_tala" | "tachi_inclusion_plan";
  childName: string;
  age?: number | null;
  schoolYear: string;
  period: string;
  status: "draft" | "submitted" | "approved";
  version: number;
  authorName: string;
  professionLabel?: string;
  updatedAt: string;
  content: PlanDocumentContent;
  overarchingGoalLabels: Record<string, string>;
  institutionalApproverName?: string | null;
  institutionalApprovedAt?: string | null;
  demoLabel?: string;
};

function safeText(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map((item) => safeText(item)).filter(Boolean).join(" · ");
  }
  if (typeof value === "number") return String(value);
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim();
}

function paragraph(text: string, heading = false) {
  return new Paragraph({
    bidirectional: true,
    alignment: AlignmentType.RIGHT,
    spacing: { before: heading ? 220 : 0, after: heading ? 120 : 80 },
    children: [new TextRun({
      text: text || "לא תועד",
      rightToLeft: true,
      bold: heading,
      size: heading ? 25 : 21,
      font: "Arial",
      color: heading ? "2563EB" : "1E3A8A",
    })],
  });
}

function centeredParagraph(text: string, options: { bold?: boolean; size?: number; color?: string } = {}) {
  return new Paragraph({
    bidirectional: true,
    alignment: AlignmentType.CENTER,
    spacing: { before: 40, after: 100 },
    children: [new TextRun({
      text: text || " ",
      rightToLeft: true,
      bold: options.bold ?? false,
      size: options.size ?? 21,
      font: "Arial",
      color: options.color ?? "1E3A8A",
    })],
  });
}

function gridCell(text: string, width: number, header = false) {
  return new TableCell({
    children: [new Paragraph({
      bidirectional: true,
      alignment: AlignmentType.RIGHT,
      spacing: { after: 35 },
      children: (text || "לא תועד").split("\n").flatMap((line, index) => [
        ...(index ? [new TextRun({ break: 1 })] : []),
        new TextRun({
          text: line || " ",
          rightToLeft: true,
          bold: header,
          size: header ? 18 : 17,
          font: "Arial",
          color: "1E3A8A",
        }),
      ]),
    })],
    width: { size: width, type: WidthType.DXA },
    margins: { top: 90, bottom: 90, left: 100, right: 100 },
    verticalAlign: VerticalAlign.CENTER,
    ...(header ? { shading: { fill: "EFF6FF" } } : {}),
  });
}

function grid(headers: string[], rows: string[][], widths: number[]) {
  return new Table({
    rows: [headers, ...rows].map((row, rowIndex) => new TableRow({
      tableHeader: rowIndex === 0,
      children: row.map((value, columnIndex) =>
        gridCell(value, widths[columnIndex] ?? widths[widths.length - 1], rowIndex === 0)),
    })),
    width: { size: 100, type: WidthType.PERCENTAGE },
    alignment: AlignmentType.RIGHT,
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    visuallyRightToLeft: true,
    borders: {
      top: { style: BorderStyle.SINGLE, size: 5, color: "BFDBFE" },
      bottom: { style: BorderStyle.SINGLE, size: 5, color: "BFDBFE" },
      left: { style: BorderStyle.SINGLE, size: 5, color: "BFDBFE" },
      right: { style: BorderStyle.SINGLE, size: 5, color: "BFDBFE" },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: "BFDBFE" },
      insideVertical: { style: BorderStyle.SINGLE, size: 4, color: "BFDBFE" },
    },
  });
}

function dateLabel(value: string) {
  if (!value) return "לא צוין";
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00.000Z`)
    : new Date(value);
  if (Number.isNaN(parsed.getTime())) return safeText(value) || "לא צוין";
  return new Intl.DateTimeFormat("he-IL", {
    timeZone: "Asia/Jerusalem",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(parsed);
}

function uniqueNonempty(values: string[]) {
  return [...new Set(values.map((value) => safeText(value)).filter(Boolean))];
}

function listParagraphs(values: string[]) {
  const items = uniqueNonempty(values);
  return items.length
    ? items.map((value) => new Paragraph({
      bidirectional: true,
      alignment: AlignmentType.RIGHT,
      bullet: { level: 0 },
      spacing: { after: 70 },
      children: [new TextRun({ text: value, rightToLeft: true, size: 21, font: "Arial", color: "1E3A8A" })],
    }))
    : [paragraph("לא תועד")];
}

function fieldParagraph(field: PlanFieldSchema, values: Record<string, unknown>, notes?: Record<string, unknown>) {
  const value = safeText(values[field.id]);
  const paragraphs = [paragraph(`${field.label}: ${value || "לא תועד"}`)];
  const note = safeText(notes?.[field.id]);
  if (note) paragraphs.push(paragraph(`הערה — ${note}`));
  return paragraphs;
}

function buildIndividualTalaChildren(input: TachiDocxInput): Array<Paragraph | Table> {
  const values = input.content.values;
  const goalRows = input.content.repeatSections?.discipline_goals ?? [];
  const strengths = safeText(values.domain_strengths);
  const challenges = safeText(values.domain_challenges);
  const assessmentNote = safeText(input.content.sectionNotes?.discipline_assessment);
  const ageSummary = input.age == null ? "" : `הילד/ה בגיל ${input.age}. `;
  const background = assessmentNote || [
    ageSummary,
    strengths ? `חוזקות שתועדו: ${strengths}` : "",
    challenges ? `מוקדי תמיכה שתועדו: ${challenges}` : "",
  ].filter(Boolean).join(" ");
  const profession = safeText(input.professionLabel) || safeText(values.discipline_role) || "לא צוין";
  const goalLabels = input.overarchingGoalLabels;
  const agreedGoalRows = input.status === "submitted" ? goalRows.flatMap((row) => {
    const values = row.values;
    const description = safeText(values.long_term_goal);
    if (!description) return [];
    return [[
      [safeText(values.goal_domain_category), profession].filter(Boolean).join(" · "),
      description,
      safeText(values.primary_environment ?? values.environment ?? values.target_environments)
        || "לא צוינה סביבה בתל״א האישית",
      safeText(values.success_indicators ?? values.success_indicator ?? values.measurable_objectives),
    ]];
  }) : [];

  const annualGoalRows = goalRows.length
    ? goalRows.map((row, index) => {
      const rowValues = row.values;
      const linkedGoals = (row.linkedGoalIds ?? []).map((id) => goalLabels[id]).filter(Boolean);
      const goalText = [
        safeText(rowValues.long_term_goal) || "לא תועד",
        ...linkedGoals.map((label) => `מטרת־על מקושרת: ${label}`),
      ].join("\n");
      const timeline = safeText(rowValues.timeline) || safeText(rowValues.timeframe) || "לא צוין";
      return [
        String(index + 1),
        goalText,
        safeText(rowValues.goal_domain_category) || "לא צוין",
        safeText(rowValues.measurable_objectives) || "לא תועד",
        safeText(rowValues.intervention_strategies) || "לא תועד",
        timeline,
      ];
    })
    : [["1", "לא הוגדרו מטרות", "לא צוין", "לא תועד", "לא תועד", "לא צוין"]];

  const professionalRecommendations = uniqueNonempty(goalRows.map((row) =>
    safeText(row.values.carryover_recommendations)));
  const homeRecommendations = uniqueNonempty([
    safeText(values.parent_home_recommendations),
    safeText(input.content.sectionNotes?.parent_home_recommendations),
  ]);

  const children: Array<Paragraph | Table> = [
    centeredParagraph(`תוכנית לימודים אישית (תל״א) — ${safeText(input.childName) || "לא צוין"}`, { bold: true, size: 30 }),
    centeredParagraph(`שנת לימודים: ${safeText(input.schoolYear)}`),
    centeredParagraph(input.status === "submitted" ? "הוגש לבדיקה" : "טרם הוגש לבדיקה", { color: "65747B" }),
    paragraph("ריכוז המטרות המוסכמות לתוכנית", true),
    grid(
      ["תחום / מקצוע", "המטרה המוסכמת", "סביבת יישום", "מדד הצלחה"],
      agreedGoalRows.length
        ? agreedGoalRows
        : [["—", "עדיין לא נשמרו מטרות מאושרות לתוכנית.", "—", "—"]],
      [2400, 3000, 2200, 2400],
    ),
    ...(input.demoLabel ? [paragraph(`נתוני בדיקה — ${safeText(input.demoLabel)}`)] : []),
    paragraph("פרטי הילד/ה", true),
    paragraph(`שם: ${safeText(input.childName) || "לא צוין"}`),
    paragraph(`תחום טיפול: ${profession}`),
    paragraph(`תאריך הפקה: ${dateLabel(input.updatedAt)}`),
    paragraph("רקע ותקציר", true),
    paragraph(background || "לא תועד רקע נוסף בתחום המקצועי."),
    paragraph("חוזקות, הצלחות ומשאבים תומכים", true),
    ...listParagraphs(strengths ? strengths.split(/\n+/) : []),
    paragraph("תפקוד נוכחי לפי תחומים", true),
    paragraph(`${profession}: ${[
      strengths ? `חוזקות ויכולות: ${strengths}` : "",
      challenges ? `מוקדי תמיכה: ${challenges}` : "",
    ].filter(Boolean).join(" · ") || "לא תועד תפקוד בתחום המקצועי."}`),
    paragraph("מטרות שנתיות", true),
    grid(["מס׳", "מטרה", "תחום", "אינדיקטורים", "אסטרטגיות", "לוח זמנים"], annualGoalRows, [500, 2000, 1400, 2700, 2500, 1200]),
    paragraph("המדדים ותאריכי היעד במסמך זה נוצרו לצורך בדיקת המערכת ואינם משקפים נתונים קליניים אמיתיים.", false),
    paragraph("המלצות מקצועיות", true),
    ...listParagraphs(professionalRecommendations),
    paragraph("המלצות להורים/בית", true),
    ...(homeRecommendations.length
      ? listParagraphs(homeRecommendations)
      : [paragraph("לא תועדו המלצות נפרדות לבית.")]),
    paragraph("הקובץ נוצר על ידי מערכת סטפאפ", false),
  ];

  return children;
}

async function buildIndividualTalaDocx(input: TachiDocxInput): Promise<Buffer> {
  const title = `תוכנית לימודים אישית (תל״א) — ${safeText(input.childName) || "לא צוין"}`;
  return Packer.toBuffer(new Document({
    creator: "מערכת סטפאפ",
    title,
    styles: { default: { document: { run: { font: "Arial", size: 21, rightToLeft: true } } } },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 600, right: 500, bottom: 600, left: 500 } } },
      children: buildIndividualTalaChildren(input),
    }],
  }));
}

export async function buildTachiInclusionDocx(input: TachiDocxInput): Promise<Buffer> {
  return buildOrganizationPlanDocx({ ...input, documentType: "tachi_inclusion_plan" });
}

export async function buildOrganizationPlanDocx(input: TachiDocxInput): Promise<Buffer> {
  if (input.documentType === "individual_discipline_tala") {
    return buildIndividualTalaDocx(input);
  }
  const schema = organizationPlanSchemas[input.documentType ?? "tachi_inclusion_plan"];
  const content = input.content;
  const paragraphs: Paragraph[] = [
    paragraph(schema.title, true),
    paragraph(`תלמיד/ה: ${input.childName} · שנת לימודים: ${input.schoolYear} · תקופה: ${input.period}`),
    paragraph(`גרסה ${input.version} · ${input.status === "approved" ? "אושר מוסדית" : input.status === "submitted" ? "הוגש לבדיקה" : "טיוטה"} · ${input.authorName}${input.professionLabel ? ` · ${input.professionLabel}` : ""} · עודכן: ${input.updatedAt}`),
  ];
  if (input.demoLabel) paragraphs.push(paragraph(`נתוני בדיקה — ${safeText(input.demoLabel)}`, true));

  for (const section of schema.sections) {
    paragraphs.push(paragraph(section.section_title, true));
    if (isRepeatSection(section)) {
      const rows = content.repeatSections?.[section.section_id] ?? [];
      if (!rows.length) paragraphs.push(paragraph("לא נוספו יעדים בסעיף זה."));
      rows.forEach((row, index) => {
        paragraphs.push(paragraph(`יעד ${index + 1}`, true));
        for (const field of section.fields) {
          paragraphs.push(...fieldParagraph(field, row.values, row.fieldNotes));
        }
        const linked = (row.linkedGoalIds ?? [])
          .map((id) => input.overarchingGoalLabels[id])
          .filter(Boolean);
        if (linked.length) paragraphs.push(paragraph(`מטרות־על מקושרות: ${linked.join(" · ")}`));
      });
    } else {
      for (const field of section.fields) {
        paragraphs.push(...fieldParagraph(field, content.values, content.fieldNotes));
      }
    }
    const sectionNote = safeText(content.sectionNotes?.[section.section_id]);
    if (sectionNote) paragraphs.push(paragraph(`הערת סעיף: ${sectionNote}`));
  }

  paragraphs.push(
    paragraph("המסמך נוצר מתוך המידע שנשמר במערכת. אין בו חתימה דיגיטלית או קביעה אוטומטית של זכאות."),
    ...(input.documentType === "tachi_inclusion_plan" ? [
      paragraph("אישור מוסדי", true),
      paragraph(`מנהל/ת המסגרת: ${safeText(input.institutionalApproverName) || "ממתין לאישור מוסדי"}`),
      paragraph(`תאריך אישור: ${safeText(input.institutionalApprovedAt) || "טרם אושר"}`),
      paragraph("חתימת מנהל/ת המסגרת: ______________________________"),
    ] : []),
    paragraph("הקובץ נוצר על ידי מערכת סטפאפ"),
  );
  return Packer.toBuffer(new Document({
    creator: "מערכת סטפאפ",
    title: schema.title,
    styles: { default: { document: { run: { font: "Arial", size: 21, rightToLeft: true } } } },
    sections: [{ properties: {}, children: paragraphs }],
  }));
}
