import { resolveClinicalAgeFromProfile } from "./clinical-age";
import {
  hasCompleteSelectedDomains,
  hasLegacyFunctionalProfile,
  readSelectedDomainIdsFromProfile,
} from "./clinical-domain-selection";

export function hasCompleteWorksheetProfile(
  child: Record<string, unknown>,
  profession?: string,
): boolean {
  const hasAge = resolveClinicalAgeFromProfile(child).age !== null;
  if (!hasAge) return false;
  const selectedDomainIds = readSelectedDomainIdsFromProfile(child);
  if (selectedDomainIds !== null) {
    return Boolean(
      profession &&
      hasCompleteSelectedDomains(child, profession, selectedDomainIds),
    );
  }
  return hasLegacyFunctionalProfile(child);
}
