import { describe, expect, it, vi } from "vitest";
import {
  displayClinicalText,
  displayDomainLabel,
  displayGoalCategory,
  displayGoalText,
  fetchGoalBankFromDB,
  getGoalBankForProfession,
  searchGoalBank,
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
    expect(displayGoalCategory("motor_fine")).toBe("מוטוריקה עדינה");
    expect(displayGoalCategory("sensory")).toBe("עיבוד חושי");
  });

  it("translates questionnaire domain identifiers and English labels for display", () => {
    expect(displayDomainLabel("motor_gross")).toBe("מוטוריקה גסה");
    expect(displayDomainLabel("sensory")).toBe("עיבוד חושי");
    expect(displayDomainLabel("Social Participation and Play")).toBe(
      "השתתפות חברתית ומשחק",
    );
  });

  it("searches all categories in the selected profession's bank", () => {
    const bank = getGoalBankForProfession("קלינאית תקשורת");
    const results = searchGoalBank(bank, "  מובנות הדיבור  ");

    expect(results).toEqual([
      {
        category: "דיבור ומבנה",
        goal: "שיפור מובנות הדיבור בשיח ספונטני",
      },
    ]);
    expect(results.every(({ category }) => category in bank)).toBe(true);
  });

  it("does not assign a clinician goal bank to the kindergarten teacher", () => {
    expect(getGoalBankForProfession("גננת")).toEqual({});
    expect(getGoalBankForProfession("kindergarten_teacher")).toEqual({});
  });

  it("does not query clinical goal-bank rows for the kindergarten teacher", async () => {
    const from = vi.fn();
    await expect(fetchGoalBankFromDB({ from } as any, "גננת")).resolves.toEqual({});
    expect(from).not.toHaveBeenCalled();
  });
});