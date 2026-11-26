export type AgreedGoal = {
  id: string;
  description: string;
  profession?: string;
  category?: string;
  status?: "not_started" | "in_progress" | "achieved";
  environment?: string;
  successIndicator?: string;
  sourceLabel?: string;
  parentGoal?: string;
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};

const textValue = (value: unknown): string => {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) return value.map(textValue).filter(Boolean).join(" · ");
  return "";
};

function goalIndicator(goal: Record<string, unknown>): string {
  const direct = textValue(
    goal.successIndicator
      ?? goal.success_indicator
      ?? goal.indicator
      ?? goal.evaluation
      ?? goal.measurable_objectives
      ?? goal.measurableObjectives,
  );
  if (direct) return direct;

  const indicators = textValue(goal.indicators);
  if (indicators) return indicators;

  const objectives = Array.isArray(goal.objectives) ? goal.objectives : [];
  return objectives
    .map((objective) => {
      const row = asRecord(objective);
      return [textValue(row.description ?? row.goal), textValue(row.evaluation ?? row.successIndicator)]
        .filter(Boolean)
        .join(" — ");
    })
    .filter(Boolean)
    .join(" · ");
}

export function normalizeAgreedGoals(
  value: unknown,
  options: {
    idPrefix?: string;
    defaultProfession?: string;
    sourceLabel?: string;
  } = {},
): AgreedGoal[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item, index) => {
    const goal = asRecord(item);
    const description = typeof item === "string"
      ? item.trim()
      : textValue(
          goal.description
            ?? goal.goal
            ?? goal.long_term_goal
            ?? goal.shared_participation_goal,
        );
    if (!description) return [];
    const id = textValue(goal.id) || `${options.idPrefix || "approved-goal"}-${index}`;
    const category = textValue(
      goal.category
        ?? goal.domain
        ?? goal.area
        ?? goal.categoryLabel
        ?? goal.domainLabel,
    );
    const status = goal.status === "not_started" ||
      goal.status === "in_progress" ||
      goal.status === "achieved"
      ? goal.status
      : undefined;
    return [{
      id,
      description,
      profession: textValue(goal.profession ?? goal.discipline ?? goal.professionLabel)
        || options.defaultProfession,
      ...(category ? { category } : {}),
      ...(status ? { status } : {}),
      environment: textValue(
        goal.environment
          ?? goal.environmentLabel
          ?? goal.primaryEnvironment
          ?? goal.primary_environment
          ?? goal.target_environments,
      ),
      successIndicator: goalIndicator(goal),
      sourceLabel: textValue(goal.sourceLabel ?? goal.source_label) || options.sourceLabel,
      parentGoal: textValue(goal.parentGoal ?? goal.parent_goal) || undefined,
    }];
  });
}

export function shortenSuccessIndicator(value: string | undefined, maxLength = 140): string {
  const normalized = (value || "").replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}
