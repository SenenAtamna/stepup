const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};

const textValue = (value: unknown, maxLength: number): string =>
  typeof value === "string" ? value.trim().slice(0, maxLength) : "";

export function safeOrganizationSessionFormData(value: unknown) {
  const data = asRecord(value);
  const answers = asRecord(data.answers);
  const labels = asRecord(data.fieldLabels);
  const safeAnswers = Object.fromEntries(Object.entries(answers).slice(0, 25).map(([key, answer]) => {
    const safeAnswer = Array.isArray(answer)
      ? answer.filter((item) => typeof item === "string" || typeof item === "number" || typeof item === "boolean")
          .slice(0, 10).map((item) => typeof item === "string" ? item.slice(0, 500) : item)
      : typeof answer === "string" ? answer.slice(0, 1000)
        : typeof answer === "number" || typeof answer === "boolean" ? answer
          : undefined;
    return [key.slice(0, 100), safeAnswer];
  }).filter(([, answer]) => answer !== undefined));

  return {
    profession: textValue(data.profession, 100),
    formTitle: textValue(data.formTitle, 200),
    fieldLabels: Object.fromEntries(Object.keys(safeAnswers).map((key) => [
      key,
      textValue(labels[key], 120),
    ])),
    answers: safeAnswers,
    worked_goals: Array.isArray(data.worked_goals)
      ? data.worked_goals.slice(0, 15).map((value) => {
          const goal = asRecord(value);
          const rawStatus = goal.status;
          const status: "not_started" | "in_progress" | "achieved" =
            rawStatus === "not_started" || rawStatus === "in_progress" || rawStatus === "achieved"
            ? rawStatus
            : "in_progress";
          return {
            id: textValue(goal.id, 200),
            description: textValue(typeof value === "string" ? value : goal.description, 500),
            ...(textValue(goal.parent_goal ?? goal.parentGoal, 1000)
              ? { parent_goal: textValue(goal.parent_goal ?? goal.parentGoal, 1000) }
              : {}),
            ...(textValue(goal.source_track, 40)
              ? { source_track: textValue(goal.source_track, 40) }
              : {}),
            ...(textValue(goal.source_label, 100)
              ? { source_label: textValue(goal.source_label, 100) }
              : {}),
            ...(textValue(goal.source_key, 500)
              ? { source_key: textValue(goal.source_key, 500) }
              : {}),
            ...(textValue(goal.source_plan_id, 100)
              ? { source_plan_id: textValue(goal.source_plan_id, 100) }
              : {}),
            ...(textValue(goal.source_goal_id, 200)
              ? { source_goal_id: textValue(goal.source_goal_id, 200) }
              : {}),
            ...(textValue(goal.source_objective_id, 200)
              ? { source_objective_id: textValue(goal.source_objective_id, 200) }
              : {}),
            ...(textValue(goal.profession, 200)
              ? { profession: textValue(goal.profession, 200) }
              : {}),
            ...(textValue(goal.environment, 500)
              ? { environment: textValue(goal.environment, 500) }
              : {}),
            ...(textValue(goal.success_indicator, 500)
              ? { success_indicator: textValue(goal.success_indicator, 500) }
              : {}),
            ...(textValue(goal.timeframe, 300)
              ? { timeframe: textValue(goal.timeframe, 300) }
              : {}),
            ...(textValue(goal.responsible_role, 200)
              ? { responsible_role: textValue(goal.responsible_role, 200) }
              : {}),
            ...(textValue(goal.responsible_person_id, 100)
              ? { responsible_person_id: textValue(goal.responsible_person_id, 100) }
              : {}),
            status,
          };
        }).filter((goal) => goal.description)
      : [],
  };
}
