import type { EcoCandidate, EcoEnvironment, EcoGoal } from "@workspace/stepup-catalog/ecological-types";

const OVERARCHING_GOAL_FALLBACKS: Readonly<Record<string, string>> = {
  "ויסות חושי ומוכנות לישיבה וללמידה": "ויסות והבעת צרכים במצבי שינוי ועומס",
  "ניידות, יציבות ומדרגות במרחב הגן": "עצמאות בשגרות יום־יום ובמעברים",
  "השתתפות במפגש ולמידה בקבוצה": "השתתפות במשחק, בקבוצה ובפעילויות הגן",
};

const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLocaleLowerCase("he-IL");

export function matchingApprovedOverarchingGoal(
  domainLabel: string,
  approvedGoals: Array<{ id: string; label: string; status: string }> = [],
) {
  const target = OVERARCHING_GOAL_FALLBACKS[normalize(domainLabel)];
  if (!target) return undefined;
  const matches = approvedGoals.filter((item) => {
    const status = normalize(item.status);
    const active = !["לא פעילה", "מבוטלת", "ארכיון", "inactive", "archived"].includes(status);
    return active && normalize(item.label).endsWith(normalize(target));
  });
  return matches.length === 1 ? matches[0] : undefined;
}

export function autoMapEcologicalGoalLinks<T extends EcoGoal>(
  goals: T[],
  candidates: EcoCandidate[],
  approvedGoals: Array<{ id: string; label: string; status: string }> = [],
): T[] {
  const candidateById = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  return goals.map((goal) => {
    if (goal.overarchingGoalIds?.length) return goal;
    const candidate = candidateById.get(goal.candidateId);
    const match = candidate && matchingApprovedOverarchingGoal(candidate.domainLabel, approvedGoals);
    return match ? { ...goal, overarchingGoalIds: [match.id] } : goal;
  });
}

export function applySharedEcologicalGoalRules<T extends EcoGoal>(
  goals: T[],
  candidates: EcoCandidate[],
  approvedGoals: Array<{ id: string; label: string; status: string }> = [],
  environments: EcoEnvironment[] = [],
  settingType?: string,
): T[] {
  const linked = autoMapEcologicalGoalLinks(goals, candidates, approvedGoals);
  if (!["special_ed_kindergarten", "rehabilitative_daycare"].includes(settingType || "")) return linked;
  const candidateById = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  return linked.map((goal) => {
    const candidate = candidateById.get(goal.candidateId);
    return candidate
      ? { ...goal, environmentIds: alignedEnvironmentIds(goal, candidate, environments) }
      : goal;
  });
}

export function alignedEnvironmentIds(
  goal: EcoGoal,
  candidate: EcoCandidate | undefined,
  environments: EcoEnvironment[],
): string[] {
  if (!candidate) return goal.environmentIds || [];
  const find = (id: string, label: string) => environments.find((environment) => environment.id === id)
    || environments.find((environment) => normalize(environment.label) === normalize(label));
  if (normalize(candidate.domainLabel) === normalize("השתתפות במפגש ולמידה בקבוצה")) {
    const meeting = find("group_meeting", "מפגש קבוצתי");
    if (meeting) return [meeting.id];
  }
  const craftOrTabletop = /משחקי שולחן|פעילות שולחן|סדנה|שולחן.{0,20}יצירה|יצירה.{0,20}שולחן/i.test(
    `${candidate.domainLabel} ${candidate.goal} ${candidate.activity}`,
  );
  if (craftOrTabletop) {
    const workshop = find("workshop_art", "סדנה ויצירה");
    const tabletop = find("table_games", "משחקי שולחן");
    if (workshop && tabletop) return [workshop.id, tabletop.id];
    if (workshop || tabletop) return [(workshop || tabletop)!.id];
  }
  return goal.environmentIds || [];
}

export function isCraftOrTabletopGoal(candidate: EcoCandidate | undefined) {
  return Boolean(candidate && /משחקי שולחן|פעילות שולחן|סדנה|שולחן.{0,20}יצירה|יצירה.{0,20}שולחן/i.test(
    `${candidate.domainLabel} ${candidate.goal} ${candidate.activity}`,
  ));
}
