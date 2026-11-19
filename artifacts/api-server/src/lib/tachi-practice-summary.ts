import type { OrganizationAgreedGoal } from "./organization-agreed-goals";
import { safeOrganizationSessionFormData } from "./organization-session-form-data";

type TachiPoolGoal = {
  id: string;
  source_track: string | null;
  source_plan_id: string | null;
  source_goal_id: string | null;
  source_objective_id: string | null;
};

type TachiPracticeSession = {
  session_date: string;
  created_at?: string;
  note: string | null;
  form_data: unknown;
  therapist_id: string;
};

export type TachiPracticeSummaryRow = {
  parentGoal: string;
  objective: string;
  sessionCount: number;
  lastPracticeDate: string;
  lastStatus: "not_started" | "in_progress" | "achieved";
  lastNote: string;
  teamMemberNames: string[];
};

const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const sourceKey = (planId: unknown, goalId: unknown, objectiveId: unknown) =>
  [text(planId), text(goalId), text(objectiveId)].join(":");

export function buildTachiPracticeSummary(input: {
  goals: readonly OrganizationAgreedGoal[];
  activePoolGoals: readonly TachiPoolGoal[];
  sessions: readonly TachiPracticeSession[];
  activePersonIds: ReadonlySet<string>;
  profileNameById: ReadonlyMap<string, string>;
}): TachiPracticeSummaryRow[] {
  const goalById = new Map(input.goals.map((goal) => [goal.id, goal]));
  const goalBySource = new Map(input.goals.map((goal) => [
    sourceKey(goal.sourcePlanId, goal.sourceGoalId, goal.sourceObjectiveId),
    goal,
  ]));
  const poolGoalById = new Map(input.activePoolGoals
    .filter((goal) => goal.source_track === "tachi")
    .map((goal) => [goal.id, goal]));
  const summary = new Map<string, TachiPracticeSummaryRow & { memberNames: Set<string> }>();
  const latestPracticeKeyByGoal = new Map<string, string>();

  for (const session of input.sessions) {
    const therapistId = text(session.therapist_id);
    if (!input.activePersonIds.has(therapistId)) continue;

    const formData = safeOrganizationSessionFormData(session.form_data);
    const countedGoalIds = new Set<string>();
    for (const workedGoal of formData.worked_goals) {
      if (countedGoalIds.has(workedGoal.id)) continue;
      countedGoalIds.add(workedGoal.id);

      const poolGoal = poolGoalById.get(workedGoal.id);
      const planId = workedGoal.source_plan_id || poolGoal?.source_plan_id;
      const goalId = workedGoal.source_goal_id || poolGoal?.source_goal_id;
      const objectiveId = workedGoal.source_objective_id || poolGoal?.source_objective_id;
      const goal = goalById.get(workedGoal.id)
        ?? (workedGoal.source_track === "tachi" || poolGoal
          ? goalBySource.get(sourceKey(planId, goalId, objectiveId))
          : undefined);
      if (!goal || goal.sourceTrack !== "tachi") continue;

      const row = summary.get(goal.id) ?? {
        parentGoal: goal.parentGoal ?? "",
        objective: goal.description,
        sessionCount: 0,
        lastPracticeDate: "",
        lastStatus: workedGoal.status,
        lastNote: "",
        teamMemberNames: [],
        memberNames: new Set<string>(),
      };
      row.sessionCount += 1;
      const sessionDate = text(session.session_date);
      const practiceKey = `${sessionDate}T${text(session.created_at)}`;
      if (!row.lastPracticeDate || practiceKey > (latestPracticeKeyByGoal.get(goal.id) ?? "")) {
        row.lastPracticeDate = sessionDate;
        row.lastStatus = workedGoal.status;
        row.lastNote = text(session.note).slice(0, 500);
        latestPracticeKeyByGoal.set(goal.id, practiceKey);
      }
      const memberName = input.profileNameById.get(therapistId);
      if (memberName) row.memberNames.add(memberName);
      row.teamMemberNames = [...row.memberNames];
      summary.set(goal.id, row);
    }
  }

  return [...summary.values()].map(({ memberNames: _memberNames, ...row }) => row);
}
