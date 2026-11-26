import { resolveClinicalAgeFromProfile } from "./clinical-age";

export const WORKSHEET_PROFILE_STATUS_FIELDS = [
  "sensory_status",
  "motor_gross_status",
  "motor_fine_status",
  "social_status",
  "cognitive_status",
  "adl_status",
] as const;

export function hasCompleteWorksheetProfile(
  child: Record<string, unknown>,
): boolean {
  const hasAge = resolveClinicalAgeFromProfile(child).age !== null;
  const completedAreas = WORKSHEET_PROFILE_STATUS_FIELDS.filter((field) =>
    typeof child[field] === "string" && Boolean((child[field] as string).trim()),
  ).length;

  return hasAge && completedAreas >= 3;
}
