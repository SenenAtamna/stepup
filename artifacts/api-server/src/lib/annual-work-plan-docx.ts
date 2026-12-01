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
import { displayAnnualPlanDomainLabel } from "./annual-plan-domain-label";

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

function goalPeriodHasContent(period: AnnualPlanPeriod): boolean {
  return Boolean(
    clean(period.objective)
    || period.strategies.some((item) => clean(item))
    || period.mediation.some((item) => clean(item))
    || period.activities.some((item) => clean(item))
    || period.successIndicators.some((item) => clean(item)),
  );
}

function goalTable(goal: AnnualPlanGoal): Table | null {
  const periods = goal.periods.filter(goalPeriodHasContent);
  if (!periods.length) return null;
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
    ...periods.map((period) => {
      const activityText = [
        period.activities.filter((item) => clean(item)).length
          ? `רעיונות לפעילות: ${period.activities.filter((item) => clean(item)).join(" · ")}`
          : "",
        period.successIndicators.filter((item) => clean(item)).length
          ? `מדדי הצלחה: ${period.successIndicators.filter((item) => clean(item)).join(" · ")}`
          : "",
      ].filter(Boolean).join("\n");
      const goalText = [
        clean(period.objective) ? `יעד מדורג: ${period.objective}` : "",
        period.strategies.filter((item) => clean(item)).length
          ? `אסטרטגיות: ${period.strategies.filter((item) => clean(item)).join(" · ")}`
          : "",
        period.mediation.filter((item) => clean(item)).length
          ? `דרכי תיווך: ${period.mediation.filter((item) => clean(item)).join(" · ")}`
          : "",
      ].filter(Boolean).join("\n");
      return new TableRow({
      children: [
        cell(activityText || "לא צוינו פעילויות או מדדים לתקופה זו.", columnWidths[0]),
        cell(goalText || "לא נמסרו פרטי יעד לתקופה זו.", columnWidths[1]),
        cell(clean(period.label) || "תקופה", columnWidths[2], true),
      ],
      });
    }),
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

function sessionBreakdownTable(period: AnnualPlanSessionPeriod): Table | null {
  const blocks = period.blocks.filter((block) =>
    Boolean(
      clean(block.guidance)
      || clean(block.allocationMode)
      || block.goalAllocations.some((allocation) => clean(allocation.description)),
    ),
  );
  if (!blocks.length) return null;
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
    ...blocks.map((block) => new TableRow({
      children: [
        cell(clean(block.guidance) || "לא נמסרה הנחיה לבלוק זה.", columnWidths[0]),
        cell([clean(block.allocationMode), goalAllocationLines(block.goalAllocations)].filter(Boolean).join("\n"), columnWidths[1]),
        cell(`${clean(block.label) || "בלוק"}\n${sessionRange(block.sessionStart, block.sessionEnd, block.sessionEstimate)}`, columnWidths[2], true),
      ],
    })),
  ];
  return fullWidthRtlTable(rows, columnWidths);
}

function sessionActivityTable(activities: AnnualPlanSessionActivity[]) {
  activities = activities.filter((item) =>
    Boolean(clean(item.activity) || clean(item.goalDescription) || clean(item.channel)),
  );
  if (!activities.length) return null;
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
        cell([clean(item.channel), clean(item.activity)].filter(Boolean).join("\n") || "לא צוינה פעילות", columnWidths[0]),
        cell(clean(item.goalDescription) || "לא צוינה מטרה", columnWidths[1]),
        cell(`מפגש ${item.sessionNumber}`, columnWidths[2], true),
      ],
    })),
  ];
  return fullWidthRtlTable(rows, columnWidths);
}

export async function createAnnualWorkPlanDocx(plan: AnnualWorkPlan): Promise<Buffer> {
  const documentGoals = plan.goals.filter((goal) => clean(goal.description));
  const hasPracticalGuidance = documentGoals.length > 0 && documentGoals.every((goal) => {
    const guidance = goal.practicalGuidance;
    return Boolean(
      guidance.whatToDo.some((item) => clean(item))
      || guidance.whatToAvoid.some((item) => clean(item))
      || clean(guidance.realTimeMediationExample)
      || clean(guidance.ifTooHard)
      || clean(guidance.ifTooEasy)
      || guidance.recommendedMaterials.some((item) => clean(item)),
    );
  });
  const hasGoalPeriods = documentGoals.length > 0
    && documentGoals.every((goal) => goal.periods.some(goalPeriodHasContent));
  const isPartialDraft = !plan.sessionBreakdown.length || !hasGoalPeriods || !hasPracticalGuidance;
  const principles = plan.principles.filter((item) => clean(item));
  const sessionPeriods = plan.sessionBreakdown.filter((period) =>
    period.blocks.some((block) =>
      Boolean(clean(block.guidance) || clean(block.allocationMode)
        || block.goalAllocations.some((allocation) => clean(allocation.description))),
    ),
  );
  const goals = plan.goals.filter((goal) => clean(goal.description));
  const classroomActivities = plan.classroomActivities.filter((item) => clean(item));
  const parentRecommendations = plan.parentRecommendations.filter((item) => clean(item));
  const sessionActivities = (plan.sessionActivities || []).filter((item) =>
    Boolean(clean(item.activity) || clean(item.goalDescription) || clean(item.channel)),
  );
  const renderableSessionActivities = sessionActivities.filter((item) =>
    plan.sessionBreakdown.some((period) => period.label === item.periodLabel),
  );
  const activityPeriods = plan.sessionBreakdown.filter((period) =>
    goals.some((goal) => goal.periods.some((goalPeriod) =>
      goalPeriod.label === period.label && goalPeriod.sessionActivityBank.some((idea) =>
        Boolean(clean(idea.activity) || clean(idea.channel)),
      ),
    )),
  );
  const children: (Paragraph | Table)[] = [
    paragraph("תוכנית עבודה שנתית", { bold: true, size: 34, color: "17345C" }),
    paragraph("מסמך עבודה מקצועי — להתאמה ולבדיקה לפי שיקול דעת המטפל/ת", { size: 19, color: "475569" }),
  ];
  if (isPartialDraft) {
    children.push(paragraph("טיוטה חלקית — מבוססת על המטרות המאושרות בלבד; יש להשלים ולבדוק מקצועית לפני שימוש.", {
      bold: true,
      size: 21,
      color: "9A3412",
    }));
  }
  children.push(paragraph("רקע מקצועי", { bold: true, size: 25, color: "17345C" }));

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
  if (clean(plan.overview)) {
    children.push(paragraph("תמצית התוכנית", { bold: true, size: 25, color: "17345C" }));
    children.push(paragraph(plan.overview));
  }
  if (principles.length) {
    children.push(paragraph("עקרונות התוכנית", { bold: true, size: 25, color: "17345C" }));
    principles.forEach((principle, index) => children.push(paragraph(`${index + 1}. ${principle}`)));
  }

  if (sessionPeriods.length) {
    children.push(paragraph("חלוקת מפגשים ובלוקים", { bold: true, size: 25, color: "17345C" }));
  }
  sessionPeriods.forEach((period) => {
    const estimateSummary = period.sessionEstimate === undefined
      ? "היקף מפגשים לא הוזן — החלוקה מתארת שלבים יחסיים."
      : period.sessionStart !== undefined && period.sessionEnd !== undefined
        ? `${sessionRange(period.sessionStart, period.sessionEnd, period.sessionEstimate)} (${period.sessionEstimate === 1 ? "מפגש אחד משוער" : `${formatHebrewSessionCount(period.sessionEstimate)} משוערים`})`
        : "לא הוקצו מפגשים משוערים לתקופה זו.";
    children.push(paragraph(`${period.label}: ${estimateSummary}`, { bold: true, size: 21, color: "17345C" }));
    children.push(paragraph(`חלוקה לתקופה: ${goalAllocationLines(period.goalAllocations)}`, { size: 19, color: "475569" }));
    const table = sessionBreakdownTable(period);
    if (table) children.push(table);
  });

  goals.forEach((goal, index) => {
    children.push(paragraph(`מטרה ${index + 1}: ${goal.description}`, { bold: true, size: 25, color: "17345C" }));
    if (clean(goal.category || "")) {
      children.push(paragraph(`תחום: ${displayAnnualPlanDomainLabel(goal.category!)}`, { size: 19, color: "475569" }));
    }
    if (goal.matchingTemplateTitle) {
      children.push(paragraph(`תבנית פעילות תואמת מהמאגר: ${goal.matchingTemplateTitle}`, { size: 19, color: "475569" }));
    }
    const table = goalTable(goal);
    if (table) children.push(table);
    const guidanceLines = [
      goal.practicalGuidance.whatToDo.filter((item) => clean(item)).length
        ? `מה נכון לעשות: ${goal.practicalGuidance.whatToDo.filter((item) => clean(item)).join(" · ")}`
        : "",
      goal.practicalGuidance.whatToAvoid.filter((item) => clean(item)).length
        ? `ממה כדאי להימנע: ${goal.practicalGuidance.whatToAvoid.filter((item) => clean(item)).join(" · ")}`
        : "",
      clean(goal.practicalGuidance.realTimeMediationExample)
        ? `דוגמה לתיווך ברגע האמת: ${goal.practicalGuidance.realTimeMediationExample}`
        : "",
      clean(goal.practicalGuidance.ifTooHard) ? `אם קשה מדי: ${goal.practicalGuidance.ifTooHard}` : "",
      clean(goal.practicalGuidance.ifTooEasy) ? `אם קל מדי: ${goal.practicalGuidance.ifTooEasy}` : "",
      goal.practicalGuidance.recommendedMaterials.filter((item) => clean(item)).length
        ? `ציוד וחומרים מומלצים: ${goal.practicalGuidance.recommendedMaterials.filter((item) => clean(item)).join(" · ")}`
        : "",
    ].filter(Boolean);
    if (guidanceLines.length) {
      children.push(paragraph("הנחיות מעשיות למטרה", { bold: true, size: 22, color: "17345C" }));
      guidanceLines.forEach((line) => children.push(paragraph(line)));
    }
  });

  if (classroomActivities.length) {
    children.push(paragraph("פעילויות והתאמות ליישום בכיתה / בגן", { bold: true, size: 25, color: "17345C" }));
    classroomActivities.forEach((item, index) => children.push(paragraph(`${index + 1}. ${item}`)));
  }

  if (renderableSessionActivities.length) {
    children.push(paragraph("פעילות מומלצת לכל מפגש", { bold: true, size: 25, color: "17345C" }));
    for (const period of plan.sessionBreakdown) {
      const periodActivities = renderableSessionActivities.filter((item) => item.periodLabel === period.label);
      if (!periodActivities.length) continue;
      children.push(paragraph(period.label, { bold: true, size: 21, color: "17345C" }));
      const table = sessionActivityTable(periodActivities);
      if (table) children.push(table);
    }
  } else if (activityPeriods.length) {
    children.push(paragraph("בנק פעילויות מגוון לפי שלבי השנה", { bold: true, size: 25, color: "17345C" }));
    for (const period of activityPeriods) {
      children.push(paragraph(period.label, { bold: true, size: 21, color: "17345C" }));
      for (const goal of goals) {
        const goalPeriod = goal.periods.find((item) => item.label === period.label);
        if (!goalPeriod) continue;
        const ideas = goalPeriod.sessionActivityBank.filter((idea) => clean(idea.activity) || clean(idea.channel));
        if (!ideas.length) continue;
        children.push(paragraph(goal.description, { bold: true, size: 19, color: "475569" }));
        ideas.forEach((idea) => {
          children.push(paragraph([clean(idea.channel), clean(idea.activity)].filter(Boolean).join(": "), { size: 19 }));
        });
      }
    }
  }

  if (parentRecommendations.length) {
    children.push(paragraph("המלצות מעשיות להורים לבית", { bold: true, size: 25, color: "17345C" }));
    parentRecommendations.forEach((item, index) => children.push(paragraph(`${index + 1}. ${item}`)));
  }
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
