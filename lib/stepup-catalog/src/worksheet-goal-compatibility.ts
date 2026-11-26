export type WorksheetGoalSkill =
  | "fine_motor"
  | "visual_motor"
  | "graphomotor"
  | "visual_matching"
  | "visual_categorization"
  | "visual_sequencing"
  | "visual_planning"
  | "visual_tracking"
  | "visual_attention"
  | "visual_discrimination"
  | "problem_solving";

export type WorksheetGoalContext = {
  category?: unknown;
  description?: unknown;
};

const CATEGORY_SKILLS: Record<string, readonly WorksheetGoalSkill[]> = {
  "מוטוריקה עדינה": ["fine_motor", "visual_motor"],
  "מוטוריקה עדינה וכתיבה": ["fine_motor", "visual_motor", "graphomotor"],
};

const DESCRIPTION_SIGNALS: Array<{
  skill: WorksheetGoalSkill;
  phrases: readonly string[];
}> = [
  {
    skill: "fine_motor",
    phrases: [
      "מוטוריקה עדינה",
      "אחיזת עיפרון",
      "אחיזת כלי",
      "גזירה",
      "גזיר",
      "צביעה",
      "תיאום עין-יד",
      "תיאום עין–יד",
      "תכנון מוטורי",
    ],
  },
  {
    skill: "visual_motor",
    phrases: [
      "תיאום עין-יד",
      "תיאום עין–יד",
      "קואורדינציה חזותית",
      "קואורדינציה עין",
    ],
  },
  {
    skill: "graphomotor",
    phrases: [
      "גרפומוטור",
      "שליטה בקו",
      "העתקת צורות",
      "כתיבה",
      "כתב",
      "עקיבה אחר קו",
    ],
  },
  {
    skill: "visual_matching",
    phrases: [
      "התאמת צורות",
      "התאמה חזותית",
      "התאמת פריטים",
      "התאמת תמונות",
      "זיהוי צורות",
      "צורה זהה",
    ],
  },
  {
    skill: "visual_categorization",
    phrases: [
      "מיון חזותי",
      "מיון צורות",
      "מיון פריטים",
      "סיווג חזותי",
      "קטגוריות חזותיות",
      "חלוקה לקטגוריות",
    ],
  },
  {
    skill: "visual_sequencing",
    phrases: [
      "רצף חזותי",
      "רצפים חזותיים",
      "רצף פעולות",
      "סידור רצף",
      "השלמת רצף",
    ],
  },
  {
    skill: "visual_planning",
    phrases: [
      "תכנון חזותי",
      "תכנון מסלול",
      "תכנון תנועה",
      "מעקב אחר מסלול",
      "פתרון בעיות חזותי",
    ],
  },
  {
    skill: "visual_tracking",
    phrases: [
      "מעקב חזותי",
      "מעקב אחר מסלול",
      "מעקב על קו",
      "סריקה חזותית",
    ],
  },
  {
    skill: "visual_attention",
    phrases: ["קשב חזותי", "סריקה חזותית", "מיקוד חזותי"],
  },
  {
    skill: "visual_discrimination",
    phrases: ["הבחנה חזותית", "הבחנה בין צורות", "הבדלה בין צורות"],
  },
  {
    skill: "problem_solving",
    phrases: ["פתרון בעיות חזותי", "תכנון ופתרון בעיות"],
  },
];

const TEMPLATE_SKILLS: Record<string, readonly WorksheetGoalSkill[]> = {
  "coloring-garden": ["fine_motor", "visual_motor"],
  "coloring-weather": ["fine_motor", "visual_motor"],
  "cut-paste-shapes": [
    "fine_motor",
    "visual_matching",
    "visual_categorization",
  ],
  "cut-paste-pattern": [
    "fine_motor",
    "visual_sequencing",
    "visual_planning",
  ],
  "maze-garden": ["visual_planning", "visual_tracking"],
  "maze-home": ["visual_planning", "problem_solving"],
  "matching-shapes": [
    "visual_matching",
    "visual_discrimination",
    "visual_attention",
  ],
  "matching-objects": [
    "visual_matching",
    "visual_categorization",
    "visual_attention",
  ],
  "tracing-curves": ["fine_motor", "visual_motor", "graphomotor"],
  "tracing-paths": ["graphomotor", "visual_planning", "visual_tracking"],
  "slp-speech-sounds": ["visual_matching", "visual_discrimination"],
  "slp-vocabulary-network": ["visual_categorization", "visual_matching"],
  "slp-listening-sequence": ["visual_sequencing", "visual_planning"],
  "slp-dialogue-turns": ["visual_matching", "visual_attention"],
  "slp-aac-choice-board": ["visual_matching", "visual_categorization"],
  "kt-transition-board": ["visual_sequencing"],
  "kt-activity-steps": ["visual_sequencing", "visual_planning"],
  "kt-choice-board": ["visual_matching"],
  "kt-turn-taking": ["visual_sequencing"],
  "kt-personal-routine": ["visual_sequencing", "visual_planning"],
};

export function getWorksheetTemplateSkills(
  templateId: string,
): ReadonlySet<WorksheetGoalSkill> {
  return new Set(TEMPLATE_SKILLS[templateId] || []);
}

function textValue(value: unknown): string {
  return typeof value === "string"
    ? value.normalize("NFC").toLocaleLowerCase("he").trim()
    : "";
}

/**
 * Compatibility is deliberately narrow: broad goal categories do not imply a
 * worksheet skill. Unknown goals return no skill matches so the UI can explain
 * that no curated fallback is available rather than suggesting a weak match.
 */
export function getWorksheetGoalSkills(
  goal: WorksheetGoalContext,
): ReadonlySet<WorksheetGoalSkill> {
  const skills = new Set<WorksheetGoalSkill>();
  const category = textValue(goal.category);
  const description = textValue(goal.description);

  for (const skill of CATEGORY_SKILLS[category] || []) skills.add(skill);
  for (const signal of DESCRIPTION_SIGNALS) {
    if (signal.phrases.some((phrase) => description.includes(phrase))) {
      skills.add(signal.skill);
    }
  }
  return skills;
}

export function isWorksheetTemplateCompatibleWithGoal(
  templateId: string,
  goal: WorksheetGoalContext,
): boolean {
  const templateSkills = getWorksheetTemplateSkills(templateId);
  if (!templateSkills.size) return false;
  const goalSkills = getWorksheetGoalSkills(goal);
  return [...templateSkills].some((skill) => goalSkills.has(skill));
}
