import { ecologicalProfessionLabel } from "@workspace/stepup-catalog/ecological-plan-layout";
import type { EcoPlan } from "@workspace/stepup-catalog/ecological-types";

export type OrganizationAgreedGoal = {
  id: string;
  description: string;
  profession: string;
  environment: string;
  successIndicator: string;
  sourceLabel: string;
  parentGoal?: string;
  sourceTrack?: "tachi" | "ecological_tala" | "therapist_standalone";
  sourceKey?: string;
  sourcePlanId?: string;
  sourceGoalId?: string;
  sourceObjectiveId?: string;
  ownerTherapistId?: string;
  progress?: number;
};

type PlanDocument = {
  id?: string;
  document_type?: string;
  discipline_key?: string | null;
  school_year?: string;
  period?: string;
  status?: string;
  updated_at?: string;
  author_id?: string;
  archived_at?: string | null;
  content?: unknown;
};

const record = (value: unknown): Record<string, any> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, any>
    : {};

const text = (value: unknown): string => {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) return value.map(text).filter(Boolean).join(" · ");
  return "";
};

function professionName(value: string | null | undefined): string {
  const names: Record<string, string> = {
    kindergarten_teacher: "גננת",
    speech_language_therapy: "קלינאות תקשורת",
    speech_language_pathologist: "קלינאות תקשורת",
    occupational_therapy: "ריפוי בעיסוק",
    occupational_therapist: "ריפוי בעיסוק",
    physiotherapy: "פיזיותרפיה",
    physical_therapist: "פיזיותרפיה",
    special_education: "חינוך מיוחד",
    behavior_analysis: "ניתוח התנהגות",
    emotional_therapy: "טיפול רגשי",
    psychology: "פסיכולוגיה",
    arts_therapy: "טיפול באמצעות אומנויות",
  };
  if (!value) return "איש/אשת צוות";
  return names[value] || value.replace(/^custom:/, "").replace(/_/g, " ");
}

function individualPlanGoals(
  document: PlanDocument,
  activeMemberIds: ReadonlySet<string>,
): OrganizationAgreedGoal[] {
  if (
    document.document_type !== "individual_discipline_tala"
    || document.status !== "submitted"
    || !document.author_id
    || !activeMemberIds.has(document.author_id)
  ) return [];

  const repeated = record(record(document.content).repeatSections);
  const rows = Array.isArray(repeated.discipline_goals) ? repeated.discipline_goals : [];
  return rows.flatMap((value: unknown, index: number) => {
    const row = record(value);
    const values = record(row.values);
    const description = text(values.long_term_goal);
    if (!description) return [];
    const environment = text(
      values.primary_environment
        ?? values.environment
        ?? values.goal_environment
        ?? values.target_environments,
    );
    return [{
      id: `${document.id || document.author_id}-individual-${text(row.id) || index}`,
      description,
      profession: professionName(document.discipline_key),
      environment: environment || "לא צוינה סביבה בתל״א האישית",
      successIndicator: text(
        values.success_indicators
          ?? values.success_indicator
          ?? values.measurable_objectives,
      ),
      sourceLabel: "תל״א אישית",
    }];
  });
}

function ecologicalPlanGoals(
  plan: EcoPlan,
  activeMemberIds: ReadonlySet<string>,
): OrganizationAgreedGoal[] {
  if (plan.status !== "final") return [];
  const content = plan.content;
  const activeSources = content.sources.filter((source) => activeMemberIds.has(source.author_id));
  const activeSourceIds = new Set(activeSources.map((source) => source.id));
  const candidateById = new Map(
    content.candidates.map((candidate) => [candidate.id, candidate]),
  );
  const environmentById = new Map(
    content.environments.map((environment) => [environment.id, environment.label]),
  );

  return content.goals.flatMap((goal, index) => {
    const candidate = candidateById.get(goal.candidateId);
    if (!candidate || !candidate.evidenceContributionIds.some((id) => activeSourceIds.has(id))) {
      return [];
    }
    const environments = (goal.environmentIds || [])
      .map((id) => environmentById.get(id))
      .filter((label): label is string => Boolean(label));
    const objectiveIndicators = (goal.objectives || []).flatMap((objective) => {
      const objectiveCandidate = candidateById.get(objective.candidateId);
      if (!objectiveCandidate || !objectiveCandidate.evidenceContributionIds.some((id) => activeSourceIds.has(id))) {
        return [];
      }
      const indicator = text(objective.evaluation);
      return indicator ? [indicator] : [];
    });
    return [{
      id: `${plan.id}-${goal.candidateId || "goal"}-${index}`,
      description: candidate.goal,
      profession: ecologicalProfessionLabel(candidate.profession),
      environment: environments[0] || "לא צוינה סביבה",
      successIndicator: text(goal.evaluation) || [...new Set(objectiveIndicators)].join(" · "),
      sourceLabel: "תל״א אקולוגית",
    }];
  });
}

export function tachiObjectiveGoalId(
  planId: string,
  goalRowId: string,
  goalIndex: number,
  objectiveIndex: number,
): string {
  return `tachi-${planId}-goal-${goalRowId}-${goalIndex}-objective-${objectiveIndex}`;
}

function tachiPlanGoals(
  document: PlanDocument,
  memberProfessionById: Readonly<Record<string, string>>,
): OrganizationAgreedGoal[] {
  if (
    document.document_type !== "tachi_inclusion_plan"
    || document.status !== "approved"
    || document.archived_at
    || !document.id
  ) return [];

  const repeated = record(record(document.content).repeatSections);
  const rows = Array.isArray(repeated.tachi_goals) ? repeated.tachi_goals : [];
  return rows.flatMap((value: unknown, goalIndex: number) => {
    const row = record(value);
    const values = record(row.values);
    const parentGoal = text(values.annual_goal);
    const goalRowId = text(row.id);
    if (!parentGoal || !goalRowId || !Array.isArray(row.objectives)) return [];
    return row.objectives.flatMap((objectiveValue: unknown, objectiveIndex: number) => {
      const objective = record(objectiveValue);
      const objectiveValues = record(objective.values);
      const description = text(objectiveValues.objective);
      if (!description) return [];
      const responsiblePersonId = text(objectiveValues.responsible_person_id ?? values.goal_responsible_person_id);
      const responsibleRole = text(objectiveValues.responsible_role ?? values.goal_responsible_role);
      const successIndicator = [
        text(objectiveValues.success_criteria),
        text(objectiveValues.timeframe),
        text(objectiveValues.measure_method),
      ].filter(Boolean).join(" · ");
      return [{
        id: tachiObjectiveGoalId(document.id!, goalRowId, goalIndex, objectiveIndex),
        description,
        profession: responsiblePersonId && memberProfessionById[responsiblePersonId]
          ? professionName(memberProfessionById[responsiblePersonId])
          : responsibleRole || "צוות התח״י",
        environment: "מסגרת הלמידה",
        successIndicator,
        sourceLabel: "תח״י",
        parentGoal,
        sourceTrack: "tachi",
        sourcePlanId: document.id,
        sourceGoalId: goalRowId,
        sourceObjectiveId: text(objective.id) || `objective-${objectiveIndex}`,
      }];
    });
  });
}

export function buildOrganizationAgreedGoals(input: {
  individualPlans: PlanDocument[];
  ecologicalPlans: EcoPlan[];
  activeMemberIds: readonly string[];
  tachiPlans?: PlanDocument[];
  memberProfessionById?: Readonly<Record<string, string>>;
}): OrganizationAgreedGoal[] {
  const activeMemberIds = new Set(input.activeMemberIds);
  const latestIndividualPlanByOwner = new Map<string, PlanDocument>();
  const orderedIndividualPlans = [...input.individualPlans].sort((left, right) =>
    String(right.updated_at || "").localeCompare(String(left.updated_at || "")),
  );
  for (const plan of orderedIndividualPlans) {
    if (
      plan.document_type !== "individual_discipline_tala"
      || plan.status !== "submitted"
      || !plan.author_id
      || !activeMemberIds.has(plan.author_id)
    ) continue;
    const key = `${plan.author_id}:${plan.discipline_key || ""}`;
    if (!latestIndividualPlanByOwner.has(key)) latestIndividualPlanByOwner.set(key, plan);
  }
  const goals = [
    ...(input.tachiPlans ?? []).flatMap((plan) =>
      tachiPlanGoals(plan, input.memberProfessionById ?? {})),
    ...input.ecologicalPlans.flatMap((plan) => ecologicalPlanGoals(plan, activeMemberIds)),
    ...[...latestIndividualPlanByOwner.values()]
      .flatMap((plan) => individualPlanGoals(plan, activeMemberIds)),
  ];
  const seen = new Set<string>();
  return goals.filter((goal) => {
    const key = [
      goal.profession.toLocaleLowerCase("he-IL"),
      goal.description.toLocaleLowerCase("he-IL").replace(/\s+/g, " "),
      goal.environment.toLocaleLowerCase("he-IL"),
      goal.successIndicator.toLocaleLowerCase("he-IL").replace(/\s+/g, " "),
      goal.parentGoal?.toLocaleLowerCase("he-IL").replace(/\s+/g, " ") || "",
    ].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
