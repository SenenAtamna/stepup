export type SmartGoalCandidate = {
  id: string;
  profession: string;
  domain: string;
  goal: string;
  minAge: number;
  maxAge: number;
  settingTypes?: readonly string[];
  tags?: readonly string[];
  environments?: readonly string[];
  overarchingGoalIds?: readonly string[];
  overarchingGoalLabel?: string;
  suggestedObjectives?: readonly string[];
  objectives?: readonly string[];
  indicators?: readonly string[];
  strategies?: readonly string[];
  accommodations?: readonly string[];
  timeline?: string;
};

export type SmartGoalObservation = {
  environment: string;
  documentsDifficulty: boolean;
};

export type SmartGoalContext = {
  age: number | null;
  settingType?: string | null;
  profession?: string | null;
  supportFocuses?: readonly string[];
  observations?: readonly SmartGoalObservation[];
  activeOverarchingGoalIds?: readonly string[];
};

export type SmartGoalRecommendation = SmartGoalCandidate & {
  relevanceScore: number;
  reasons: string[];
};

export type SmartOverarchingGoal = { id: string; label: string; status?: string };

const EARLY_ENVIRONMENT_KEYWORDS: ReadonlyArray<[string, RegExp]> = [
  ["group_meeting", /מפגש קבוצתי|מעגל|קבוצה/u],
  ["workshop_art_and_table_games", /סדנה|סדנת|משחקי שולחן|פעילות שולחן|שולחן יצירה/u],
  ["yard", /חצר|משחקי חוץ/u],
  ["meal", /ארוחה|אכילה|אוכל(?!וס)/u],
  ["toilets", /שירותים|גמילה|היגיינה|שטיפת ידיים/u],
  ["transitions", /מעבר|החלפת פעילות|שינוי שגרה|התארגנות/u],
  ["free_symbolic_play", /משחק חופשי|משחק סמלי|משחק דמיון/u],
  ["non_routine_activities", /טיול|אירוע|פעילות לא שגרתית/u],
];

const GENERAL_ENVIRONMENT_KEYWORDS: ReadonlyArray<[string, RegExp]> = [
  ["school", /בית ספר|כיתה|למידה בכיתה/u],
  ["kindergarten", /גן ילדים|בגן/u],
  ["home", /בבית|סביבה ביתית|הורים בבית/u],
  ["community", /קהילה|מרחב ציבורי/u],
  ["transitions", /מעבר|החלפת פעילות|שינוי שגרה/u],
  ["therapy_session", /מפגש טיפולי|טיפול פרטני/u],
];

/** Map explicit environment wording only; the goal bank has no environment columns. */
export function inferGoalEnvironmentIds(text: string, earlyChildhood: boolean): string[] {
  const rules = earlyChildhood ? EARLY_ENVIRONMENT_KEYWORDS : GENERAL_ENVIRONMENT_KEYWORDS;
  return rules.flatMap(([id, pattern]) => pattern.test(text) ? [id] : []);
}

const EARLY_CHILDHOOD_SETTINGS = new Set([
  "special_ed_kindergarten",
  "rehabilitative_daycare",
  "mainstream_personal_eligibility",
  "mainstream_institutional_inclusion",
]);

const SCHOOL_ONLY_TERMS = [
  /מבחנ(?:ים|ות)?/u,
  /בחינ(?:ה|ות)/u,
  /שיעור(?:ים)?/u,
  /כית(?:ה|ות|תי|תית)/u,
  /מסדרונ(?:ים)?/u,
  /צלצול(?:ים)?/u,
  /מורה|תלמיד(?:ים|ות)?/u,
  /פתח(?:י|ת)?\s+ספר|פתיחת\s+ספר|מצא(?:י|ת)?\s+עמוד|מציאת\s+עמוד|קרא(?:י|ת)?\s+שאלה/u,
  /לחפש.{0,12}שאלה|מילת\s+השאלה|שאלה\s+\d/u,
  /דפי?\s+שורות|גבולות?\s+השורה\s+והאות/u,
  /איתור\s+התשובה\s+בטקסט|שטף\s+הקריאה/u,
  /לוח\s+(?:הכיתה|כיתתי|ציונים|לימודי)/u,
];

const STOP_WORDS = new Set([
  "של", "על", "עם", "את", "אל", "או", "גם", "הוא", "היא", "הם", "הן",
  "כדי", "תוך", "בין", "לפי", "אשר", "אופן", "דרך", "ילד", "ילדה",
]);

const OVERARCHING_GOAL_FALLBACKS: Readonly<Record<string, string>> = {
  "ויסות חושי ומוכנות לישיבה ולמידה": "ויסות והבעת צרכים במצבי שינוי ועומס",
  "ניידות, יציבות ומדרגות במרחב הגן": "עצמאות בשגרות יום־יום ובמעברים",
  "השתתפות במפגש ולמידה בקבוצה": "השתתפות במשחק, בקבוצה ובפעילויות הגן",
};

function normalize(value: string): string {
  return value
    .toLocaleLowerCase("he-IL")
    .normalize("NFKD")
    .replace(/[\u0591-\u05C7]/gu, "")
    .replace(/[״׳"'`.,:;!?()[\]{}<>/\\|־–—-]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

function tokens(values: readonly string[]): string[] {
  return [...new Set(values.flatMap((value) =>
    normalize(value)
      .split(" ")
      .filter((token) => token.length >= 3 && !STOP_WORDS.has(token)),
  ))];
}

function hasSharedKeyword(left: readonly string[], right: readonly string[]): boolean {
  const leftTokens = tokens(left);
  const rightTokens = tokens(right);
  return leftTokens.some((a) => rightTokens.some((b) =>
    a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a))),
  ));
}

function professionMatches(candidate: string, selected?: string | null): boolean {
  if (!selected) return true;
  return normalize(candidate) === normalize(selected);
}

function isActiveGoal(goal: SmartOverarchingGoal): boolean {
  const status = normalize(goal.status ?? "").replace(/[\s־–-]+/gu, "");
  return !["לאפעילה", "מבוטלת", "ארכיון", "inactive", "archived"].includes(status);
}

export function matchingApprovedOverarchingGoal(
  domainLabel: string,
  approvedGoals: readonly SmartOverarchingGoal[] = [],
): SmartOverarchingGoal | undefined {
  const target = OVERARCHING_GOAL_FALLBACKS[normalize(domainLabel)];
  if (!target) return undefined;
  const matches = approvedGoals.filter((goal) =>
    isActiveGoal(goal) && normalize(goal.label).endsWith(normalize(target)),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

function blockedInEarlyChildhood(candidate: SmartGoalCandidate): boolean {
  const approvedText = [
    candidate.domain,
    candidate.goal,
    ...(candidate.objectives ?? []),
    ...(candidate.indicators ?? []),
    ...(candidate.strategies ?? []),
    ...(candidate.accommodations ?? []),
  ].join(" ");
  return SCHOOL_ONLY_TERMS.some((pattern) => pattern.test(approvedText));
}

export function recommendSmartGoals(
  candidates: readonly SmartGoalCandidate[],
  context: SmartGoalContext,
): SmartGoalRecommendation[] {
  if (context.age === null || !Number.isFinite(context.age)) return [];

  const isEarlyChildhood = Boolean(
    context.settingType && EARLY_CHILDHOOD_SETTINGS.has(context.settingType),
  );
  const supportFocuses = context.supportFocuses ?? [];
  const difficultyEnvironments = (context.observations ?? [])
    .filter((observation) => observation.documentsDifficulty)
    .map((observation) => normalize(observation.environment))
    .filter(Boolean);
  const activeOverarchingIds = new Set(context.activeOverarchingGoalIds ?? []);

  return candidates
    .filter((candidate) => {
      if (!candidate.id || !candidate.goal.trim()) return false;
      if (context.age! < candidate.minAge || context.age! > candidate.maxAge) return false;
      if (!professionMatches(candidate.profession, context.profession)) return false;
      if (candidate.settingTypes?.length
        && context.settingType
        && !candidate.settingTypes.includes(context.settingType)) return false;
      return !(isEarlyChildhood && blockedInEarlyChildhood(candidate));
    })
    .map((candidate) => {
      let relevanceScore = 0;
      const reasons: string[] = [];
      if (hasSharedKeyword([candidate.domain, ...(candidate.tags ?? [])], supportFocuses)) {
        relevanceScore += 50;
        reasons.push("תואם למוקד תמיכה");
      }
      if ((candidate.environments ?? []).some((environment) =>
        difficultyEnvironments.includes(normalize(environment)),
      )) {
        relevanceScore += 30;
        reasons.push("תואם לסביבה שבה תועד קושי");
      }
      if ((candidate.overarchingGoalIds ?? []).some((id) => activeOverarchingIds.has(id))) {
        relevanceScore += 20;
        reasons.push("מקושר למטרת־על פעילה");
      }
      return { ...candidate, relevanceScore, reasons };
    })
    .sort((a, b) =>
      b.relevanceScore - a.relevanceScore
      || normalize(a.domain).localeCompare(normalize(b.domain), "he")
      || a.id.localeCompare(b.id),
    );
}
