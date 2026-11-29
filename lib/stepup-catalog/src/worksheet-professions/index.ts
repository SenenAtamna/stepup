import { BEHAVIOR_ANALYSIS_WORKSHEETS } from "./behavior-analysis";
import { EMOTIONAL_THERAPY_WORKSHEETS } from "./emotional-therapy";
import { KINDERGARTEN_TEACHER_WORKSHEETS } from "./kindergarten-teacher";
import { OCCUPATIONAL_THERAPY_WORKSHEETS } from "./occupational-therapy";
import { PHYSICAL_THERAPY_WORKSHEETS } from "./physical-therapy";
import { SPECIAL_EDUCATION_WORKSHEETS } from "./special-education";
import { SPEECH_LANGUAGE_PATHOLOGY_WORKSHEETS } from "./speech-language-pathology";
export {
  buildTracingWorksheetArtwork,
  getTracingWorksheetTracks,
  type TracingWorksheetTrack,
} from "./tracing-artwork";
import {
  WORKSHEET_PROFESSION_KEYS,
  type WorksheetDifficulty,
  type WorksheetGoalForMatching,
  type WorksheetImageSpec,
  type WorksheetProfessionKey,
  type WorksheetProfessionModule,
} from "./types";

export * from "./types";

export const WORKSHEET_PROFESSION_MODULES: Readonly<
  Record<WorksheetProfessionKey, WorksheetProfessionModule>
> = {
  occupational_therapy: OCCUPATIONAL_THERAPY_WORKSHEETS,
  speech_language_pathology: SPEECH_LANGUAGE_PATHOLOGY_WORKSHEETS,
  physical_therapy: PHYSICAL_THERAPY_WORKSHEETS,
  emotional_therapy: EMOTIONAL_THERAPY_WORKSHEETS,
  behavior_analysis: BEHAVIOR_ANALYSIS_WORKSHEETS,
  special_education: SPECIAL_EDUCATION_WORKSHEETS,
  kindergarten_teacher: KINDERGARTEN_TEACHER_WORKSHEETS,
};

const PROFESSION_ALIASES: Readonly<Record<WorksheetProfessionKey, readonly string[]>> = {
  occupational_therapy: [
    "occupational_therapist", "occupational therapist", "occupational therapy", "ריפוי בעיסוק",
    "מרפאה בעיסוק", "מרפא בעיסוק",
  ],
  speech_language_pathology: [
    "speech_language_pathologist", "speech_language_therapist", "speech_language_therapy",
    "speech-language pathology", "קלינאות תקשורת", "קלינאית תקשורת", "קלינאי תקשורת",
  ],
  physical_therapy: [
    "physical_therapist", "physical therapy", "physiotherapy", "פיזיותרפיה", "פיזיותרפיסט",
  ],
  emotional_therapy: [
    "emotional_therapist", "emotional therapy", "psychologist", "psychology",
    "טיפול רגשי", "פסיכולוגיה", "פסיכולוג",
  ],
  behavior_analysis: [
    "behavior_analyst", "behavioral_analyst", "aba", "ניתוח התנהגות", "מנתח התנהגות",
    "מנתח/ת התנהגות",
  ],
  special_education: [
    "special_ed", "special_education_teacher", "class_teacher", "education",
    "חינוך מיוחד", "חינוך (חינוך מיוחד)", "חינוך מיוחד והוראה מותאמת", "הוראה מותאמת", "מחנכת", "מחנך",
  ],
  kindergarten_teacher: ["kindergarten", "גננת", "גנן"],
};

function normalizeProfessionText(value: string): string {
  return value.normalize("NFC").trim().toLocaleLowerCase().replace(/[\s-]+/g, "_");
}

export function resolveWorksheetProfession(value: unknown): WorksheetProfessionKey | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const normalized = normalizeProfessionText(value);
  return WORKSHEET_PROFESSION_KEYS.find((key) =>
    normalized === key || PROFESSION_ALIASES[key].some(
      (alias) => normalized === normalizeProfessionText(alias),
    ),
  ) || null;
}

export function getWorksheetProfessionModule(
  profession: unknown,
): WorksheetProfessionModule | null {
  const key = resolveWorksheetProfession(profession);
  return key ? WORKSHEET_PROFESSION_MODULES[key] : null;
}

function normalizedText(value: unknown): string {
  return typeof value === "string"
    ? value.normalize("NFC").toLocaleLowerCase("he").trim()
    : "";
}

export function getWorksheetGoalTemplateIds(
  profession: unknown,
  goal: WorksheetGoalForMatching,
): readonly string[] {
  const module = getWorksheetProfessionModule(profession);
  if (!module || module.implementation !== "implemented") return [];
  const category = normalizedText(goal.category);
  const description = normalizedText(goal.description);
  const matchingMappings = module.goalMappings.filter((mapping) =>
    mapping.categories.some((value) => normalizedText(value) === category) ||
    mapping.phrases.some((phrase) => description.includes(normalizedText(phrase))),
  );
  return [...new Set(matchingMappings.flatMap((mapping) => mapping.templateIds))];
}

export function selectFirstPreferredWorksheetTemplate(
  preferredTemplateIds: readonly string[],
  availableTemplateIds: readonly string[],
): string | undefined {
  const available = new Set(availableTemplateIds);
  return preferredTemplateIds.find((templateId) => available.has(templateId));
}

export function isWorksheetTemplateCompatibleForProfession(
  profession: unknown,
  templateId: string,
  goal: WorksheetGoalForMatching,
): boolean {
  return getWorksheetGoalTemplateIds(profession, goal).includes(templateId);
}

export function getWorksheetInterestFallbackTemplateId(
  profession: unknown,
  interestId: string,
): string | null {
  const module = getWorksheetProfessionModule(profession);
  if (!module || module.implementation !== "implemented") return null;
  return module.interestFallbackTemplateIds[interestId] || null;
}

export function getWorksheetDifficultyForAge(age: number): WorksheetDifficulty {
  if (age <= 6) return "easy";
  if (age <= 9) return "medium";
  return "challenge";
}

export function buildWorksheetImageSpec(input: {
  profession: unknown;
  templateId: string;
  difficulty: WorksheetDifficulty;
  interestId?: string;
}): WorksheetImageSpec | null {
  const module = getWorksheetProfessionModule(input.profession);
  if (
    !module ||
    module.implementation !== "implemented" ||
    !module.templateIds.includes(input.templateId)
  ) {
    return null;
  }

  const interest = input.interestId ? module.interestThemes[input.interestId] : undefined;
  if (input.interestId && !interest) return null;
  const complexity = {
    easy: "Use very few large elements and wide paths.",
    medium: "Use a moderate number of elements and clear visual grouping.",
    challenge: "Add modest complexity while keeping the activity solvable and uncluttered.",
  }[input.difficulty];
  const interestDirection = interest
    ? `Optional theme: ${interest.visualCue}. Keep it secondary to the ${module.key.replaceAll("_", " ")} task.`
    : "Do not add an interest theme unless one is explicitly selected.";
  const templateDirection = module.imageDirections?.[input.templateId];
  const prompt = [
    module.imageStyle,
    `Worksheet activity identifier: ${input.templateId}.`,
    templateDirection,
    complexity,
    interestDirection,
    ...module.imageSafety,
  ].join(" ");
  return {
    professionKey: module.key,
    templateId: input.templateId,
    difficulty: input.difficulty,
    ...(interest ? { interestId: input.interestId } : {}),
    prompt,
    altDescription: [
      `${module.label} visual worksheet`,
      `activity ${input.templateId}`,
      `${input.difficulty} difficulty`,
      interest ? `optional theme ${interest.label}` : undefined,
    ].filter(Boolean).join("; "),
  };
}
