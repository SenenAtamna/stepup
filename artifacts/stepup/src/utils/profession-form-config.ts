import { PROFESSION_QUESTIONNAIRES } from "@/generated/profession-questionnaires";
import {
  CUSTOM_DIAGNOSIS_IMPACT_OPTIONS,
  CUSTOM_DIAGNOSIS_IMPACT_TEXT,
  customDiagnosisImpactQuestionId,
} from "@workspace/stepup-catalog/custom-diagnosis-question";
import kindergartenTeacherProfile from "@/professions/kindergarten_teacher/organization-profile.json";
import {
  detectDiagnosisClusters,
  hasUnmappedCustomDiagnosis,
  resolveMatchingAgeBands,
  type AgeBand,
  type DiagnosisCluster,
  type DiagnosisStatus,
} from "@/utils/diagnosis";
import {
  PROFESSION_SESSION_FORMS,
  getSessionFormFields,
} from "@/utils/profession-session-form-schema";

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
  readonly ageBands?: readonly AgeBand[];
  readonly diagnosisClusters?: readonly DiagnosisCluster[];
}

export interface DomainSection {
  readonly id: string;
  readonly label: string;
  readonly labelEn: string;
  readonly notesStorageKey: QuestionnaireStorageKey;
  readonly questions: readonly FormQuestion[];
  readonly recommendedForClusters?: readonly DiagnosisCluster[];
}

export type QuestionnaireQuestionLayer = "core" | "age" | "diagnosis" | "custom" | "saved";

export type VisibleQuestionEntry = {
  readonly question: FormQuestion;
  readonly layer: QuestionnaireQuestionLayer;
  readonly displayTag?: string;
};

export type ResolveVisibleDomainQuestionsOptions = {
  readonly ageYears?: number | null;
  readonly diagnosis?: unknown;
  readonly diagnosisStatus?: DiagnosisStatus;
  readonly profession?: string;
  readonly suppressDiagnosisFocus?: boolean;
  readonly isQuestionAnswered?: (question: FormQuestion) => boolean;
  readonly hasSavedQuestionNote?: (question: FormQuestion) => boolean;
  readonly showAllDiagnosisQuestions?: boolean;
};

export type ResolvedVisibleDomainQuestions = {
  readonly questions: readonly VisibleQuestionEntry[];
  readonly hiddenDiagnosisQuestionsCount: number;
  readonly diagnosisClusters: readonly DiagnosisCluster[];
};

function buildCustomDiagnosisQuestion(domain: DomainSection): FormQuestion {
  return {
    id: customDiagnosisImpactQuestionId(domain.id),
    text: CUSTOM_DIAGNOSIS_IMPACT_TEXT,
    answerType: "multiple",
    storageKey: domain.notesStorageKey,
    options: CUSTOM_DIAGNOSIS_IMPACT_OPTIONS,
  };
}

/** Every question whose answers or notes count as evidence for a domain. */
export function getDomainEvidenceQuestions(domain: DomainSection): readonly FormQuestion[] {
  const custom = buildCustomDiagnosisQuestion(domain);
  return domain.questions.some((question) => question.id === custom.id)
    ? domain.questions
    : [...domain.questions, custom];
}

export function resolveVisibleDomainQuestions(
  domain: DomainSection,
  options: ResolveVisibleDomainQuestionsOptions = {},
): ResolvedVisibleDomainQuestions {
  const {
    ageYears,
    diagnosis,
    diagnosisStatus,
    profession,
    suppressDiagnosisFocus = false,
    isQuestionAnswered = () => false,
    hasSavedQuestionNote = () => false,
    showAllDiagnosisQuestions = false,
  } = options;
  const ageBands = ageYears == null ? [] : resolveMatchingAgeBands(ageYears);
  const diagnosisClusters = suppressDiagnosisFocus
    ? []
    : detectDiagnosisClusters(diagnosis, diagnosisStatus, profession);
  const matchesAge = (question: FormQuestion) =>
    !question.ageBands?.length || question.ageBands.some((band) => ageBands.includes(band));
  const matchesDiagnosis = (question: FormQuestion) =>
    question.diagnosisClusters?.some((cluster) => diagnosisClusters.includes(cluster)) === true;
  const isSaved = (question: FormQuestion) =>
    isQuestionAnswered(question) || hasSavedQuestionNote(question);
  const entries: VisibleQuestionEntry[] = [];
  const diagnosisCandidates: FormQuestion[] = [];
  const answeredDiagnosisQuestions: FormQuestion[] = [];

  for (const question of domain.questions) {
    const saved = isSaved(question);
    const isDiagnosisQuestion = Boolean(question.diagnosisClusters?.length);
    if (isDiagnosisQuestion) {
      if (matchesDiagnosis(question) && matchesAge(question)) {
        diagnosisCandidates.push(question);
        if (saved) answeredDiagnosisQuestions.push(question);
      } else if (saved) {
        entries.push({ question, layer: "saved", displayTag: "מענה קיים" });
      }
      continue;
    }

    if (question.ageBands?.length) {
      if (ageBands.length && matchesAge(question)) {
        entries.push({ question, layer: "age", displayTag: "מותאם לגיל" });
      } else if (saved) {
        entries.push({ question, layer: "saved", displayTag: "מענה קיים" });
      }
      continue;
    }
    entries.push({ question, layer: "core" });
  }

  const visibleDiagnosisIds = new Set(
    showAllDiagnosisQuestions
      ? diagnosisCandidates.map((question) => question.id)
      : [
          ...answeredDiagnosisQuestions.map((question) => question.id),
          ...diagnosisCandidates
            .filter((question) => !isSaved(question))
            .slice(0, Math.max(0, 3 - answeredDiagnosisQuestions.length))
            .map((question) => question.id),
        ],
  );
  const diagnosisTag =
    diagnosisStatus === "confirmed"
      ? "מיקוד אבחנה"
      : diagnosisStatus === "in_evaluation"
        ? "מיקוד תצפיתי לבירור"
        : "מיקוד אבחנה";
  for (const question of diagnosisCandidates) {
    if (visibleDiagnosisIds.has(question.id)) {
      entries.push({ question, layer: "diagnosis", displayTag: diagnosisTag });
    }
  }

  const customQuestion = buildCustomDiagnosisQuestion(domain);
  const isCustomDiagnosis =
    !suppressDiagnosisFocus &&
    diagnosisStatus !== "none" &&
    hasUnmappedCustomDiagnosis(diagnosis, diagnosisStatus, profession);
  if (isCustomDiagnosis || isSaved(customQuestion)) {
    entries.push({
      question: customQuestion,
      layer: isCustomDiagnosis ? "custom" : "saved",
      displayTag: isCustomDiagnosis ? "מיקוד תצפיתי לבירור" : "מענה קיים",
    });
  }

  const uniqueEntries = [...new Map(entries.map((entry) => [entry.question.id, entry])).values()];
  return {
    questions: uniqueEntries,
    hiddenDiagnosisQuestionsCount: showAllDiagnosisQuestions
      ? 0
      : diagnosisCandidates.filter((question) => !visibleDiagnosisIds.has(question.id)).length,
    diagnosisClusters,
  };
}

export function isDomainRecommendedForDiagnosis(
  domain: DomainSection,
  diagnosisClusters: readonly DiagnosisCluster[],
  ageYears?: number | null,
): boolean {
  const ageBands = ageYears == null ? [] : resolveMatchingAgeBands(ageYears);
  const recommendedClusters = domain.recommendedForClusters ??
    [...new Set(domain.questions.flatMap((question) => question.diagnosisClusters ?? []))];
  if (!recommendedClusters.some((cluster) => diagnosisClusters.includes(cluster))) return false;
  return domain.questions.some((question) => {
    const matchesAge = !question.ageBands?.length
      ? true
      : ageBands.length > 0 && question.ageBands.some((band) => ageBands.includes(band));
    return matchesAge
      && question.diagnosisClusters?.some((cluster) =>
        diagnosisClusters.includes(cluster) && recommendedClusters.includes(cluster),
      ) === true;
  });
}

export interface ProfessionFormConfig {
  readonly professionKey: string;
  readonly professionLabel: string;
  readonly aliases: readonly string[];
  readonly domains: readonly DomainSection[];
}

export interface OccupationalTherapySessionFormConfig {
  readonly professionKey: "occupational_therapist";
  readonly professionLabel: "ריפוי בעיסוק";
  readonly title: "תיעוד מפגש יומי - ריפוי בעיסוק";
  readonly sessionSettingOptions: readonly string[];
  readonly focusDomainOptions: readonly string[];
  readonly sensoryRegulationOptions: readonly string[];
  readonly motorQualityOptions: readonly string[];
  readonly assistanceLevelOptions: readonly string[];
  readonly quickTags: readonly string[];
}

export interface SpeechLanguageSessionFormConfig {
  readonly professionKey: "speech_language_pathologist";
  readonly professionLabel: "קלינאות תקשורת";
  readonly title: "תיעוד מפגש יומי - קלינאות תקשורת";
  readonly sessionSettingOptions: readonly string[];
  readonly communicationModeOptions: readonly string[];
  readonly languageDomainOptions: readonly string[];
  readonly speechClarityOptions: readonly string[];
  readonly cueTypeOptions: readonly string[];
  readonly quickTags: readonly string[];
}

export interface PhysicalTherapySessionFormConfig {
  readonly professionKey: "physical_therapist";
  readonly professionLabel: "פיזיותרפיה";
  readonly title: "תיעוד מפגש יומי - פיזיותרפיה";
  readonly activitySpaceOptions: readonly string[];
  readonly motorDomainOptions: readonly string[];
  readonly postureBalanceOptions: readonly string[];
  readonly enduranceOptions: readonly string[];
  readonly supportSafetyOptions: readonly string[];
  readonly quickTags: readonly string[];
}

export interface EmotionalTherapySessionFormConfig {
  readonly professionKey: "emotional_therapist";
  readonly professionLabel: "טיפול רגשי";
  readonly title: "תיעוד מפגש יומי - טיפול רגשי";
  readonly sessionSettingOptions: readonly string[];
  readonly expressionMediumOptions: readonly string[];
  readonly frustrationToleranceOptions: readonly string[];
  readonly therapeuticAllianceOptions: readonly string[];
  readonly quickTags: readonly string[];
}

export interface BehaviorAnalysisSessionFormConfig {
  readonly professionKey: "behavior_analyst";
  readonly professionLabel: "ניתוח התנהגות (ABA)";
  readonly title: "תיעוד מפגש יומי - ניתוח התנהגות";
  readonly interventionSettingOptions: readonly string[];
  readonly targetBehaviorFrequencyOptions: readonly string[];
  readonly instructionComplianceOptions: readonly string[];
  readonly replacementBehaviorOptions: readonly string[];
  readonly promptLevelOptions: readonly string[];
  readonly quickTags: readonly string[];
}

export interface ClassTeacherSessionFormConfig {
  readonly professionKey: "class_teacher";
  readonly professionLabel: "חינוך מיוחד והוראה מותאמת";
  readonly title: "תיעוד מפגש יומי - חינוך מיוחד";
  readonly learningSettingOptions: readonly string[];
  readonly executiveFunctioningOptions: readonly string[];
  readonly appliedAccommodationsOptions: readonly string[];
  readonly comprehensionLevelOptions: readonly string[];
  readonly socialParticipationOptions: readonly string[];
  readonly quickTags: readonly string[];
}

type ProfessionSessionSummaryMap = {
  occupational_therapist: OccupationalTherapySessionFormConfig;
  speech_language_pathologist: SpeechLanguageSessionFormConfig;
  physical_therapist: PhysicalTherapySessionFormConfig;
  emotional_therapist: EmotionalTherapySessionFormConfig;
  behavior_analyst: BehaviorAnalysisSessionFormConfig;
  class_teacher: ClassTeacherSessionFormConfig;
};

const sessionOptions = (professionKey: keyof ProfessionSessionSummaryMap, fieldId: string) => {
  const form = PROFESSION_SESSION_FORMS[professionKey];
  return getSessionFormFields(form).find((field) => field.id === fieldId)?.options || [];
};

const sessionQuickTags = (professionKey: keyof ProfessionSessionSummaryMap) =>
  PROFESSION_SESSION_FORMS[professionKey].quickTags || [];

/**
 * Compatibility adapters for older dialog branches are derived from
 * session-form.json, which is the sole source of profession-session options.
 */
export const PROFESSION_SESSION_SUMMARY_FORMS = {
  occupational_therapist: {
    professionKey: "occupational_therapist",
    professionLabel: "ריפוי בעיסוק",
    title: PROFESSION_SESSION_FORMS.occupational_therapist.title,
    sessionSettingOptions: sessionOptions("occupational_therapist", "setting_environment"),
    focusDomainOptions: sessionOptions("occupational_therapist", "focus_domains"),
    sensoryRegulationOptions: sessionOptions("occupational_therapist", "sensory_arousal_state"),
    motorQualityOptions: sessionOptions("occupational_therapist", "motor_quality_and_force"),
    assistanceLevelOptions: sessionOptions("occupational_therapist", "assistance_level"),
    quickTags: sessionQuickTags("occupational_therapist"),
  },
  speech_language_pathologist: {
    professionKey: "speech_language_pathologist",
    professionLabel: "קלינאות תקשורת",
    title: PROFESSION_SESSION_FORMS.speech_language_pathologist.title,
    sessionSettingOptions: sessionOptions("speech_language_pathologist", "setting_environment"),
    communicationModeOptions: sessionOptions("speech_language_pathologist", "communication_mode"),
    languageDomainOptions: sessionOptions("speech_language_pathologist", "language_domains"),
    speechClarityOptions: sessionOptions("speech_language_pathologist", "speech_clarity"),
    cueTypeOptions: sessionOptions("speech_language_pathologist", "cueing_and_support"),
    quickTags: sessionQuickTags("speech_language_pathologist"),
  },
  physical_therapist: {
    professionKey: "physical_therapist",
    professionLabel: "פיזיותרפיה",
    title: PROFESSION_SESSION_FORMS.physical_therapist.title,
    activitySpaceOptions: sessionOptions("physical_therapist", "setting_environment"),
    motorDomainOptions: sessionOptions("physical_therapist", "motor_domains"),
    postureBalanceOptions: sessionOptions("physical_therapist", "posture_balance"),
    enduranceOptions: sessionOptions("physical_therapist", "endurance"),
    supportSafetyOptions: sessionOptions("physical_therapist", "support_safety"),
    quickTags: sessionQuickTags("physical_therapist"),
  },
  emotional_therapist: {
    professionKey: "emotional_therapist",
    professionLabel: "טיפול רגשי",
    title: PROFESSION_SESSION_FORMS.emotional_therapist.title,
    sessionSettingOptions: sessionOptions("emotional_therapist", "setting_environment"),
    expressionMediumOptions: sessionOptions("emotional_therapist", "expression_mediums"),
    frustrationToleranceOptions: sessionOptions("emotional_therapist", "frustration_tolerance"),
    therapeuticAllianceOptions: sessionOptions("emotional_therapist", "therapeutic_alliance"),
    quickTags: sessionQuickTags("emotional_therapist"),
  },
  behavior_analyst: {
    professionKey: "behavior_analyst",
    professionLabel: "ניתוח התנהגות (ABA)",
    title: PROFESSION_SESSION_FORMS.behavior_analyst.title,
    interventionSettingOptions: sessionOptions("behavior_analyst", "setting_environment"),
    targetBehaviorFrequencyOptions: sessionOptions("behavior_analyst", "target_behavior_frequency"),
    instructionComplianceOptions: sessionOptions("behavior_analyst", "behavior_severity_duration"),
    replacementBehaviorOptions: sessionOptions("behavior_analyst", "replacement_behavior"),
    promptLevelOptions: sessionOptions("behavior_analyst", "prompt_level"),
    quickTags: sessionQuickTags("behavior_analyst"),
  },
  class_teacher: {
    professionKey: "class_teacher",
    professionLabel: "חינוך מיוחד והוראה מותאמת",
    title: PROFESSION_SESSION_FORMS.class_teacher.title,
    learningSettingOptions: sessionOptions("class_teacher", "learning_setting"),
    executiveFunctioningOptions: sessionOptions("class_teacher", "executive_functioning"),
    appliedAccommodationsOptions: sessionOptions("class_teacher", "applied_accommodations"),
    comprehensionLevelOptions: sessionOptions("class_teacher", "comprehension_level"),
    socialParticipationOptions: sessionOptions("class_teacher", "social_participation"),
    quickTags: sessionQuickTags("class_teacher"),
  },
} as unknown as ProfessionSessionSummaryMap;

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
  const domains = source.categories.map((domain) => {
    const recommendedForClusters = [...new Set(
      domain.questions.flatMap((question) => question.diagnosisClusters ?? []),
    )];
    return recommendedForClusters.length
      ? { ...domain, recommendedForClusters }
      : domain;
  });
  return {
    professionKey: source.key,
    professionLabel: source.professionLabel,
    aliases: source.aliases,
    domains,
  };
}

export const APP_PROFESSIONS = ROLE_MATCH_ORDER.map((key) => ({
  key,
  label: configs[key].professionLabel,
}));

export const APP_PROFESSION_LABELS = APP_PROFESSIONS.map((item) => item.label);

// Kindergarten teacher is available to self-signup, but stays separate from
// clinician/admin profession selectors and is not a clinical goal-bank role.
export const SELF_SIGNUP_PROFESSION_LABELS = [
  ...APP_PROFESSION_LABELS,
  kindergartenTeacherProfile.professionLabel,
];

/**
 * Private-practice resolver. Unknown roles deliberately receive only the
 * neutral questionnaire, never another profession's questions.
 */
export function getProfessionFormConfig(
  profession?: string | null,
): ProfessionFormConfig {
  const normalized = profession?.trim().toLocaleLowerCase("he-IL");
  if (!normalized) return toFormConfig("generic");

  for (const key of ROLE_MATCH_ORDER) {
    const config = configs[key];
    if (
      normalized === config.key.toLocaleLowerCase("he-IL")
      || config.aliases.some((alias) =>
        normalized.includes(alias.toLocaleLowerCase("he-IL")),
      )
    ) {
      return toFormConfig(key);
    }
  }
  return toFormConfig("generic");
}

/**
 * Organization-only resolver for roles such as the kindergarten teacher.
 */
export function getOrganizationProfessionFormConfig(
  profession?: string | null,
): ProfessionFormConfig {
  const normalized = profession?.trim().toLocaleLowerCase("he-IL");
  if (normalized === "גננת" || normalized === "kindergarten_teacher") {
    return {
      professionKey: kindergartenTeacherProfile.key,
      professionLabel: kindergartenTeacherProfile.professionLabel,
      aliases: kindergartenTeacherProfile.aliases,
      domains: kindergartenTeacherProfile.domains as unknown as readonly DomainSection[],
    };
  }
  return getProfessionFormConfig(profession);
}

export function getProfessionLabel(profession?: string | null): string {
  return getProfessionFormConfig(profession).professionLabel;
}

export function getOccupationalTherapySessionForm(
  profession?: string | null,
): OccupationalTherapySessionFormConfig | null {
  return getProfessionFormConfig(profession).professionKey === "occupational_therapist"
    ? PROFESSION_SESSION_SUMMARY_FORMS.occupational_therapist
    : null;
}

export function getSpeechLanguageSessionForm(
  profession?: string | null,
): SpeechLanguageSessionFormConfig | null {
  return getProfessionFormConfig(profession).professionKey === "speech_language_pathologist"
    ? PROFESSION_SESSION_SUMMARY_FORMS.speech_language_pathologist
    : null;
}

export function getPhysicalTherapySessionForm(
  profession?: string | null,
): PhysicalTherapySessionFormConfig | null {
  return getProfessionFormConfig(profession).professionKey === "physical_therapist"
    ? PROFESSION_SESSION_SUMMARY_FORMS.physical_therapist
    : null;
}

export function getEmotionalTherapySessionForm(
  profession?: string | null,
): EmotionalTherapySessionFormConfig | null {
  return getProfessionFormConfig(profession).professionKey === "emotional_therapist"
    ? PROFESSION_SESSION_SUMMARY_FORMS.emotional_therapist
    : null;
}

export function getBehaviorAnalysisSessionForm(
  profession?: string | null,
): BehaviorAnalysisSessionFormConfig | null {
  return getProfessionFormConfig(profession).professionKey === "behavior_analyst"
    ? PROFESSION_SESSION_SUMMARY_FORMS.behavior_analyst
    : null;
}

export function getClassTeacherSessionForm(
  profession?: string | null,
): ClassTeacherSessionFormConfig | null {
  return getProfessionFormConfig(profession).professionKey === "class_teacher"
    ? PROFESSION_SESSION_SUMMARY_FORMS.class_teacher
    : null;
}

export function getDomainLabelsForAI(profession?: string | null): string {
  return getProfessionFormConfig(profession).domains
    .map(
      (domain, index) =>
        `Domain ${index + 1}: ${domain.labelEn} (${domain.label})`,
    )
    .join("\n");
}
