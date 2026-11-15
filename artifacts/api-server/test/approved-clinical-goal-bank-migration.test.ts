import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const TEST_SUPABASE_URL = process.env.SUPABASE_TEST_URL ?? "";
const TEST_SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
const DESIGNATED_TEST_PROJECT_REF =
  process.env.SUPABASE_TEST_PROJECT_REF ?? "";
const APPLICATION_SUPABASE_URL =
  process.env.SUPABASE_PRODUCTION_URL ?? process.env.VITE_SUPABASE_URL ?? "";
const hasIsolatedTestSupabase = Boolean(
  TEST_SUPABASE_URL &&
    TEST_SUPABASE_SERVICE_ROLE_KEY &&
    DESIGNATED_TEST_PROJECT_REF &&
    APPLICATION_SUPABASE_URL,
);

const coreSource = JSON.parse(
  readFileSync(
    new URL(
      "../../../attached_assets/Pasted--system-architecture-AI-Clinical-Decision-Engine-School_1788079749824.txt",
      import.meta.url,
    ),
    "utf8",
  ),
);
const adolescentSource = JSON.parse(
  readFileSync(
    new URL(
      "../../../attached_assets/Pasted--profession-label-clinical-domains-domain-id-a-17898145_1789814507385.txt",
      import.meta.url,
    ),
    "utf8",
  ),
);
const goalBankMigration = readFileSync(
  new URL(
    "../../../supabase/migrations/20261019001058_expand_approved_goal_bank_by_profession_and_age.sql",
    import.meta.url,
  ),
  "utf8",
);
const additionalGoalBankMigration = readFileSync(
  new URL(
    "../../../supabase/migrations/20261019002000_approve_additional_profession_goal_bank_goals.sql",
    import.meta.url,
  ),
  "utf8",
);
const goalCorrectionMigration = readFileSync(
  new URL(
    "../../../supabase/migrations/20261019001328_correct_aba_momentum_goal_source_text.sql",
    import.meta.url,
  ),
  "utf8",
);

type ExpectedGoal = {
  profession: string;
  category: string;
  baseGoal: string;
  ageMin: number;
  ageMax: number;
};

type SeedGoal = ExpectedGoal;

const APPROVED_CORE_DOMAINS: Record<string, readonly string[]> = {
  occupational_therapist: [
    "ot_graphomotor_writing",
    "ot_sensory_regulation",
    "ot_fine_motor_scissors",
  ],
  speech_language_pathologist: [
    "slp_articulation_phonology",
    "slp_vocabulary_semantics",
    "slp_pragmatics_aac",
  ],
  physical_therapist: ["pt_mobility_stairs", "pt_core_strength_posture"],
  emotional_therapist: [
    "em_frustration_boundaries",
    "em_self_esteem_failure",
  ],
  behavior_analyst: ["aba_task_avoidance", "aba_compliance_transitions"],
  class_teacher: ["se_executive_initiation", "se_reading_comprehension"],
};

const APPROVED_ADOLESCENT_DOMAINS = [
  "adolescent_emotional_regulation",
  "adolescent_identity_self_worth",
  "adolescent_peer_boundaries_pressure",
  "adolescent_autonomy_decision_making",
  "adolescent_emotional_communication_help_seeking",
  "adolescent_academic_stress_motivation",
  "adolescent_change_uncertainty_adaptation",
  "adolescent_digital_space_boundaries",
] as const;

const PROFESSION_LABELS: Record<
  string,
  { sourceLabel: string; goalBankLabel: string }
> = {
  occupational_therapist: {
    sourceLabel: "ריפוי בעיסוק",
    goalBankLabel: "ריפוי בעיסוק",
  },
  speech_language_pathologist: {
    sourceLabel: "קלינאות תקשורת",
    goalBankLabel: "קלינאות תקשורת",
  },
  physical_therapist: {
    sourceLabel: "פיזיותרפיה",
    goalBankLabel: "פיזיותרפיה",
  },
  emotional_therapist: {
    sourceLabel: "טיפול רגשי והבעתי",
    goalBankLabel: "טיפול רגשי",
  },
  behavior_analyst: {
    sourceLabel: "ניתוח התנהגות (ABA)",
    goalBankLabel: "מנתח/ת התנהגות",
  },
  class_teacher: {
    sourceLabel: "חינוך מיוחד והוראה מותאמת",
    goalBankLabel: "חינוך מיוחד",
  },
};
const NORMALIZED_PHYSICAL_THERAPY_CATEGORY = "ניידות, יציבות ומדרגות במרחב הגן";
const PHYSICAL_THERAPY_GOALS_WITH_NORMALIZED_CATEGORY = new Set([
  "מעבר מעלייה בצעד רודף לעלייה לסירוגין, תוך הפחתה הדרגתית של תמיכת המעקה רק לפי היכולת והערכת הבטיחות",
  "שיפור תגובות שיווי משקל והגנה בעת הפרעה ליציבה",
]);

function collectApprovedGoals(
  professions: Record<string, any>,
  domainIdsByProfession: Record<string, readonly string[]>,
  expectedSourceLabels: Record<string, string> = {},
): ExpectedGoal[] {
  const goals: ExpectedGoal[] = [];

  for (const [professionKey, domainIds] of Object.entries(
    domainIdsByProfession,
  )) {
    const profession = professions[professionKey];
    expect(profession, `source profession ${professionKey}`).toBeDefined();
    expect(profession.profession_label).toBe(
      expectedSourceLabels[professionKey] ??
        PROFESSION_LABELS[professionKey].sourceLabel,
    );

    const domains = profession.clinical_domains.filter((domain: any) =>
      domainIds.includes(domain.domain_id),
    );
    expect(domains.map((domain: any) => domain.domain_id).sort()).toEqual(
      [...domainIds].sort(),
    );

    for (const domain of domains) {
      for (const activity of domain.activities) {
        const ageMatch = /^(\d+)-(\d+)$/.exec(activity.age_group);
        expect(
          ageMatch,
          `valid age range for ${professionKey}/${domain.domain_id}/${activity.name}`,
        ).not.toBeNull();
        const ageMin = Number(ageMatch![1]);
        const ageMax = Number(ageMatch![2]);
        expect(ageMin).toBeGreaterThanOrEqual(0);
        expect(ageMax).toBeLessThanOrEqual(18);
        expect(ageMin).toBeLessThanOrEqual(ageMax);
        expect(activity.goal.trim()).not.toBe("");

        goals.push({
          profession: PROFESSION_LABELS[professionKey].goalBankLabel,
          category:
            professionKey === "physical_therapist" &&
            PHYSICAL_THERAPY_GOALS_WITH_NORMALIZED_CATEGORY.has(activity.goal)
              ? NORMALIZED_PHYSICAL_THERAPY_CATEGORY
              : domain.domain_name,
          baseGoal: activity.goal,
          ageMin,
          ageMax,
        });
      }
    }
  }

  return goals;
}

function parseSeedGoals(migration: string): SeedGoal[] {
  const valuesBlock = /WITH approved_goals[\s\S]*?\bVALUES([\s\S]*?)\n\)\s*INSERT INTO public\.goal_bank/i.exec(
    migration,
  )?.[1];
  expect(valuesBlock, "approved_goals VALUES block").toBeDefined();

  const lines = valuesBlock!.split(/\r?\n/).filter((line) => line.trim());
  const parsed = lines.map((line) => {
    const tuple =
      /^\s*\('((?:''|[^'])*)',\s*'((?:''|[^'])*)',\s*'((?:''|[^'])*)',\s*(\d+),\s*(\d+)\),?\s*$/.exec(
        line,
      );
    expect(line, "well-formed goal seed row").toMatch(
      /^\s*\('((?:''|[^'])*)',\s*'((?:''|[^'])*)',\s*'((?:''|[^'])*)',\s*(\d+),\s*(\d+)\),?\s*$/,
    );
    return {
      profession: tuple![1].replaceAll("''", "'"),
      category: tuple![2].replaceAll("''", "'"),
      baseGoal: tuple![3].replaceAll("''", "'"),
      ageMin: Number(tuple![4]),
      ageMax: Number(tuple![5]),
    };
  });
  return parsed;
}

function sortGoals(goals: ExpectedGoal[]) {
  return [...goals].sort((left, right) =>
    JSON.stringify(left).localeCompare(JSON.stringify(right)),
  );
}

function expectGoalRowsMatchSource(
  approvedGoals: ExpectedGoal[],
  liveGoals: ExpectedGoal[],
) {
  const identity = (goal: ExpectedGoal) =>
    `${goal.profession}\u0000${goal.baseGoal}`;
  expect(
    new Set(liveGoals.map(identity)).size,
    "each approved profession and goal text must occur once in the applied bank",
  ).toBe(liveGoals.length);
  expect(
    sortGoals(liveGoals),
    "live rows must match approved text, canonical profession, category, and inclusive age bounds",
  ).toEqual(sortGoals(approvedGoals));
}

function approvedSourceGoals(): ExpectedGoal[] {
  return [
    ...collectApprovedGoals(
      coreSource.professions_knowledge_base,
      APPROVED_CORE_DOMAINS,
    ),
    ...collectApprovedGoals(
      { emotional_therapist: adolescentSource },
      {
        emotional_therapist: APPROVED_ADOLESCENT_DOMAINS,
      },
      { emotional_therapist: "טיפול רגשי למתבגרים" },
    ),
  ];
}

function supabaseProjectRef(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Supabase project URL must be valid");
  }

  const match = url.hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i);
  if (url.protocol !== "https:" || !match) {
    throw new Error("Goal-bank verification requires hosted HTTPS Supabase URLs");
  }
  return match[1];
}

async function readGoalBankForProfession(
  profession: string,
): Promise<ExpectedGoal[]> {
  const rows: ExpectedGoal[] = [];
  const pageSize = 500;

  for (let offset = 0; ; offset += pageSize) {
    const url = new URL("/rest/v1/goal_bank", TEST_SUPABASE_URL);
    url.searchParams.set(
      "select",
      "profession,category,base_goal,age_min,age_max",
    );
    url.searchParams.set("profession", `eq.${profession}`);

    const response = await fetch(url, {
      method: "GET",
      headers: {
        apikey: TEST_SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${TEST_SUPABASE_SERVICE_ROLE_KEY}`,
        Range: `${offset}-${offset + pageSize - 1}`,
      },
    });
    if (!response.ok) {
      throw new Error(
        `Could not read the isolated test goal_bank for ${profession}: ${response.status} ${await response.text()}`,
      );
    }

    const page: Array<Record<string, unknown>> = await response.json();
    for (const row of page) {
      expect(row.age_min, `integer age_min for ${row.base_goal}`).toEqual(
        expect.any(Number),
      );
      expect(row.age_max, `integer age_max for ${row.base_goal}`).toEqual(
        expect.any(Number),
      );
      expect(Number.isInteger(row.age_min)).toBe(true);
      expect(Number.isInteger(row.age_max)).toBe(true);
      rows.push({
        profession: String(row.profession),
        category: String(row.category),
        baseGoal: String(row.base_goal),
        ageMin: row.age_min as number,
        ageMax: row.age_max as number,
      });
    }

    if (page.length < pageSize) return rows;
  }
}

describe("approved clinical goal-bank migration", () => {
  it("keeps preschool goal resources profession-scoped and source-approved", () => {
    const sourceGoals = approvedSourceGoals().filter((goal) => goal.ageMax <= 12);
    const preschoolGoals = Object.keys(APPROVED_CORE_DOMAINS).flatMap((professionKey) => {
      const resource = JSON.parse(readFileSync(
        new URL(
          `../../../lib/stepup-catalog/resources/professions/${professionKey}/ecological-approved-goals.json`,
          import.meta.url,
        ),
        "utf8",
      ));
      expect(resource.profession_key).toBe(professionKey);
      expect(resource.age_min).toBe(3);
      expect(resource.age_max).toBe(6);
      return resource.goals.map((goal: { goal: string }) => ({
        profession: PROFESSION_LABELS[professionKey].goalBankLabel,
        baseGoal: goal.goal,
      }));
    });
    expect(preschoolGoals.length).toBeGreaterThan(0);
    expect(new Set(preschoolGoals.map((goal) => `${goal.profession}\u0000${goal.baseGoal}`)).size)
      .toBe(preschoolGoals.length);
    for (const goal of preschoolGoals) {
      expect(sourceGoals).toContainEqual(expect.objectContaining(goal));
    }
    const approvedScope = sourceGoals.map((goal) => `${goal.profession}\u0000${goal.baseGoal}`).sort();
    const addedScope = preschoolGoals.map((goal) => `${goal.profession}\u0000${goal.baseGoal}`).sort();
    expect(addedScope).toEqual(approvedScope);
  });

  it("seeds exactly the approved source goals with canonical professions and source age bounds", () => {
    const approvedGoals = approvedSourceGoals();
    const seedGoals = [
      ...parseSeedGoals(goalBankMigration),
      ...parseSeedGoals(additionalGoalBankMigration),
    ];

    const identity = (goal: ExpectedGoal) =>
      `${goal.profession}\u0000${goal.baseGoal}`;
    expect(new Set(approvedGoals.map(identity)).size).toBe(approvedGoals.length);
    expect(new Set(seedGoals.map(identity)).size).toBe(seedGoals.length);

    // The initial SQL literal has an extra backslash; the immediately following
    // migration corrects that one seeded row to the exact source text.
    const momentumGoal = approvedGoals.find((goal) =>
      goal.baseGoal.startsWith("יצירת מומנטום חיובי"),
    );
    expect(momentumGoal).toBeDefined();
    const escapedMomentumGoal = momentumGoal!.baseGoal.replace(
      "$\\leftarrow",
      "$\\\\leftarrow",
    );
    const escapedSeedMatches = seedGoals.filter(
      (goal) =>
        goal.profession === momentumGoal!.profession &&
        goal.category === momentumGoal!.category &&
        goal.baseGoal === escapedMomentumGoal &&
        goal.ageMin === momentumGoal!.ageMin &&
        goal.ageMax === momentumGoal!.ageMax,
    );
    expect(escapedSeedMatches).toHaveLength(1);
    expect(goalCorrectionMigration).toContain(
      `WHERE profession = '${momentumGoal!.profession}'`,
    );
    expect(goalCorrectionMigration).toContain(
      `AND category = '${momentumGoal!.category}'`,
    );
    expect(goalCorrectionMigration).toContain(
      "  || chr(92)\n  || 'leftarrow$ בקשת המטרה הקשה)'",
    );
    expect(goalCorrectionMigration).toContain(
      "    || chr(92)\n    || chr(92)\n    || 'leftarrow$ בקשת המטרה הקשה)';",
    );
    expect(goalCorrectionMigration).toMatch(
      /SET base_goal =[\s\S]*?chr\(92\)[\s\S]*?WHERE profession[\s\S]*?AND category[\s\S]*?AND base_goal =[\s\S]*?chr\(92\)[\s\S]*?chr\(92\)/,
    );

    const finalSeedGoals = seedGoals.map((goal) => ({
      ...goal,
      ...(goal === escapedSeedMatches[0]
        ? { baseGoal: momentumGoal!.baseGoal }
        : {}),
      ...(goal.profession === "פיזיותרפיה" &&
      PHYSICAL_THERAPY_GOALS_WITH_NORMALIZED_CATEGORY.has(goal.baseGoal)
        ? { category: NORMALIZED_PHYSICAL_THERAPY_CATEGORY }
        : {}),
    }));
    expect(sortGoals(finalSeedGoals)).toEqual(sortGoals(approvedGoals));
  });

  it("rejects missing, duplicate, extra, and age-mismatched applied rows", () => {
    const approvedGoal = approvedSourceGoals()[0];
    expect(() => expectGoalRowsMatchSource([approvedGoal], [])).toThrow();
    expect(() =>
      expectGoalRowsMatchSource([approvedGoal], [approvedGoal, approvedGoal]),
    ).toThrow();
    expect(() =>
      expectGoalRowsMatchSource([approvedGoal], [
        approvedGoal,
        { ...approvedGoal, baseGoal: `${approvedGoal.baseGoal} extra` },
      ]),
    ).toThrow();
    expect(() =>
      expectGoalRowsMatchSource([approvedGoal], [
        { ...approvedGoal, ageMin: approvedGoal.ageMin + 1 },
      ]),
    ).toThrow();
  });
});

describe.skipIf(!hasIsolatedTestSupabase)(
  "applied clinical goal-bank migration",
  () => {
    it("matches the approved source in the isolated test Supabase project", async () => {
      const testRef = supabaseProjectRef(TEST_SUPABASE_URL);
      const applicationRef = supabaseProjectRef(APPLICATION_SUPABASE_URL);
      expect(testRef).toBe(DESIGNATED_TEST_PROJECT_REF);
      expect(testRef).not.toBe(applicationRef);

      const approvedGoals = approvedSourceGoals();
      const allProfessionGoals = (
        await Promise.all(
          [...new Set(approvedGoals.map((goal) => goal.profession))].map(
            readGoalBankForProfession,
          ),
        )
      ).flat();
      // The goal_bank also contains older goals outside this migration's
      // approved source domains. Compare every row in the migration's
      // profession/category scope without treating those unrelated entries as
      // extras.
      const approvedScopes = new Set(
        approvedGoals.map((goal) => `${goal.profession}\u0000${goal.category}`),
      );
      const liveGoals = allProfessionGoals.filter((goal) =>
        approvedScopes.has(`${goal.profession}\u0000${goal.category}`),
      );
      expectGoalRowsMatchSource(approvedGoals, liveGoals);
    });
  },
);
