import {
  formatNotAssessedGoalIds,
  formatWorkedGoalIds,
  formatGoalProgressLines,
  type GoalProgressUpdate,
} from "@/lib/goal-progress";

export type QuickSessionMood = "great" | "ok" | "struggled" | "not_assessed";

export interface QuickSessionInsert {
  id: string;
  child_id: string;
  date: string;
  observations: string;
}

const moodLabels: Partial<Record<QuickSessionMood, string>> = {
  great: "התרשמות כללית חיובית",
  ok: "התרשמות כללית רגילה",
  struggled: "נדרשה תמיכה במהלך המפגש",
};

export function buildQuickSessionObservations(
  notes: string,
  mood: QuickSessionMood,
  goalUpdates: GoalProgressUpdate[],
  selectedGoalIds: string[] = goalUpdates.map((update) => update.goalId),
  notAssessedGoalIds: string[] = [],
): string {
  const goalLines = formatGoalProgressLines(goalUpdates)
    .split("\n")
    .filter((line) => line && !line.startsWith("**מטרות שנעבדו:**"));

  return [
    notes.trim(),
    moodLabels[mood] ? `**${moodLabels[mood]}**` : "",
    formatWorkedGoalIds(selectedGoalIds),
    formatNotAssessedGoalIds(notAssessedGoalIds),
    ...goalLines,
  ].filter(Boolean).join("\n");
}

export function buildQuickSessionInsert(input: {
  id: string;
  childId: string;
  date: string;
  observations: string;
}): QuickSessionInsert {
  return {
    id: input.id,
    child_id: input.childId,
    date: input.date,
    observations: input.observations,
  };
}
