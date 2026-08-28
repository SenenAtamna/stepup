import { describe, expect, it } from "vitest";
import {
  displayClinicalText,
  displayGoalCategory,
  displayGoalText,
} from "@/utils/goal-bank";

describe("therapist-facing goal labels", () => {
  it("removes English abbreviations from goal descriptions", () => {
    expect(displayGoalText("שיפור תבנית ההליכה (Gait cycle) וסימטריה")).toBe(
      "שיפור תבנית ההליכה (מחזור ההליכה) וסימטריה",
    );
    expect(displayGoalText("שימוש עצמאי בתקשורת תפקודית (FCT) להבעת צורך")).toBe(
      "שימוש עצמאי בתקשורת תפקודית להבעת צורך",
    );
  });

  it("translates clinical terms used in the intake questionnaire", () => {
    expect(displayClinicalText("מערכת AAC (ממוחשבת, לוח, PECS)")).toBe(
      "מערכת תקשורת תומכת וחליפית (ממוחשבת, לוח, מערכת תקשורת באמצעות תמונות)",
    );
    expect(
      displayClinicalText("אילו גורמים קודמים (antecedents) נצפו?"),
    ).toBe("אילו גורמים קודמים (גורמים מקדימים) נצפו?");
  });

  it("uses Hebrew category labels", () => {
    expect(displayGoalCategory("עצמאות (ADL)")).toBe(
      "עצמאות ומיומנויות חיים יומיומיות",
    );
    expect(displayGoalCategory("תקשורת פרגמטית")).toBe("תקשורת פרגמטית");
  });
});