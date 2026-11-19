import {
  AlignmentType, BorderStyle, Document, PageOrientation, Packer,
  Paragraph, Table, TableCell, TableLayoutType, TableRow, TextRun, VerticalAlign, WidthType,
} from "docx";
import type { EcoCandidate, EcoContext, EcoPlan } from "@workspace/stepup-catalog/ecological-types";
import { ecologicalProfessionLabel, observationsForEnvironment } from "@workspace/stepup-catalog/ecological-plan-layout";
import {
  alignedEnvironmentIds,
  applySharedEcologicalGoalRules,
  isCraftOrTabletopGoal,
  matchingApprovedOverarchingGoal,
} from "./ecological-plan-rules";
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
function professionalActionDetails(candidate: EcoCandidate) {
  const activity = candidate.profession === "kindergarten_teacher"
    && /^(מטרה שנתית|יעד\s+\d+)/.test(candidate.activity)
    ? ""
    : candidate.activity;
  return {
    activity: activity ? [activity] : [],
    materials: candidate.materials ? [candidate.materials] : [],
    adaptations: candidate.adaptations,
  };
}
function uniqueText(values: string[]) {
  const seen = new Set<string>();
  return values.map((value) => value.trim().replace(/\s+/g, " "))
    .filter((value) => {
      const key = value.toLocaleLowerCase("he-IL");
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
type ProfessionActions = { activities: Set<string>; materials: Set<string>; adaptations: Set<string> };
function addProfessionalAction(actions: Map<string, ProfessionActions>, candidate: EcoCandidate) {
  const profession = ecologicalProfessionLabel(candidate.profession);
  const current = actions.get(profession) || {
    activities: new Set<string>(),
    materials: new Set<string>(),
    adaptations: new Set<string>(),
  };
  const details = professionalActionDetails(candidate);
  details.activity.forEach((item) => current.activities.add(item.trim()));
  details.materials.forEach((item) => current.materials.add(item.trim()));
  details.adaptations.forEach((item) => current.adaptations.add(item.trim()));
  actions.set(profession, current);
}
function formatProfessionalActions(actions: Map<string, ProfessionActions>) {
  return [...actions.entries()].map(([profession, details]) => {
    const materials = uniqueText([...details.materials].map((item) =>
      item.replace(/^אמצעים:\s*/u, "").replace(/ · אמצעים:\s*/gu, " · ").trim(),
    ));
    const lines = [
      ...details.activities,
      ...(materials.length ? [`אמצעים: ${materials.join(" · ")}`] : []),
      ...([...details.adaptations].length ? [`התאמות: ${[...details.adaptations].join(" · ")}`] : []),
    ];
    return lines.length ? `${profession}:\n${lines.join("\n")}` : "";
  }).filter(Boolean);
}
function goalProfessionSourceIds(goal: EcoPlan["content"]["goals"][number], content: EcoPlan["content"]) {
  const candidates = [goal.candidateId, ...(goal.objectives || []).map((objective) => objective.candidateId)]
    .map((candidateId) => content.candidates.find((candidate) => candidate.id === candidateId))
    .filter((candidate): candidate is EcoCandidate => Boolean(candidate));
  return uniqueText(candidates.flatMap((candidate) => candidate.evidenceContributionIds));
}
function profileFallbackEvidence(
  sourceIds: string[],
  content: EcoPlan["content"],
  field: "strengths" | "supportFocuses",
) {
  const sourcesById = new Map(content.sources.map((source) => [source.id, source]));
  return uniqueText((content.professionalProfileFallbacks || [])
    .filter((profile) => sourceIds.includes(profile.sourceId))
    .flatMap((profile) => profile[field].map((value) => {
      const source = sourcesById.get(profile.sourceId);
      return source ? `${ecologicalProfessionLabel(source.profession)}: ${value}` : value;
    })));
}
function goalEnvironmentIds(goal: EcoPlan["content"]["goals"][number], candidate: EcoCandidate, content: EcoPlan["content"]) {
  return ["special_ed_kindergarten", "rehabilitative_daycare"].includes(content.educationalSettingType || "")
    ? alignedEnvironmentIds(goal, candidate, content.environments)
    : goal.environmentIds || [];
}
function linkedOverarchingGoals(goal: EcoPlan["content"]["goals"][number], candidate: EcoCandidate, content: EcoPlan["content"]) {
  const explicit = (goal.overarchingGoalIds || [])
    .map((id) => content.overarchingGoals?.find((item) => item.id === id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .map((item) => item.label);
  if (explicit.length) return uniqueText(explicit);
  const fallback = matchingApprovedOverarchingGoal(candidate.domainLabel, content.overarchingGoals);
  return fallback ? [fallback.label] : [];
}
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

  const tableGames = content.environments.find((environment) => environment.id === "table_games")
    || content.environments.find((environment) => environment.label.trim() === "משחקי שולחן");
  const workshopArt = content.environments.find((environment) => environment.id === "workshop_art")
    || content.environments.find((environment) => environment.label.trim() === "סדנה ויצירה");
  if (!tableGames || !workshopArt || !content.goals.some((goal) =>
    (goal.environmentIds?.includes(tableGames.id) && goal.environmentIds.includes(workshopArt.id))
      || isCraftOrTabletopGoal(content.candidates.find((candidate) => candidate.id === goal.candidateId)))) {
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
  const content = {
    ...plan.content,
    goals: applySharedEcologicalGoalRules(
      plan.content.goals,
      plan.content.candidates,
      plan.content.overarchingGoals,
      plan.content.environments,
      plan.content.educationalSettingType,
    ),
  };
  const context = content.context as EcoContext;
  const displayedContext = adaptEcologicalTextTree(context, content.child.age, content.educationalSettingType);
  const demoMetadata = content as unknown as { demoLabel?: unknown; fictionalDemo?: unknown };
  const demoLabel = typeof demoMetadata.demoLabel === "string" && demoMetadata.demoLabel.trim()
    ? demoMetadata.demoLabel.trim()
    : demoMetadata.fictionalDemo === true ? "כל השמות והפרטים במסמך בדיוניים" : "";
  const homeRecommendations = uniqueText((content.professionalProfileFallbacks || [])
    .flatMap((profile) => profile.homeRecommendations.map((recommendation) =>
      `${ecologicalProfessionLabel(profile.profession)}: ${recommendation}`)));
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
    const linkedGoals = linkedOverarchingGoals(goal, candidate, content)
      .map((label) => adaptEcologicalTextForAge(label, content.child.age, content.educationalSettingType));
    const objectives = (shownGoal.objectives || []).map((objective) => {
      const sourceItem = content.candidates.find((entry) => entry.id === objective.candidateId);
      if (!sourceItem) throw new Error("Saved objective contains an unresolved source identifier");
      return { objective, candidate: adaptEcologicalCandidateForAge(sourceItem, content.child.age, content.educationalSettingType) };
    });
    const environmentLabels = content.environments
      .filter((environment) => goalEnvironmentIds(goal, sourceCandidate, content).includes(environment.id))
      .map((environment) => adaptEcologicalTextForAge(environment.label, content.child.age, content.educationalSettingType));
    const strategiesByProfession = new Map<string, ProfessionActions>();
    for (const item of [candidate, ...objectives.map((entry) => entry.candidate)]) {
      addProfessionalAction(strategiesByProfession, item);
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
    const professionalStrategies = formatProfessionalActions(strategiesByProfession).join("\n");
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
  const seenAgreedGoalRows = new Set<string>();
  const agreedGoalRows = plan.status === "final" ? content.goals.flatMap((goal, index) => {
    const candidate = content.candidates.find((item) => item.id === goal.candidateId);
    if (!candidate) return [];
    const displayedGoal = displayedGoals[index];
    const environmentIds = goalEnvironmentIds(goal, candidate, content);
    const environmentGroup = ecologicalEnvironmentGroups(content)
      .find((group) => group.ids.some((id) => environmentIds.includes(id)));
    const environment = environmentGroup?.label
      || content.environments
        .filter((item) => environmentIds.includes(item.id))
        .map((item) => item.label)
        .join(" · ");
    const objectiveIndicators = (displayedGoal.objectives || []).flatMap((objective) => {
      const value = shown(objective.evaluation);
      return value ? [adaptEcologicalTextForAge(value, content.child.age, content.educationalSettingType)] : [];
    });
    const row = [
      [
        adaptEcologicalTextForAge(candidate.domainLabel, content.child.age, content.educationalSettingType),
        ecologicalProfessionLabel(candidate.profession),
      ].filter(Boolean).join(" · "),
      adaptEcologicalTextForAge(candidate.goal, content.child.age, content.educationalSettingType),
      adaptEcologicalTextForAge(environment, content.child.age, content.educationalSettingType),
      adaptEcologicalTextForAge(
        shown(displayedGoal.evaluation) || [...new Set(objectiveIndicators)].join(" · "),
        content.child.age,
        content.educationalSettingType,
      ),
    ];
    const key = row.map((value) => value.toLocaleLowerCase("he-IL").replace(/\s+/g, " ").trim()).join("|");
    if (seenAgreedGoalRows.has(key)) return [];
    seenAgreedGoalRows.add(key);
    return [row];
  }) : [];
  const kindergartenGoalSections: Array<Paragraph | Table> = [];
  const sequentialGoalNumbers = new Map<number, number>();
  const environmentGroupedSetting = ["special_ed_kindergarten", "rehabilitative_daycare"]
    .includes(content.educationalSettingType || "");
  if (environmentGroupedSetting) {
    const renderedGoalIndexes = new Set<number>();
    for (const group of ecologicalEnvironmentGroups(content)) {
      const environmentGoals = content.goals
        .map((goal, index) => ({ goal, index }))
        .filter(({ goal, index }) => {
          if (renderedGoalIndexes.has(index)) return false;
          const candidate = content.candidates.find((item) => item.id === goal.candidateId);
          return Boolean(candidate && goalEnvironmentIds(goal, candidate, content)
            .some((id) => group.ids.includes(id)));
        });
      if (!environmentGoals.length) continue;
      environmentGoals.forEach(({ index }) => {
        renderedGoalIndexes.add(index);
        if (!sequentialGoalNumbers.has(index)) sequentialGoalNumbers.set(index, sequentialGoalNumbers.size + 1);
      });

      const observations = group.environments.flatMap((environment) => observationsForEnvironment(content, environment));
      const summarizeEvidence = (label: string) => observations.flatMap(({ professionLabel, values }) =>
        values.filter((item) => item.label === label)
          .map((item) => `${professionLabel}: ${adaptEcologicalTextForAge(item.value, content.child.age, content.educationalSettingType)}`))
        .filter((item, index, all) => all.indexOf(item) === index);
      const strengths = summarizeEvidence("חוזקות וגורמים שתומכים בהשתתפות");
      const focusAreas = summarizeEvidence("מצבים שמקשים על ההשתתפות");
      const linkedSourceIds = uniqueText(environmentGoals.flatMap(({ goal }) => goalProfessionSourceIds(goal, content)));
      const finalStrengths = strengths.length ? strengths : profileFallbackEvidence(linkedSourceIds, content, "strengths");
      const finalFocusAreas = focusAreas.length ? focusAreas : profileFallbackEvidence(linkedSourceIds, content, "supportFocuses");

      kindergartenGoalSections.push(
        sectionTitle(adaptEcologicalTextForAge(group.label, content.child.age, content.educationalSettingType)),
        ...(finalStrengths.length || finalFocusAreas.length
          ? [grid(["רכיב בסביבה", "מידע מתועד"], [
              ...(finalStrengths.length ? [["חוזקות ומשאבים תומכים", finalStrengths.join("\n")]] : []),
              ...(finalFocusAreas.length ? [["מוקדי תמיכה", finalFocusAreas.join("\n")]] : []),
            ], [2900, 7100])]
          : []),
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
        const linkedGoals = linkedOverarchingGoals(goal, candidate, content)
          .map((label) => adaptEcologicalTextForAge(label, content.child.age, content.educationalSettingType));
        const assignedEnvironmentLabels = ecologicalEnvironmentGroups(content)
          .filter((environmentGroup) => goalEnvironmentIds(goal, candidate, content)
            .some((id) => environmentGroup.ids.includes(id)))
          .map((environmentGroup) => adaptEcologicalTextForAge(environmentGroup.label, content.child.age, content.educationalSettingType));
        const actions = [candidate, ...objectives.map((item) => item.candidate)]
          .filter((item, itemIndex, all) => all.findIndex((other) => other.id === item.id) === itemIndex);
        const actionsByProfession = new Map<string, ProfessionActions>();
        for (const action of actions) {
          addProfessionalAction(actionsByProfession, action);
        }
        const objectivesText = objectives.map(({ objective, candidate: objectiveCandidate }, objectiveIndex) =>
          `יעד ${objectiveIndex + 1}: ${objectiveCandidate.goal}\nמדד הצלחה: ${objective.evaluation || "לא הוגדר"} · לוח זמנים: ${objective.timeline || `שנת לימודים ${plan.school_year}`}`,
        ).join("\n\n") || "לא נוספו יעדים לטווח קצר.";
        const indicators = shown(shownGoal.evaluation)
          ? repeatedGoalMeasures.has(index) ? "נדרש מדד ייחודי על בסיס תיעוד המטרה" : shown(shownGoal.evaluation)
          : "לא הוגדר מדד הצלחה כולל";
        const professionalContributions = formatProfessionalActions(actionsByProfession).join("\n") || "לא נבחרו דרכי פעולה ממקורות מקצועיים.";
        const supports = earlyChildhoodSupportLabels(shownGoal.earlyChildhoodSupportIds, content.child.age, content.educationalSettingType);
        kindergartenGoalSections.push(
          sectionTitle(`מטרה ${sequentialGoalNumbers.get(index) ?? index + 1} — ${candidate.domainLabel}${assignedEnvironmentLabels.length > 1 ? ` · סביבות: ${assignedEnvironmentLabels.join(" · ")}` : ""}`),
          p(candidate.goal, { bold: true, color: COLORS.ink }),
          grid(["רכיב", "תוכן"], [
            ["מטרת־על מקושרת", linkedGoals.join("\n") || "לא נמצאה מטרת־על מאושרת מתאימה."],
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
    p(`תקופה: ${localizedPeriod(plan.period)} · ${plan.status === "final" ? "אושרה" : "טרם אושרה"}`, { align: AlignmentType.CENTER }),
    sectionTitle("ריכוז המטרות המוסכמות לתוכנית"),
    grid(
      ["תחום / מקצוע", "המטרה המוסכמת", "סביבת יישום", "מדד הצלחה"],
      agreedGoalRows.length
        ? agreedGoalRows
        : [["—", "עדיין לא נשמרו מטרות מאושרות לתוכנית.", "—", "—"]],
      [2400, 3000, 2200, 2400],
    ),
    sectionTitle("פרטי הילד/ה"),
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
      ["המלצות והפניות לגורמים בקהילה", shown(displayedContext.communityReferrals)],
      ["פערים או עמדות שונות לבירור", shown(displayedContext.disagreements)],
    ].map(([label, value]) => [label, value || "לא תועד"]), [3400, 7600]),
    sectionTitle("הערכה וסיכום"),
    grid(["סעיף הערכה", "תוכן"], plan.period === "beginning"
      ? [
          ["תיאור התפקוד ביחס למטרות", ""],
          ["המלצות להמשך השנה", ""],
        ]
      : [
          ["תיאור התפקוד ביחס למטרות", shown(displayedContext.formativeEvaluation)],
          ["המלצות להמשך השנה", shown(displayedContext.continuationRecommendations)],
        ], [3400, 7600]),
    ...(homeRecommendations.length
      ? [
          sectionTitle("המלצות להורים/בית"),
          ...homeRecommendations.map((recommendation) =>
            p(adaptEcologicalTextForAge(recommendation, content.child.age, content.educationalSettingType), { after: 140 }),
          ),
        ]
      : []),
    sectionTitle("חתימות"),
    p(demoLabel
      ? "מסמך נתוני בדיקה: אין בו חתימות או אישור קליני."
      : "החתימות מיועדות למילוי ידני ואינן נוצרות אוטומטית."),
    grid(["תפקיד", "שם", "חתימה", "תאריך"], [
      ...uniqueText(content.sources.map((source) => `${source.profession}\u0000${source.author_id}`)).map((key) => {
        const [professionKey, authorId] = key.split("\u0000");
        const source = content.sources.find((item) => item.profession === professionKey && item.author_id === authorId)!;
        return demoLabel
          ? [ecologicalProfessionLabel(source.profession), "", "לא נחתם — נתוני בדיקה", dateLabel(plan.created_at)]
          : [ecologicalProfessionLabel(source.profession), source.author_name, "", ""];
      }),
      ...(demoLabel ? [
        ["גננת / מנהלת", "תפקיד בדיקה", "לא נחתם — נתוני בדיקה", dateLabel(plan.created_at)],
        ["הורה / אפוטרופוס", "לא נוצר שם אישי", "לא נחתם — נתוני בדיקה", dateLabel(plan.created_at)],
        ["הורה / אפוטרופוס נוסף", "לא נוצר שם אישי", "לא נחתם — נתוני בדיקה", dateLabel(plan.created_at)],
      ] : [
        ...(content.sources.some((source) => source.profession === "kindergarten_teacher")
          ? [] : [["גננת / מנהלת", "", "", ""]]),
        ["הורה / אפוטרופוס", "", "", ""],
        ["הורה / אפוטרופוס נוסף", "", "", ""],
      ]),
    ], [2500, 2700, 3300, 2500]),
    p(`התוכנית ${plan.status === "final" ? "אושרה" : "טרם אושרה"}. המידע מוצג לפי התיעוד שנמסר. אין במסמך חתימה דיגיטלית.`, { color: COLORS.muted }),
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
