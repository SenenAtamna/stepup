import { EARLY_CHILDHOOD_OUTPUT, ECOLOGICAL_PROFESSION_GUIDANCE } from "./ecological-output-guidance.generated";
import { organizationPlanSchemas } from "./plan-documents";
import type { EcoCandidate, EcoGoal } from "./ecological-types";

export { EARLY_CHILDHOOD_OUTPUT, ECOLOGICAL_PROFESSION_GUIDANCE };

export function isEarlyChildhoodAge(age: number | null | undefined): boolean {
  return typeof age === "number" && Number.isFinite(age) && age <= EARLY_CHILDHOOD_OUTPUT.max_age;
}

export function isEarlyChildhoodContext(age: number | null | undefined, settingType?: string | null): boolean {
  return isEarlyChildhoodAge(age)
    || Boolean(settingType && (EARLY_CHILDHOOD_OUTPUT.setting_types as readonly string[]).includes(settingType));
}

export function requiresDistinctGoalMeasurements(age: number | null | undefined, settingType?: string | null): boolean {
  return isEarlyChildhoodContext(age, settingType)
    && Boolean(EARLY_CHILDHOOD_OUTPUT.goal_measurement_rules?.distinct_across_goals);
}

export function requiresQuantitativeSuccessIndicators(settingType?: string | null): boolean {
  const schema = organizationPlanSchemas.shared_ecological_tala as typeof organizationPlanSchemas.shared_ecological_tala & {
    setting_type?: string;
    generation_requirements?: { require_quantitative_success_indicators?: boolean };
  };
  return Boolean(settingType && settingType === schema.setting_type
    && schema.generation_requirements?.require_quantitative_success_indicators);
}

export function hasQuantitativeSuccessIndicator(value: unknown): boolean {
  if (typeof value !== "string" || !/\d/.test(value)) return false;
  return /(?:%|אחוז(?:ים)?|מתוך|דקות?|שניות?|פעמים?|הזדמנויות|מפגשים?|ימים?|שבועות?|חודשים?|שלבים?|פריטים|אינטראקציות|חילופי תור|פעילויות|רצופים|תגובות|בקשות|מילים|משפטים)/.test(value);
}

export function duplicateGoalMeasurementIndexes(
  goals: ReadonlyArray<{ evaluation?: unknown }>,
): number[] {
  const firstIndexByMeasure = new Map<string, number>();
  const duplicates: number[] = [];
  goals.forEach((goal, index) => {
    const normalized = String(goal.evaluation ?? "")
      .normalize("NFKC")
      .toLocaleLowerCase("he")
      .replace(/[.,;:!?׳״"'“”()\-–—]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!normalized) return;
    if (firstIndexByMeasure.has(normalized)) duplicates.push(index);
    else firstIndexByMeasure.set(normalized, index);
  });
  return duplicates;
}

export function adaptEcologicalTextForAge(text: string, age: number | null | undefined, settingType?: string | null): string {
  if (!isEarlyChildhoodContext(age, settingType)) return text;
  const adapted = [...EARLY_CHILDHOOD_OUTPUT.terminology_replacements]
    .sort((left, right) => right.from.length - left.from.length)
    .reduce((value, replacement) => value.split(replacement.from).join(replacement.to), text);
  return adapted.replace(/בגן(?:\s+בגן)+/g, "בגן");
}

export function adaptEcologicalTextTree<T>(value: T, age: number | null | undefined, settingType?: string | null): T {
  if (typeof value === "string") return adaptEcologicalTextForAge(value, age, settingType) as T;
  if (Array.isArray(value)) return value.map((item) => adaptEcologicalTextTree(item, age, settingType)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .map(([key, item]) => [key, adaptEcologicalTextTree(item, age, settingType)])) as T;
  }
  return value;
}

export function adaptEcologicalCandidateForAge(candidate: EcoCandidate, age: number | null | undefined, settingType?: string | null): EcoCandidate {
  if (!isEarlyChildhoodContext(age, settingType)) return candidate;
  return {
    ...candidate,
    goal: adaptEcologicalTextForAge(candidate.goal, age, settingType),
    activity: adaptEcologicalTextForAge(candidate.activity, age, settingType),
    materials: adaptEcologicalTextForAge(candidate.materials, age, settingType),
    adaptations: candidate.adaptations.map((item) => adaptEcologicalTextForAge(item, age, settingType)),
  };
}

export function adaptEcologicalGoalForContext(goal: EcoGoal, age: number | null | undefined, settingType?: string | null): EcoGoal {
  if (!isEarlyChildhoodContext(age, settingType)) return goal;
  return {
    ...goal,
    timeline: adaptEcologicalTextForAge(goal.timeline, age, settingType),
    evaluation: adaptEcologicalTextForAge(goal.evaluation, age, settingType),
    objectives: goal.objectives?.map((objective) => ({
      ...objective,
      timeline: adaptEcologicalTextForAge(objective.timeline, age, settingType),
      evaluation: adaptEcologicalTextForAge(objective.evaluation, age, settingType),
    })),
  };
}

export function measurementGuidanceForProfession(profession: string): readonly string[] {
  return ECOLOGICAL_PROFESSION_GUIDANCE[profession as keyof typeof ECOLOGICAL_PROFESSION_GUIDANCE]
    ?.measurement_guidance ?? [];
}

export function measurementExamplesForProfession(profession: string): readonly string[] {
  return ECOLOGICAL_PROFESSION_GUIDANCE[profession as keyof typeof ECOLOGICAL_PROFESSION_GUIDANCE]
    ?.measurement_examples ?? [];
}

export function measurementExampleNotice(): string {
  return EARLY_CHILDHOOD_OUTPUT.measurement_example_notice;
}

export function earlyChildhoodSupportLabels(ids: string[] | undefined, age: number | null | undefined, settingType?: string | null): string[] {
  if (!ids?.length || !isEarlyChildhoodContext(age, settingType)) return [];
  const labels = new Map<string, string>(EARLY_CHILDHOOD_OUTPUT.support_options.map((support) => [support.id, support.label]));
  const selected = ids.map((id) => labels.get(id));
  if (selected.some((label) => !label)) throw new Error("Saved plan contains an unknown early-childhood support identifier");
  return selected as string[];
}
