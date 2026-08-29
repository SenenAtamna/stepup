export const GOAL_STATUSES = ["not_started", "in_progress", "achieved"] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

export interface ApprovedGoal {
  id: string;
  description: string;
  status: GoalStatus;
}

const LEGACY_GOAL_PREFIX = "legacy-goal-";

export function goalIdFor(goal: unknown, index: number): string {
  if (typeof goal === "object" && goal !== null) {
    const id = (goal as Record<string, unknown>).id;
    if (typeof id === "string" && id.trim()) return id.trim();
  }
  return `${LEGACY_GOAL_PREFIX}${index}`;
}

export function isGoalStatus(value: unknown): value is GoalStatus {
  return typeof value === "string" && GOAL_STATUSES.includes(value as GoalStatus);
}

export function normalizeApprovedGoals(value: unknown): ApprovedGoal[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((goal, index) => ({
      id: goalIdFor(goal, index),
      description:
        typeof goal === "string"
          ? goal.trim()
          : typeof goal === "object" && goal !== null
            ? String((goal as Record<string, unknown>).description ?? "").trim()
            : "",
      status:
        typeof goal === "object" &&
        goal !== null &&
        isGoalStatus((goal as Record<string, unknown>).status)
          ? ((goal as Record<string, unknown>).status as GoalStatus)
          : "not_started",
    }))
    .filter((goal) => goal.description);
}

export function parseWorkedGoalIds(observations: unknown): string[] {
  const text = typeof observations === "string" ? observations : "";
  const match = text.match(/\*\*מטרות שנעבדו:\*\*\s*([^\n]+)/);
  return match
    ? [...new Set(match[1].split(";").map((id) => id.trim()).filter(Boolean))]
    : [];
}

export function parseGoalProgress(observations: unknown): Record<string, GoalStatus> {
  const text = typeof observations === "string" ? observations : "";
  const match = text.match(/\*\*התקדמות מטרות:\*\*\s*([^\n]+)/);
  if (!match) return {};
  return Object.fromEntries(
    match[1]
      .split(";")
      .map((entry) => entry.trim().split("="))
      .filter(([id, status]) => Boolean(id) && isGoalStatus(status))
      .map(([id, status]) => [id.trim(), status as GoalStatus]),
  );
}

export function formatGoalProgressLines(
  updates: Array<{ goalId: string; status: GoalStatus }>,
): string {
  if (updates.length === 0) return "";
  return [
    `**מטרות שנעבדו:** ${updates.map((update) => update.goalId).join("; ")}`,
    `**התקדמות מטרות:** ${updates.map((update) => `${update.goalId}=${update.status}`).join("; ")}`,
  ].join("\n");
}