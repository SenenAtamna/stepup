export const GOAL_STATUSES = ["not_started", "in_progress", "achieved"] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];
export type GoalSessionStatus = GoalStatus | "not_assessed";

export interface ApprovedGoal {
  id: string;
  description: string;
  status: GoalStatus;
  sourceIndex: number;
}

export interface GoalProgressUpdate {
  goalId: string;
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
    .map((goal, sourceIndex) => {
      const id = goalIdFor(goal, sourceIndex);
      const description =
        typeof goal === "string"
          ? goal.trim()
          : typeof goal === "object" && goal !== null
            ? String((goal as Record<string, unknown>).description ?? "").trim()
            : "";
      const rawStatus =
        typeof goal === "object" && goal !== null
          ? (goal as Record<string, unknown>).status
          : undefined;
      return {
        id,
        description,
        status: isGoalStatus(rawStatus) ? rawStatus : "not_started",
        sourceIndex,
      };
    })
    .filter((goal) => goal.description);
}

export function validateGoalProgressUpdates(
  approvedGoals: ApprovedGoal[],
  selectedGoalIds: string[],
  updates: Record<string, GoalSessionStatus>,
): { ok: true; updates: GoalProgressUpdate[] } | { ok: false; error: string } {
  const allowedIds = new Set(approvedGoals.map((goal) => goal.id));
  const selected = [...new Set(selectedGoalIds)];
  if (selected.some((id) => !allowedIds.has(id))) {
    return { ok: false, error: "מטרת טיפול לא שייכת למטופל הזה" };
  }

  const result: GoalProgressUpdate[] = [];
  for (const goalId of selected) {
    const status = updates[goalId] ?? "in_progress";
    if (status === "not_assessed") continue;
    if (!isGoalStatus(status)) {
      return { ok: false, error: "סטטוס מטרה אינו תקין" };
    }
    result.push({ goalId, status });
  }
  return { ok: true, updates: result };
}

export function applyGoalProgressUpdates(
  goals: unknown,
  updates: GoalProgressUpdate[],
): unknown[] {
  const original = Array.isArray(goals) ? goals : [];
  const updateById = new Map(updates.map((update) => [update.goalId, update.status]));
  return original.map((goal, index) => {
    const status = updateById.get(goalIdFor(goal, index));
    if (!status) return goal;
    if (typeof goal === "object" && goal !== null) {
      return { ...(goal as Record<string, unknown>), status };
    }
    return { id: goalIdFor(goal, index), description: String(goal), status };
  });
}

export function mergeGoalProgressIntoTrackingGoals(
  storedGoals: unknown,
  approvedGoals: readonly Pick<ApprovedGoal, "id" | "description">[],
  updates: readonly GoalProgressUpdate[],
): unknown[] {
  const merged = Array.isArray(storedGoals) ? [...storedGoals] : [];
  const approvedById = new Map(approvedGoals.map((goal) => [goal.id, goal]));
  const normalizedDescription = (value: unknown) =>
    typeof value === "string" ? value.trim().replace(/\s+/g, " ").toLocaleLowerCase("he-IL") : "";

  for (const update of updates) {
    const approved = approvedById.get(update.goalId);
    if (!approved) continue;
    let index = merged.findIndex((goal, goalIndex) => goalIdFor(goal, goalIndex) === update.goalId);
    if (index < 0) {
      index = merged.findIndex((goal) => {
        const description = typeof goal === "string"
          ? goal
          : goal && typeof goal === "object"
            ? (goal as Record<string, unknown>).description
            : "";
        return normalizedDescription(description) === normalizedDescription(approved.description);
      });
    }
    if (index >= 0) {
      const current = merged[index];
      merged[index] = current && typeof current === "object"
        ? { ...(current as Record<string, unknown>), id: update.goalId, status: update.status }
        : { id: update.goalId, description: approved.description, status: update.status };
    } else {
      merged.push({ id: update.goalId, description: approved.description, status: update.status });
    }
  }
  return merged;
}

export function parseWorkedGoalIds(observations: unknown): string[] {
  const text = typeof observations === "string" ? observations : "";
  const match = text.match(/\*\*מטרות שנעבדו:\*\*\s*([^\n]+)/);
  return match
    ? [...new Set(match[1].split(";").map((id) => id.trim()).filter(Boolean))]
    : [];
}

export function formatNotAssessedGoalIds(goalIds: readonly string[]): string {
  const ids = [...new Set(goalIds.map((id) => id.trim()).filter(Boolean))];
  return ids.length ? `**מטרות שלא הוערכו:** ${ids.join("; ")}` : "";
}

export function parseNotAssessedGoalIds(observations: unknown): string[] {
  const text = typeof observations === "string" ? observations : "";
  const match = text.match(/\*\*מטרות שלא הוערכו:\*\*\s*([^\n]+)/);
  return match
    ? [...new Set(match[1].split(";").map((id) => id.trim()).filter(Boolean))]
    : [];
}

export function stripWorkedGoalMarker(observations: string): string {
  return observations
    .split("\n")
    .filter((line) =>
      !line.startsWith("**מטרות שנעבדו:**")
      && !line.startsWith("**מטרות שלא הוערכו:**")
      && !line.startsWith("**מטרות מוסכמות:**")
      && !line.startsWith("**התקדמות מטרות:**")
      && !line.startsWith("**__STEPUP_PARENT_SUMMARY_V1__:**"),
    )
    .join("\n")
    .trim();
}

export function formatSessionSummaryForDisplay(observations: string): string {
  return stripWorkedGoalMarker(observations)
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/\*\*/g, "")
    .trim();
}

const STORED_PARENT_SUMMARY_MARKER = "**__STEPUP_PARENT_SUMMARY_V1__:**";

export function readStoredParentSummary(observations: unknown): string {
  if (typeof observations !== "string") return "";
  const line = observations.split("\n").find((item) => item.startsWith(STORED_PARENT_SUMMARY_MARKER));
  if (!line) return "";
  try {
    const value: unknown = JSON.parse(line.slice(STORED_PARENT_SUMMARY_MARKER.length).trim());
    return typeof value === "string" ? value : "";
  } catch {
    return "";
  }
}

export function withStoredParentSummary(observations: string, summary: string): string {
  const clinicalText = observations
    .split("\n")
    .filter((line) => !line.startsWith(STORED_PARENT_SUMMARY_MARKER))
    .join("\n")
    .trim();
  const cleanSummary = summary.trim();
  if (!cleanSummary) return clinicalText;
  return [
    clinicalText,
    `${STORED_PARENT_SUMMARY_MARKER} ${JSON.stringify(cleanSummary)}`,
  ].filter(Boolean).join("\n");
}

export function formatWorkedGoalIds(goalIds: readonly string[]): string {
  const ids = [...new Set(goalIds.map((id) => id.trim()).filter(Boolean))];
  return ids.length ? `**מטרות שנעבדו:** ${ids.join("; ")}` : "";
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

export function formatGoalProgressLines(updates: GoalProgressUpdate[]): string {
  if (updates.length === 0) return "";
  return [
    `**מטרות שנעבדו:** ${updates.map((update) => update.goalId).join("; ")}`,
    `**התקדמות מטרות:** ${updates.map((update) => `${update.goalId}=${update.status}`).join("; ")}`,
  ].join("\n");
}