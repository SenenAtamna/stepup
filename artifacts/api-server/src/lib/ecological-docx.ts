import {
  AlignmentType, BorderStyle, Document, PageOrientation, Packer,
  Paragraph, Table, TableCell, TableLayoutType, TableRow, TextRun, VerticalAlign, WidthType,
} from "docx";
import type { EcoCandidate, EcoContext, EcoPlan } from "@workspace/stepup-catalog/ecological-types";
import { ecologicalProfessionLabel, observationsForEnvironment } from "@workspace/stepup-catalog/ecological-plan-layout";
import {
  adaptEcologicalCandidateForAge,
  adaptEcologicalGoalForContext,
  adaptEcologicalTextForAge,
  adaptEcologicalTextTree,
  duplicateGoalMeasurementIndexes,
  earlyChildhoodSupportLabels,
  requiresDistinctGoalMeasurements,
} from "@workspace/stepup-catalog/ecological-output-guidance";
const PAGE_WIDTH = 11906;
const PAGE_HEIGHT = 16838;
const COLORS = { ink: "1E3A8A", blue: "2563EB", line: "BFDBFE", pale: "EFF6FF", muted: "475569" };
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
const sectionTitle = (text: string) => p(text, { bold: true, size: 25, color: COLORS.blue, before: 150, after: 100 });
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
    alignment: AlignmentType.RIGHT,
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    visuallyRightToLeft: true,
    borders: tableBorders,
  });
}
const shown = (value: unknown) => typeof value === "string" ? value.trim() : "";
const professionalActionDetails = (candidate: EcoCandidate) => {
  const activity = candidate.profession === "kindergarten_teacher"
    && /^(מטרה שנתית|יעד\s+\d+)/.test(candidate.activity)
    ? ""
    : candidate.activity;
  return [
    activity,
    candidate.materials ? `אמצעים: ${candidate.materials}` : "",
    candidate.adaptations.length ? `התאמות: ${candidate.adaptations.join(" · ")}` : "",
  ].filter(Boolean).join(" · ");
};
type EnvironmentGroup = {
  ids: string[];
  label: string;
  environments: EcoPlan["content"]["environments"];
};
function ecologicalEnvironmentGroups(content: EcoPlan["content"]): EnvironmentGroup[] {
  const groups: EnvironmentGroup[] = content.environments.map((environment) => ({
    ids: [environment.id],
    label: environment.label,
    environments: [environment],
  }));
  if (!["special_ed_kindergarten", "rehabilitative_daycare"].includes(content.educationalSettingType || "")) {
    return groups;
  }

  const tableGames = content.environments.find((environment) => environment.label.trim() === "משחקי שולחן");
  const workshopArt = content.environments.find((environment) => environment.label.trim() === "סדנה ויצירה");
  if (!tableGames || !workshopArt || !content.goals.some((goal) =>
    goal.environmentIds?.includes(tableGames.id) && goal.environmentIds.includes(workshopArt.id))) {
    return groups;
  }

  const pairIds = new Set([tableGames.id, workshopArt.id]);
  const firstPairIndex = Math.min(
    content.environments.findIndex((environment) => environment.id === tableGames.id),
    content.environments.findIndex((environment) => environment.id === workshopArt.id),
  );
  const merged: EnvironmentGroup = {
    ids: [tableGames.id, workshopArt.id],
    label: "סדנה ויצירה ומשחקי שולחן",
    environments: [workshopArt, tableGames],
  };
  return content.environments.flatMap((environment, index) => {
    if (index === firstPairIndex) return [merged];
    if (pairIds.has(environment.id)) return [];
    return [{ ids: [environment.id], label: environment.label, environments: [environment] }];
  });
}
const dateLabel = (value: string) => {
  if (!value) return "";
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat("he-IL").format(parsed);
};
/** Builds a general TALA without including separate session or environment observation records. */
export async function buildEcologicalDocx(plan: EcoPlan): Promise<Buffer> {
  const content = plan.content;
  const context = content.context as EcoContext;
  const displayedContext = adaptEcologicalTextTree(context, content.child.age, content.educationalSettingType);
  const demoMetadata = content as unknown as { demoLabel?: unknown; fictionalDemo?: unknown };
  const demoLabel = typeof demoMetadata.demoLabel === "string" && demoMetadata.demoLabel.trim()
    ? demoMetadata.demoLabel.trim()
    : demoMetadata.fictionalDemo === true ? "כל השמות והפרטים במסמך בדיוניים" : "";
  const displayedGoals = content.goals.map((goal) =>
    adaptEcologicalGoalForContext(goal, content.child.age, content.educationalSettingType));
  const repeatedGoalMeasures = requiresDistinctGoalMeasurements(content.child.age, content.educationalSettingType)
    ? new Set(duplicateGoalMeasurementIndexes(displayedGoals))
    : new Set<number>();
  const goalRows = content.goals.map((goal, index) => {
    const sourceCandidate = content.candidates.find((item) => item.id === goal.candidateId);
    if (!sourceCandidate) throw new Error("Saved plan contains an unresolved source identifier");
    const candidate = adaptEcologicalCandidateForAge(sourceCandidate, content.child.age, content.educationalSettingType);
    const shownGoal = displayedGoals[index];
    const linkedGoals = (goal.overarchingGoalIds || [])
      .map((id) => content.overarchingGoals?.find((item) => item.id === id)?.label)
      .filter((label): label is string => Boolean(label))
      .map((label) => adaptEcologicalTextForAge(label, content.child.age, content.educationalSettingType));
    const objectives = (shownGoal.objectives || []).map((objective) => {
      const sourceItem = content.candidates.find((entry) => entry.id === objective.candidateId);
      if (!sourceItem) throw new Error("Saved objective contains an unresolved source identifier");
      return { objective, candidate: adaptEcologicalCandidateForAge(sourceItem, content.child.age, content.educationalSettingType) };
    });
    const environmentLabels = content.environments
      .filter((environment) => goal.environmentIds?.includes(environment.id))
      .map((environment) => adaptEcologicalTextForAge(environment.label, content.child.age, content.educationalSettingType));
    const strategiesByProfession = new Map<string, string[]>();
    for (const item of [candidate, ...objectives.map((entry) => entry.candidate)]) {
      const profession = ecologicalProfessionLabel(item.profession);
      const details = professionalActionDetails(item);
      if (!details) continue;
      const entries = strategiesByProfession.get(profession) || [];
      if (!entries.includes(details)) entries.push(details);
      strategiesByProfession.set(profession, entries);
    }
    const indicators = [
      shown(shownGoal.evaluation)
        ? `מדד הצלחה: ${repeatedGoalMeasures.has(index) ? "נדרש מדד ייחודי על בסיס תיעוד המטרה" : shown(shownGoal.evaluation)}`
        : "",
      ...objectives.map(({ objective, candidate: item }, objectiveIndex) => [
        `יעד ${objectiveIndex + 1}: ${item.goal}`,
        `מדד הצלחה: ${shown(objective.evaluation) || "טרם הוגדר"}`,
      ].join(" — ")),
    ].filter(Boolean);
    const goalText = [
      candidate.goal,
      ...linkedGoals.map((label) => `מטרת־על מקושרת: ${label}`),
    ].join("\n");
    const professionalStrategies = [...strategiesByProfession.entries()]
      .map(([profession, entries]) => `${profession}: ${entries.join(" · ")}`)
      .join("\n");
    const supports = earlyChildhoodSupportLabels(shownGoal.earlyChildhoodSupportIds, content.child.age, content.educationalSettingType);
    const strategies = [
      professionalStrategies,
      ...(supports.length ? [`התאמות סביבתיות שנבחרו: ${supports.join(" · ")}`] : []),
    ].filter(Boolean).join("\n");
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
      shown(shownGoal.timeline) || "לא צוין",
    ];
  });
  const kindergartenGoalSections: Array<Paragraph | Table> = [];
  const environmentGroupedSetting = ["special_ed_kindergarten", "rehabilitative_daycare"]
    .includes(content.educationalSettingType || "");
  if (environmentGroupedSetting) {
    const renderedGoalIndexes = new Set<number>();
    for (const group of ecologicalEnvironmentGroups(content)) {
      const environmentGoals = content.goals
        .map((goal, index) => ({ goal, index }))
        .filter(({ goal, index }) =>
          !renderedGoalIndexes.has(index) && goal.environmentIds?.some((id) => group.ids.includes(id)));
      if (!environmentGoals.length) continue;
      environmentGoals.forEach(({ index }) => renderedGoalIndexes.add(index));

      const observations = group.environments.flatMap((environment) => observationsForEnvironment(content, environment));
      const summarizeEvidence = (label: string) => observations.flatMap(({ professionLabel, values }) =>
        values.filter((item) => item.label === label)
          .map((item) => `${professionLabel}: ${adaptEcologicalTextForAge(item.value, content.child.age, content.educationalSettingType)}`))
        .filter((item, index, all) => all.indexOf(item) === index);
      const strengths = summarizeEvidence("חוזקות וגורמים שתומכים בהשתתפות");
      const focusAreas = summarizeEvidence("מצבים שמקשים על ההשתתפות");

      kindergartenGoalSections.push(
        sectionTitle(adaptEcologicalTextForAge(group.label, content.child.age, content.educationalSettingType)),
        grid(["רכיב בסביבה", "מידע מתועד"], [
          ["חוזקות ומשאבים תומכים", strengths.join("\n") || "לא תועד מידע על חוזקות בסביבה זו."],
          ["מוקדי תמיכה", focusAreas.join("\n") || "לא תועד מידע על מוקדי תמיכה בסביבה זו."],
        ], [2900, 7100]),
      );

      for (const { goal, index } of environmentGoals) {
        const sourceCandidate = content.candidates.find((item) => item.id === goal.candidateId);
        if (!sourceCandidate) throw new Error("Saved plan contains an unresolved source identifier");
        const candidate = adaptEcologicalCandidateForAge(sourceCandidate, content.child.age, content.educationalSettingType);
        const shownGoal = displayedGoals[index];
        const objectives = (shownGoal.objectives || []).flatMap((objective) => {
          const source = content.candidates.find((item) => item.id === objective.candidateId);
          if (!source) throw new Error("Saved objective contains an unresolved source identifier");
          return [{ objective, candidate: adaptEcologicalCandidateForAge(source, content.child.age, content.educationalSettingType) }];
        });
        const linkedGoals = (goal.overarchingGoalIds || [])
          .map((id) => content.overarchingGoals?.find((item) => item.id === id)?.label)
          .filter((label): label is string => Boolean(label))
          .map((label) => adaptEcologicalTextForAge(label, content.child.age, content.educationalSettingType));
        const assignedEnvironmentLabels = ecologicalEnvironmentGroups(content)
          .filter((environmentGroup) => goal.environmentIds?.some((id) => environmentGroup.ids.includes(id)))
          .map((environmentGroup) => adaptEcologicalTextForAge(environmentGroup.label, content.child.age, content.educationalSettingType));
        const actions = [candidate, ...objectives.map((item) => item.candidate)]
          .filter((item, itemIndex, all) => all.findIndex((other) => other.id === item.id) === itemIndex);
        const actionsByProfession = new Map<string, string[]>();
        for (const action of actions) {
          const profession = ecologicalProfessionLabel(action.profession);
          const details = professionalActionDetails(action);
          if (details) {
            const entries = actionsByProfession.get(profession) || [];
            if (!entries.includes(details)) actionsByProfession.set(profession, [...entries, details]);
          }
        }
        const objectivesText = objectives.map(({ objective, candidate: objectiveCandidate }, objectiveIndex) =>
          `יעד ${objectiveIndex + 1}: ${objectiveCandidate.goal}\nמדד הצלחה: ${objective.evaluation || "לא הוגדר"} · לוח זמנים: ${objective.timeline || `שנת לימודים ${plan.school_year}`}`,
        ).join("\n\n") || "לא נוספו יעדים לטווח קצר.";
        const indicators = shown(shownGoal.evaluation)
          ? repeatedGoalMeasures.has(index) ? "נדרש מדד ייחודי על בסיס תיעוד המטרה" : shown(shownGoal.evaluation)
          : "לא הוגדר מדד הצלחה כולל";
        const professionalContributions = [...actionsByProfession.entries()]
          .map(([profession, entries]) => `${profession}: ${entries.join(" · ")}`)
          .join("\n") || "לא נבחרו דרכי פעולה ממקורות מקצועיים.";
        const supports = earlyChildhoodSupportLabels(shownGoal.earlyChildhoodSupportIds, content.child.age, content.educationalSettingType);
        kindergartenGoalSections.push(
          sectionTitle(`מטרה ${index + 1} — ${candidate.domainLabel}${assignedEnvironmentLabels.length > 1 ? ` · סביבות: ${assignedEnvironmentLabels.join(" · ")}` : ""}`),
          p(candidate.goal, { bold: true, color: COLORS.ink }),
          grid(["רכיב", "תוכן"], [
            ["מטרת־על מקושרת", linkedGoals.join("\n") || "לא קושרה מטרת־על מאושרת."],
            ...(assignedEnvironmentLabels.length > 1
              ? [["סביבות שנבחרו למטרה", assignedEnvironmentLabels.join(" · ")]]
              : []),
            ["יעדים מדידים לטווח קצר", objectivesText],
            ["מדדי הצלחה", indicators],
            ["דרכי למידה ופעולה לפי מקצוע רלוונטי", professionalContributions],
            ...(supports.length ? [["התאמות סביבתיות שנבחרו", supports.join(" · ")]] : []),
            ["לוח זמנים", shown(shownGoal.timeline) || `שנת לימודים ${plan.school_year}`],
          ], [2900, 7100]),
        );
      }
    }
    if (kindergartenGoalSections.length) kindergartenGoalSections.unshift(sectionTitle("מטרות לפי סביבות השתתפות"));
  }
  const children: Array<Paragraph | Table> = [
    title(`תוכנית לימודים אישית (תל״א) — ${content.child.name}`),
    p(`שנת לימודים: ${plan.school_year}`, { align: AlignmentType.CENTER, after: 40 }),
    p(`תקופה: ${localizedPeriod(plan.period)} · ${plan.status === "final" ? "אושרה" : "טיוטה"}`, { align: AlignmentType.CENTER }),
    sectionTitle("פרטי המטופל"),
    p(`שם: ${content.child.name}`),
    p(`גיל: ${content.child.age == null ? "לא צוין" : String(content.child.age)}`),
    p(`גן / מסגרת חינוכית: ${shown(displayedContext.institution) || "לא צוין"}`),
    p(`תאריך הפקה: ${dateLabel(plan.created_at) || "לא צוין"}`),
  ];
  if (demoLabel) children.push(p(`נתוני בדיקה — ${demoLabel}`, { bold: true, color: COLORS.muted }));
  children.push(
    sectionTitle("רקע ותקציר"),
    grid(["נושא", "מידע"], [
      ["רצונות ותחומי עניין של הילד/ה", shown(displayedContext.childWishes) || "לא תועד"],
      ["בקשות ההורים", shown(displayedContext.parentRequests) || "לא תועד"],
      ["מידע ומסמכים ששימשו לדיון", shown(displayedContext.documentsUsed) || "לא תועד"],
      ["פרטים נוספים על הישיבה", shown(displayedContext.meetingDetails) || "לא תועד"],
      ["הצוות המשתתף", shown(displayedContext.team) || "לא תועד"],
      ["תאריך הישיבה", dateLabel(displayedContext.meetingDate) || "לא צוין"],
    ], [3300, 7700]),
  );
  children.push(
    sectionTitle("מטרות שנתיות"),
      ...(environmentGroupedSetting
      ? kindergartenGoalSections.length ? kindergartenGoalSections : [p("לא הוגדרו מטרות שנתיות.")]
      : goalRows.length
        ? [grid(["מס׳", "מטרה", "תחום", "אינדיקטורים", "אסטרטגיות", "לוח זמנים"], goalRows, [500, 2000, 1400, 2700, 2500, 1200])]
        : [p("לא הוגדרו מטרות שנתיות.")]),
    sectionTitle("המלצות מקצועיות"),
    grid(["תחום", "מידע שנמסר"], [
      ["הנגשה פיזית ומבנית", shown(displayedContext.accessibilityPhysical)],
      ["ריהוט וציוד", shown(displayedContext.accessibilityFurniture)],
      ["טיולים ופעילויות מחוץ לגן", shown(displayedContext.accessibilityTrips)],
      ["טכנולוגיה מסייעת", shown(displayedContext.accessibilityAssistiveTech)],
      ["המלצות להמשך והנגשה", shown(displayedContext.accessibilityRecommendations)],
      ["תאריך הערכה", dateLabel(shown(displayedContext.evaluationDate))],
      ["חברי הצוות המשתתפים", shown(displayedContext.evaluationTeam)],
      ["תיאור התפקוד ביחס למטרות", shown(displayedContext.formativeEvaluation)],
      ["המלצות להמשך השנה", shown(displayedContext.continuationRecommendations)],
      ["המלצות והפניות לגורמים בקהילה", shown(displayedContext.communityReferrals)],
      ["פערים או עמדות שונות לבירור", shown(displayedContext.disagreements)],
    ].map(([label, value]) => [label, value || "לא תועד"]), [3400, 7600]),
    sectionTitle("המלצות להורים/בית"),
    p(adaptEcologicalTextForAge(shown((content as unknown as { demoHomeRecommendations?: unknown }).demoHomeRecommendations), content.child.age, content.educationalSettingType)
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
    p("הופק ע״י STEPUP", { align: AlignmentType.CENTER, color: COLORS.muted }),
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
