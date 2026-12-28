import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  displayClinicalText,
  displayDomainLabel,
  displayGoalCategory,
  displayGoalText,
  fetchGoalBankFromDB,
  getGoalBankForProfession,
  searchGoalBank,
} from "@/utils/goal-bank";

const fakeSupabase = (from: unknown) => ({ from } as unknown as SupabaseClient);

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

  it("shows only the separate approved kindergarten goals", () => {
    const kindergartenBank = getGoalBankForProfession("גננת", 5);
    const goals = Object.values(kindergartenBank).flat();

    expect(goals).toHaveLength(10);
    expect(goals).toContain(
      "השתתפות במשחק, בקבוצה ובפעילויות הגן",
    );
    expect(goals).not.toContain(
      "ישתתף במפגש קבוצתי קצר בגן בעזרת תמיכה חזותית ובדרך השתתפות הנוחה לו, ויגיב לתוכן המפגש.",
    );
    expect(goals).not.toContain("שיפור מובנות הדיבור בשיח ספונטני");
    expect(getGoalBankForProfession("kindergarten_teacher", 5)).toEqual(kindergartenBank);
    expect(getGoalBankForProfession("גננת", 7)).toEqual({});
  });

  it("combines the existing kindergarten bank with the approved profile goals", async () => {
    let builder: {
      select: () => typeof builder;
      in: () => typeof builder;
      then: (resolve: (value: unknown) => unknown) => Promise<unknown>;
    };
    builder = {
      select: () => builder,
      in: () => builder,
      then: (resolve) => Promise.resolve({ data: [], error: null }).then(resolve),
    };
    const from = vi.fn(() => builder);
    const goals = await fetchGoalBankFromDB(fakeSupabase(from), "גננת", 5);
    const options = Object.values(goals).flat();
    expect(options).toHaveLength(14);
    expect(options.every((option) => Boolean(option.description))).toBe(true);
    expect(options.some((option) =>
      option.suggestedObjectives?.some((objective) => objective.startsWith("ישתתף")),
    )).toBe(true);
    expect(from).toHaveBeenCalledOnce();
  });

  it("does not duplicate an existing kindergarten database goal when merging catalogs", async () => {
    const existing = getGoalBankForProfession("גננת", 5);
    const firstEntry = Object.entries(existing)[0];
    if (!firstEntry) throw new Error("Expected the existing kindergarten goal bank.");
    const [category, categoryGoals] = firstEntry;
    const base_goal = categoryGoals[0];
    if (!base_goal) throw new Error("Expected an age-eligible kindergarten goal.");
    type MockGoalBankQueryBuilder = {
      select: () => MockGoalBankQueryBuilder;
      in: () => MockGoalBankQueryBuilder;
      then: (resolve: (value: unknown) => unknown) => Promise<unknown>;
    };
    let builder: MockGoalBankQueryBuilder;
    builder = {
      select: () => builder,
      in: () => builder,
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({
        data: [{
          profession: "גננת",
          category,
          base_goal,
          age_min: 3,
          age_max: 6,
        }],
        error: null,
      }).then(resolve),
    };
    const from = vi.fn(() => builder);
    const goals = await fetchGoalBankFromDB(fakeSupabase(from), "גננת", 5);
    const flattened = Object.values(goals).flat();

    expect(from).toHaveBeenCalledOnce();
    expect(flattened).toHaveLength(14);
    expect(goals[category]?.filter((goal) => goal.description === base_goal)).toHaveLength(1);
    expect(goals[category]?.find((goal) => goal.description === base_goal)?.suggestedObjectives)
      .toContain("ישתתף במפגש קבוצתי קצר בגן בעזרת תמיכה חזותית ובדרך השתתפות הנוחה לו, ויגיב לתוכן המפגש.");
  });

  it("requires age before querying an age-banded approved bank", async () => {
    const from = vi.fn();
    expect(await fetchGoalBankFromDB(fakeSupabase(from), "טיפול רגשי")).toEqual({});
    expect(from).not.toHaveBeenCalled();
  });
});