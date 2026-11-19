import source from "./educational-settings.v1.json";

export const EDUCATIONAL_SETTINGS = source.setting_types;
export type EducationalSettingType = (typeof EDUCATIONAL_SETTINGS)[number]["id"];
export type EducationalPlanFamily = "tata_ecological" | "tala_shared" | "tala_with_inclusion" | "tachi";
export type ChildActiveTrack = "ecological_tala" | "tachi";

const PLAN_FAMILY_BY_DOCUMENT_TYPE: Record<string, EducationalPlanFamily> = {
  TATA_ECOLOGICAL: "tata_ecological",
  TALA: "tala_shared",
  TALA_WITH_INCLUSION: "tala_with_inclusion",
  TACHI_STATUTORY: "tachi",
  TACHI_INCLUSION_BASKET: "tachi",
};

export function isEducationalSettingType(value: unknown): value is EducationalSettingType {
  return typeof value === "string" && EDUCATIONAL_SETTINGS.some((setting) => setting.id === value);
}

export function isEducationalSettingTypeList(value: unknown): value is EducationalSettingType[] {
  return Array.isArray(value)
    && value.length > 0
    && value.length <= EDUCATIONAL_SETTINGS.length
    && new Set(value).size === value.length
    && value.every(isEducationalSettingType);
}

export function getEducationalSetting(value: unknown) {
  return isEducationalSettingType(value)
    ? EDUCATIONAL_SETTINGS.find((setting) => setting.id === value) ?? null
    : null;
}

export function getEducationalPlanFamily(value: unknown): EducationalPlanFamily | null {
  const setting = getEducationalSetting(value);
  return setting ? PLAN_FAMILY_BY_DOCUMENT_TYPE[setting.default_document_type] ?? null : null;
}

export function getDefaultChildActiveTrack(value: unknown): ChildActiveTrack {
  return getEducationalPlanFamily(value) === "tachi" ? "tachi" : "ecological_tala";
}

export function isChildActiveTrack(value: unknown): value is ChildActiveTrack {
  return value === "ecological_tala" || value === "tachi";
}

export function getChildActiveTrackLabel(value: unknown): string {
  return value === "tachi" ? "תח״י" : "תל״א משותפת";
}

/**
 * These are the plan forms currently represented by approved JSON schemas.
 * Settings without a matching schema stay selectable but cannot start a
 * primary plan until their questionnaire is supplied and reviewed.
 */
export function isPrimaryPlanSchemaAvailable(value: unknown): boolean {
  const family = getEducationalPlanFamily(value);
  if (family === "tachi") return true;
  // The currently approved shared TALA form and environment list are for
  // special-education kindergartens; school/daycare presets need their own JSON.
  return value === "special_ed_kindergarten" && family === "tala_shared";
}

/** Reject conflicting declared evidence without inferring eligibility from a blank answer. */
export function isTachiBasisCompatible(settingType: unknown, basis: unknown): boolean {
  if (basis === "" || basis === null || basis === undefined) return true;
  if (typeof basis !== "string") return false;
  if (basis === "לא תועד") return true;
  if (settingType === "mainstream_personal_eligibility") {
    return basis === "ועדת זכאות ואפיון" || basis === "המשך זכאות משנה קודמת";
  }
  if (settingType === "mainstream_institutional_inclusion") {
    return basis === "צוות רב-מקצועי מוסדי (סל הכלה והשתלבות)";
  }
  return false;
}
