export type AdaptiveSupportLevel = "full" | "partial" | "independent";
export type AdaptiveDifficultyLevel = "foundation" | "standard" | "challenge";
export type AdaptiveOutcome = "achieved" | "in_progress" | "needs_more_practice";

const SUPPORT_LEVELS: readonly AdaptiveSupportLevel[] = ["full", "partial", "independent"];
const DIFFICULTY_LEVELS: readonly AdaptiveDifficultyLevel[] = ["foundation", "standard", "challenge"];

function indexOf<T extends string>(levels: readonly T[], value: string): number {
  const index = levels.indexOf(value as T);
  return Math.max(0, index);
}

export function deriveAdaptiveAdjustment(
  outcome: AdaptiveOutcome,
  actualSupport: AdaptiveSupportLevel,
  difficulty: AdaptiveDifficultyLevel,
): { support: AdaptiveSupportLevel; difficulty: AdaptiveDifficultyLevel; message: string } {
  const supportIndex = indexOf(SUPPORT_LEVELS, actualSupport);
  const difficultyIndex = indexOf(DIFFICULTY_LEVELS, difficulty);
  if (outcome === "achieved") {
    return {
      support: SUPPORT_LEVELS[Math.min(SUPPORT_LEVELS.length - 1, supportIndex + 1)],
      difficulty: DIFFICULTY_LEVELS[Math.min(DIFFICULTY_LEVELS.length - 1, difficultyIndex + 1)],
      message: "המטרה הושגה: מוצע להעלות בהדרגה את רמת האתגר ולהפחית תיווך, באישור המטפלת.",
    };
  }
  if (outcome === "needs_more_practice") {
    return {
      support: SUPPORT_LEVELS[Math.max(0, supportIndex - 1)],
      difficulty: DIFFICULTY_LEVELS[Math.max(0, difficultyIndex - 1)],
      message: "נדרש תרגול נוסף: מוצע להקל מעט את המשימה ולהוסיף תיווך, באישור המטפלת.",
    };
  }
  return {
    support: actualSupport,
    difficulty,
    message: "נראית התקדמות: מוצע לגוון את הפעילות ולשמור כרגע על רמת הקושי והתיווך, באישור המטפלת.",
  };
}

export function canUseOrganizationGoalForProfession(input: {
  declaredProfessionKey?: string | null;
  currentProfessionKey: string;
  ownerTherapistId?: string | null;
  createdBy?: string | null;
  currentTherapistId: string;
}): boolean {
  if (input.declaredProfessionKey) {
    return input.declaredProfessionKey === input.currentProfessionKey;
  }
  return input.ownerTherapistId === input.currentTherapistId
    && input.createdBy === input.currentTherapistId;
}
