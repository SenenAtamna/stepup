import {
  AlignmentType, BorderStyle, Document, ImageRun, PageOrientation, Packer,
  Paragraph, Table, TableCell, TableLayoutType, TableRow, TextRun, VerticalAlign, WidthType,
} from "docx";
import type { EcoContext, EcoContribution, EcoPlan } from "@workspace/stepup-catalog/ecological-types";
import { ECO_QUESTIONNAIRES } from "@workspace/stepup-catalog/ecological-questionnaires";
import {
  ecologicalProfessionLabel, goalsForEnvironment, observationsForEnvironment, unassignedEnvironmentGoals,
} from "@workspace/stepup-catalog/ecological-plan-layout";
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
  return PERIOD_LABELS[period] || "תקופה לא צוינה";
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
const shown = (value: unknown) => typeof value === "string" ? value.trim() : "";
const dateLabel = (value: string) => {
  if (!value) return "";
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat("he-IL").format(parsed);
};
function contributorLabel(source: EcoContribution) {
  return `${source.author_name} · ${ecologicalProfessionLabel(source.profession)}`;
}
/** Builds a shared ecological TALA with a separate, evidence-linked section for each environment. */
export async function buildEcologicalDocx(plan: EcoPlan): Promise<Buffer> {
  const content = plan.content;
  const context = content.context as EcoContext;
  const demoMetadata = content as unknown as { demoLabel?: unknown; fictionalDemo?: unknown };
  const demoLabel = typeof demoMetadata.demoLabel === "string" && demoMetadata.demoLabel.trim()
    ? demoMetadata.demoLabel.trim()
    : demoMetadata.fictionalDemo === true ? "כל השמות והפרטים במסמך בדיוניים" : "";
  const children: Array<Paragraph | Table> = [
    new Paragraph({ alignment: AlignmentType.CENTER, children: [
      new ImageRun({ type: "png", data: Buffer.from(ECO_STEPUP_LOGO_BASE64, "base64"),
        transformation: { width: 56, height: 56 }, altText: { title: "סמל סטפאפ", description: "סמל סטפאפ", name: "סמל סטפאפ" } }),
    ] }),
    title("תל״א משותפת — תוכנית השתתפות בסביבות הגן"),
    p(`שנת לימודים ${plan.school_year} · ${localizedPeriod(plan.period)} · ${plan.status === "final" ? "מסמך שאושר בידי מנהלת" : "טיוטה — לא מאושרת"}`, { align: AlignmentType.CENTER }),
    sectionTitle("פרטי הילד/ה והמסגרת"),
    grid(["פרט", "מידע", "פרט", "מידע"], [
      ["שם הילד/ה", content.child.name, "גיל", content.child.age == null ? "" : String(content.child.age)],
      ["גן / מסגרת חינוכית", shown(context.institution), "תאריך הישיבה", dateLabel(context.meetingDate)],
      ["תקופת התוכנית", localizedPeriod(plan.period), "שנת לימודים", plan.school_year],
    ], [1600, 3900, 1600, 3900]),
  ];
  if (demoLabel) children.push(p(`דוגמה בדיונית — ${demoLabel}`, { bold: true, color: COLORS.muted }));
  children.push(
    sectionTitle("קול הילד/ה והמשפחה"),
    grid(["נושא", "מידע שנמסר"], [
      ["רצונות ותחומי עניין של הילד/ה", shown(context.childWishes)],
      ["בקשות ההורים", shown(context.parentRequests)],
      ["מידע ומסמכים ששימשו לדיון", shown(context.documentsUsed)],
      ["פרטים נוספים על הישיבה", shown(context.meetingDetails)],
      ["הצוות המשתתף", shown(context.team)],
    ], [3300, 7700]),
    p("המידע בכל סביבה מוצג לפי התרומות שנבחרו לתוכנית. מידע שלא נאסף אינו מושלם, ותצפיות נשארות מיוחסות למי שתיעד/ה אותן."),
  );

  const generalContributions = content.sources.flatMap((source) => {
    const questionnaire = ECO_QUESTIONNAIRES[source.profession];
    const labels = new Map<string, string>();
    for (const section of questionnaire?.sections || []) {
      labels.set(section.section_id, section.section_title);
      for (const field of section.fields) labels.set(field.id, field.label);
    }
    const rows = [
      ...Object.entries(source.content.answers || {}).flatMap(([key, value]) => {
        const text = Array.isArray(value) ? value.join(" · ") : value;
        return text?.trim() ? [[labels.get(key) || "מידע נוסף", text.trim()]] : [];
      }),
      ...Object.entries(source.content.notes || {}).flatMap(([key, value]) => (
        value?.trim() ? [[`הערה — ${labels.get(key) || "מידע נוסף"}`, value.trim()]] : []
      )),
      ...Object.entries(source.content.domainEvidence || {}).flatMap(([domainId, value]) => {
        const domain = content.candidates.find((candidate) => candidate.domainId === domainId)?.domainLabel || "תחום מקצועי";
        return value?.trim() ? [[`ראיות שתועדו — ${domain}`, value.trim()]] : [];
      }),
    ];
    return rows.length ? [{ source, rows }] : [];
  });
  if (generalContributions.length) {
    children.push(sectionTitle("מידע כללי מתרומות אנשי המקצוע"));
    for (const { source, rows } of generalContributions) {
      children.push(
        label(contributorLabel(source)),
        p(`מועד התרומה: ${dateLabel(source.created_at)}`),
        grid(["נושא מקצועי", "מידע שתועד"], rows, [3400, 7600]),
      );
    }
  }

  for (const environment of content.environments) {
    const observations = observationsForEnvironment(content, environment);
    const goals = goalsForEnvironment(content.goals, environment.id);
    children.push(sectionTitle(`סביבה: ${environment.label}`));
    children.push(sectionTitle("חוזקות, השתתפות וצרכים לתמיכה"));
    if (!observations.length) {
      children.push(p("לא נאסף מידע מתועד בסביבה זו.", { color: COLORS.muted }));
    } else {
      for (const observation of observations) {
        children.push(label(contributorLabel(observation.contribution)));
        children.push(p(`מועד התרומה: ${dateLabel(observation.contribution.created_at)}`));
        children.push(grid(["נושא", "מידע שתועד"], observation.values.map(({ label: field, value }) => [field, value]), [3400, 7600]));
      }
    }

    children.push(sectionTitle("המטרות והיעדים המשותפים בסביבה זו"));
    if (!goals.length) {
      children.push(p("לא נבחרה לסביבה זו מטרה משותפת. לא הותאמו מטרות אוטומטית.", { color: COLORS.muted }));
    }
    goals.forEach((goal, index) => {
      const candidate = content.candidates.find((item) => item.id === goal.candidateId);
      if (!candidate) throw new Error("Saved ecological plan contains an unresolved source identifier");
      const linkedGoals = (goal.overarchingGoalIds || [])
        .map((id) => content.overarchingGoals?.find((item) => item.id === id)?.label).filter(Boolean);
      children.push(
        label(`מטרה משותפת ${index + 1}`),
        p(candidate.goal),
        grid(["תחום מקצועי", "מטרת־על מקושרת", "פרק זמן", "מדד הצלחה והערכה"], [[
          `${ecologicalProfessionLabel(candidate.profession)} · ${candidate.domainLabel}`,
          linkedGoals.join("\n"),
          shown(goal.timeline) || "לא צוין",
          shown(goal.evaluation) || "טרם הוגדר",
        ]], [2500, 2800, 1800, 3700]),
      );

      const objectives = (goal.objectives || []).map((objective) => {
        const item = content.candidates.find((entry) => entry.id === objective.candidateId);
        if (!item) throw new Error("Saved ecological objective contains an unresolved source identifier");
        return { objective, candidate: item };
      });
      children.push(label("יעדים מדידים לטווח קצר"));
      children.push(objectives.length
        ? grid(["יעד מתוך המאגר המאושר", "מדד הצלחה", "פרק זמן"], objectives.map(({ objective, candidate: item }) => [
          item.goal,
          shown(objective.evaluation) || "טרם הוגדר",
          shown(objective.timeline) || "לא צוין",
        ]), [5200, 3300, 2300])
        : p("לא נוספו יעדים קצרי טווח.", { color: COLORS.muted }));

      const opportunities = [candidate, ...objectives.map((item) => item.candidate)];
      const byProfession = new Map<string, typeof opportunities>();
      for (const item of opportunities) {
        const role = ecologicalProfessionLabel(item.profession);
        const group = byProfession.get(role) || [];
        if (!group.some((existing) => existing.id === item.id)) group.push(item);
        byProfession.set(role, group);
      }
      children.push(label("דרכי למידה ופעולה לפי מקצוע"));
      for (const [profession, items] of byProfession) {
        children.push(label(profession));
        children.push(...items.map((item) => p([
          item.activity,
          item.materials ? `אמצעים: ${item.materials}` : "",
          item.adaptations.length ? `התאמות: ${item.adaptations.join(" · ")}` : "",
        ].filter(Boolean).join("\n"))));
      }
    });
  }

  const unassigned = unassignedEnvironmentGoals(content.goals);
  if (unassigned.length) {
    children.push(sectionTitle("מטרות שטרם שויכו לסביבה"));
    children.push(p("המטרות מוצגות בנפרד; לא הוסק לאיזו סביבה הן שייכות.", { color: COLORS.muted }));
    for (const goal of unassigned) {
      const candidate = content.candidates.find((item) => item.id === goal.candidateId);
      if (!candidate) throw new Error("Saved ecological plan contains an unresolved source identifier");
      children.push(label("מטרה"), p(candidate.goal), p(`מקצוע: ${ecologicalProfessionLabel(candidate.profession)}`));
    }
  }

  children.push(
    sectionTitle("התאמות והנגשה כלליות"),
    grid(["תחום", "מידע שנמסר"], [
      ["הנגשה פיזית ומבנית", shown(context.accessibilityPhysical)],
      ["ריהוט וציוד", shown(context.accessibilityFurniture)],
      ["טיולים ופעילויות מחוץ לגן", shown(context.accessibilityTrips)],
      ["טכנולוגיה מסייעת", shown(context.accessibilityAssistiveTech)],
      ["המלצות להמשך והנגשה", shown(context.accessibilityRecommendations)],
    ], [3400, 7600]),
    sectionTitle("מעקב והערכה"),
    grid(["פרט", "מידע"], [
      ["תאריך הערכה", dateLabel(shown(context.evaluationDate))],
      ["חברי הצוות המשתתפים", shown(context.evaluationTeam)],
      ["תיאור התפקוד ביחס למטרות", shown(context.formativeEvaluation)],
      ["המלצות להמשך השנה", shown(context.continuationRecommendations)],
      ["המלצות והפניות לגורמים בקהילה", shown(context.communityReferrals)],
      ["פערים או עמדות שונות לבירור", shown(context.disagreements)],
    ], [3400, 7600]),
    sectionTitle("חתימות"),
    p("החתימות מיועדות למילוי ידני ואינן נוצרות אוטומטית."),
    grid(["תפקיד", "שם", "חתימה", "תאריך"], [
      ["גננת / מנהלת", "", "", ""],
      ["הורה / אפוטרופוס", "", "", ""],
      ["הורה / אפוטרופוס נוסף", "", "", ""],
    ], [2500, 2700, 3300, 2500]),
    p(`התוכנית ${plan.status === "final" ? "אושרה בידי מנהלת הארגון" : "טיוטה — טרם אושרה"}. המידע שייך לתיק הילד/ה בארגון זה בלבד. אין במסמך חתימה דיגיטלית.`, { color: COLORS.muted }),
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
