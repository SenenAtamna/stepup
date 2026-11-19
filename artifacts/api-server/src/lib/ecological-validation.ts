import { ECO_QUESTIONNAIRES } from "@workspace/stepup-catalog/ecological-questionnaires";
import { approvedEcologicalGoalOptions, emptyEcoContext, type EcoAnswers, type EcoContributionContent, type EcoEnvironment, type EcoField, type EcoGoal, type EcoWorkspace } from "@workspace/stepup-catalog/ecological-types";
import {
  duplicateGoalMeasurementIndexes,
  EARLY_CHILDHOOD_OUTPUT,
  hasQuantitativeSuccessIndicator,
} from "@workspace/stepup-catalog/ecological-output-guidance";
import { clinicalDomains, EcoError } from "./ecological-knowledge";

const bad = (): never => { throw new EcoError(400, "eco_invalid_input", "הנתונים אינם תואמים לשאלון או למקורות המורשים. יש לבדוק את השדות."); };
export function record(value: unknown): Record<string, any> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return bad();
  return value as Record<string, any>;
}
export function boundedText(value: unknown, max = 4000) {
  if (typeof value !== "string" || value.length > max) return bad();
  return value.trim();
}
export function expectedVersion(value: unknown) {
  if (!Number.isSafeInteger(value) || (value as number) < 0) return bad();
  return value as number;
}
function answers(value: unknown, fields: readonly EcoField[], approvedGoalIds: Set<string>): EcoAnswers {
  const result: EcoAnswers = {};
  for (const [key, answer] of Object.entries(record(value))) {
    const field = fields.find((entry) => entry.id === key);
    if (!field) return bad();
    if (field.dynamic_options) {
      if (field.type !== "multi_select" || !Array.isArray(answer) || answer.length > 50
        || new Set(answer).size !== answer.length
        || answer.some((goalId) => typeof goalId !== "string" || !approvedGoalIds.has(goalId))) return bad();
      result[key] = answer as string[];
      continue;
    }
    if (field.type === "multi_select") {
      if (!Array.isArray(answer) || answer.length > 50 || new Set(answer).size !== answer.length
        || answer.some((v) => typeof v !== "string" || !field.options?.includes(v))
        || (answer.length > 1 && field.exclusive_options?.some((v) => answer.includes(v)))) return bad();
      result[key] = answer;
    } else {
      const text = boundedText(answer);
      if (field.type === "single_select" && text && !field.options?.includes(text)) return bad();
      if (field.type === "date" && text && (!/^\d{4}-\d{2}-\d{2}$/.test(text) || !Number.isFinite(new Date(text).getTime()) || new Date(text).toISOString().slice(0, 10) !== text)) return bad();
      if (field.type === "time" && text && !/^([01]\d|2[0-3]):[0-5]\d$/.test(text)) return bad();
      result[key] = text;
    }
  }
  return result;
}
function notes(value: unknown, allowed: string[]) {
  return Object.fromEntries(Object.entries(record(value)).map(([key, text]) => {
    if (!allowed.includes(key)) return bad();
    return [key, boundedText(text, 2000)];
  }));
}
export function validateContribution(input: unknown, workspace: EcoWorkspace): EcoContributionContent {
  const form = workspace.profession && ECO_QUESTIONNAIRES[workspace.profession];
  if (!form || !workspace.canContribute) throw new EcoError(403, "eco_contributor_required", "אין הרשאת כתיבה לתרומה זו.");
  const data = record(input);
  if (JSON.stringify(data).length > 150_000) return bad();
  const regular = form.sections.filter((section) => !section.repeat_for_environments);
  const approvedGoalIds = new Set(approvedEcologicalGoalOptions(workspace.plans, true).map((goal) => goal.value));
  // All roles can add ecological observations without borrowing clinical questions.
  const observationSection = ECO_QUESTIONNAIRES.kindergarten_teacher.sections.find((section) => section.repeat_for_environments)!;
  const environmental = form.sections.find((section) => section.repeat_for_environments) || observationSection;
  const environmentAnswers: Record<string, EcoAnswers> = {};
  const environmentNotes: Record<string, Record<string, string>> = {};
  for (const [id, entries] of Object.entries(record(data.environmentAnswers))) {
    if (!workspace.environments.some((env) => env.id === id)) return bad();
    environmentAnswers[id] = answers(entries, environmental.fields, approvedGoalIds);
  }
  for (const [id, entries] of Object.entries(record(data.environmentNotes))) {
    if (!workspace.environments.some((env) => env.id === id)) return bad();
    environmentNotes[id] = notes(entries, [...environmental.fields.map((f) => f.id), environmental.section_id]);
  }
  const domains = clinicalDomains(workspace.profession, workspace.child.age, workspace.educationalSettingType);
  const selectedGoalIds = new Set<string>();
  const rawAnswers = record(data.answers);
  for (const field of regular.flatMap((section) => section.fields).filter((entry) => entry.dynamic_options)) {
    const values = rawAnswers[field.id];
    if (Array.isArray(values)) values.forEach((value) => typeof value === "string" && selectedGoalIds.add(value));
  }
  const approvedStatusValues = regular.flatMap((section) => section.fields)
    .filter((field) => field.dynamic_options)
    .flatMap((field) => {
      const config = field.goal_progress_status;
      return config && typeof config === "object" && !Array.isArray(config)
        && Array.isArray((config as Record<string, unknown>).options)
        ? (config as { options: unknown[] }).options.filter((option): option is string => typeof option === "string")
        : [];
    });
  const goalProgressStatuses: Record<string, string> = {};
  for (const [goalId, statusValue] of Object.entries(record(data.goalProgressStatuses ?? {}))) {
    const status = boundedText(statusValue, 200);
    if (!selectedGoalIds.has(goalId) || !approvedStatusValues.includes(status)) return bad();
    goalProgressStatuses[goalId] = status;
  }
  return {
    answers: answers(data.answers, regular.flatMap((section) => section.fields), approvedGoalIds),
    notes: notes(data.notes, regular.flatMap((section) => [section.section_id, ...section.fields.map((f) => f.id)])),
    environmentAnswers, environmentNotes,
    domainEvidence: notes(data.domainEvidence, domains.map((domain) => domain.domain_id)),
    ...(data.goalProgressStatuses === undefined ? {} : { goalProgressStatuses }),
  };
}
export function validateContext(input: unknown) {
  const data = record(input);
  const context = emptyEcoContext();
  for (const key of Object.keys(context) as Array<keyof typeof context>) {
    context[key] = boundedText(data[key] === undefined ? "" : data[key]);
  }
  if (Object.keys(data).some((key) => !(key in context))) return bad();
  return context;
}
export function validateGoals(
  value: unknown,
  allowedIds: string[],
  allowedOverarchingGoalIds: string[] = [],
  allowedEnvironmentIds: string[] = [],
  requireEnvironment = false,
  allowedEarlyChildhoodSupportIds: string[] = [],
  requireEvaluation = false,
  requireDistinctGoalMeasurements = false,
  requireQuantitativeIndicators = false,
  requireExactlyThreeObjectives = false,
): EcoGoal[] {
  if (!Array.isArray(value) || value.length > 250) return bad();
  const validated = value.map((input) => {
    const row = record(input);
    if (Object.keys(row).some((key) => !["candidateId", "timeline", "evaluation", "objectives", "overarchingGoalIds", "environmentIds", "earlyChildhoodSupportIds"].includes(key))
      || !allowedIds.includes(row.candidateId)) return bad();
    if (row.environmentIds !== undefined && (!Array.isArray(row.environmentIds)
      || row.environmentIds.length > 40
      || new Set(row.environmentIds).size !== row.environmentIds.length
      || row.environmentIds.some((id: unknown) => typeof id !== "string" || !allowedEnvironmentIds.includes(id)))) return bad();
    if (requireEnvironment && (!Array.isArray(row.environmentIds) || row.environmentIds.length === 0)) return bad();
    if (row.overarchingGoalIds !== undefined && (!Array.isArray(row.overarchingGoalIds)
      || row.overarchingGoalIds.length > 20
      || new Set(row.overarchingGoalIds).size !== row.overarchingGoalIds.length
      || row.overarchingGoalIds.some((id: unknown) => typeof id !== "string" || !allowedOverarchingGoalIds.includes(id)))) return bad();
    if (row.earlyChildhoodSupportIds !== undefined && (!Array.isArray(row.earlyChildhoodSupportIds)
      || row.earlyChildhoodSupportIds.length > EARLY_CHILDHOOD_OUTPUT.support_options.length
      || new Set(row.earlyChildhoodSupportIds).size !== row.earlyChildhoodSupportIds.length
      || row.earlyChildhoodSupportIds.some((id: unknown) => typeof id !== "string" || !allowedEarlyChildhoodSupportIds.includes(id)))) return bad();
    if (requireEvaluation && !boundedText(row.evaluation, 2000)) {
      throw new EcoError(400, "eco_goal_evaluation_required", "יש למלא מדד הצלחה לכל מטרה.");
    }
    if (requireQuantitativeIndicators && !hasQuantitativeSuccessIndicator(row.evaluation)) {
      throw new EcoError(400, "eco_quantitative_indicator_required", "יש להגדיר לכל מטרה מדד הצלחה מספרי המבוסס על תיעוד, כגון משך, תדירות או מספר הזדמנויות.");
    }
    if (requireQuantitativeIndicators && !boundedText(row.timeline, 500)) {
      throw new EcoError(400, "eco_goal_timeline_required", "יש לציין לוח זמנים לכל מטרה בתוכנית.");
    }
    if (row.objectives !== undefined && (!Array.isArray(row.objectives) || row.objectives.length > 100)) return bad();
    const objectives = (row.objectives || []).map((obj: unknown) => {
      const item = record(obj);
      if (Object.keys(item).some((key) => !["candidateId", "timeline", "evaluation"].includes(key)) || !allowedIds.includes(item.candidateId)) return bad();
      if (requireEvaluation && !boundedText(item.evaluation, 2000)) {
        throw new EcoError(400, "eco_objective_evaluation_required", "יש למלא מדד הצלחה לכל יעד קצר.");
      }
      if (requireQuantitativeIndicators && !hasQuantitativeSuccessIndicator(item.evaluation)) {
        throw new EcoError(400, "eco_quantitative_indicator_required", "יש להגדיר לכל יעד קצר מדד מספרי המבוסס על תיעוד.");
      }
      return { candidateId: item.candidateId, timeline: boundedText(item.timeline, 500), evaluation: boundedText(item.evaluation, 2000) };
    });
    if (requireQuantitativeIndicators && objectives.length === 0) {
      throw new EcoError(400, "eco_objective_required", "יש להוסיף לפחות יעד קצר מדיד לכל מטרה.");
    }
    if (requireExactlyThreeObjectives && objectives.length !== 3) {
      throw new EcoError(400, "eco_three_objectives_required", "לכל מטרה בתוכנית הסופית נדרשים בדיוק שלושה יעדים קצרים.");
    }
    if (requireQuantitativeIndicators && objectives.some((objective: { timeline: string }) => !objective.timeline)) {
      throw new EcoError(400, "eco_objective_timeline_required", "יש לציין לוח זמנים לכל אחד משלושת היעדים הקצרים.");
    }
    return {
      candidateId: row.candidateId,
      timeline: boundedText(row.timeline, 500),
      evaluation: boundedText(row.evaluation, 2000),
      objectives,
      ...(row.environmentIds?.length ? { environmentIds: row.environmentIds as string[] } : {}),
      ...(row.overarchingGoalIds?.length ? { overarchingGoalIds: row.overarchingGoalIds as string[] } : {}),
      ...(row.earlyChildhoodSupportIds?.length ? { earlyChildhoodSupportIds: row.earlyChildhoodSupportIds as string[] } : {}),
    };
  });
  if (requireDistinctGoalMeasurements && duplicateGoalMeasurementIndexes(validated).length) {
    throw new EcoError(
      400,
      "eco_duplicate_goal_measurement",
      "יש לנסח מדד הצלחה נפרד לכל מטרה, בהתאמה למקצוע ולתיעוד בפועל.",
    );
  }
  return validated;
}
export function validateEnvironments(input: unknown, current: EcoEnvironment[]): EcoEnvironment[] {
  if (!Array.isArray(input) || input.length < current.length || input.length > 40) return bad();
  const result = input.map((item) => {
    const row = record(item);
    if (!current.some((env) => env.id === row.id) && (typeof row.id !== "string" || !/^env_[a-z0-9_]{1,60}$/.test(row.id))) return bad();
    const label = boundedText(row.label, 120);
    if (!label) return bad();
    return { id: row.id as string, label };
  });
  if (new Set(result.map((env) => env.id)).size !== result.length || current.some((env) => !result.some((item) => item.id === env.id))) return bad();
  return result;
}
