import { describe, expect, it } from "vitest";
import {
  EDUCATIONAL_SETTINGS,
  getEducationalPlanFamily,
  isTachiBasisCompatible,
  isEducationalSettingType,
  isEducationalSettingTypeList,
  isPrimaryPlanSchemaAvailable,
} from "@workspace/stepup-catalog/educational-settings";

describe("organization educational setting registry", () => {
  it("keeps all setting identifiers and defaults from the user-provided JSON", () => {
    expect(EDUCATIONAL_SETTINGS.map((setting) => setting.id)).toEqual([
      "rehabilitative_daycare",
      "special_ed_kindergarten",
      "special_ed_class_in_regular_school",
      "special_ed_school",
      "mainstream_personal_eligibility",
      "mainstream_institutional_inclusion",
    ]);
    expect(EDUCATIONAL_SETTINGS.map((setting) => setting.default_document_type)).toEqual([
      "TATA_ECOLOGICAL",
      "TALA",
      "TALA_WITH_INCLUSION",
      "TALA",
      "TACHI_STATUTORY",
      "TACHI_INCLUSION_BASKET",
    ]);
    expect(EDUCATIONAL_SETTINGS.map((setting) => setting.default_environments_preset)).toEqual([
      "daycare_0_to_3",
      "kindergarten_3_to_6",
      "school_special_class",
      "special_ed_school_full",
      "mainstream_k12",
      "mainstream_k12",
    ]);
  });

  it("routes only the approved kindergarten TALA and TAHI schemas to live forms", () => {
    expect(getEducationalPlanFamily("special_ed_kindergarten")).toBe("tala_shared");
    expect(getEducationalPlanFamily("mainstream_personal_eligibility")).toBe("tachi");
    expect(getEducationalPlanFamily("mainstream_institutional_inclusion")).toBe("tachi");
    expect(isPrimaryPlanSchemaAvailable("special_ed_kindergarten")).toBe(true);
    expect(isPrimaryPlanSchemaAvailable("mainstream_institutional_inclusion")).toBe(true);
    expect(isPrimaryPlanSchemaAvailable("rehabilitative_daycare")).toBe(false);
    expect(isPrimaryPlanSchemaAvailable("special_ed_class_in_regular_school")).toBe(false);
    expect(isPrimaryPlanSchemaAvailable("special_ed_school")).toBe(false);
    expect(isEducationalSettingType("unknown")).toBe(false);
    expect(isEducationalSettingTypeList(["special_ed_kindergarten", "mainstream_personal_eligibility"])).toBe(true);
    expect(isEducationalSettingTypeList([])).toBe(false);
    expect(isEducationalSettingTypeList(["special_ed_kindergarten", "special_ed_kindergarten"])).toBe(false);
    expect(isEducationalSettingTypeList(["unknown"])).toBe(false);
  });

  it("keeps personal statutory eligibility distinct from an institutional inclusion basket", () => {
    expect(isTachiBasisCompatible("mainstream_personal_eligibility", "ועדת זכאות ואפיון")).toBe(true);
    expect(isTachiBasisCompatible("mainstream_personal_eligibility", "צוות רב-מקצועי מוסדי (סל הכלה והשתלבות)")).toBe(false);
    expect(isTachiBasisCompatible("mainstream_institutional_inclusion", "צוות רב-מקצועי מוסדי (סל הכלה והשתלבות)")).toBe(true);
    expect(isTachiBasisCompatible("mainstream_institutional_inclusion", "ועדת זכאות ואפיון")).toBe(false);
    expect(isTachiBasisCompatible("mainstream_personal_eligibility", "")).toBe(true);
  });
});
