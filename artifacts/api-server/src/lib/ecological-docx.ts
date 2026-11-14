import {
  AlignmentType, BorderStyle, Document, ImageRun, PageOrientation, Packer,
  Paragraph, Table, TableCell, TableLayoutType, TableRow, TextRun, VerticalAlign, WidthType,
} from "docx";
import type { EcoContext, EcoContribution, EcoPlan } from "@workspace/stepup-catalog/ecological-types";
import { ECO_QUESTIONNAIRES } from "@workspace/stepup-catalog/ecological-questionnaires";
import {
  ecologicalProfessionLabel, observationsForEnvironment,
} from "@workspace/stepup-catalog/ecological-plan-layout";
import { ECO_STEPUP_LOGO_BASE64 } from "./ecological-brand.generated";
const PAGE_WIDTH = 11906;
const PAGE_HEIGHT = 16838;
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
  return PERIOD_LABELS[period] || "תקופה לא צוינה";
}
const p = (text: string, options: { bold?: boolean; size?: number; color?: string; align?: (typeof AlignmentType)[keyof typeof AlignmentType]; before?: number; after?: number } = {}) => new Paragraph({
  bidirectional: true, alignment: options.align || AlignmentType.RIGHT,
  spacing: { before: options.before ?? 40, after: options.after ?? 90 },
  children: (text || " ").split("\n").flatMap((line, index) => [
    ...(index ? [new TextRun({ break: 1 })] : []),
    new TextRun({
      text: line || " ", rightToLeft: true, bold: options.bold || false,
      size: options.size ?? 21, font: "Arial", color: options.color || COLORS.ink,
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
    alignment: AlignmentType.LEFT,
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    visuallyRightToLeft: true,
    borders: tableBorders,
  });
}
const shown = (value: unknown) => typeof value === "string" ? value.trim() : "";
const displayValue = (value: unknown) => Array.isArray(value)
  ? value.map(shown).filter(Boolean).join(" · ")
  : shown(value);
const dateLabel = (value: string) => {
  if (!value) return "";
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat("he-IL").format(parsed);
};
function contributorLabel(source: EcoContribution) {
  return `${source.author_name} · ${ecologicalProfessionLabel(source.profession)}`;
}
/** Builds a general TALA while keeping each environment and professional contribution distinct. */
export async function buildEcologicalDocx(plan: EcoPlan): Promise<Buffer> {
  const content = plan.content;
  const context = content.context as EcoContext;
  const demoMetadata = content as unknown as { demoLabel?: unknown; fictionalDemo?: unknown };
  const demoLabel = typeof demoMetadata.demoLabel === "string" && demoMetadata.demoLabel.trim()
    ? demoMetadata.demoLabel.trim()
    : demoMetadata.fictionalDemo === true ? "כל השמות והפרטים במסמך בדיוניים" : "";
  const goalRows = content.goals.map((goal, index) => {
    const candidate = content.candidates.find((item) => item.id === goal.candidateId);
    if (!candidate) throw new Error("Saved plan contains an unresolved source identifier");
    const linkedGoals = (goal.overarchingGoalIds || [])
      .map((id) => content.overarchingGoals?.find((item) => item.id === id)?.label)
      .filter(Boolean);
    const objectives = (goal.objectives || []).map((objective) => {
      const item = content.candidates.find((entry) => entry.id === objective.candidateId);
      if (!item) throw new Error("Saved objective contains an unresolved source identifier");
      return { objective, candidate: item };
    });
    const environmentLabels = content.environments
      .filter((environment) => goal.environmentIds?.includes(environment.id))
      .map((environment) => environment.label);
    const strategiesByProfession = new Map<string, string[]>();
    for (const item of [candidate, ...objectives.map((entry) => entry.candidate)]) {
      const profession = ecologicalProfessionLabel(item.profession);
      const details = [
        item.activity,
        item.materials ? `אמצעים: ${item.materials}` : "",
        item.adaptations.length ? `התאמות: ${item.adaptations.join(" · ")}` : "",
      ].filter(Boolean).join(" · ");
      if (!details) continue;
      const entries = strategiesByProfession.get(profession) || [];
      if (!entries.includes(details)) entries.push(details);
      strategiesByProfession.set(profession, entries);
    }
    const indicators = [
      shown(goal.evaluation) ? `מדד הצלחה: ${shown(goal.evaluation)}` : "",
      ...objectives.map(({ objective, candidate: item }, objectiveIndex) => [
        `יעד ${objectiveIndex + 1}: ${item.goal}`,
        `מדד הצלחה: ${shown(objective.evaluation) || "טרם הוגדר"}`,
      ].join(" — ")),
    ].filter(Boolean);
    const goalText = [
      candidate.goal,
      ...linkedGoals.map((label) => `מטרת־על מקושרת: ${label}`),
    ].join("\n");
    const strategies = [...strategiesByProfession.entries()]
      .map(([profession, entries]) => `${profession}: ${entries.join(" · ")}`)
      .join("\n");
    const domain = [
      environmentLabels.length ? environmentLabels.join(" · ") : "לא שויך למסגרת",
      ecologicalProfessionLabel(candidate.profession),
      candidate.domainLabel,
    ].filter(Boolean).join(" · ");
    return [
      String(index + 1),
      goalText,
      domain,
      indicators.join("\n") || "טרם הוגדרו מדדים",
      strategies || "לא תועדו דרכי פעולה",
      shown(goal.timeline) || "לא צוין",
    ];
  });
  // Keep all contributed answers and notes, but omit internal source bookkeeping.
  const backgroundRows = content.sources.flatMap((source) => {
    const questionnaire = ECO_QUESTIONNAIRES[source.profession];
    const labels = new Map<string, string>();
    for (const section of questionnaire?.sections || []) {
      for (const field of section.fields) labels.set(field.id, field.label);
    }
    return [
      ...Object.entries(source.content.answers || {}).flatMap(([key, value]) => {
        if (key === "observed_successes" || key === "evidence_source" || key === "evidence_date") return [];
        const text = displayValue(value);
        return text ? [[contributorLabel(source), labels.get(key) || "מידע מקצועי", text]] : [];
      }),
      ...Object.entries(source.content.notes || {}).flatMap(([key, value]) => {
        if (key === "observed_successes" || key === "evidence_source" || key === "evidence_date") return [];
        const text = shown(value);
        return text ? [[contributorLabel(source), `הערה — ${labels.get(key) || "מידע מקצועי"}`, text]] : [];
      }),
    ];
  });

  const children: Array<Paragraph | Table> = [
    new Paragraph({ alignment: AlignmentType.CENTER, children: [
      new ImageRun({ type: "png", data: Buffer.from(ECO_STEPUP_LOGO_BASE64, "base64"),
        transformation: { width: 64, height: 64 }, altText: { title: "סמל המערכת", description: "סמל המערכת", name: "סמל המערכת" } }),
    ] }),
    title(`תוכנית לימודים אישית (תל״א) — ${content.child.name}`),
    p(`שנת לימודים: ${plan.school_year}`, { align: AlignmentType.CENTER, after: 40 }),
    p(`תקופה: ${localizedPeriod(plan.period)} · ${plan.status === "final" ? "אושרה" : "טיוטה"}`, { align: AlignmentType.CENTER }),
    sectionTitle("פרטי המטופל"),
    p(`שם: ${content.child.name}`),
    p(`גיל: ${content.child.age == null ? "לא צוין" : String(content.child.age)}`),
    p(`גן / מסגרת חינוכית: ${shown(context.institution) || "לא צוין"}`),
    p(`תאריך הפקה: ${dateLabel(plan.created_at) || "לא צוין"}`),
  ];
  if (demoLabel) children.push(p(`נתוני בדיקה — ${demoLabel}`, { bold: true, color: COLORS.muted }));
  children.push(
    sectionTitle("רקע ותקציר"),
    grid(["נושא", "מידע"], [
      ["רצונות ותחומי עניין של הילד/ה", shown(context.childWishes) || "לא תועד"],
      ["בקשות ההורים", shown(context.parentRequests) || "לא תועד"],
      ["מידע ומסמכים ששימשו לדיון", shown(context.documentsUsed) || "לא תועד"],
      ["פרטים נוספים על הישיבה", shown(context.meetingDetails) || "לא תועד"],
      ["הצוות המשתתף", shown(context.team) || "לא תועד"],
      ["תאריך הישיבה", dateLabel(context.meetingDate) || "לא צוין"],
    ], [3300, 7700]),
  );
  if (backgroundRows.length) {
    children.push(grid(["איש/ת מקצוע", "נושא", "מידע שתועד"], backgroundRows, [2600, 2800, 5300]));
  }

  children.push(sectionTitle("חוזקות, הצלחות ומשאבים תומכים"));
  const strengthRows = content.sources.flatMap((source) => {
    const questionnaire = ECO_QUESTIONNAIRES[source.profession];
    const field = questionnaire?.sections.flatMap((section) => section.fields)
      .find((item) => item.id === "observed_successes");
    const value = displayValue(source.content.answers?.observed_successes);
    const note = shown(source.content.notes?.observed_successes);
    const text = [value, note && note !== value ? `הערה: ${note}` : ""].filter(Boolean).join("\n");
    return text ? [[contributorLabel(source), field?.label || "חוזקות והצלחות", text]] : [];
  });
  children.push(strengthRows.length
    ? grid(["איש/ת מקצוע", "נושא", "מידע שתועד"], strengthRows, [2600, 2800, 5300])
    : p("לא תועדו חוזקות או הצלחות."));

  children.push(sectionTitle("תפקוד נוכחי לפי תחומים"));
  const domainRows = content.sources.flatMap((source) => Object.entries(source.content.domainEvidence || {})
    .flatMap(([domainId, value]) => {
      const domain = content.candidates.find((candidate) => candidate.domainId === domainId)?.domainLabel || "תחום מקצועי";
      return shown(value) ? [[contributorLabel(source), domain, shown(value)]] : [];
    }));
  if (domainRows.length) {
    children.push(grid(["איש/ת מקצוע", "תחום", "תיעוד"], domainRows, [2600, 2500, 5600]));
  }
  for (const environment of content.environments) {
    const observations = observationsForEnvironment(content, environment);
    children.push(label(`מסגרת: ${environment.label}`));
    if (!observations.length) {
      children.push(p("לא תועד מידע במסגרת זו.", { color: COLORS.muted }));
    } else {
      for (const observation of observations) {
        const values = observation.values
          .filter(({ label: field }) => !field.includes("מקור המידע"))
          .map(({ label: field, value }) => [field, value]);
        if (!values.length) continue;
        children.push(label(`${contributorLabel(observation.contribution)} · ${dateLabel(observation.contribution.created_at)}`));
        children.push(grid(["נושא", "מידע שתועד"], values, [3400, 7600]));
      }
    }
  }

  children.push(
    sectionTitle("מטרות שנתיות"),
    goalRows.length
      ? grid(["מס׳", "מטרה", "תחום", "אינדיקטורים", "אסטרטגיות", "לוח זמנים"], goalRows, [500, 2000, 1400, 2700, 2500, 1200])
      : p("לא הוגדרו מטרות שנתיות."),
    sectionTitle("המלצות מקצועיות"),
    grid(["תחום", "מידע שנמסר"], [
      ["הנגשה פיזית ומבנית", shown(context.accessibilityPhysical)],
      ["ריהוט וציוד", shown(context.accessibilityFurniture)],
      ["טיולים ופעילויות מחוץ לגן", shown(context.accessibilityTrips)],
      ["טכנולוגיה מסייעת", shown(context.accessibilityAssistiveTech)],
      ["המלצות להמשך והנגשה", shown(context.accessibilityRecommendations)],
      ["תאריך הערכה", dateLabel(shown(context.evaluationDate))],
      ["חברי הצוות המשתתפים", shown(context.evaluationTeam)],
      ["תיאור התפקוד ביחס למטרות", shown(context.formativeEvaluation)],
      ["המלצות להמשך השנה", shown(context.continuationRecommendations)],
      ["המלצות והפניות לגורמים בקהילה", shown(context.communityReferrals)],
      ["פערים או עמדות שונות לבירור", shown(context.disagreements)],
    ].map(([label, value]) => [label, value || "לא תועד"]), [3400, 7600]),
    sectionTitle("המלצות להורים/בית"),
    p(shown((content as unknown as { demoHomeRecommendations?: unknown }).demoHomeRecommendations)
      || "לא תועדו המלצות נפרדות לבית."),
    sectionTitle("חתימות"),
    p(demoLabel
      ? "מסמך נתוני בדיקה: אין בו חתימות או אישור קליני."
      : "החתימות מיועדות למילוי ידני ואינן נוצרות אוטומטית."),
    grid(["תפקיד", "שם", "חתימה", "תאריך"], [
      ...(demoLabel ? [
        ["גננת / מנהלת", "תפקיד בדיקה", "לא נחתם — נתוני בדיקה", dateLabel(plan.created_at)],
        ["הורה / אפוטרופוס", "לא נוצר שם אישי", "לא נחתם — נתוני בדיקה", dateLabel(plan.created_at)],
        ["הורה / אפוטרופוס נוסף", "לא נוצר שם אישי", "לא נחתם — נתוני בדיקה", dateLabel(plan.created_at)],
      ] : [
        ["גננת / מנהלת", "", "", ""],
        ["הורה / אפוטרופוס", "", "", ""],
        ["הורה / אפוטרופוס נוסף", "", "", ""],
      ]),
    ], [2500, 2700, 3300, 2500]),
    p(`התוכנית ${plan.status === "final" ? "אושרה" : "טיוטה — טרם אושרה"}. המידע מוצג לפי התיעוד שנמסר. אין במסמך חתימה דיגיטלית.`, { color: COLORS.muted }),
    p("הופק על ידי מערכת סטפאפ", { align: AlignmentType.CENTER, color: COLORS.muted }),
  );
  return Packer.toBuffer(new Document({
    creator: "מערכת סטפאפ", title: `תוכנית לימודים אישית (תל״א) — ${content.child.name}`,
    styles: { default: { document: { run: { font: "Arial", size: 21, rightToLeft: true } } } },
    sections: [{
      properties: {
        page: {
          size: { width: PAGE_WIDTH, height: PAGE_HEIGHT, orientation: PageOrientation.PORTRAIT },
          margin: { top: 600, right: 500, bottom: 600, left: 500, header: 220, footer: 220 },
        },
      },
      children,
    }],
  }));
}
