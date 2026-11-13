import {
  AlignmentType, BorderStyle, Document, ImageRun, PageBreak, PageOrientation, Packer,
  Paragraph, Table, TableCell, TableLayoutType, TableRow, TextRun, VerticalAlign, WidthType,
} from "docx";
import { ECO_QUESTIONNAIRES } from "@workspace/stepup-catalog/ecological-questionnaires";
import type { EcoContext, EcoContribution, EcoPlan } from "@workspace/stepup-catalog/ecological-types";
import { ECO_STEPUP_LOGO_BASE64 } from "./ecological-brand.generated";
const PAGE_WIDTH = 16838;
const PAGE_HEIGHT = 11906;
const COLORS = { ink: "172B4D", teal: "0F766E", line: "82959A", pale: "EAF4F3", muted: "65747B" };
const tableBorders = {
  top: { style: BorderStyle.SINGLE, size: 5, color: COLORS.line },
  bottom: { style: BorderStyle.SINGLE, size: 5, color: COLORS.line },
  left: { style: BorderStyle.SINGLE, size: 5, color: COLORS.line },
  right: { style: BorderStyle.SINGLE, size: 5, color: COLORS.line },
  insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: COLORS.line },
  insideVertical: { style: BorderStyle.SINGLE, size: 4, color: COLORS.line },
};
const PERIOD_LABELS: Record<string, string> = {
  beginning: "תחילת שנה",
  mid: "אמצע שנה",
  end: "סוף שנה",
};
function localizedPeriod(period: string) {
  return PERIOD_LABELS[period] || period;
}
const p = (text: string, options: { bold?: boolean; size?: number; color?: string; align?: (typeof AlignmentType)[keyof typeof AlignmentType]; before?: number; after?: number } = {}) => new Paragraph({
  bidirectional: true, alignment: options.align || AlignmentType.RIGHT,
  spacing: { before: options.before ?? 40, after: options.after ?? 90 },
  children: (text || " ").split("\n").flatMap((line, index) => [
    ...(index ? [new TextRun({ break: 1 })] : []),
    new TextRun({
      text: line || " ", rightToLeft: true, bold: options.bold || false,
      size: options.size ?? 20, font: "Arial", color: options.color || COLORS.ink,
    }),
  ]),
});
const title = (text: string) => p(text, { bold: true, size: 30, color: COLORS.ink, align: AlignmentType.CENTER, after: 160 });
const sectionTitle = (text: string) => p(text, { bold: true, size: 25, color: COLORS.teal, before: 150, after: 100 });
const label = (text: string) => p(text, { bold: true, size: 19, color: COLORS.ink, after: 45 });
const cell = (text: string, width: number, header = false) => new TableCell({
  children: (text || " ").split("\n").map((line) => p(line, {
    bold: header, size: header ? 18 : 17, color: COLORS.ink, after: 30,
  })),
  width: { size: width, type: WidthType.DXA },
  margins: { top: 90, bottom: 90, left: 100, right: 100 },
  verticalAlign: VerticalAlign.CENTER,
  ...(header ? { shading: { fill: COLORS.pale } } : {}),
});
function grid(headers: string[], rows: string[][], widths: number[]) {
  const allRows = [headers, ...rows];
  return new Table({
    rows: allRows.map((row, rowIndex) => new TableRow({
      tableHeader: rowIndex === 0,
      children: row.map((value, columnIndex) => cell(value, widths[columnIndex] || widths[widths.length - 1], rowIndex === 0)),
    })),
    width: { size: 100, type: WidthType.PERCENTAGE },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    visuallyRightToLeft: true,
    borders: tableBorders,
  });
}
const pageBreak = () => new Paragraph({ children: [new PageBreak()] });
const shown = (value: unknown) => typeof value === "string" ? value.trim() : "";
const dateLabel = (value: string) => {
  if (!value) return "";
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat("he-IL").format(parsed);
};
function answerText(value: string | string[] | undefined) {
  return Array.isArray(value) ? value.join(" · ") : value || "";
}
function isKindergartenSource(source: EcoContribution) {
  return source.profession === "kindergarten_teacher" || source.profession === "גננת";
}
function sourceName(source: EcoContribution) {
  const questionnaire = ECO_QUESTIONNAIRES[source.profession];
  return `${source.author_name} · ${questionnaire?.profession || source.profession}`;
}
function cellTextForEnvironment(source: EcoContribution | undefined, envId: string, key: string) {
  if (!source) return "";
  return answerText(source.content.environmentAnswers[envId]?.[key]) || shown(source.content.environmentNotes[envId]?.[key]);
}
/** Builds the approved organizational plan in the supplied ecological form's section order. */
export async function buildEcologicalDocx(plan: EcoPlan): Promise<Buffer> {
  const content = plan.content;
  const context = content.context as EcoContext;
  const teacherSource = content.sources.find(isKindergartenSource);
  const children: Array<Paragraph | Table> = [
    new Paragraph({ alignment: AlignmentType.CENTER, children: [
      new ImageRun({ type: "png", data: Buffer.from(ECO_STEPUP_LOGO_BASE64, "base64"),
        transformation: { width: 56, height: 56 }, altText: { title: "StepUp", description: "StepUp logo", name: "StepUp" } }),
    ] }),
    title("תוכנית לימודים אקולוגית אישית בגן — תל״א"),
    p(`שנת לימודים ${plan.school_year} · ${localizedPeriod(plan.period)} · ${plan.status === "final" ? "מסמך שאושר בידי מנהלת" : "טיוטה — לא מאושרת"}`, { align: AlignmentType.CENTER }),
    sectionTitle("פרטי הילד/ה והמסגרת"),
    grid(["פרט", "מידע", "פרט", "מידע"], [
      ["שם הילד/ה", content.child.name, "גיל", content.child.age == null ? "" : String(content.child.age)],
      ["גן / מסגרת חינוכית", shown(context.institution), "תאריך הישיבה", dateLabel(context.meetingDate)],
      ["תקופת התוכנית", localizedPeriod(plan.period), "שנת לימודים", plan.school_year],
    ], [1600, 3900, 1600, 3900]),
    sectionTitle("מסמכים ומידע ששימשו להכנת התוכנית"),
    p(shown(context.documentsUsed)),
    sectionTitle("הצוות הרב־מקצועי המשתתף"),
    p(shown(context.team)),
    pageBreak(),
    sectionTitle("קול הילד/ה והמשפחה"),
    label("החלום שלי / מה חשוב לי השנה"),
    p(shown(context.childWishes)),
    label("בקשות והמלצות של ההורים"),
    p(shown(context.parentRequests)),
    label("פרטים נוספים על הישיבה"),
    p(shown(context.meetingDetails)),
    pageBreak(),
    sectionTitle("פרופיל הילד/ה לפי סביבות הגן"),
    p("התוכן להלן מבוסס על תרומות שנבחרו במפורש. מידע שלא נאסף נשאר ריק; תצפיות מקצועיות מיוחסות למקור שלהן."),
    grid(["שם הסביבה ותיאור השתתפות", "חוזקות וגורמים תומכים", "מצבים לחיזוק או חסמים"], content.environments.map((env) => {
      const participation = cellTextForEnvironment(teacherSource, env.id, "participation_description");
      const strengths = cellTextForEnvironment(teacherSource, env.id, "environment_strengths");
      const barriers = cellTextForEnvironment(teacherSource, env.id, "environment_barriers");
      const provenance = teacherSource
        ? `\nתצפית: ${sourceName(teacherSource)} · ${dateLabel(teacherSource.created_at)}`
        : "";
      return [
        `${env.label}${participation ? `\n${participation}` : ""}${provenance}`,
        strengths,
        barriers,
      ];
    }), [3600, 3700, 3700]),
    ...(content.sources.length ? [
      sectionTitle("תרומות מקצועיות שנבחרו — בנפרד לפי מקור"),
      grid(["שם ותפקיד", "תצפיות / תשובות שנמסרו", "תחומים שתועדו"], content.sources.map((source) => {
        const form = ECO_QUESTIONNAIRES[source.profession];
        const fields = Object.fromEntries((form?.sections || []).flatMap((section) => [
          [section.section_id, section.section_title],
          ...section.fields.map((field) => [field.id, field.label]),
        ]));
        const answers = Object.entries(source.content.answers).map(([key, value]) => `${fields[key] || key}: ${answerText(value)}`);
        const notes = Object.entries(source.content.notes).map(([key, value]) => `הערה — ${fields[key] || key}: ${value}`);
        const environmentNotes = Object.entries(source.content.environmentAnswers).flatMap(([envId, values]) => {
          const envName = content.environments.find((env) => env.id === envId)?.label || envId;
          return Object.entries(values).map(([key, value]) => `${envName} — ${fields[key] || key}: ${answerText(value)}`);
        });
        const notesByEnvironment = Object.entries(source.content.environmentNotes).flatMap(([envId, values]) => {
          const envName = content.environments.find((env) => env.id === envId)?.label || envId;
          return Object.entries(values).map(([key, value]) => `${envName} — הערה (${fields[key] || key}): ${value}`);
        });
        const domains = Object.entries(source.content.domainEvidence).map(([key, value]) => `${key}: ${value}`);
        const sourceDate = dateLabel(source.created_at);
        return [
          `${sourceName(source)} · גרסה ${source.version}${sourceDate ? ` · ${sourceDate}` : ""}`,
          [...answers, ...notes, ...environmentNotes, ...notesByEnvironment].join("\n"),
          domains.join("\n"),
        ];
      }), [2500, 5600, 2900]),
    ] : []),
    ...(shown(context.disagreements) || content.gaps.length ? [
      sectionTitle("פערים ועמדות שונות לדיון"),
      p(shown(context.disagreements)),
      ...content.gaps.map((gap) => p(`• ${gap}`, { color: COLORS.muted })),
    ] : []),
    pageBreak(),
    sectionTitle("הנגשות והתאמות בסביבת הגן"),
    grid(["תחום הנגשה", "מידע שנמסר / התאמה קיימת"], [
      ["הנגשה פיזית ומבנית\nכניסה, חצר, שירותים", shown(context.accessibilityPhysical)],
      ["הנגשת ריהוט וציוד\nכיסא, שולחן ואביזרי עזר", shown(context.accessibilityFurniture)],
      ["הנגשת טיולים ופעילויות מחוץ לגן", shown(context.accessibilityTrips)],
      ["טכנולוגיה מסייעת\nמכשיר, אפליקציה או כלי עזר", shown(context.accessibilityAssistiveTech)],
    ], [3400, 7600]),
    pageBreak(),
    sectionTitle("מטרות תפקודיות בסביבות הגן"),
  ];
  if (!content.goals.length) children.push(p("לא נבחרו מטרות מתאימות מהמקורות המאושרים.", { color: COLORS.muted }));
  content.goals.forEach((goal, index) => {
    const candidate = content.candidates.find((item) => item.id === goal.candidateId);
    if (!candidate) throw new Error("Saved ecological plan contains an unresolved source identifier");
    const linkedGoals = (goal.overarchingGoalIds || []).map((id) => content.overarchingGoals?.find((item) => item.id === id)?.label).filter(Boolean);
    children.push(
      sectionTitle(`מטרה תפקודית ${index + 1}`),
      grid(["מטרה ארוכת טווח", "תחום / מטרת־על קשורה", "פרק זמן משוער", "הערכה"], [[
        candidate.goal,
        [candidate.domainLabel, ...linkedGoals].filter(Boolean).join("\n"),
        shown(goal.timeline),
        shown(goal.evaluation),
      ]], [4300, 2600, 1900, 2200]),
      sectionTitle(`יעדים קצרי טווח למטרה ${index + 1}`),
      grid(["יעד קצר טווח", "דרכי פעולה / פעילות", "אמצעים והתאמות", "פרק זמן", "הערכה"], (goal.objectives || []).map((objective) => {
      const item = content.candidates.find((entry) => entry.id === objective.candidateId);
      if (!item) throw new Error("Saved ecological objective contains an unresolved source identifier");
        return [item.goal, item.activity, [item.materials, ...item.adaptations].filter(Boolean).join("\n"), shown(objective.timeline), shown(objective.evaluation)];
      }), [3000, 2300, 2600, 1500, 1600]),
    );
  });
  children.push(
    pageBreak(),
    sectionTitle("חתימות צוות החינוך והטיפול"),
    p("החתימות מיועדות למילוי ידני. עצם הופעת שם המשתתף/ת אינה מהווה חתימה או אישור."),
    grid(["שם", "תפקיד", "חתימה"], Array.from({ length: 8 }, () => ["", "", ""]), [3600, 3600, 3800]),
    shown(context.signOff) ? p(`הערה לקראת חתימה: ${shown(context.signOff)}`, { color: COLORS.muted }) : p(""),
    pageBreak(),
    sectionTitle("הערכה מעצבת של הילד/ה"),
    grid(["פרט", "מידע"], [
      ["תאריך הערכה", dateLabel(shown(context.evaluationDate))],
      ["חברי הצוות המשתתפים", shown(context.evaluationTeam)],
    ], [3400, 7600]),
    label("תיאור תהליך ההתערבות והתפקוד הנוכחי ביחס למטרות"),
    p(shown(context.formativeEvaluation)),
    label("המלצות להמשך שנת הלימודים"),
    p(shown(context.continuationRecommendations)),
    label("המלצה על מתן / שינוי הנגשה סביבתית או טכנולוגית"),
    p(shown(context.accessibilityRecommendations)),
    label("המלצות נוספות והפניות לגורמים בקהילה"),
    p(shown(context.communityReferrals)),
    ...(shown(context.disagreements) ? [label("עמדות שונות שחשוב לשמר"), p(shown(context.disagreements))] : []),
    pageBreak(),
    sectionTitle("מקורות התוכנית"),
    p("מטרות, יעדים ודרכי פעולה נבחרו מתוך מאגרי JSON מאושרים. לא נוצרו מטרות קליניות חדשות."),
    grid(["סוג מקור", "מקור / מזהה", "מזהי תצפיות תומכות"], content.goals.flatMap((goal) => {
      const rows = [goal, ...(goal.objectives || [])];
      return rows.map((entry) => {
        const item = content.candidates.find((candidate) => candidate.id === entry.candidateId);
        if (!item) throw new Error("Saved ecological objective contains an unresolved source identifier");
        return [item.domainLabel, `${item.source} · ${item.id}`, item.evidenceContributionIds.join("\n")];
      });
    }), [2500, 4000, 4500]),
    p(`תוכנית בגרסה ${plan.version} · ${plan.status === "final" ? "אושרה בידי מנהלת" : "טיוטה — לא מאושרת"} · נוצרה על ידי ${plan.author_name} · ${dateLabel(plan.created_at)}`, { color: COLORS.muted }),
    p("StepUp · מסמך ארגוני. התוכנית כוללת מידע שנבחר לתיק הילד/ה בארגון זה בלבד. אין במסמך חתימה דיגיטלית.", { color: COLORS.muted }),
  );
  return Packer.toBuffer(new Document({
    creator: "StepUp", title: "תל״א אקולוגית משותפת",
    styles: { default: { document: { run: { font: "Arial", size: 20, rightToLeft: true } } } },
    sections: [{
      properties: {
        page: {
          size: { width: PAGE_WIDTH, height: PAGE_HEIGHT, orientation: PageOrientation.LANDSCAPE },
          margin: { top: 450, right: 500, bottom: 500, left: 500, header: 220, footer: 220 },
        },
      },
      children,
    }],
  }));
}
