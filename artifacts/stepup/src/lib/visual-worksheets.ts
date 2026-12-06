import type { WorksheetProfessionKey } from "@workspace/stepup-catalog/worksheet-professions";
import type { WorksheetGoalSkill } from "@workspace/stepup-catalog/worksheet-goal-compatibility";

export type VisualActivityType =
  | "coloring"
  | "cut-paste"
  | "maze"
  | "matching"
  | "tracing"
  | "visual-sequence"
  | "choice-board"
  | "turn-taking";
export type WorksheetDifficulty = "easy" | "medium" | "challenge";
export type VisualWorksheetGoalSkill = WorksheetGoalSkill;

export interface VisualWorksheetData {
  templateId: string;
  activityType: VisualActivityType;
  skill: string;
  difficulty: WorksheetDifficulty;
  ageRange: string;
  approvedGoalId?: string;
}

export interface VisualWorksheetTemplate extends VisualWorksheetData {
  title: string;
  instructions: string;
  goalSkills: VisualWorksheetGoalSkill[];
  professionKey?: WorksheetProfessionKey;
  source: string;
  license: string;
}

export type WorksheetAgeFilter = "child" | "all";

export function filterWorksheetTemplatesByAge<T extends { ageRange: string }>(
  templates: readonly T[],
  age: number | null | undefined,
  filter: WorksheetAgeFilter,
): T[] {
  if (filter === "all" || age === null || age === undefined || !Number.isFinite(age)) {
    return [...templates];
  }
  return templates.filter((template) => {
    const range = template.ageRange.match(/^(\d+)[–-](\d+)$/);
    return Boolean(range && age >= Number(range[1]) && age <= Number(range[2]));
  });
}

export const VISUAL_WORKSHEET_TEMPLATES: VisualWorksheetTemplate[] = [
  {
    templateId: "coloring-garden",
    activityType: "coloring",
    title: "בגינה שלי",
    instructions: "צבעו את הפרחים, העלים והשמש. אפשר להוסיף ציור משלכם.",
    skill: "מוטוריקה עדינה וצביעה",
    goalSkills: ["fine_motor", "visual_motor"],
    difficulty: "easy",
    ageRange: "3–6",
    source: "יצירה מקורית של StepUp",
    license: "לשימוש אישי בטיפול; אין להפיץ מחדש כמוצר",
  },
  {
    templateId: "coloring-weather",
    activityType: "coloring",
    title: "יום בשמש",
    instructions: "צבעו את השמש והעננים. הוסיפו בשמיים צורה אחת משלכם.",
    skill: "תיאום עין–יד וצביעה",
    goalSkills: ["fine_motor", "visual_motor"],
    difficulty: "medium",
    ageRange: "5–8",
    source: "יצירה מקורית של StepUp",
    license: "לשימוש אישי בטיפול; אין להפיץ מחדש כמוצר",
  },
  {
    templateId: "cut-paste-shapes",
    activityType: "cut-paste",
    title: "גוזרים וממיינים צורות",
    instructions: "גזרו לאורך הקווים המקווקווים והדביקו כל צורה במקום המתאים.",
    skill: "גזירה, התאמה ומיון",
    goalSkills: ["fine_motor", "visual_matching", "visual_categorization"],
    difficulty: "easy",
    ageRange: "4–7",
    source: "יצירה מקורית של StepUp",
    license: "לשימוש אישי בטיפול; אין להפיץ מחדש כמוצר",
  },
  {
    templateId: "cut-paste-pattern",
    activityType: "cut-paste",
    title: "משלימים רצף",
    instructions: "גזרו את הצורות שבתחתית הדף והדביקו כל צורה במשבצת המתאימה.",
    skill: "תכנון מוטורי ורצפים",
    goalSkills: ["fine_motor", "visual_sequencing", "visual_planning"],
    difficulty: "medium",
    ageRange: "5–9",
    source: "יצירה מקורית של StepUp",
    license: "לשימוש אישי בטיפול; אין להפיץ מחדש כמוצר",
  },
  {
    templateId: "maze-garden",
    activityType: "maze",
    title: "מוצאים דרך לגינה",
    instructions: "עקבו עם האצבע או עם העיפרון ועזרו לדבורה להגיע לפרח.",
    skill: "תכנון חזותי ומעקב אחר מסלול",
    goalSkills: ["visual_planning", "visual_tracking"],
    difficulty: "easy",
    ageRange: "4–7",
    source: "יצירה מקורית של StepUp",
    license: "לשימוש אישי בטיפול; אין להפיץ מחדש כמוצר",
  },
  {
    templateId: "maze-home",
    activityType: "maze",
    title: "הדרך הביתה",
    instructions: "מצאו מסלול מהבית אל העץ בלי לעבור דרך המשבצות האפורות.",
    skill: "פתרון בעיות ותכנון",
    goalSkills: ["visual_planning", "problem_solving"],
    difficulty: "challenge",
    ageRange: "6–10",
    source: "יצירה מקורית של StepUp",
    license: "לשימוש אישי בטיפול; אין להפיץ מחדש כמוצר",
  },
  {
    templateId: "matching-shapes",
    activityType: "matching",
    title: "מתאימים צורות",
    instructions: "מתחו קו בין כל צורה לצורה הזהה לה.",
    skill: "סריקה חזותית והתאמה",
    goalSkills: ["visual_matching", "visual_discrimination", "visual_attention"],
    difficulty: "easy",
    ageRange: "3–6",
    source: "יצירה מקורית של StepUp",
    license: "לשימוש אישי בטיפול; אין להפיץ מחדש כמוצר",
  },
  {
    templateId: "matching-objects",
    activityType: "matching",
    title: "מתאימים פריטים",
    instructions: "מצאו את הפריט הזהה בכל שורה ומתחו ביניהם קו.",
    skill: "קשב חזותי ומיון",
    goalSkills: ["visual_matching", "visual_categorization", "visual_attention"],
    difficulty: "medium",
    ageRange: "5–9",
    source: "יצירה מקורית של StepUp",
    license: "לשימוש אישי בטיפול; אין להפיץ מחדש כמוצר",
  },
  {
    templateId: "tracing-curves",
    activityType: "tracing",
    title: "עוקבים אחרי הגלים",
    instructions: "עברו על הקווים המקווקווים באיטיות, מהנקודה אל הכוכב.",
    skill: "אחיזת כלי ותיאום עין–יד",
    goalSkills: ["fine_motor", "visual_motor", "graphomotor"],
    difficulty: "easy",
    ageRange: "3–6",
    source: "יצירה מקורית של StepUp",
    license: "לשימוש אישי בטיפול; אין להפיץ מחדש כמוצר",
  },
  {
    templateId: "tracing-paths",
    activityType: "tracing",
    title: "עוקבים אחרי המסלול",
    instructions: "עקבו אחרי כל מסלול מקווקו מהעיגול אל הכוכב, בלי להרים את העיפרון.",
    skill: "שליטה בקו ותכנון תנועה",
    goalSkills: ["graphomotor", "visual_planning", "visual_tracking"],
    difficulty: "challenge",
    ageRange: "5–9",
    source: "יצירה מקורית של StepUp",
    license: "לשימוש אישי בטיפול; אין להפיץ מחדש כמוצר",
  },
  {
    templateId: "slp-speech-sounds",
    activityType: "matching",
    title: "צליל, הברה ומילה",
    instructions: "הקלינאית תבחר צליל יעד. הקשיבו, אמרו אותו בהברה ואז בחרו מילה מתאימה. אפשר לדבר, להצביע או להשתמש בתת״ח.",
    skill: "היגוי ומודעות פונולוגית",
    professionKey: "speech_language_pathology",
    goalSkills: ["visual_matching", "visual_discrimination"],
    difficulty: "easy",
    ageRange: "3–10",
    source: "יצירה מקורית של StepUp · תבנית לקלינאות תקשורת",
    license: "לשימוש אישי בטיפול; אין להפיץ מחדש כמוצר",
  },
  {
    templateId: "slp-vocabulary-network",
    activityType: "matching",
    title: "מפת מילים",
    instructions: "בחרו תמונה או מילה. תארו לאיזו קבוצה היא שייכת, למה היא משמשת, איך היא נראית ואיפה פוגשים אותה. אפשר לענות בדיבור, במחווה או בתת״ח.",
    skill: "אוצר מילים, שליפה והגדרה",
    professionKey: "speech_language_pathology",
    goalSkills: ["visual_categorization", "visual_matching"],
    difficulty: "easy",
    ageRange: "3–10",
    source: "יצירה מקורית של StepUp · תבנית לקלינאות תקשורת",
    license: "לשימוש אישי בטיפול; אין להפיץ מחדש כמוצר",
  },
  {
    templateId: "slp-listening-sequence",
    activityType: "cut-paste",
    title: "מקשיבים ומסדרים רצף",
    instructions: "הקשיבו להוראה או לסיפור קצר. סדרו את התמונות לפי הרצף והראו מה קרה קודם, אחר כך ובסוף. אפשר לבקש לחזור על ההוראה.",
    skill: "הבנת הוראות, רצף וסיפור",
    professionKey: "speech_language_pathology",
    goalSkills: ["visual_sequencing", "visual_planning"],
    difficulty: "easy",
    ageRange: "3–10",
    source: "יצירה מקורית של StepUp · תבנית לקלינאות תקשורת",
    license: "לשימוש אישי בטיפול; אין להפיץ מחדש כמוצר",
  },
  {
    templateId: "slp-dialogue-turns",
    activityType: "matching",
    title: "מתרגלים תורות בשיחה",
    instructions: "בתורות, בחרו או אמרו משהו על נושא משותף. הקשיבו לתגובה, הוסיפו שאלה או תגובה, ותקנו בדרך שמתאימה לכם אם המסר לא הובן. אין דרישה לקשר עין.",
    skill: "יוזמה, הדדיות ותיקון בשיחה",
    professionKey: "speech_language_pathology",
    goalSkills: ["visual_matching", "visual_attention"],
    difficulty: "easy",
    ageRange: "3–10",
    source: "יצירה מקורית של StepUp · תבנית לקלינאות תקשורת",
    license: "לשימוש אישי בטיפול; אין להפיץ מחדש כמוצר",
  },
  {
    templateId: "slp-aac-choice-board",
    activityType: "matching",
    title: "לוח בחירה והודעה",
    instructions: "השתמשו בסמלים או בתמונות המוכרים לכם כדי לבחור, לבקש, לסרב או לשתף. אפשר להצביע, לדבר, להשתמש במחווה או בלוח התקשורת הרגיל שלכם.",
    skill: "בחירה ותקשורת תומכת וחליפית",
    professionKey: "speech_language_pathology",
    goalSkills: ["visual_matching", "visual_categorization"],
    difficulty: "easy",
    ageRange: "3–10",
    source: "יצירה מקורית של StepUp · תבנית לקלינאות תקשורת",
    license: "לשימוש אישי בטיפול; אין להפיץ מחדש כמוצר",
  },
  {
    templateId: "kt-transition-board",
    activityType: "visual-sequence",
    title: "מתכוננים לשלב הבא",
    instructions: "הגננת בוחרת יחד עם הילד/ה סמלים או תמונות מוכרים לשלב הנוכחי ולשלב הבא. אפשר לשנות, לעצור או להציע בחירה; הלוח אינו מחליף הכנה ותיווך במעבר עצמו.",
    skill: "התארגנות במעבר בעזרת רמז חזותי",
    professionKey: "kindergarten_teacher",
    goalSkills: ["visual_sequencing"],
    difficulty: "easy",
    ageRange: "3–6",
    source: "יצירה מקורית של StepUp · תבנית לגננת",
    license: "לשימוש במסגרת החינוכית; אין להפיץ מחדש כמוצר",
  },
  {
    templateId: "kt-activity-steps",
    activityType: "visual-sequence",
    title: "עושים פעילות בצעדים",
    instructions: "הגננת מציגה פעילות מוכרת ומוסיפה ציור או סמל אחד לכל שלב. התחילו בשניים או בשלושה שלבים, הציגו שלב אחד בכל פעם, ושנו את הרצף לפי מה שמתאים בפועל.",
    skill: "רצף חזותי בפעילות מובנית",
    professionKey: "kindergarten_teacher",
    goalSkills: ["visual_sequencing", "visual_planning"],
    difficulty: "easy",
    ageRange: "3–6",
    source: "יצירה מקורית של StepUp · תבנית לגננת",
    license: "לשימוש במסגרת החינוכית; אין להפיץ מחדש כמוצר",
  },
  {
    templateId: "kt-choice-board",
    activityType: "choice-board",
    title: "בוחרים ומבקשים",
    instructions: "הגננת מוסיפה שתי אפשרויות מוכרות, או סמל מוסכם לבקשת עזרה/הפסקה. אפשר לבחור בדיבור, בהצבעה, במחווה או באמצעי התקשורת המוכר לילד/ה; אין להשתמש בסמלים שלא נבחרו עבורו/ה.",
    skill: "בחירה ותקשורת תפקודית",
    professionKey: "kindergarten_teacher",
    goalSkills: ["visual_matching"],
    difficulty: "easy",
    ageRange: "3–6",
    source: "יצירה מקורית של StepUp · תבנית לגננת",
    license: "לשימוש במסגרת החינוכית; אין להפיץ מחדש כמוצר",
  },
  {
    templateId: "kt-turn-taking",
    activityType: "turn-taking",
    title: "משחקים בתורות",
    instructions: "השתמשו בסימן תור חזותי במהלך משחק משותף קצר ובהנחיית הגננת. אפשר לשנות את המשחק, להפסיק או להציע תמיכה; הדף אינו מודד שיתוף פעולה ואינו מחליף תיווך במשחק.",
    skill: "המתנה והדדיות במשחק",
    professionKey: "kindergarten_teacher",
    goalSkills: ["visual_sequencing"],
    difficulty: "easy",
    ageRange: "3–6",
    source: "יצירה מקורית של StepUp · תבנית לגננת",
    license: "לשימוש במסגרת החינוכית; אין להפיץ מחדש כמוצר",
  },
  {
    templateId: "kt-personal-routine",
    activityType: "visual-sequence",
    title: "רצף בשגרה אישית",
    instructions: "הגננת בוחרת שגרה מוכרת ומוסיפה תמונות או סמלים מדויקים שנבדקו על ידה. מציגים צעד אחד בכל פעם, מלווים את הפעולה בפועל ושומרים על השגחה ותמיכה מתאימות.",
    skill: "רצף חזותי בשגרה",
    professionKey: "kindergarten_teacher",
    goalSkills: ["visual_sequencing", "visual_planning"],
    difficulty: "easy",
    ageRange: "3–6",
    source: "יצירה מקורית של StepUp · תבנית לגננת",
    license: "לשימוש במסגרת החינוכית; אין להפיץ מחדש כמוצר",
  },
];

export const ACTIVITY_TYPE_LABELS: Record<VisualActivityType, string> = {
  coloring: "צביעה",
  "cut-paste": "גזירה והדבקה",
  maze: "מבוך",
  matching: "התאמה",
  tracing: "תרגול עקיבה",
  "visual-sequence": "רצף חזותי",
  "choice-board": "לוח בחירה",
  "turn-taking": "תורות במשחק",
};

export const DIFFICULTY_LABELS: Record<WorksheetDifficulty, string> = {
  easy: "קל",
  medium: "בינוני",
  challenge: "מאתגר",
};

export const WORKSHEET_INTEREST_LABELS = {
  vehicles: "כלי רכב",
  dinosaurs: "דינוזאורים",
  animals: "בעלי חיים",
  nature: "טבע",
  music: "מוזיקה",
  building: "בנייה",
} as const;

export type WorksheetInterestId = keyof typeof WORKSHEET_INTEREST_LABELS;

export function isVisualWorksheetData(value: unknown): value is VisualWorksheetData {
  if (!value || typeof value !== "object") return false;
  const data = value as Record<string, unknown>;
  const template = VISUAL_WORKSHEET_TEMPLATES.find((item) => item.templateId === data.templateId);
  return Boolean(
    template &&
      template.activityType === data.activityType &&
      ["easy", "medium", "challenge"].includes(String(data.difficulty)) &&
      typeof data.skill === "string" &&
      data.skill.trim().length > 0 &&
      data.skill.length <= 120 &&
      typeof data.ageRange === "string" &&
      data.ageRange.trim().length > 0 &&
      data.ageRange.length <= 30 &&
      (data.approvedGoalId === undefined ||
        (typeof data.approvedGoalId === "string" && data.approvedGoalId.length <= 100)),
  );
}

export function worksheetFromTemplate(
  template: VisualWorksheetTemplate,
  approvedGoalId?: string,
) {
  return {
    title: template.title,
    child_message: "",
    instructions: template.instructions,
    prompts: [],
    visual: {
      templateId: template.templateId,
      activityType: template.activityType,
      skill: template.skill,
      difficulty: template.difficulty,
      ageRange: template.ageRange,
      ...(approvedGoalId ? { approvedGoalId } : {}),
    } satisfies VisualWorksheetData,
  };
}
