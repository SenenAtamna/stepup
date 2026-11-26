export const WORKSHEET_PROFESSION_KEYS = [
  "occupational_therapy",
  "speech_language_pathology",
  "physical_therapy",
  "emotional_therapy",
  "behavior_analysis",
  "special_education",
  "kindergarten_teacher",
] as const;

export type WorksheetProfessionKey = (typeof WORKSHEET_PROFESSION_KEYS)[number];
export type WorksheetDifficulty = "easy" | "medium" | "challenge";

export interface WorksheetGoalMapping {
  id: string;
  categories: readonly string[];
  phrases: readonly string[];
  templateIds: readonly string[];
  sources: readonly string[];
}

export interface WorksheetInterestTheme {
  label: string;
  visualCue: string;
}

export interface WorksheetProfessionModule {
  key: WorksheetProfessionKey;
  label: string;
  implementation: "implemented" | "placeholder";
  templateIds: readonly string[];
  templateTitles?: Readonly<Record<string, string>>;
  templateSkills?: Readonly<Record<string, string>>;
  templateInstructions?: Readonly<Record<string, string>>;
  defaultFallbackTemplateId: string | null;
  goalMappings: readonly WorksheetGoalMapping[];
  interestThemes: Readonly<Record<string, WorksheetInterestTheme>>;
  interestFallbackTemplateIds: Readonly<Record<string, string>>;
  imageStyle: string;
  imageSafety: readonly string[];
  imageDirections?: Readonly<Record<string, string>>;
}

export interface WorksheetGoalForMatching {
  category?: unknown;
  description?: unknown;
}

export interface WorksheetImageSpec {
  professionKey: WorksheetProfessionKey;
  templateId: string;
  difficulty: WorksheetDifficulty;
  interestId?: string;
  prompt: string;
  altDescription: string;
}
