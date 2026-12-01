import type { WorksheetGoalSkill } from "@workspace/stepup-catalog/worksheet-goal-compatibility";
import {
  getWorksheetProfessionModule,
  isWorksheetTemplateCompatibleForProfession,
} from "@workspace/stepup-catalog/worksheet-professions";

export const VISUAL_WORKSHEET_CATALOG = {
  "coloring-garden": { activityType: "coloring", title: "בגינה שלי", instructions: "צבעו את הפרחים, העלים והשמש. אפשר להוסיף ציור משלכם.", skill: "מוטוריקה עדינה וצביעה", goalSkills: ["fine_motor", "visual_motor"], difficulty: "easy", ageRange: "3–6" },
  "coloring-weather": { activityType: "coloring", title: "יום בשמש", instructions: "צבעו את השמש והעננים. הוסיפו בשמיים צורה אחת משלכם.", skill: "תיאום עין–יד וצביעה", goalSkills: ["fine_motor", "visual_motor"], difficulty: "medium", ageRange: "5–8" },
  "cut-paste-shapes": { activityType: "cut-paste", title: "גוזרים וממיינים צורות", instructions: "גזרו לאורך הקווים המקווקווים והדביקו כל צורה במקום המתאים.", skill: "גזירה, התאמה ומיון", goalSkills: ["fine_motor", "visual_matching", "visual_categorization"], difficulty: "easy", ageRange: "4–7" },
  "cut-paste-pattern": { activityType: "cut-paste", title: "משלימים רצף", instructions: "גזרו את הצורות שבתחתית הדף והדביקו כל צורה במשבצת המתאימה.", skill: "תכנון מוטורי ורצפים", goalSkills: ["fine_motor", "visual_sequencing", "visual_planning"], difficulty: "medium", ageRange: "5–9" },
  "maze-garden": { activityType: "maze", title: "מוצאים דרך לגינה", instructions: "עקבו עם האצבע או עם העיפרון ועזרו לדבורה להגיע לפרח.", skill: "תכנון חזותי ומעקב אחר מסלול", goalSkills: ["visual_planning", "visual_tracking"], difficulty: "easy", ageRange: "4–7" },
  "maze-home": { activityType: "maze", title: "הדרך הביתה", instructions: "מצאו מסלול מהבית אל העץ בלי לעבור דרך המשבצות האפורות.", skill: "פתרון בעיות ותכנון", goalSkills: ["visual_planning", "problem_solving"], difficulty: "challenge", ageRange: "6–10" },
  "matching-shapes": { activityType: "matching", title: "מתאימים צורות", instructions: "מתחו קו בין כל צורה לצורה הזהה לה.", skill: "סריקה חזותית והתאמה", goalSkills: ["visual_matching", "visual_discrimination", "visual_attention"], difficulty: "easy", ageRange: "3–6" },
  "matching-objects": { activityType: "matching", title: "מתאימים פריטים", instructions: "מצאו את הפריט הזהה בכל שורה ומתחו ביניהם קו.", skill: "קשב חזותי ומיון", goalSkills: ["visual_matching", "visual_categorization", "visual_attention"], difficulty: "medium", ageRange: "5–9" },
  "tracing-curves": { activityType: "tracing", title: "עוקבים אחרי הגלים", instructions: "עברו על הקווים המקווקווים באיטיות, מהנקודה אל הכוכב.", skill: "אחיזת כלי ותיאום עין–יד", goalSkills: ["fine_motor", "visual_motor", "graphomotor"], difficulty: "easy", ageRange: "3–6" },
  "tracing-paths": { activityType: "tracing", title: "עוקבים אחרי המסלול", instructions: "עקבו אחרי כל מסלול מקווקו מהעיגול אל הכוכב, בלי להרים את העיפרון.", skill: "שליטה בקו ותכנון תנועה", goalSkills: ["graphomotor", "visual_planning", "visual_tracking"], difficulty: "challenge", ageRange: "5–9" },
  "slp-speech-sounds": { activityType: "matching", title: "צליל, הברה ומילה", instructions: "הקלינאית תבחר צליל יעד. הקשיבו, אמרו אותו בהברה ואז בחרו מילה מתאימה. אפשר לדבר, להצביע או להשתמש בתת״ח.", skill: "היגוי ומודעות פונולוגית", goalSkills: ["visual_matching", "visual_discrimination"], professionKey: "speech_language_pathology", difficulty: "easy", ageRange: "3–10" },
  "slp-vocabulary-network": { activityType: "matching", title: "מפת מילים", instructions: "בחרו תמונה או מילה. תארו לאיזו קבוצה היא שייכת, למה היא משמשת, איך היא נראית ואיפה פוגשים אותה. אפשר לענות בדיבור, במחווה או בתת״ח.", skill: "אוצר מילים, שליפה והגדרה", goalSkills: ["visual_categorization", "visual_matching"], professionKey: "speech_language_pathology", difficulty: "easy", ageRange: "3–10" },
  "slp-listening-sequence": { activityType: "cut-paste", title: "מקשיבים ומסדרים רצף", instructions: "הקשיבו להוראה או לסיפור קצר. סדרו את התמונות לפי הרצף והראו מה קרה קודם, אחר כך ובסוף. אפשר לבקש לחזור על ההוראה.", skill: "הבנת הוראות, רצף וסיפור", goalSkills: ["visual_sequencing", "visual_planning"], professionKey: "speech_language_pathology", difficulty: "easy", ageRange: "3–10" },
  "slp-dialogue-turns": { activityType: "matching", title: "מתרגלים תורות בשיחה", instructions: "בתורות, בחרו או אמרו משהו על נושא משותף. הקשיבו לתגובה, הוסיפו שאלה או תגובה, ותקנו בדרך שמתאימה לכם אם המסר לא הובן. אין דרישה לקשר עין.", skill: "יוזמה, הדדיות ותיקון בשיחה", goalSkills: ["visual_matching", "visual_attention"], professionKey: "speech_language_pathology", difficulty: "easy", ageRange: "3–10" },
  "slp-aac-choice-board": { activityType: "matching", title: "לוח בחירה והודעה", instructions: "השתמשו בסמלים או בתמונות המוכרים לכם כדי לבחור, לבקש, לסרב או לשתף. אפשר להצביע, לדבר, להשתמש במחווה או בלוח התקשורת הרגיל שלכם.", skill: "בחירה ותקשורת תומכת וחליפית", goalSkills: ["visual_matching", "visual_categorization"], professionKey: "speech_language_pathology", difficulty: "easy", ageRange: "3–10" },
  "kt-transition-board": { activityType: "visual-sequence", title: "מתכוננים לשלב הבא", instructions: "הגננת בוחרת יחד עם הילד/ה סמלים או תמונות מוכרים לשלב הנוכחי ולשלב הבא. אפשר לשנות, לעצור או להציע בחירה; הלוח אינו מחליף הכנה ותיווך במעבר עצמו.", skill: "התארגנות במעבר בעזרת רמז חזותי", goalSkills: ["visual_sequencing"], professionKey: "kindergarten_teacher", difficulty: "easy", ageRange: "3–6" },
  "kt-activity-steps": { activityType: "visual-sequence", title: "עושים פעילות בצעדים", instructions: "הגננת מציגה פעילות מוכרת ומוסיפה ציור או סמל אחד לכל שלב. התחילו בשניים או בשלושה שלבים, הציגו שלב אחד בכל פעם, ושנו את הרצף לפי מה שמתאים בפועל.", skill: "רצף חזותי בפעילות מובנית", goalSkills: ["visual_sequencing", "visual_planning"], professionKey: "kindergarten_teacher", difficulty: "easy", ageRange: "3–6" },
  "kt-choice-board": { activityType: "choice-board", title: "בוחרים ומבקשים", instructions: "הגננת מוסיפה שתי אפשרויות מוכרות, או סמל מוסכם לבקשת עזרה/הפסקה. אפשר לבחור בדיבור, בהצבעה, במחווה או באמצעי התקשורת המוכר לילד/ה; אין להשתמש בסמלים שלא נבחרו עבורו/ה.", skill: "בחירה ותקשורת תפקודית", goalSkills: ["visual_matching"], professionKey: "kindergarten_teacher", difficulty: "easy", ageRange: "3–6" },
  "kt-turn-taking": { activityType: "turn-taking", title: "משחקים בתורות", instructions: "השתמשו בסימן תור חזותי במהלך משחק משותף קצר ובהנחיית הגננת. אפשר לשנות את המשחק, להפסיק או להציע תמיכה; הדף אינו מודד שיתוף פעולה ואינו מחליף תיווך במשחק.", skill: "המתנה והדדיות במשחק", goalSkills: ["visual_sequencing"], professionKey: "kindergarten_teacher", difficulty: "easy", ageRange: "3–6" },
  "kt-personal-routine": { activityType: "visual-sequence", title: "רצף בשגרה אישית", instructions: "הגננת בוחרת שגרה מוכרת ומוסיפה תמונות או סמלים מדויקים שנבדקו על ידה. מציגים צעד אחד בכל פעם, מלווים את הפעולה בפועל ושומרים על השגחה ותמיכה מתאימות.", skill: "רצף חזותי בשגרה", goalSkills: ["visual_sequencing", "visual_planning"], professionKey: "kindergarten_teacher", difficulty: "easy", ageRange: "3–6" },
} as const;

export type VisualWorksheetGoalSkill = WorksheetGoalSkill;

export const FALLBACK_THEME_INTERESTS = {
  vehicles: "כלי רכב",
  dinosaurs: "דינוזאורים",
  animals: "בעלי חיים",
  nature: "טבע",
  music: "מוזיקה",
  building: "בנייה",
} as const;

export const SESSION_SCAFFOLDING_LEVELS = {
  full_support: "תיווך מלא והדגמה",
  partial_support: "תיווך חלקי ורמזים לפי הצורך",
  mostly_independent: "עצמאות עם עזרה זמינה",
} as const;

export type SessionScaffoldingLevel = keyof typeof SESSION_SCAFFOLDING_LEVELS;

export type SafeVisualWorksheet = {
  templateId: keyof typeof VISUAL_WORKSHEET_CATALOG;
  activityType: (typeof VISUAL_WORKSHEET_CATALOG)[keyof typeof VISUAL_WORKSHEET_CATALOG]["activityType"];
  skill: string;
  difficulty: "easy" | "medium" | "challenge";
  ageRange: string;
  approvedGoalId?: string;
};

export function normalizeVisualWorksheet(value: unknown): SafeVisualWorksheet | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const templateId = String(input.templateId || "") as keyof typeof VISUAL_WORKSHEET_CATALOG;
  const template = VISUAL_WORKSHEET_CATALOG[templateId];
  if (!template) return null;
  if (input.activityType !== template.activityType) return null;
  if (!["easy", "medium", "challenge"].includes(String(input.difficulty))) return null;
  if (typeof input.skill !== "string" || input.skill.trim().length === 0 || input.skill.length > 120) return null;
  if (typeof input.ageRange !== "string" || input.ageRange.trim().length === 0 || input.ageRange.length > 30) return null;
  if (
    input.approvedGoalId !== undefined &&
    (typeof input.approvedGoalId !== "string" || input.approvedGoalId.length > 100)
  ) return null;
  return {
    templateId,
    activityType: template.activityType,
    skill: input.skill.trim(),
    difficulty: input.difficulty as SafeVisualWorksheet["difficulty"],
    ageRange: input.ageRange.trim(),
    ...(typeof input.approvedGoalId === "string" ? { approvedGoalId: input.approvedGoalId } : {}),
  };
}

export function normalizeWorksheetInput(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const clean: Record<string, unknown> = {};
  for (const field of ["title", "child_message", "instructions"] as const) {
    if (input[field] !== undefined) {
      if (typeof input[field] !== "string") return null;
      const maxLength = field === "title" ? 160 : field === "child_message" ? 400 : 2000;
      clean[field] = input[field].slice(0, maxLength);
    }
  }
  if (input.prompts !== undefined) {
    if (!Array.isArray(input.prompts) || input.prompts.length > 20) return null;
    if (input.prompts.some((prompt) => typeof prompt !== "string")) return null;
    clean.prompts = input.prompts.map((prompt) => (prompt as string).slice(0, 240));
  }
  if (input.visual !== undefined && input.visual !== null) {
    const visual = normalizeVisualWorksheet(input.visual);
    if (!visual) return null;
    clean.visual = visual;
  }
  return clean;
}

export function buildTemplatePreparationFallback(input: {
  profession: string;
  templateId: string;
  childAge: number;
  approvedGoal?: { id: string; description: string; category?: string };
  workFocus?: { description: string; category?: string };
  themeInterest?: string;
  scaffoldingLevel: string;
}) {
  if (
    input.approvedGoal !== undefined &&
    (
      typeof input.approvedGoal?.id !== "string" ||
      !input.approvedGoal.id.trim() ||
      typeof input.approvedGoal.description !== "string" ||
      !input.approvedGoal.description.trim()
    )
  ) {
    return null;
  }
  const professionModule = getWorksheetProfessionModule(input.profession);
  const template = VISUAL_WORKSHEET_CATALOG[
    input.templateId as keyof typeof VISUAL_WORKSHEET_CATALOG
  ];
  const ageRange = template?.ageRange.match(/^(\d+)[–-](\d+)$/);
  const minimumAge = ageRange ? Number(ageRange[1]) : Number.NaN;
  const maximumAge = ageRange ? Number(ageRange[2]) : Number.NaN;
  const selectedLevel =
    Object.hasOwn(SESSION_SCAFFOLDING_LEVELS, input.scaffoldingLevel)
      ? SESSION_SCAFFOLDING_LEVELS[input.scaffoldingLevel as SessionScaffoldingLevel]
      : undefined;
  const selectedTheme =
    input.themeInterest && Object.hasOwn(FALLBACK_THEME_INTERESTS, input.themeInterest)
      ? FALLBACK_THEME_INTERESTS[
          input.themeInterest as keyof typeof FALLBACK_THEME_INTERESTS
        ]
      : undefined;
  const approvedGoal = input.approvedGoal
    ? {
        id: input.approvedGoal.id.trim(),
        description: input.approvedGoal.description.trim(),
        category: input.approvedGoal.category,
      }
    : null;
  const workFocus = input.workFocus?.description.trim() || template?.skill || "";

  if (
    !template ||
    !professionModule ||
    professionModule.implementation !== "implemented" ||
    !professionModule.templateIds.includes(input.templateId) ||
    !Number.isFinite(input.childAge) ||
    input.childAge < minimumAge ||
    input.childAge > maximumAge ||
    !workFocus ||
    (approvedGoal && !isWorksheetTemplateCompatibleForProfession(
      input.profession,
      input.templateId,
      approvedGoal,
    )) ||
    !selectedLevel ||
    (input.themeInterest && !selectedTheme)
  ) {
    return null;
  }

  const difficulty = {
    full_support: "easy",
    partial_support: "medium",
    mostly_independent: "challenge",
  }[input.scaffoldingLevel as SessionScaffoldingLevel] as "easy" | "medium" | "challenge";
  const goal = approvedGoal
    ? { id: approvedGoal.id, description: approvedGoal.description }
    : null;
  const scaffoldNotes = {
    full_support: "להציג שלב אחד בכל פעם, להדגים ולבצע יחד לפי הצורך.",
    partial_support: "להציע רמז קצר ולהפחית תיווך כאשר מתאפשר.",
    mostly_independent: "לאפשר ניסיון עצמאי ולהציע עזרה קצרה לפי הצורך.",
  }[input.scaffoldingLevel as SessionScaffoldingLevel];
  const activityName = template.title;
  const themeNote = selectedTheme
    ? `תחום העניין שנבחר הוא ${selectedTheme}; אפשר לשלבו בדוגמאות בעל־פה רק אם הוא מתאים לתבנית, בלי לשנות את מטרת הפעילות.`
    : "";
  const focusLabel = goal
    ? `תרגול המטרה המאושרת: ${goal.description}`
    : `מיקוד עבודה מוצע לבדיקה מתוך מאגר ${professionModule.label}: ${workFocus}`;

  return {
    therapist_plan: {
      focus: focusLabel,
      session_structure: [
        {
          duration: "פעילות מרכזית",
          activity: activityName,
          purpose: focusLabel,
        },
      ],
      therapist_notes: [
        "ההכנה נבנתה מתבנית מוכנה, ללא יצירת תוכן באמצעות AI.",
        `רמת התיווך שנבחרה: ${selectedLevel}. ${scaffoldNotes}`,
        goal ? "" : "המיקוד אינו מטרה מאושרת בתל״א ויש לבדוק התאמה לפני השימוש.",
        themeNote,
        "יש לבדוק התאמה לילד/ה ולשנות לפי הצורך לפני השימוש.",
      ]
        .filter(Boolean)
        .join(" "),
    },
    activities: [
      {
        name: activityName,
        rationale: goal
          ? `תבנית מתוך ספריית StepUp שנקשרה למטרה המאושרת שנבחרה: ${goal.description}.`
          : `תבנית מקורית מתוך ספריית StepUp למיקוד העבודה: ${workFocus}. יש לבדוק התאמה לפני השימוש.`,
        goal: template.skill,
        evidence: [
          goal ? `מטרה מאושרת: ${goal.description}` : `מיקוד עבודה מוצע: ${workFocus}`,
          "תבנית מקורית מספריית StepUp",
        ],
        steps: [template.instructions, scaffoldNotes],
        materials: [],
        age_adaptation: `טווח הגיל של התבנית: ${template.ageRange}`,
        environmental_adaptations: [],
        scaffolding: {
          if_too_hard: "לקצר את הפעילות או להדגים חלק ממנה.",
          if_too_easy: "להוסיף שלב קטן רק אם הוא מתאים למטרה.",
        },
        goal_links: goal ? [goal.description] : [],
      },
    ],
    materials: [],
    goal_links: goal ? [goal] : [],
    worksheet: {
      title: activityName,
      child_message: "אפשר להתקדם בקצב שמתאים לך ולבקש עזרה.",
      instructions: template.instructions,
      prompts: [],
      visual: {
        templateId: input.templateId,
        activityType: template.activityType,
        skill: template.skill,
        difficulty,
        ageRange: template.ageRange,
        ...(goal ? { approvedGoalId: goal.id } : {}),
      },
    },
    _metadata: {
      templateId: input.templateId,
      themeInterest: input.themeInterest || null,
      scaffoldingLevel: input.scaffoldingLevel,
      single_goal_focus: goal
        ? {
            origin: "approved_goal",
            id: goal.id,
            description: goal.description,
            category: "category" in goal && typeof goal.category === "string" ? goal.category : null,
          }
        : {
            origin: "profession_library",
            id: null,
            description: workFocus,
            domain: input.workFocus?.category || null,
            activity: activityName,
            requires_therapist_review: true,
          },
    },
  };
}
