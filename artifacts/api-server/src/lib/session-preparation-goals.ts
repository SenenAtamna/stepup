import { resolveWorksheetProfession } from "@workspace/stepup-catalog/worksheet-professions";

export type SessionPreparationGoal = {
  id: string;
  description: string;
  category?: string;
  profession?: string;
  status?: string;
  suggestedObjectives?: string[];
};

export function chooseSessionPreparationGoal(
  goals: readonly SessionPreparationGoal[],
  recentSessions: readonly { observations?: unknown }[],
): SessionPreparationGoal | null {
  if (!goals.length) return null;
  const workedAt = new Map<string, number>();
  for (const [sessionIndex, session] of recentSessions.slice(0, 8).entries()) {
    const observations =
      typeof session.observations === "string" ? session.observations : "";
    const match = observations.match(/\*\*מטרות שנעבדו:\*\*\s*([^\n]+)/);
    if (!match) continue;
    for (const id of match[1].split(";").map((value) => value.trim()).filter(Boolean)) {
      if (!workedAt.has(id)) workedAt.set(id, sessionIndex);
    }
  }

  // Prefer a goal not recorded in recent history; otherwise revisit the goal
  // furthest back in the current therapist's recent session sequence.
  return goals
    .map((goal, index) => ({
      goal,
      index,
      lastWorkedAt: workedAt.get(goal.id),
    }))
    .sort((left, right) => {
      if (left.lastWorkedAt === undefined && right.lastWorkedAt !== undefined) return -1;
      if (right.lastWorkedAt === undefined && left.lastWorkedAt !== undefined) return 1;
      if (
        left.lastWorkedAt !== undefined &&
        right.lastWorkedAt !== undefined &&
        left.lastWorkedAt !== right.lastWorkedAt
      ) {
        return right.lastWorkedAt - left.lastWorkedAt;
      }
      return left.index - right.index;
    })[0]?.goal ?? null;
}

function cleanText(value: unknown, maxLength = 500): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function normalizeGoals(
  value: unknown,
  idPrefix: string,
  defaultProfession: string,
): SessionPreparationGoal[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((item, index) => {
    const goal = item && typeof item === "object" && !Array.isArray(item)
      ? item as Record<string, unknown>
      : null;
    const description = cleanText(
      typeof item === "string"
        ? item
        : goal?.description ?? goal?.goal ?? goal?.long_term_goal ??
            goal?.shared_participation_goal,
    );
    if (!description) return [];

    const explicitProfession = cleanText(
      goal?.profession ?? goal?.discipline ?? goal?.professionLabel ?? goal?.profession_label,
      120,
    );
    const category = cleanText(
      goal?.category ?? goal?.domain ?? goal?.area ?? goal?.categoryLabel ??
        goal?.domainLabel ?? goal?.category_label ?? goal?.domain_label,
      160,
    );
    const status = cleanText(goal?.status, 40);
    const suggestedObjectives = Array.isArray(goal?.suggestedObjectives)
      ? goal.suggestedObjectives.filter((value): value is string =>
          typeof value === "string" && Boolean(value.trim()),
        )
      : Array.isArray(goal?.objectives)
        ? goal.objectives.filter((value): value is string =>
            typeof value === "string" && Boolean(value.trim()),
          )
        : [];
    return [{
      id: cleanText(goal?.id, 120) || `${idPrefix}-${index}`,
      description,
      category: category || undefined,
      profession: explicitProfession || defaultProfession,
      status: status || undefined,
      ...(suggestedObjectives.length ? { suggestedObjectives } : {}),
    }];
  });
}

function belongsToProfession(goal: SessionPreparationGoal, profession: string): boolean {
  const selectedProfession = resolveWorksheetProfession(profession);
  const goalProfession = resolveWorksheetProfession(goal.profession);
  return Boolean(selectedProfession && goalProfession === selectedProfession);
}

/**
 * Resolve the same private-plan-first goal source shown in the child profile.
 * The query runs through the caller's authenticated Supabase client, so child
 * access and report visibility continue to be enforced by the user's RLS.
 */
export async function loadSessionPreparationGoals(
  supabase: any,
  childId: string,
  child: Record<string, any>,
  profession: string,
  logFallback?: (details: { stage: string; postgrestCode: string | null }) => void,
): Promise<SessionPreparationGoal[]> {
  let report: Record<string, any> | null = null;
  try {
    const { data, error } = await supabase
      .from("ai_reports")
      .select("*")
      .eq("child_id", childId)
      .eq("type", "iep")
      .order("created_at", { ascending: false })
      .limit(1);
    if (!error) {
      report = Array.isArray(data) ? data[0] || null : data || null;
    } else {
      logFallback?.({
        stage: "session_preparation_goals_ai_reports",
        postgrestCode: typeof error.code === "string" ? error.code : null,
      });
    }
  } catch (error: unknown) {
    logFallback?.({
      stage: "session_preparation_goals_ai_reports",
      postgrestCode:
        typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
          ? error.code
          : null,
    });
    // Older or restricted report schemas fall back to goals already on the
    // child record; they never widen access or trust client-supplied goals.
  }

  const reportProfession = cleanText(report?.therapist_profession, 120);
  const reportMatchesProfession =
    !reportProfession ||
    resolveWorksheetProfession(reportProfession) === resolveWorksheetProfession(profession);
  const planContent = report?.content && typeof report.content === "object"
    ? report.content as Record<string, unknown>
    : {};
  const planGoals = reportMatchesProfession
    ? normalizeGoals(
        planContent.goals,
        `iep-${cleanText(report?.id, 120) || childId}`,
        profession,
      )
    : [];
  const sourceGoals = planGoals.length
    ? planGoals
    : normalizeGoals(child.yearly_goals, `child-${childId}`, profession);

  return sourceGoals.filter((goal) =>
    goal.status !== "achieved" && belongsToProfession(goal, profession),
  );
}
