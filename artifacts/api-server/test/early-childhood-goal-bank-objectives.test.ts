import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const TEST_SUPABASE_URL = process.env.SUPABASE_TEST_URL ?? "";
const TEST_SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const DESIGNATED_TEST_PROJECT_REF = process.env.SUPABASE_TEST_PROJECT_REF ?? "";
const APPLICATION_SUPABASE_URL =
  process.env.SUPABASE_PRODUCTION_URL ?? process.env.VITE_SUPABASE_URL ?? "";
const hasIsolatedTestSupabase = Boolean(
  TEST_SUPABASE_URL
  && TEST_SUPABASE_SERVICE_ROLE_KEY
  && DESIGNATED_TEST_PROJECT_REF
  && APPLICATION_SUPABASE_URL,
);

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
const kindergartenGoalBankMigration = readFileSync(
  new URL(
    "../../../supabase/migrations/20261115200336_mirror_kindergarten_goals_to_goal_bank.sql",
    import.meta.url,
  ),
  "utf8",
);
const goalBankExpansionMigration = readFileSync(
  new URL(
    "../../../supabase/migrations/20261115210000_expand_early_childhood_goal_bank_ages_3_6.sql",
    import.meta.url,
  ),
  "utf8",
);
const strategyNormalizationMigration = readFileSync(
  new URL(
    "../../../supabase/migrations/20261115220000_neutralize_preschool_goal_strategy.sql",
    import.meta.url,
  ),
  "utf8",
);
const legacyPhysicalTherapyCategory = "ניידות, יציבות ומדרגות במרחב בית הספר";
const normalizedPhysicalTherapyGoals = new Set([
  "מעבר מעלייה בצעד רודף לעלייה לסירוגין, תוך הפחתה הדרגתית של תמיכת המעקה רק לפי היכולת והערכת הבטיחות",
  "שיפור תגובות שיווי משקל והגנה בעת הפרעה ליציבה",
]);

describe("approved early-childhood goal-bank objectives", () => {
  it("keeps each profession's reviewed goals separate and matches the production migration", () => {
    const futureVerbStart = /^(?:(?:התלמיד(?:\/ה)?|הילד(?:\/ה)?)\s+)?(?:יבצע|תבצע|ילמד|תלמד|ישתתף|תשתתף|יזהה|תזהה|יבקש|תבקש|יעבור|תעבור|יביע|תביע|יפנה|תפנה|יבחר|תבחר|ישתמש|תשתמש|ישלים|תשלים|יתכנן|תתכנן)/u;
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
        expect(goal.base_goal).not.toMatch(futureVerbStart);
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
        category:
          goal.profession_key === "physical_therapist" &&
          normalizedPhysicalTherapyGoals.has(goal.base_goal)
            ? legacyPhysicalTherapyCategory
            : goal.category,
        category_he: goal.category_he,
        base_goal: goal.base_goal,
        goal_he: goal.goal_he,
        target_age_min: goal.target_age_min,
        target_age_max: goal.target_age_max,
        short_term_objectives: goal.short_term_objectives,
      })),
    );
    const approvedPayload = JSON.parse(payload!);
    expect(approvedPayload).toHaveLength(sourceGoals.length);
    expect(
      approvedPayload.reduce(
        (count: number, goal: any) => count + goal.short_term_objectives.length,
        0,
      ),
    ).toBe(
      sourceGoals.reduce((count, goal) => count + goal.short_term_objectives.length, 0),
    );
  });

  it("keeps kindergarten goals complete and removes school terminology from displayed preschool wording", () => {
    expect(kindergartenGoals.goals).toHaveLength(9);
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
          goal.category,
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
        ...(goal.objective_success_criteria ?? []),
        ...(Array.isArray(goal.indicators) ? goal.indicators : [goal.indicators]),
      ]),
    ];

    expect(displayedText.filter((text) => schoolTerms.test(text))).toEqual([]);
    expect(
      kindergartenGoals.goals.filter(
        (goal: any) =>
          !goal.objectives?.length ||
          !goal.indicators?.length ||
          goal.objective_success_criteria?.length !== goal.objectives.length ||
          goal.objective_success_criteria.some((criterion: string) => !criterion.trim()),
      ),
    ).toEqual([]);
  });

  it("mirrors the full kindergarten source records without inventing objective indicators", () => {
    const payload = /\$approved_kindergarten_goals\$([\s\S]*?)\$approved_kindergarten_goals\$::jsonb/.exec(
      kindergartenGoalBankMigration,
    )?.[1];
    expect(payload).toBeDefined();
    const migrationGoals = JSON.parse(payload!);
    const originalGoals = kindergartenGoals.goals
      .filter((goal: any) => /^kt_goal_0[1-7]$/.test(goal.id))
      .map(({ objective_success_criteria, ...goal }: any) => goal);
    expect(migrationGoals).toEqual(originalGoals);
    expect(migrationGoals).toHaveLength(7);
    expect(
      migrationGoals.reduce((total: number, goal: any) => total + goal.objectives.length, 0),
    ).toBe(14);
    expect(kindergartenGoalBankMigration).toContain("ADD COLUMN IF NOT EXISTS approved_source_json JSONB");
  });

  it("expands each profession separately and gives every new objective its own criterion", () => {
    const additionsPayload = /\$goal_additions\$([\s\S]*?)\$goal_additions\$::jsonb/.exec(
      goalBankExpansionMigration,
    )?.[1];
    const updatesPayload = /\$goal_updates\$([\s\S]*?)\$goal_updates\$::jsonb/.exec(
      goalBankExpansionMigration,
    )?.[1];
    expect(additionsPayload).toBeDefined();
    expect(updatesPayload).toBeDefined();
    const additions = JSON.parse(additionsPayload!);
    const updates = JSON.parse(updatesPayload!);
    expect(additions).toHaveLength(14);
    expect(updates).toHaveLength(7);
    expect(additions.reduce(
      (count: number, goal: any) => count + goal.short_term_objectives.length,
      0,
    )).toBe(28);
    expect(updates.reduce(
      (count: number, goal: any) => count + goal.short_term_objectives.length,
      0,
    )).toBe(14);
    expect(
      Object.fromEntries(
        [...new Set(additions.map((goal: any) => goal.profession))].map((profession) => [
          profession,
          additions.filter((goal: any) => goal.profession === profession).length,
        ]),
      ),
    ).toEqual({
      "גננת": 2,
      "חינוך מיוחד": 2,
      "ריפוי בעיסוק": 2,
      "קלינאות תקשורת": 2,
      "פיזיותרפיה": 2,
      "טיפול רגשי": 2,
      "מנתח/ת התנהגות": 2,
    });
    for (const goal of [...additions, ...updates]) {
      expect(goal.short_term_objectives).toHaveLength(2);
      expect(goal.short_term_objectives.every(
        (objective: any) =>
          typeof objective.objective === "string" &&
          objective.objective.trim() &&
          typeof objective.success_indicator === "string" &&
          objective.success_indicator.trim() &&
          objective.success_indicator.includes("עד הערכת אמצע שנה (ינואר 2027)"),
      )).toBe(true);
    }
    const visibleText = additions.flatMap((goal: any) => [
      goal.category,
      goal.category_he,
      goal.base_goal,
      goal.goal_he,
      ...goal.short_term_objectives.flatMap((objective: any) => [
        objective.objective,
        objective.success_indicator,
      ]),
    ]);
    expect(visibleText.join(" ")).not.toMatch(
      /(בית\s*ספר|כיתה|מורה|שיעור|תלמיד|school|classroom|teacher|lesson)/iu,
    );
    expect(goalBankExpansionMigration).toContain("WHERE NOT EXISTS");
    expect(goalBankExpansionMigration).toContain(legacyPhysicalTherapyCategory);
    expect(goalBankExpansionMigration).toContain("ניידות, יציבות ומדרגות במרחב הגן");
    expect(strategyNormalizationMigration).toContain("שיעורי חינוך רגשי");
    expect(strategyNormalizationMigration).toContain("פעילויות חינוך רגשי");
  });

  it.skipIf(!hasIsolatedTestSupabase)(
    "verifies every approved early-childhood goal and its success indicators in the isolated bank",
    async () => {
      const testRef = new URL(TEST_SUPABASE_URL).hostname.split(".")[0];
      const applicationRef = new URL(APPLICATION_SUPABASE_URL).hostname.split(".")[0];
      expect(testRef).toBe(DESIGNATED_TEST_PROJECT_REF);
      expect(testRef).not.toBe(applicationRef);

      const approvedGoals = PROFESSION_KEYS.flatMap((professionKey) => {
        const resource = JSON.parse(
          readFileSync(
            new URL(
              `../../../lib/stepup-catalog/resources/professions/${professionKey}/goal-bank-ages-3-6.json`,
              import.meta.url,
            ),
            "utf8",
          ),
        );
        return resource.goals;
      });
      const professions = [...new Set(approvedGoals.map((goal: any) => goal.profession_label))];
      const rows = (await Promise.all(professions.map(async (profession) => {
        const url = new URL("/rest/v1/goal_bank", TEST_SUPABASE_URL);
        url.searchParams.set(
          "select",
          "profession,category,base_goal,age_min,age_max,goal_he,category_he,short_term_objectives,indicators,strategies",
        );
        url.searchParams.set("profession", `eq.${profession}`);
        url.searchParams.set("limit", "2000");
        const response = await fetch(url, {
          headers: {
            apikey: TEST_SUPABASE_SERVICE_ROLE_KEY,
            Authorization: `Bearer ${TEST_SUPABASE_SERVICE_ROLE_KEY}`,
          },
        });
        if (!response.ok) {
          throw new Error(`Could not read isolated goal bank (HTTP ${response.status}).`);
        }
        return response.json();
      }))).flat();

      const schoolTerms = /(בית\s*ספר|כיתה|מורה|שיעור|תלמיד|school|classroom|teacher|lesson)/iu;
      const approvedRows = rows.filter((row: any) =>
        approvedGoals.some((goal: any) =>
          row.profession === goal.profession_label
          && row.category === goal.category
          && row.base_goal === goal.base_goal
          && row.age_min <= goal.target_age_max
          && row.age_max >= goal.target_age_min,
        ),
      );
      expect(
        approvedRows.filter((row: any) =>
          schoolTerms.test(
            [
              row.profession,
              row.category,
              row.category_he,
              row.base_goal,
              row.goal_he,
              JSON.stringify(row.short_term_objectives),
              JSON.stringify(row.indicators),
              JSON.stringify(row.strategies),
            ].join(" "),
          ),
        ),
      ).toEqual([]);

      for (const goal of approvedGoals as any[]) {
        const matches = rows.filter((row: any) =>
          row.profession === goal.profession_label
          && row.category === goal.category
          && row.base_goal === goal.base_goal
          && row.age_min <= goal.target_age_max
          && row.age_max >= goal.target_age_min,
        );
        expect(matches.length, `approved goal exists: ${goal.profession_key}/${goal.base_goal}`)
          .toBeGreaterThan(0);
        for (const row of matches) {
          expect(row.goal_he).toBe(goal.goal_he);
          expect(row.category_he).toBe(goal.category_he);
          expect(row.short_term_objectives).toEqual(goal.short_term_objectives);
          expect(row.indicators).toEqual(
            goal.short_term_objectives.map((objective: any) => objective.success_indicator),
          );
        }
      }
    },
  );
});
