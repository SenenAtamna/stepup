import {
  formatWorkedGoalIds,
  formatGoalProgressLines,
  type GoalProgressUpdate,
} from "@/lib/goal-progress";
import { SESSION_CHART_METRICS } from "@/lib/session-loop";

export type QuickSessionMood = "great" | "ok" | "struggled";

export interface QuickSessionInsert {
  id: string;
  child_id: string;
  date: string;
  observations: string;
}

const moodMetrics: Record<
  QuickSessionMood,
  { cooperation: string; progress: string }
> = {
  great: { cooperation: "מצוין", progress: "משמעותית" },
  ok: { cooperation: "טוב", progress: "מתונה" },
  struggled: { cooperation: "חלקי", progress: "מינימלית" },
};

export function buildQuickSessionObservations(
  notes: string,
  mood: QuickSessionMood,
  goalUpdates: GoalProgressUpdate[],
): string {
  const values = moodMetrics[mood];
  const metricLines = SESSION_CHART_METRICS.flatMap((metric) => {
    const value = values[metric.id as keyof typeof values];
    return value ? [`**${metric.label}:** ${value}`] : [];
  });
  const goalLines = formatGoalProgressLines(goalUpdates)
    .split("\n")
    .filter((line) => line && !line.startsWith("**מטרות שנעבדו:**"));

  return [
    notes.trim(),
    ...metricLines,
    formatWorkedGoalIds(goalUpdates.map((update) => update.goalId)),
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
