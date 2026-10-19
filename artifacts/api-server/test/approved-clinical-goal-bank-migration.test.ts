import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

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
  physical_therapist: ["pt_mobility_stairs", "pt_core_strength_posture"],
  emotional_therapist: [
    "em_frustration_boundaries",
    "em_self_esteem_failure",
  ],
  behavior_analyst: ["aba_task_avoidance", "aba_compliance_transitions"],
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
};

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
          category: domain.domain_name,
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

describe("approved clinical goal-bank migration", () => {
  it("seeds exactly the approved source goals with canonical professions and source age bounds", () => {
    const approvedGoals = [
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
    const seedGoals = parseSeedGoals(goalBankMigration);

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

    const finalSeedGoals = seedGoals.map((goal) =>
      goal === escapedSeedMatches[0]
        ? { ...goal, baseGoal: momentumGoal!.baseGoal }
        : goal,
    );
    expect(sortGoals(finalSeedGoals)).toEqual(sortGoals(approvedGoals));
  });
});
