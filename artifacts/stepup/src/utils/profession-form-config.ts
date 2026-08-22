import { PROFESSION_QUESTIONNAIRES } from "@/generated/profession-questionnaires";

export type QuestionnaireStorageKey =
  | "sensory"
  | "motor_gross"
  | "motor_fine"
  | "social"
  | "cognitive"
  | "adl";

export type QuestionnaireAnswerType = "single" | "multiple";

export interface FormQuestion {
  readonly id: string;
  readonly text: string;
  readonly answerType: QuestionnaireAnswerType;
  readonly storageKey: QuestionnaireStorageKey;
  readonly options: readonly string[];
}

export interface DomainSection {
  readonly id: string;
  readonly label: string;
  readonly labelEn: string;
  readonly notesStorageKey: QuestionnaireStorageKey;
  readonly questions: readonly FormQuestion[];
}

export interface ProfessionFormConfig {
  readonly professionKey: string;
  readonly professionLabel: string;
  readonly aliases: readonly string[];
  readonly domains: readonly DomainSection[];
}

const ROLE_MATCH_ORDER = [
  "speech_language_pathologist",
  "physical_therapist",
  "occupational_therapist",
  "class_teacher",
  "behavior_analyst",
  "emotional_therapist",
] as const;

const configs = PROFESSION_QUESTIONNAIRES as unknown as Record<
  string,
  {
    readonly key: string;
    readonly professionLabel: string;
    readonly aliases: readonly string[];
    readonly categories: readonly DomainSection[];
  }
>;

function toFormConfig(key: string): ProfessionFormConfig {
  const source = configs[key] || configs.generic;
  return {
    professionKey: source.key,
    professionLabel: source.professionLabel,
    aliases: source.aliases,
    domains: source.categories,
  };
}

export const APP_PROFESSIONS = ROLE_MATCH_ORDER.map((key) => ({
  key,
  label: configs[key].professionLabel,
}));

export const APP_PROFESSION_LABELS = APP_PROFESSIONS.map((item) => item.label);

/**
 * Resolves the therapist role against aliases stored in the reviewed Markdown
 * questionnaire. Missing or unknown roles deliberately receive the neutral
 * developmental questionnaire rather than another profession's questions.
 */
export function getProfessionFormConfig(
  profession?: string | null,
): ProfessionFormConfig {
  const normalized = profession?.trim().toLocaleLowerCase("he-IL");
  if (!normalized) return toFormConfig("generic");

  for (const key of ROLE_MATCH_ORDER) {
    const config = configs[key];
    if (
      config.aliases.some((alias) =>
        normalized.includes(alias.toLocaleLowerCase("he-IL")),
      )
    ) {
      return toFormConfig(key);
    }
  }
  return toFormConfig("generic");
}

export function getProfessionLabel(profession?: string | null): string {
  return getProfessionFormConfig(profession).professionLabel;
}

export function getDomainLabelsForAI(profession?: string | null): string {
  return getProfessionFormConfig(profession).domains
    .map(
      (domain, index) =>
        `Domain ${index + 1}: ${domain.labelEn} (${domain.label})`,
    )
    .join("\n");
}