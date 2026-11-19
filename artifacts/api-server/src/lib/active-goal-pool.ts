import type { SupabaseClient } from "@supabase/supabase-js";
import { ecologicalProfessionLabel } from "@workspace/stepup-catalog/ecological-plan-layout";

export type ActiveGoalSourceTrack = "tachi" | "ecological_tala" | "therapist_standalone";

export type ActiveGoalPoolInput = {
  organizationId: string;
  childId: string;
  actorId: string;
  schoolYear: string;
  activeTrack: "tachi" | "ecological_tala";
  activeMemberIds: readonly string[];
  memberProfessionById: Readonly<Record<string, string>>;
  individualPlans?: any[];
  ecologicalPlans?: any[];
  tachiPlans?: any[];
};

export type ActiveGoalPoolRow = {
  organization_id: string;
  child_id: string;
  title: string;
  category: string;
  owner_therapist_id: string | null;
  source_track: ActiveGoalSourceTrack;
  source_key: string;
  source_plan_id: string;
  source_goal_id: string;
  source_objective_id: string;
  source_metadata: {
    sourceLabel: string;
    profession: string;
    parentGoal: string;
    environment: string;
    successIndicator: string;
    measureMethod: string;
    timeframe: string;
    modifications: Record<string, unknown>;
    responsibleRole: string;
    responsiblePersonId: string;
  };
};

const record = (value: unknown): Record<string, any> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, any>
    : {};

const asText = (value: unknown, max = 2000): string => {
  if (typeof value === "string") return value.trim().slice(0, max);
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) return value.map((item) => asText(item, 500)).filter(Boolean).join(" · ").slice(0, max);
  return "";
};

function splitItems(value: unknown): string[] {
  const source = Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : typeof value === "string"
      ? value.split(/\r?\n|;+/)
      : [];
  return source.map((item) => item.replace(/^\s*(?:(?:\d+|[א-ת])[.)、]\s*|[-*•]\s*)/, "").trim()).filter(Boolean);
}

function sourceKey(
  organizationId: string,
  childId: string,
  track: ActiveGoalSourceTrack,
  planId: string,
  goalId: string,
  objectiveId: string,
) {
  return `org:${organizationId}:child:${childId}:track:${track}:plan:${planId}:goal:${goalId}:objective:${objectiveId}`;
}

export function buildActiveGoalPoolRows(input: ActiveGoalPoolInput): ActiveGoalPoolRow[] {
  const activeMemberIds = new Set(input.activeMemberIds);
  const rows = new Map<string, ActiveGoalPoolRow>();
  const add = (value: Omit<ActiveGoalPoolRow, "organization_id" | "child_id" | "source_key"> & {
    source_track: ActiveGoalSourceTrack;
    source_plan_id: string;
    source_goal_id: string;
    source_objective_id: string;
  }) => {
    if (!value.title || !value.source_plan_id || !value.source_goal_id || !value.source_objective_id) return;
    const key = sourceKey(
      input.organizationId,
      input.childId,
      value.source_track,
      value.source_plan_id,
      value.source_goal_id,
      value.source_objective_id,
    );
    rows.set(key, {
      organization_id: input.organizationId,
      child_id: input.childId,
      ...value,
      source_key: key,
    });
  };

  for (const planValue of input.tachiPlans ?? []) {
    const plan = record(planValue);
    if (plan.document_type !== "tachi_inclusion_plan" || plan.status !== "approved" || plan.archived_at) continue;
    const repeatSections = record(record(plan.content).repeatSections);
    const goals = Array.isArray(repeatSections.tachi_goals) ? repeatSections.tachi_goals : [];
    goals.forEach((goalValue: unknown, goalIndex: number) => {
      const goal = record(goalValue);
      const values = record(goal.values);
      const parentGoal = asText(values.annual_goal);
      if (!parentGoal) return;
      const goalId = asText(goal.id) || `goal-${goalIndex}`;
      const objectives = Array.isArray(goal.objectives) ? goal.objectives : [];
      objectives.forEach((objectiveValue: unknown, objectiveIndex: number) => {
        const objective = record(objectiveValue);
        const objectiveValues = record(objective.values);
        const objectiveId = asText(objective.id) || `objective-${objectiveIndex}`;
        const nominatedPersonId = asText(objectiveValues.responsible_person_id ?? values.goal_responsible_person_id);
        const responsiblePersonId = activeMemberIds.has(nominatedPersonId) ? nominatedPersonId : "";
        const responsibleRole = asText(objectiveValues.responsible_role ?? values.goal_responsible_role);
        const professionKey = responsiblePersonId
          ? input.memberProfessionById[responsiblePersonId]
          : undefined;
        add({
          title: asText(objectiveValues.objective),
          category: asText(values.goal_area, 200) || "תח״י",
          owner_therapist_id: responsiblePersonId && activeMemberIds.has(responsiblePersonId)
            ? responsiblePersonId
            : typeof plan.author_id === "string" && activeMemberIds.has(plan.author_id) ? plan.author_id : null,
          source_track: "tachi",
          source_plan_id: asText(plan.id),
          source_goal_id: goalId,
          source_objective_id: objectiveId,
          source_metadata: {
            sourceLabel: "תח״י",
            profession: ecologicalProfessionLabel(professionKey || responsibleRole || "צוות התח״י"),
            parentGoal,
            environment: "מסגרת הלמידה",
            successIndicator: asText(objectiveValues.success_criteria),
            measureMethod: asText(objectiveValues.measure_method),
            timeframe: asText(objectiveValues.timeframe),
            modifications: {
              types: splitItems(objectiveValues.accommodation_types),
              details: asText(objectiveValues.accommodations),
            },
            responsibleRole,
            responsiblePersonId,
          },
        });
      });
    });
  }

  for (const planValue of input.ecologicalPlans ?? []) {
    const plan = record(planValue);
    if (plan.status !== "final") continue;
    const content = record(plan.content);
    const candidates = Array.isArray(content.candidates) ? content.candidates.map(record) : [];
    const candidateById = new Map(candidates.map((candidate: Record<string, any>) => [String(candidate.id), candidate]));
    const environments = Array.isArray(content.environments) ? content.environments.map(record) : [];
    const environmentById = new Map(environments.map((environment: Record<string, any>) => [String(environment.id), asText(environment.label)]));
    const sources = Array.isArray(content.sources) ? content.sources.map(record) : [];
    const sourceById = new Map(sources.map((source: Record<string, any>) => [String(source.id), source]));
    const goals = Array.isArray(content.goals) ? content.goals : [];
    goals.forEach((goalValue: unknown, goalIndex: number) => {
      const goal = record(goalValue);
      const parentCandidate = candidateById.get(String(goal.candidateId));
      if (!parentCandidate) return;
      const goalId = asText(goal.candidateId) || `goal-${goalIndex}`;
      const environmentLabels = splitItems(goal.environmentIds)
        .map((id) => environmentById.get(id))
        .filter((label): label is string => Boolean(label));
      const objectives = Array.isArray(goal.objectives) ? goal.objectives : [];
      objectives.forEach((objectiveValue: unknown, objectiveIndex: number) => {
        const objective = record(objectiveValue);
        const candidate = candidateById.get(String(objective.candidateId));
        if (!candidate) return;
        const linkedSources = splitItems(candidate.evidenceContributionIds)
          .map((id) => sourceById.get(id))
          .filter((source): source is Record<string, any> => Boolean(source));
        const responsiblePersonId = linkedSources
          .map((source) => asText(source.author_id))
          .find((id) => activeMemberIds.has(id)) || "";
        const objectiveId = asText(objective.candidateId) || `objective-${objectiveIndex}`;
        add({
          title: asText(candidate.goal),
          category: asText(candidate.domainLabel, 200) || "תל״א משותפת",
          owner_therapist_id: responsiblePersonId || null,
          source_track: "ecological_tala",
          source_plan_id: asText(plan.id),
          source_goal_id: goalId,
          source_objective_id: objectiveId,
          source_metadata: {
            sourceLabel: "תל״א משותפת",
            profession: ecologicalProfessionLabel(asText(candidate.profession)),
            parentGoal: asText(parentCandidate.goal),
            environment: environmentLabels.join(" · "),
            successIndicator: asText(objective.evaluation),
            measureMethod: "",
            timeframe: asText(objective.timeline),
            modifications: {
              supportOptions: splitItems(goal.earlyChildhoodSupportIds),
              accommodations: splitItems(candidate.adaptations),
              strategies: splitItems(candidate.strategies),
            },
            responsibleRole: ecologicalProfessionLabel(asText(candidate.profession)),
            responsiblePersonId,
          },
        });
      });
    });
  }

  const latestPlanByOwner = new Map<string, Record<string, any>>();
  const orderedIndividualPlans = [...(input.individualPlans ?? [])]
    .map(record)
    .sort((left, right) => String(right.updated_at ?? "").localeCompare(String(left.updated_at ?? "")));
  for (const plan of orderedIndividualPlans) {
    if (
      plan.document_type !== "individual_discipline_tala"
      || plan.status !== "submitted"
      || typeof plan.author_id !== "string"
      || !activeMemberIds.has(plan.author_id)
    ) continue;
    const planKey = `${plan.author_id}:${asText(plan.discipline_key)}`;
    if (!latestPlanByOwner.has(planKey)) latestPlanByOwner.set(planKey, plan);
  }
  for (const plan of latestPlanByOwner.values()) {
    const repeatSections = record(record(plan.content).repeatSections);
    const goals = Array.isArray(repeatSections.discipline_goals) ? repeatSections.discipline_goals : [];
    goals.forEach((goalValue: unknown, goalIndex: number) => {
      const goal = record(goalValue);
      const values = record(goal.values);
      const parentGoal = asText(values.long_term_goal);
      const goalId = asText(goal.id) || `goal-${goalIndex}`;
      const objectives = splitItems(values.measurable_objectives);
      const criteria = splitItems(values.success_indicators ?? values.success_indicator);
      objectives.forEach((objective, objectiveIndex) => {
        const objectiveId = `${goalId}-objective-${objectiveIndex + 1}`;
        add({
          title: objective,
          category: asText(values.goal_domain_category, 200) || asText(plan.discipline_key, 200) || "תוכנית תחומית",
          owner_therapist_id: plan.author_id,
          source_track: "therapist_standalone",
          source_plan_id: asText(plan.id),
          source_goal_id: goalId,
          source_objective_id: objectiveId,
          source_metadata: {
            sourceLabel: "תוכנית תחומית",
            profession: ecologicalProfessionLabel(asText(plan.discipline_key)),
            parentGoal,
            environment: asText(values.primary_environment ?? values.environment),
            successIndicator: criteria[objectiveIndex] || "",
            measureMethod: "",
            timeframe: asText(values.timeframe),
            modifications: {
              strategies: splitItems(values.intervention_strategies),
              carryover: splitItems(values.carryover_recommendations),
            },
            responsibleRole: ecologicalProfessionLabel(asText(plan.discipline_key)),
            responsiblePersonId: asText(plan.author_id),
          },
        });
      });
    });
  }

  return [...rows.values()].slice(0, 500);
}

export async function syncApprovedActiveGoalPool(input: {
  admin: SupabaseClient;
  organizationId: string;
  childId: string;
  actorId: string;
  schoolYear: string;
}) {
  const childResult = await input.admin
    .from("school_clinic_children")
    .select("id, active_track")
    .eq("organization_id", input.organizationId)
    .eq("id", input.childId)
    .maybeSingle();
  if (childResult.error) throw childResult.error;
  if (!childResult.data) throw new Error("active_goal_pool_child_not_found");

  const [assignmentsResult, membershipsResult] = await Promise.all([
    input.admin.from("school_clinic_child_assignments")
      .select("therapist_id")
      .eq("organization_id", input.organizationId)
      .eq("child_id", input.childId)
      .eq("status", "פעילה"),
    input.admin.from("organization_memberships")
      .select("user_id, organization_role")
      .eq("organization_id", input.organizationId)
      .eq("status", "approved"),
  ]);
  if (assignmentsResult.error || membershipsResult.error) throw assignmentsResult.error || membershipsResult.error;
  const approvedMemberIds = new Set((membershipsResult.data ?? []).map((row: any) => String(row.user_id)));
  const activeMemberIds = [...new Set((assignmentsResult.data ?? [])
    .map((row: any) => String(row.therapist_id))
    .filter((id: string) => approvedMemberIds.has(id)))];
  const managerIds = (membershipsResult.data ?? [])
    .filter((row: any) => row.organization_role === "manager")
    .map((row: any) => String(row.user_id));
  const planMemberIds = [...new Set([...activeMemberIds, ...managerIds])];
  const profileResult = planMemberIds.length
    ? await input.admin.from("profiles").select("id, profession").in("id", planMemberIds)
    : { data: [], error: null };
  if (profileResult.error) throw profileResult.error;
  const memberProfessionById = Object.fromEntries((profileResult.data ?? [])
    .map((profile: any) => [String(profile.id), String(profile.profession ?? "")]));

  const [individualPlansResult, ecologicalPlansResult, tachiPlansResult] = await Promise.all([
    planMemberIds.length
      ? input.admin.from("organization_plan_documents")
        .select("id, document_type, discipline_key, school_year, status, author_id, archived_at, updated_at, content")
        .eq("organization_id", input.organizationId)
        .eq("child_id", input.childId)
        .eq("document_type", "individual_discipline_tala")
        .eq("school_year", input.schoolYear)
        .eq("status", "submitted")
        .in("author_id", planMemberIds)
        .order("updated_at", { ascending: false })
        .limit(100)
      : Promise.resolve({ data: [], error: null }),
    childResult.data.active_track === "ecological_tala"
      ? input.admin.from("organization_ecological_plans")
        .select("id, school_year, period, status, content, created_at")
        .eq("organization_id", input.organizationId)
        .eq("child_id", input.childId)
        .eq("school_year", input.schoolYear)
        .eq("status", "final")
        .order("created_at", { ascending: false })
        .limit(1)
      : Promise.resolve({ data: [], error: null }),
    childResult.data.active_track === "tachi"
      ? input.admin.from("organization_plan_documents")
        .select("id, document_type, school_year, status, author_id, archived_at, content")
        .eq("organization_id", input.organizationId)
        .eq("child_id", input.childId)
        .eq("document_type", "tachi_inclusion_plan")
        .eq("school_year", input.schoolYear)
        .eq("status", "approved")
        .is("archived_at", null)
        .order("updated_at", { ascending: false })
        .limit(1)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const planError = individualPlansResult.error || ecologicalPlansResult.error || tachiPlansResult.error;
  if (planError) throw planError;

  const rows = buildActiveGoalPoolRows({
    organizationId: input.organizationId,
    childId: input.childId,
    actorId: input.actorId,
    schoolYear: input.schoolYear,
    activeTrack: childResult.data.active_track === "tachi" ? "tachi" : "ecological_tala",
    activeMemberIds: planMemberIds,
    memberProfessionById,
    individualPlans: individualPlansResult.data ?? [],
    ecologicalPlans: ecologicalPlansResult.data ?? [],
    tachiPlans: tachiPlansResult.data ?? [],
  });
  const { data, error } = await input.admin.rpc("sync_school_clinic_active_goal_pool", {
    p_organization_id: input.organizationId,
    p_child_id: input.childId,
    p_actor_id: input.actorId,
    p_rows: rows,
  });
  if (error) throw error;
  return { rows: Array.isArray(data) ? data : [], syncedCount: rows.length };
}
