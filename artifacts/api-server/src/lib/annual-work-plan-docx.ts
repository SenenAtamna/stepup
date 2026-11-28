import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableLayoutType,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  convertMillimetersToTwip,
} from "docx";
import { enforceFullRtlInDocxBuffer } from "./visual-worksheet-docx";
import { formatHebrewSessionCount } from "./annual-work-plan-session-breakdown";

const PAGE_WIDTH = convertMillimetersToTwip(210);
const PAGE_HEIGHT = convertMillimetersToTwip(297);
const PAGE_MARGIN = convertMillimetersToTwip(16);
const CONTENT_WIDTH = PAGE_WIDTH - PAGE_MARGIN * 2;

export type AnnualPlanPeriod = {
  label: string;
  objective: string;
  strategies: string[];
  mediation: string[];
  activities: string[];
  successIndicators: string[];
  sessionActivityBank: AnnualPlanSessionActivityIdea[];
};

export type AnnualPlanSessionActivityIdea = {
  channel: string;
  activity: string;
};

export type AnnualPlanGoalGuidance = {
  whatToDo: string[];
  whatToAvoid: string[];
  realTimeMediationExample: string;
  ifTooHard: string;
  ifTooEasy: string;
  recommendedMaterials: string[];
};

export type AnnualPlanSessionGoalAllocation = {
  goalId: string;
  description: string;
  sessionCount?: number;
};

export type AnnualPlanSessionBlock = {
  label: string;
  sessionStart?: number;
  sessionEnd?: number;
  sessionEstimate?: number;
  guidance: string;
  allocationMode: string;
  goalAllocations: AnnualPlanSessionGoalAllocation[];
};

export type AnnualPlanSessionPeriod = {
  label: string;
  sessionStart?: number;
  sessionEnd?: number;
  sessionEstimate?: number;
  goalAllocations: AnnualPlanSessionGoalAllocation[];
  blocks: AnnualPlanSessionBlock[];
};

export type AnnualPlanGoal = {
  id: string;
  description: string;
  category?: string;
  periods: AnnualPlanPeriod[];
  matchingTemplateTitle?: string;
  practicalGuidance: AnnualPlanGoalGuidance;
};

export type AnnualPlanSessionActivity = {
  sessionNumber: number;
  periodLabel: string;
  goalId: string;
  goalDescription: string;
  channel: string;
  activity: string;
};

export type AnnualWorkPlan = {
  profession: string;
  ageBand: string;
  supportSummary: string[];
  estimatedSessions?: number;
  sessionBreakdown: AnnualPlanSessionPeriod[];
  overview: string;
  principles: string[];
  goals: AnnualPlanGoal[];
  parentRecommendations: string[];
  classroomActivities: string[];
  sessionActivities?: AnnualPlanSessionActivity[];
};

function clean(text: string): string {
  const sanitized = text
    .replace(/\[question:[^\]]*\]?/giu, " ")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069<>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const characters = Array.from(sanitized);
  if (characters.length <= 1200) return sanitized;
  const prefix = characters.slice(0, 1199).join("");
  const lastWordBoundary = prefix.lastIndexOf(" ");
  return lastWordBoundary > 0
    ? `${prefix.slice(0, lastWordBoundary).trimEnd()}…`
    : "…";
}

function cleanSupportSummaryLine(text: string): string {
  return clean(text)
    .replace(/^(?:התאמות ותמיכות|תמיכות והתאמות)\s*[:：]\s*/u, "")
    .replace(/תמיכה\s+/gu, "")
    .replace(/:\s*[:：]+/gu, ":")
    .trim();
}

function paragraph(text: string, options: { bold?: boolean; size?: number; color?: string } = {}) {
  return new Paragraph({
    bidirectional: true,
    alignment: AlignmentType.RIGHT,
    heading: options.bold ? HeadingLevel.HEADING_2 : undefined,
    spacing: { after: 140 },
    children: [
      new TextRun({
        text: clean(text),
        bold: options.bold,
        size: options.size ?? 22,
        color: options.color,
        font: "Arial",
        rightToLeft: true,
        language: { value: "he-IL", eastAsia: "he-IL", bidirectional: "he-IL" },
      }),
    ],
  });
}

function scaledColumnWidths(weights: number[]): number[] {
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  if (totalWeight <= 0 || weights.length === 0) {
    throw new Error("Annual plan tables require positive column width weights.");
  }

  let assignedWidth = 0;
  return weights.map((weight, index) => {
    if (index === weights.length - 1) {
      return CONTENT_WIDTH - assignedWidth;
    }
    const width = Math.round((CONTENT_WIDTH * weight) / totalWeight);
    assignedWidth += width;
    return width;
  });
}

function cell(text: string, width: number, bold = false) {
  return new TableCell({
    width: { size: width, type: WidthType.DXA },
    margins: { top: 100, bottom: 100, left: 120, right: 120 },
    children: text.split("\n").map((line) => paragraph(line, { bold, size: 19 })),
  });
}

function tableBorders() {
  return {
    top: { style: BorderStyle.SINGLE, size: 3, color: "CBD5E1" },
    bottom: { style: BorderStyle.SINGLE, size: 3, color: "CBD5E1" },
    left: { style: BorderStyle.SINGLE, size: 3, color: "CBD5E1" },
    right: { style: BorderStyle.SINGLE, size: 3, color: "CBD5E1" },
    insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: "E2E8F0" },
    insideVertical: { style: BorderStyle.SINGLE, size: 2, color: "E2E8F0" },
  };
}

function fullWidthRtlTable(rows: TableRow[], columnWidths: number[]) {
  if (columnWidths.reduce((sum, width) => sum + width, 0) !== CONTENT_WIDTH) {
    throw new Error("Annual plan table columns must exactly match the A4 content width.");
  }

  return new Table({
    width: { size: CONTENT_WIDTH, type: WidthType.DXA },
    columnWidths,
    layout: TableLayoutType.FIXED,
    alignment: AlignmentType.RIGHT,
    visuallyRightToLeft: true,
    rows,
    borders: tableBorders(),
  });
}

function goalTable(goal: AnnualPlanGoal) {
  const columnWidths = scaledColumnWidths([4000, 4150, 1450]);
  const rows = [
    new TableRow({
      tableHeader: true,
      children: [
        cell("פעילויות ומדדי הצלחה", columnWidths[0], true),
        cell("יעד, אסטרטגיות ותיווך", columnWidths[1], true),
        cell("תקופה", columnWidths[2], true),
      ],
    }),
    ...goal.periods.map((period) => new TableRow({
      children: [
        cell([
          `רעיונות לפעילות: ${period.activities.join(" · ")}`,
          `מדדי הצלחה: ${period.successIndicators.join(" · ")}`,
        ].join("\n"), columnWidths[0]),
        cell([
          `יעד מדורג: ${period.objective}`,
          `אסטרטגיות: ${period.strategies.join(" · ")}`,
          `דרכי תיווך: ${period.mediation.join(" · ")}`,
        ].join("\n"), columnWidths[1]),
        cell(period.label, columnWidths[2], true),
      ],
    })),
  ];
  return fullWidthRtlTable(rows, columnWidths);
}

function sessionRange(start?: number, end?: number, estimate?: number): string {
  if (estimate === 1) {
    return start !== undefined ? `מפגש אחד (מס׳ ${start})` : "מפגש אחד";
  }
  if (start !== undefined && end !== undefined) {
    return start === end ? `מפגש ${start}` : `מפגשים ${start}–${end}`;
  }
  if (estimate === 0) return formatHebrewSessionCount(0) + " משוערים";
  return "ללא מספור";
}

function goalAllocationLines(allocations: AnnualPlanSessionGoalAllocation[]): string {
  return allocations.map((allocation) =>
    allocation.sessionCount === undefined
      ? allocation.description
      : `${allocation.description}: ${formatHebrewSessionCount(allocation.sessionCount)}`,
  ).join(" · ");
}

function sessionBreakdownTable(period: AnnualPlanSessionPeriod) {
  const columnWidths = scaledColumnWidths([4000, 3400, 2200]);
  const rows = [
    new TableRow({
      tableHeader: true,
      children: [
        cell("הנחיה מעשית", columnWidths[0], true),
        cell("חלוקה בין מטרות", columnWidths[1], true),
        cell("בלוק ותחום מפגשים", columnWidths[2], true),
      ],
    }),
    ...period.blocks.map((block) => new TableRow({
      children: [
        cell(block.guidance, columnWidths[0]),
        cell(`${block.allocationMode}\n${goalAllocationLines(block.goalAllocations)}`, columnWidths[1]),
        cell(`${block.label}\n${sessionRange(block.sessionStart, block.sessionEnd, block.sessionEstimate)}`, columnWidths[2], true),
      ],
    })),
  ];
  return fullWidthRtlTable(rows, columnWidths);
}

function sessionActivityTable(activities: AnnualPlanSessionActivity[]) {
  const columnWidths = scaledColumnWidths([4900, 3400, 1300]);
  const rows = [
    new TableRow({
      tableHeader: true,
      children: [
        cell("פעילות וערוץ", columnWidths[0], true),
        cell("מטרה מרכזית", columnWidths[1], true),
        cell("מפגש", columnWidths[2], true),
      ],
    }),
    ...activities.map((item) => new TableRow({
      children: [
        cell(`${item.channel}\n${item.activity}`, columnWidths[0]),
        cell(item.goalDescription, columnWidths[1]),
        cell(`מפגש ${item.sessionNumber}`, columnWidths[2], true),
      ],
    })),
  ];
  return fullWidthRtlTable(rows, columnWidths);
}

export async function createAnnualWorkPlanDocx(plan: AnnualWorkPlan): Promise<Buffer> {
  const children: (Paragraph | Table)[] = [
    paragraph("תוכנית עבודה שנתית", { bold: true, size: 34, color: "17345C" }),
    paragraph("מסמך עבודה מקצועי — להתאמה ולבדיקה לפי שיקול דעת המטפל/ת", { size: 19, color: "475569" }),
    paragraph("רקע מקצועי", { bold: true, size: 25, color: "17345C" }),
  ];

  const backgroundColumnWidths = scaledColumnWidths([7400, 2200]);
  const backgroundRows = [
    new TableRow({
      children: [
        cell(plan.profession, backgroundColumnWidths[0]),
        cell("מקצוע", backgroundColumnWidths[1], true),
      ],
    }),
    new TableRow({
      children: [
        cell(plan.ageBand, backgroundColumnWidths[0]),
        cell("שכבת גיל", backgroundColumnWidths[1], true),
      ],
    }),
    new TableRow({
      children: [
        cell(
          plan.supportSummary.map(cleanSupportSummaryLine).filter(Boolean).join("\n") || "לא נמסרו תמיכות נוספות",
          backgroundColumnWidths[0],
        ),
        cell("תמיכות, התאמות וחוזקות", backgroundColumnWidths[1], true),
      ],
    }),
    ...(plan.estimatedSessions
      ? [new TableRow({
          children: [
            cell(`${formatHebrewSessionCount(plan.estimatedSessions)} בשנה`, backgroundColumnWidths[0]),
            cell("היקף מפגשים משוער", backgroundColumnWidths[1], true),
          ],
        })]
      : []),
  ];
  children.push(fullWidthRtlTable(backgroundRows, backgroundColumnWidths));
  children.push(paragraph("תמצית התוכנית", { bold: true, size: 25, color: "17345C" }));
  children.push(paragraph(plan.overview));
  children.push(paragraph("עקרונות התוכנית", { bold: true, size: 25, color: "17345C" }));
  plan.principles.forEach((principle, index) => children.push(paragraph(`${index + 1}. ${principle}`)));

  children.push(paragraph("חלוקת מפגשים ובלוקים", { bold: true, size: 25, color: "17345C" }));
  plan.sessionBreakdown.forEach((period) => {
    const estimateSummary = period.sessionEstimate === undefined
      ? "היקף מפגשים לא הוזן — החלוקה מתארת שלבים יחסיים."
      : period.sessionStart !== undefined && period.sessionEnd !== undefined
        ? `${sessionRange(period.sessionStart, period.sessionEnd, period.sessionEstimate)} (${period.sessionEstimate === 1 ? "מפגש אחד משוער" : `${formatHebrewSessionCount(period.sessionEstimate)} משוערים`})`
        : "לא הוקצו מפגשים משוערים לתקופה זו.";
    children.push(paragraph(`${period.label}: ${estimateSummary}`, { bold: true, size: 21, color: "17345C" }));
    children.push(paragraph(`חלוקה לתקופה: ${goalAllocationLines(period.goalAllocations)}`, { size: 19, color: "475569" }));
    children.push(sessionBreakdownTable(period));
  });

  plan.goals.forEach((goal, index) => {
    children.push(paragraph(`מטרה ${index + 1}: ${goal.description}`, { bold: true, size: 25, color: "17345C" }));
    if (goal.category) children.push(paragraph(`תחום: ${goal.category}`, { size: 19, color: "475569" }));
    if (goal.matchingTemplateTitle) {
      children.push(paragraph(`תבנית פעילות תואמת מהמאגר: ${goal.matchingTemplateTitle}`, { size: 19, color: "475569" }));
    }
    children.push(goalTable(goal));
    children.push(paragraph("הנחיות מעשיות למטרה", { bold: true, size: 22, color: "17345C" }));
    children.push(paragraph(`מה נכון לעשות: ${goal.practicalGuidance.whatToDo.join(" · ")}`));
    children.push(paragraph(`ממה כדאי להימנע: ${goal.practicalGuidance.whatToAvoid.join(" · ")}`));
    children.push(paragraph(`דוגמה לתיווך ברגע האמת: ${goal.practicalGuidance.realTimeMediationExample}`));
    children.push(paragraph(`אם קשה מדי: ${goal.practicalGuidance.ifTooHard}`));
    children.push(paragraph(`אם קל מדי: ${goal.practicalGuidance.ifTooEasy}`));
    children.push(paragraph(`ציוד וחומרים מומלצים: ${goal.practicalGuidance.recommendedMaterials.join(" · ")}`));
  });

  children.push(paragraph("פעילויות והתאמות ליישום בכיתה / בגן", { bold: true, size: 25, color: "17345C" }));
  plan.classroomActivities.forEach((item, index) => children.push(paragraph(`${index + 1}. ${item}`)));

  if (plan.sessionActivities?.length) {
    children.push(paragraph("פעילות מומלצת לכל מפגש", { bold: true, size: 25, color: "17345C" }));
    for (const period of plan.sessionBreakdown) {
      const periodActivities = plan.sessionActivities.filter((item) => item.periodLabel === period.label);
      if (!periodActivities.length) continue;
      children.push(paragraph(period.label, { bold: true, size: 21, color: "17345C" }));
      children.push(sessionActivityTable(periodActivities));
    }
  } else {
    children.push(paragraph("בנק פעילויות מגוון לפי שלבי השנה", { bold: true, size: 25, color: "17345C" }));
    for (const period of plan.sessionBreakdown) {
      children.push(paragraph(period.label, { bold: true, size: 21, color: "17345C" }));
      for (const goal of plan.goals) {
        const goalPeriod = goal.periods.find((item) => item.label === period.label);
        if (!goalPeriod) continue;
        children.push(paragraph(goal.description, { bold: true, size: 19, color: "475569" }));
        goalPeriod.sessionActivityBank.forEach((idea) => {
          children.push(paragraph(`${idea.channel}: ${idea.activity}`, { size: 19 }));
        });
      }
    }
  }

  children.push(paragraph("המלצות מעשיות להורים לבית", { bold: true, size: 25, color: "17345C" }));
  plan.parentRecommendations.forEach((item, index) => children.push(paragraph(`${index + 1}. ${item}`)));
  children.push(paragraph("התוכנית היא הצעה מקצועית לעיון ולהתאמה, ואינה מחליפה שיקול דעת קליני.", { size: 17, color: "64748B" }));

  const document = new Document({
    creator: "STEPUP",
    title: "תוכנית עבודה שנתית",
    description: "תוכנית עבודה שנתית מותאמת למקצוע ולמטרות מאושרות, ללא פרטי זיהוי",
    styles: {
      default: {
        document: {
          paragraph: { alignment: AlignmentType.RIGHT },
          run: {
            font: "Arial",
            rightToLeft: true,
            language: { value: "he-IL", eastAsia: "he-IL", bidirectional: "he-IL" },
          },
        },
      },
    },
    sections: [{
      properties: {
        page: {
          size: { width: PAGE_WIDTH, height: PAGE_HEIGHT },
          margin: { top: PAGE_MARGIN, right: PAGE_MARGIN, bottom: PAGE_MARGIN, left: PAGE_MARGIN },
        },
      },
      children,
    }],
  });

  return enforceFullRtlInDocxBuffer(await Packer.toBuffer(document), { tableVisualRtl: false });
}
