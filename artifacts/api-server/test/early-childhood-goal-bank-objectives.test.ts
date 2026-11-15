import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const PROFESSION_KEYS = [
  "special_ed",
  "speech_language_pathologist",
  "occupational_therapist",
  "physical_therapist",
  "emotional_therapist",
  "behavior_analyst",
] as const;

const goalBankMigration = readFileSync(
  new URL(
    "../../../supabase/migrations/20261115120000_approve_early_childhood_goal_bank_objectives.sql",
    import.meta.url,
  ),
  "utf8",
);
const kindergartenGoals = JSON.parse(
  readFileSync(
    new URL(
      "../../../lib/stepup-catalog/resources/professions/kindergarten_teacher/ecological-approved-goals.json",
      import.meta.url,
    ),
    "utf8",
  ),
);

describe("approved early-childhood goal-bank objectives", () => {
  it("keeps each profession's reviewed goals separate and matches the production migration", () => {
    const professionSources = PROFESSION_KEYS.map((professionKey) =>
      JSON.parse(
        readFileSync(
          new URL(
            `../../../lib/stepup-catalog/resources/professions/${professionKey}/goal-bank-ages-3-6.json`,
            import.meta.url,
          ),
          "utf8",
        ),
      ),
    );
    const sourceGoals = professionSources.flatMap((source) => {
      expect(source.approval_status).toBe("user_approved_clinical_review");
      expect(source.age_scope).toEqual({ min: 3, max: 6 });
      expect(source.goals.length).toBeGreaterThan(0);
      for (const goal of source.goals) {
        expect(goal.profession_key).toBe(source.profession_key);
        expect(goal.short_term_objectives).toHaveLength(2);
        for (const objective of goal.short_term_objectives) {
          expect(objective.objective.trim()).not.toBe("");
          expect(objective.success_indicator).toContain("ב־");
          expect(objective.success_indicator).toContain("עד הערכת אמצע שנה (ינואר 2027)");
        }
      }
      return source.goals;
    });
    const payload = /\$approved_data\$([\s\S]*?)\$approved_data\$::jsonb/.exec(
      goalBankMigration,
    )?.[1];

    expect(payload).toBeDefined();
    expect(JSON.parse(payload!)).toEqual(
      sourceGoals.map((goal) => ({
        profession_key: goal.profession_key,
        profession_label: goal.profession_label,
        category: goal.category,
        category_he: goal.category_he,
        base_goal: goal.base_goal,
        goal_he: goal.goal_he,
        target_age_min: goal.target_age_min,
        target_age_max: goal.target_age_max,
        short_term_objectives: goal.short_term_objectives,
      })),
    );
    expect(sourceGoals).toHaveLength(26);
    expect(sourceGoals.reduce((count, goal) => count + goal.short_term_objectives.length, 0))
      .toBe(52);
  });

  it("keeps kindergarten goals complete and removes school terminology from displayed preschool wording", () => {
    expect(kindergartenGoals.goals).toHaveLength(7);
    const schoolTerms = /(בית\s*ספר|כיתה|מורה|שיעור|תלמיד|school|classroom|teacher|lesson)/iu;
    const displayedText = [
      ...PROFESSION_KEYS.flatMap((professionKey) => {
        const source = JSON.parse(
          readFileSync(
            new URL(
              `../../../lib/stepup-catalog/resources/professions/${professionKey}/goal-bank-ages-3-6.json`,
              import.meta.url,
            ),
            "utf8",
          ),
        );
        return source.goals.flatMap((goal: any) => [
          goal.category_he,
          goal.goal_he,
          ...goal.short_term_objectives.flatMap((objective: any) => [
            objective.objective,
            objective.success_indicator,
          ]),
        ]);
      }),
      ...kindergartenGoals.goals.flatMap((goal: any) => [
        goal.domain,
        goal.goal,
        ...goal.objectives,
        ...(Array.isArray(goal.indicators) ? goal.indicators : [goal.indicators]),
      ]),
    ];

    expect(displayedText.filter((text) => schoolTerms.test(text))).toEqual([]);
    expect(
      kindergartenGoals.goals.filter(
        (goal: any) => !goal.objectives?.length || !goal.indicators?.length,
      ),
    ).toEqual([]);
  });
});
