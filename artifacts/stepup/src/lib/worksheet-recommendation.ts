import {
  getWorksheetDifficultyForAge,
  getWorksheetGoalTemplateIds,
  getWorksheetInterestFallbackTemplateId,
  getWorksheetProfessionModule,
  type WorksheetDifficulty,
} from "@workspace/stepup-catalog/worksheet-professions";
import type { WorksheetGoalSkill } from "@workspace/stepup-catalog/worksheet-goal-compatibility";
import type { Child, Session } from "@/lib/models";
import { parseWorkedGoalIds } from "@/lib/goal-progress";
import {
  VISUAL_WORKSHEET_TEMPLATES,
  type VisualWorksheetTemplate,
  type WorksheetInterestId,
} from "@/lib/visual-worksheets";

export interface WorksheetRecommendation {
  templateId: string;
  difficulty: WorksheetDifficulty;
  interestId?: WorksheetInterestId;
}

function worksheetChildAge(child: Child): number | null {
  if (typeof child.age === "number" && Number.isFinite(child.age) && child.age >= 0 && child.age <= 120) {
    return child.age;
  }
  const birthDateValue = child.birthDate;
  const match = typeof birthDateValue === "string"
    ? birthDateValue.match(/^(\d{4})-(\d{2})-(\d{2})$/)
    : null;
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const birthDate = new Date(Date.UTC(year, month - 1, day));
  if (
    birthDate.getUTCFullYear() !== year ||
    birthDate.getUTCMonth() !== month - 1 ||
    birthDate.getUTCDate() !== day
  ) {
    return null;
  }
  const today = new Date();
  let age = today.getUTCFullYear() - year;
  if (
    today.getUTCMonth() < month - 1 ||
    (today.getUTCMonth() === month - 1 && today.getUTCDate() < day)
  ) {
    age -= 1;
  }
  return age >= 0 && age <= 120 ? age : null;
}

export function isWorksheetProfileComplete(child: Child): boolean {
  const hasAge = worksheetChildAge(child) !== null;
  const statusFields = [
    child.sensoryStatus,
    child.motorGrossStatus,
    child.motorFineStatus,
    child.socialStatus,
    child.cognitiveStatus,
    child.adlStatus,
  ];
  return (
    hasAge &&
    statusFields.filter((value) => typeof value === "string" && value.trim().length > 0).length >= 3
  );
}

const PROFILE_SKILL_SIGNALS: Array<{
  skills: WorksheetGoalSkill[];
  pattern: RegExp;
}> = [
  {
    skills: ["fine_motor", "visual_motor", "graphomotor"],
    pattern: /מוטוריקה עדינה|גזיר|אחיזת|עיפרון|כתיב|צביע|תיאום עין.?יד/,
  },
  {
    skills: ["visual_matching", "visual_categorization", "visual_discrimination"],
    pattern: /התאמ|מיון|קטגור|הבחנ|צור|זיהוי/,
  },
  {
    skills: ["visual_sequencing", "visual_planning"],
    pattern: /רצף|שלב|תכנון|ארגון|שגרה|מעבר|קודם|אחר כך|בסוף/,
  },
  {
    skills: ["visual_tracking", "visual_planning", "problem_solving"],
    pattern: /מסלול|מעקב|לעקוב|פתרון בעיות|דרך/,
  },
  {
    skills: ["visual_attention", "visual_discrimination"],
    pattern: /קשב|ריכוז|סריקה חזותית|הבחנה חזותית/,
  },
];

const INTEREST_SIGNALS: Array<{ id: WorksheetInterestId; pattern: RegExp }> = [
  { id: "vehicles", pattern: /כלי רכב|מכונ|משאית|אוטובוס|רכבת|מכונית/ },
  { id: "dinosaurs", pattern: /דינוזאור/ },
  { id: "animals", pattern: /בעלי חיים|חיות|כלב|חתול|סוס|ציפור/ },
  { id: "nature", pattern: /טבע|פרחים|גינה|צמחים|ים|יער/ },
  { id: "music", pattern: /מוזיק|שיר|כלי נגינה|קצב/ },
  { id: "building", pattern: /בנייה|לבנים|קוביות|מבנים|בונה/ },
];

function textOf(...values: unknown[]): string {
  return values
    .filter((value): value is string => typeof value === "string")
    .join(" ")
    .normalize("NFC")
    .toLocaleLowerCase("he");
}

function profileText(child: Child): string {
  return textOf(
    child.background,
    child.sensoryStatus,
    child.sensoryNotes,
    child.motorGrossStatus,
    child.motorGrossNotes,
    child.motorFineStatus,
    child.motorFineNotes,
    child.socialStatus,
    child.socialNotes,
    child.cognitiveStatus,
    child.cognitiveNotes,
    child.adlStatus,
    child.adlNotes,
    child.strengths,
    child.adaptations,
  );
}

function inferInterestId(text: string): WorksheetInterestId | undefined {
  return INTEREST_SIGNALS.find(({ pattern }) => pattern.test(text))?.id;
}

function practicedGoalDates(sessions: readonly Session[]): Map<string, number> {
  const dates = new Map<string, number>();
  for (const session of sessions.slice(0, 12)) {
    const timestamp = Date.parse(session.date);
    if (!Number.isFinite(timestamp)) continue;
    for (const goalId of parseWorkedGoalIds(session.observations)) {
      const previous = dates.get(goalId) ?? 0;
      if (timestamp > previous) dates.set(goalId, timestamp);
    }
  }
  return dates;
}

export function recommendWorksheetFromProfile(input: {
  child: Child;
  profession?: string;
  sessions?: readonly Session[];
  explicitGoalId?: string;
  explicitInterestId?: WorksheetInterestId;
  templates?: readonly VisualWorksheetTemplate[];
  now?: Date;
}): WorksheetRecommendation | null {
  const { child, profession } = input;
  const module = getWorksheetProfessionModule(profession);
  if (!module || module.implementation !== "implemented") return null;
  const age = worksheetChildAge(child);
  if (age === null) return null;

  const allTemplates = input.templates ?? VISUAL_WORKSHEET_TEMPLATES;
  const candidates = allTemplates.filter((template) =>
    module.templateIds.includes(template.templateId) &&
    template.ageRange.match(/^(\d+(?:\.\d+)?)[–-](\d+(?:\.\d+)?)$/) &&
    age >= Number(template.ageRange.split(/[–-]/)[0]) &&
    age <= Number(template.ageRange.split(/[–-]/)[1]),
  );
  if (!candidates.length) return null;
  const yearlyGoals = Array.isArray(child.yearlyGoals) ? child.yearlyGoals : [];
  const explicitGoal = yearlyGoals.find(
    (goal) => goal.id === input.explicitGoalId && goal.status !== "achieved",
  );

  const text = profileText(child);
  const sessionText = textOf(...(input.sessions ?? []).slice(0, 3).map((session) => session.observations));
  const inferredInterest = input.explicitInterestId || inferInterestId(text);
  const interestTemplate = inferredInterest
    ? getWorksheetInterestFallbackTemplateId(profession, inferredInterest)
    : null;
  const goalDates = practicedGoalDates(input.sessions ?? []);
  const now = (input.now ?? new Date()).getTime();
  const scores = new Map(candidates.map((template, index) => [
    template.templateId,
    !explicitGoal && template.templateId === module.defaultFallbackTemplateId ? 1 : 0,
  ]));

  if (!explicitGoal && interestTemplate && scores.has(interestTemplate)) {
    scores.set(interestTemplate, (scores.get(interestTemplate) ?? 0) + 8);
  }

  for (const signal of PROFILE_SKILL_SIGNALS) {
    const profileMatch = signal.pattern.test(text);
    const sessionMatch = signal.pattern.test(sessionText);
    if (!profileMatch && !sessionMatch) continue;
    for (const template of candidates) {
      const matchingSkills = template.goalSkills.filter((skill) => signal.skills.includes(skill));
      if (matchingSkills.length) {
        scores.set(
          template.templateId,
          (scores.get(template.templateId) ?? 0) +
            matchingSkills.length * (profileMatch ? 4 : 2),
        );
      }
    }
  }

  const goalsToConsider = explicitGoal
    ? [explicitGoal]
    : yearlyGoals.filter((goal) => goal.status !== "achieved");
  for (const goal of goalsToConsider) {
    const mappedTemplateIds = getWorksheetGoalTemplateIds(profession, goal);
    const practicedAt = goalDates.get(goal.id);
    const daysSincePractice = practicedAt === undefined
      ? Number.POSITIVE_INFINITY
      : Math.max(0, (now - practicedAt) / 86_400_000);
    const progressBonus = goal.status === "in_progress" ? 3 : 1;
    const spacingBonus = daysSincePractice >= 14 ? 3 : daysSincePractice >= 7 ? 1 : 0;
    const explicitBonus = goal.id === input.explicitGoalId ? 20 : 0;
    for (const [templateIndex, templateId] of mappedTemplateIds.entries()) {
      if (!scores.has(templateId)) continue;
      scores.set(
        templateId,
        (scores.get(templateId) ?? 0) +
          progressBonus +
          spacingBonus +
          explicitBonus +
          (mappedTemplateIds.length - templateIndex) / 100,
      );
    }
  }

  const explicitGoalTemplates = explicitGoal
    ? getWorksheetGoalTemplateIds(profession, explicitGoal)
        .filter((templateId) => candidates.some((candidate) => candidate.templateId === templateId))
    : [];
  const selectionCandidates = explicitGoalTemplates.length > 0
    ? candidates.filter((candidate) => explicitGoalTemplates.includes(candidate.templateId))
    : candidates;
  const selected = selectionCandidates.reduce((best, candidate) =>
    (scores.get(candidate.templateId) ?? 0) > (scores.get(best.templateId) ?? 0)
      ? candidate
      : best,
  );
  const difficulty = /תיווך מלא|זקוק לעזרה רבה|סיוע משמעותי|קושי ניכר/.test(text)
    ? "easy"
    : getWorksheetDifficultyForAge(age);
  return {
    templateId: selected.templateId,
    difficulty,
    ...(inferredInterest ? { interestId: inferredInterest } : {}),
  };
}
