import {
  getApprovedClinicalGoals,
  normalizeApprovedGoalText,
  normalizeApprovedCatalogProfession,
  stableApprovedGoalId,
  type ProfileGoalDomainId,
} from "@workspace/stepup-catalog/approved-clinical-goal-catalog";
import { KINDERGARTEN_TEACHER_GOAL_BANK } from "../routes/smart-content/library/generated/kindergarten-teacher-goal-bank";
import {
  detectDiagnosisClusters,
  type DiagnosisCluster,
  type DiagnosisStatus,
} from "./diagnosis";

export const PROFILE_GOAL_DOMAIN_LABELS: Readonly<Record<ProfileGoalDomainId, string>> = {
  emotional_regulation: "ויסות רגשי",
  cognitive_executive: "תפקוד קוגניטיבי וניהולי",
  communication_language: "תקשורת ושפה",
  social_participation_play: "השתתפות חברתית ומשחק",
  sensory_processing: "עיבוד וויסות חושי",
  motor_function: "תפקוד מוטורי",
  adaptive_daily_living: "עצמאות ותפקודי יום־יום",
  learning_academic_participation: "למידה והשתתפות לימודית",
  behavior_independence: "עצמאות והתנהלות",
  health_safety: "בריאות ובטיחות",
  kindergarten_routines: "שגרות הגן",
  kindergarten_communication: "תקשורת בגן",
  kindergarten_play_social: "משחק והשתתפות חברתית בגן",
  kindergarten_transitions: "מעברים בגן",
};

const DOMAIN_ORDER: readonly ProfileGoalDomainId[] = [
  "emotional_regulation",
  "cognitive_executive",
  "communication_language",
  "social_participation_play",
  "sensory_processing",
  "motor_function",
  "adaptive_daily_living",
  "learning_academic_participation",
  "behavior_independence",
  "health_safety",
  "kindergarten_routines",
  "kindergarten_communication",
  "kindergarten_play_social",
  "kindergarten_transitions",
];

const LEGACY_GOAL_DOMAIN_RULES: ReadonlyArray<{
  domainId: ProfileGoalDomainId;
  pattern: RegExp;
}> = [
  {
    domainId: "emotional_regulation",
    pattern: /רגשי|רגש|ויסות עצמי|תסכול|חרד|הרגעה|עוררות|מוצפות|anxiety|emotion/u,
  },
  {
    domainId: "cognitive_executive",
    pattern: /קוגניט|ניהול|קשב|ריכוז|זיכר|שליפ|תכנון|הוראה|רצף|התנעת|אסטרטג|זמן|executive/u,
  },
  {
    domainId: "communication_language",
    pattern: /תקשור|שפה|דיבור|היגוי|מובנות|פונולוג|אוצר מילים|פרגמט|תת.?ח|aac|speech|language/u,
  },
  {
    domainId: "social_participation_play",
    pattern: /חבר|משחק|תור|שיח|קבוצה|עמית|אינטראקצ|social|play/u,
  },
  {
    domainId: "sensory_processing",
    pattern: /חושי|חושית|גירוי|מרקם|ויסות חושי|עיבוד חושי|sensory/u,
  },
  {
    domainId: "motor_function",
    pattern: /מוטור|תנועה|נייד|שיווי משקל|יציב|יציבה|כף יד|אצבע|אחיזה|גזיר|גרפו|כתיב|קואורד|motor/u,
  },
  {
    domainId: "adaptive_daily_living",
    pattern: /עצמאות|יום.?יום|לבוש|היגיינ|אכילה|ארוחה|שירותים|התארגנות|שגרה|אביזרי? יום/u,
  },
  {
    domainId: "learning_academic_participation",
    pattern: /לימוד|למידה|כיתה|כתיבה|קריאה|אוריינ|אות|שורה|העתקה|פונולוג|מטלה|school|academic/u,
  },
  {
    domainId: "behavior_independence",
    pattern: /התנהגות|היענות|סרבנות|עצמאות|התחלת משימה|מעבר|שגרה|התארגנות|בקשת עזרה|behavior/u,
  },
  {
    domainId: "health_safety",
    pattern: /בטיח|בריאות|בליעה|לעיסה|כאב|עייפות|סיבולת|תנוחה|טונוס|עזר ניידות|health|safety/u,
  },
];

const KINDERGARTEN_GOAL_DOMAIN_RULES: ReadonlyArray<{
  domainId: ProfileGoalDomainId;
  pattern: RegExp;
}> = [
  { domainId: "kindergarten_routines", pattern: /שגרה|ארוחה|שירותים|שטיפת ידיים|חפצים|התארגנות/u },
  { domainId: "kindergarten_communication", pattern: /תקשור|בקשת עזרה|בקשת הפסקה|בחירה|לוח תקשור|סמל/u },
  { domainId: "kindergarten_play_social", pattern: /משחק|חבר|חצר|תור|קבוצה|השתתפות חברתית/u },
  { domainId: "kindergarten_transitions", pattern: /מעבר|שינוי|סדר יום|מוכנות לכיתה|פעילות הבאה/u },
];

const KINDERGARTEN_GOAL_GROUP_DOMAINS: Readonly<Record<string, ProfileGoalDomainId>> = {
  kindergarten_participation_play: "kindergarten_play_social",
  kindergarten_daily_routines: "kindergarten_routines",
  kindergarten_functional_communication: "kindergarten_communication",
  kindergarten_change_regulation: "kindergarten_transitions",
};

export type RuntimeApprovedGoal = {
  id: string;
  profession: string;
  category: string;
  base_goal: string;
  overarching_goal?: string;
  suggestedObjectives?: string[];
  indicators: string[];
  strategies: string[];
  age_min: number;
  age_max: number;
  domainIds: ProfileGoalDomainId[];
  diagnosisClusters: DiagnosisCluster[];
};

export type DatabaseGoalBankRow = {
  id?: unknown;
  profession?: unknown;
  category?: unknown;
  base_goal?: unknown;
  goal_he?: unknown;
  short_term_objectives?: unknown;
  indicators?: unknown;
  strategies?: unknown;
  age_min?: unknown;
  age_max?: unknown;
};

type KindergartenApprovedSourceGoal = {
  id: string;
  domain: string;
  goal_group_id: string;
  min_age: number;
  max_age: number;
  goal: string;
  overarching_goal?: string;
  objectives: string[];
  objective_success_criteria?: string[];
  indicators: string[];
  strategies: string[];
  accommodations: string[];
};

function getExistingKindergartenGoals(age: number): RuntimeApprovedGoal[] {
  const source = KINDERGARTEN_TEACHER_GOAL_BANK as unknown as {
    goals: KindergartenApprovedSourceGoal[];
  };
  return source.goals.flatMap((goal) => {
    const domainId = KINDERGARTEN_GOAL_GROUP_DOMAINS[goal.goal_group_id];
    if (!domainId || age < goal.min_age || age > goal.max_age) return [];
    return [{
      id: stableApprovedGoalId(`kindergarten-existing:${goal.id}`),
      profession: "גננת",
      category: goal.domain,
      base_goal: goal.overarching_goal?.trim() || goal.goal,
      overarching_goal: goal.overarching_goal?.trim() || undefined,
      suggestedObjectives: [goal.goal],
      indicators: [
        ...goal.objectives,
        goal.goal,
        ...(goal.objective_success_criteria ?? []),
        ...goal.indicators,
      ],
      strategies: [
        ...goal.strategies,
        ...goal.accommodations.map((item) => `התאמה: ${item}`),
      ],
      age_min: goal.min_age,
      age_max: goal.max_age,
      domainIds: [domainId],
      diagnosisClusters: [],
    }];
  });
}

function asStrings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      .map((item) => item.trim())
    : [];
}

function numericBound(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function canonicalProfession(value: unknown): string {
  if (typeof value !== "string") return "";
  return normalizeApprovedCatalogProfession(value) ?? value.trim();
}

export function mapGoalBankItemToProfileDomains(
  item: Pick<DatabaseGoalBankRow, "category" | "base_goal">,
  profession?: string,
): ProfileGoalDomainId[] {
  const searchText = `${typeof item.category === "string" ? item.category : ""} ${
    typeof item.base_goal === "string" ? item.base_goal : ""
  }`.toLocaleLowerCase("he-IL");
  if (canonicalProfession(profession) === "גננת") {
    return KINDERGARTEN_GOAL_DOMAIN_RULES.filter((rule) => rule.pattern.test(searchText))
      .map((rule) => rule.domainId);
  }
  return DOMAIN_ORDER.filter((domainId) =>
    LEGACY_GOAL_DOMAIN_RULES.some((rule) => rule.domainId === domainId && rule.pattern.test(searchText)),
  );
}

function enrichGoal(
  primary: RuntimeApprovedGoal,
  secondary: RuntimeApprovedGoal,
): RuntimeApprovedGoal {
  const domainSet = new Set<ProfileGoalDomainId>([
    ...primary.domainIds,
    ...secondary.domainIds,
  ]);
  const diagnosisSet = new Set<DiagnosisCluster>([
    ...primary.diagnosisClusters,
    ...secondary.diagnosisClusters,
  ]);
  return {
    ...primary,
    id: primary.id || secondary.id,
    overarching_goal: primary.overarching_goal || secondary.overarching_goal,
    suggestedObjectives: [...new Set([
      ...(primary.suggestedObjectives ?? []),
      ...(secondary.suggestedObjectives ?? []),
    ])],
    domainIds: DOMAIN_ORDER.filter((domainId) => domainSet.has(domainId)),
    diagnosisClusters: [...diagnosisSet],
    indicators: [...new Set([...primary.indicators, ...secondary.indicators])],
    strategies: [...new Set([...primary.strategies, ...secondary.strategies])],
  };
}

export function getApprovedGoalDiagnosisClusters(
  diagnosis: unknown,
  diagnosisStatus: DiagnosisStatus | undefined,
  profession: string,
): DiagnosisCluster[] {
  if (canonicalProfession(profession) === "גננת") return [];
  return detectDiagnosisClusters(diagnosis, diagnosisStatus, profession);
}

export function mergeApprovedGoalBankWithCatalog(
  databaseRows: readonly DatabaseGoalBankRow[],
  profession: string,
  age: number | null | undefined,
  options: {
    selectedDomainIds?: readonly string[];
    diagnosis?: unknown;
    diagnosisStatus?: DiagnosisStatus;
  } = {},
): RuntimeApprovedGoal[] {
  const canonical = canonicalProfession(profession);
  if (!canonical || typeof age !== "number" || !Number.isFinite(age)) return [];

  const isKindergartenTeacher = canonical === "גננת";
  const detectedClusters = isKindergartenTeacher
    ? []
    : getApprovedGoalDiagnosisClusters(
        options.diagnosis,
        options.diagnosisStatus,
        canonical,
      );
  const selectedDomainIds = new Set(options.selectedDomainIds ?? []);
  const diagnosed = new Set(detectedClusters);
  const sourceCatalogGoals = getApprovedClinicalGoals(canonical, age);
  const normalizeGoalKey = (value: string) => normalizeApprovedGoalText(value);
  const kindergartenSourceGoals = canonical === "גננת"
    ? (KINDERGARTEN_TEACHER_GOAL_BANK as unknown as { goals: KindergartenApprovedSourceGoal[] }).goals
    : [];
  const catalogSourceForText = (text: string) => {
    const key = normalizeGoalKey(text);
    if (!key) return undefined;
    const catalogMatch = sourceCatalogGoals.find((goal) =>
      normalizeGoalKey(goal.base_goal) === key
      || (goal.suggestedObjectives ?? []).some((objective) => normalizeGoalKey(objective) === key),
    );
    if (catalogMatch) return catalogMatch;
    const kindergartenMatch = kindergartenSourceGoals.find((goal) =>
      normalizeGoalKey(goal.goal) === key
      || normalizeGoalKey(goal.overarching_goal || "") === key,
    );
    return kindergartenMatch
      ? {
          base_goal: kindergartenMatch.goal,
          overarching_goal: kindergartenMatch.overarching_goal,
          suggestedObjectives: [kindergartenMatch.goal],
        }
      : undefined;
  };
  const databaseGoals: RuntimeApprovedGoal[] = databaseRows.flatMap((row) => {
    const rowProfession = canonicalProfession(row.profession);
    const baseGoal = typeof row.base_goal === "string" ? row.base_goal.trim() : "";
    const category = typeof row.category === "string" ? row.category.trim() : "";
    const ageMin = numericBound(row.age_min);
    const ageMax = numericBound(row.age_max);
    if (
      rowProfession !== canonical
      || !baseGoal
      || !category
      || ageMin === null
      || ageMax === null
      || ageMin > ageMax
      || age < ageMin
      || age > ageMax
    ) return [];
    const source = catalogSourceForText(baseGoal);
    const overarchingGoal = source?.overarching_goal?.trim() || undefined;
    const persistedObjectives = Array.isArray(row.short_term_objectives)
      ? row.short_term_objectives.flatMap((objective) => {
          if (typeof objective === "string") return [objective.trim()].filter(Boolean);
          if (objective && typeof objective === "object"
            && typeof (objective as Record<string, unknown>).objective === "string") {
            return [(objective as Record<string, string>).objective.trim()].filter(Boolean);
          }
          return [];
        })
      : [];
    const suggestedObjectives = [...new Set([
      ...(source?.suggestedObjectives ?? []),
      ...persistedObjectives,
    ])];
    return [{
      id: typeof row.id === "string" && row.id.trim() ? row.id.trim() : "",
      profession: canonical,
      category,
      base_goal: overarchingGoal || baseGoal,
      ...(overarchingGoal ? { overarching_goal: overarchingGoal } : {}),
      ...(suggestedObjectives.length ? { suggestedObjectives } : {}),
      indicators: [...new Set([...asStrings(row.indicators), ...suggestedObjectives])],
      strategies: asStrings(row.strategies),
      age_min: ageMin,
      age_max: ageMax,
       domainIds: mapGoalBankItemToProfileDomains(
         { category, base_goal: baseGoal },
         canonical,
       ),
      diagnosisClusters: [],
    }];
  });
  const catalogGoals: RuntimeApprovedGoal[] = sourceCatalogGoals
    .map((goal) => ({
      id: goal.id,
      profession: goal.profession,
      category: goal.category,
      base_goal: goal.overarching_goal?.trim() || goal.base_goal,
      ...(goal.overarching_goal?.trim()
        ? { overarching_goal: goal.overarching_goal.trim() }
        : {}),
      ...(goal.suggestedObjectives?.length
        ? { suggestedObjectives: [...goal.suggestedObjectives] }
        : {}),
      indicators: [...new Set([
        ...goal.indicators,
        ...(goal.suggestedObjectives ?? []),
      ])],
      strategies: [...goal.strategies],
      age_min: goal.minAge,
      age_max: goal.maxAge,
      domainIds: [...goal.domainIds],
      diagnosisClusters: isKindergartenTeacher
        ? []
        : [...(goal.diagnosisClusters as DiagnosisCluster[] | undefined ?? [])],
    }));
  const runtimeGoals: RuntimeApprovedGoal[] = [
    ...catalogGoals,
    ...(isKindergartenTeacher ? getExistingKindergartenGoals(age) : []),
  ];

  const byText = new Map<string, RuntimeApprovedGoal>();
  for (const goal of [...databaseGoals, ...runtimeGoals]) {
    const sourceIdentity = goal.suggestedObjectives?.length
      ? goal.suggestedObjectives
        .map(normalizeApprovedGoalText)
        .filter(Boolean)
        .sort()[0]
      : normalizeApprovedGoalText(goal.base_goal);
    if (!sourceIdentity) continue;
    const key = `${canonical}\u0000${sourceIdentity}`;
    const existing = byText.get(key);
    byText.set(key, existing ? enrichGoal(existing, goal) : goal);
  }

  return [...byText.values()]
    .map((goal, index) => ({
      goal,
      index,
      score:
        goal.domainIds.reduce((score, domainId) => score + (selectedDomainIds.has(domainId) ? 20 : 0), 0)
        + goal.diagnosisClusters.reduce((score, cluster) => score + (diagnosed.has(cluster) ? 8 : 0), 0),
    }))
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map(({ goal }) => goal);
}
