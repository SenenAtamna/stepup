import type { WorksheetProfessionModule } from "./types";

export const KINDERGARTEN_TEACHER_WORKSHEETS: WorksheetProfessionModule = {
  key: "kindergarten_teacher",
  label: "גננת",
  implementation: "implemented",
  templateIds: [
    "kt-transition-board",
    "kt-activity-steps",
    "kt-choice-board",
    "kt-turn-taking",
    "kt-personal-routine",
  ],
  templateTitles: {
    "kt-transition-board": "מתכוננים לשלב הבא",
    "kt-activity-steps": "עושים פעילות בצעדים",
    "kt-choice-board": "בוחרים ומבקשים",
    "kt-turn-taking": "משחקים בתורות",
    "kt-personal-routine": "רצף בשגרה אישית",
  },
  templateSkills: {
    "kt-transition-board": "התארגנות במעבר בעזרת רמז חזותי",
    "kt-activity-steps": "רצף חזותי בפעילות מובנית",
    "kt-choice-board": "בחירה ותקשורת תפקודית",
    "kt-turn-taking": "המתנה והדדיות במשחק",
    "kt-personal-routine": "רצף חזותי בשגרה",
  },
  templateInstructions: {
    "kt-transition-board":
      "הגננת בוחרת יחד עם הילד/ה סמלים או תמונות מוכרים לשלב הנוכחי ולשלב הבא. אפשר לשנות, לעצור או להציע בחירה; הלוח אינו מחליף הכנה ותיווך במעבר עצמו.",
    "kt-activity-steps":
      "הגננת מציגה פעילות מוכרת ומוסיפה ציור או סמל אחד לכל שלב. התחילו בשניים או בשלושה שלבים, הציגו שלב אחד בכל פעם, ושנו את הרצף לפי מה שמתאים בפועל.",
    "kt-choice-board":
      "הגננת מוסיפה שתי אפשרויות מוכרות, או סמל מוסכם לבקשת עזרה/הפסקה. אפשר לבחור בדיבור, בהצבעה, במחווה או באמצעי התקשורת המוכר לילד/ה; אין להשתמש בסמלים שלא נבחרו עבורו/ה.",
    "kt-turn-taking":
      "השתמשו בסימן תור חזותי במהלך משחק משותף קצר ובהנחיית הגננת. אפשר לשנות את המשחק, להפסיק או להציע תמיכה; הדף אינו מודד שיתוף פעולה ואינו מחליף תיווך במשחק.",
    "kt-personal-routine":
      "הגננת בוחרת שגרה מוכרת ומוסיפה תמונות או סמלים מדויקים שנבדקו על ידה. מציגים צעד אחד בכל פעם, מלווים את הפעולה בפועל ושומרים על השגחה ותמיכה מתאימות.",
  },
  defaultFallbackTemplateId: "kt-choice-board",
  goalMappings: [
    {
      id: "kindergarten-transitions-and-predictability",
      categories: [],
      phrases: [
        "יעבור בין פעילויות ושגרות הגן",
        "ייגש לפעילות הבאה בעזרת לוח",
        "יסיים פעילות מועדפת לאחר הצגת",
        "יצפה ברצף התמונות של הפעילות המיוחדת",
        "הכנה חזותית לפני שינוי בסדר היום",
        "כרטיס מעבר",
      ],
      templateIds: ["kt-transition-board"],
      sources: [
        "ecological-approved-goals.json: kindergarten_teacher kt_goal_02 — מעברים ושגרות יום-יום",
        "ecological-approved-goals.json: kindergarten_teacher kt_goal_07 — הכנה חזותית לפעילות לא שגרתית",
      ],
    },
    {
      id: "kindergarten-structured-activity-sequence",
      categories: [],
      phrases: [
        "יבצע רצף פעילות מובנית",
        "ישלים רצף של 2–3 שלבי עבודה",
        "כרטיסיית שלבים",
        "פירוק משימה לשלבים קצרים",
      ],
      templateIds: ["kt-activity-steps"],
      sources: [
        "ecological-approved-goals.json: kindergarten_teacher kt_goal_03 — תפקודים ניהוליים והתארגנות במשימה",
      ],
    },
    {
      id: "kindergarten-choice-and-functional-communication",
      categories: [],
      phrases: [
        "יבחר משחק או פעילות מתוך שתי אפשרויות",
        "יגיב בהצבעה, במילה או בלוח בחירה",
        "יביע צורך, בחירה, בקשת עזרה או בקשת הפסקה",
        "יבקש פריט מועדף או עזרה",
        "ישתמש בכרטיס הפסקה או במחווה מוסכמת",
      ],
      templateIds: ["kt-choice-board"],
      sources: [
        "ecological-approved-goals.json: kindergarten_teacher kt_goal_01 — תגובה לתוכן מפגש",
        "ecological-approved-goals.json: kindergarten_teacher kt_goal_03 — בחירה מתוך שתי אפשרויות",
        "ecological-approved-goals.json: kindergarten_teacher kt_goal_06 — תקשורת תפקודית",
      ],
    },
    {
      id: "kindergarten-turn-taking-in-play",
      categories: [],
      phrases: [
        "ימתין לתורו במשחק מובנה בעזרת סימון חזותי",
        "תוך שמירה על תורות",
      ],
      templateIds: ["kt-turn-taking"],
      sources: [
        "ecological-approved-goals.json: kindergarten_teacher kt_goal_04 — משחק חברתי ושיתוף עם בני גיל",
      ],
    },
    {
      id: "kindergarten-personal-routine-sequence",
      categories: [],
      phrases: [
        "ישלים את רצף שטיפת הידיים וניגובן",
        "יבצע באופן עצמאי שלבים מרכזיים בשגרות",
        "יפתח את קופסת האוכל",
        "התארגנות אישית בגן",
      ],
      templateIds: ["kt-personal-routine"],
      sources: [
        "ecological-approved-goals.json: kindergarten_teacher kt_goal_05 — עצמאות בשגרות אישיות",
      ],
    },
  ],
  interestThemes: {
    vehicles: { label: "כלי רכב", visualCue: "small, simple vehicle outlines as optional decoration" },
    dinosaurs: { label: "דינוזאורים", visualCue: "friendly, non-threatening dinosaur outlines as optional decoration" },
    animals: { label: "בעלי חיים", visualCue: "friendly animal outlines as optional decoration" },
    nature: { label: "טבע", visualCue: "simple leaves and flowers as optional decoration" },
    music: { label: "מוזיקה", visualCue: "simple musical-note outlines as optional decoration" },
    building: { label: "בנייה", visualCue: "simple blocks as optional decoration" },
  },
  interestFallbackTemplateIds: {
    vehicles: "kt-choice-board",
    dinosaurs: "kt-activity-steps",
    animals: "kt-choice-board",
    nature: "kt-transition-board",
    music: "kt-turn-taking",
    building: "kt-activity-steps",
  },
  imageStyle:
    "Age-appropriate, friendly, uncluttered black-and-white visual supports for a Hebrew kindergarten activity, designed for children ages 3–6 with large blank picture spaces, simple shapes, generous whitespace, and predictable visual grouping.",
  imageSafety: [
    "Use an A4 portrait layout with clear printable margins and high-contrast outlines.",
    "Do not include names, faces, identifying details, child records, diagnoses, private observations, or a child's actual goal in the image.",
    "Use blank spaces for symbols or photographs chosen and checked by the kindergarten teacher; never invent a child-specific communication system.",
    "Do not use scores, grades, reward charts, compliance language, deficit labels, forced participation, or pressure to finish.",
    "Do not portray playground equipment, food, toileting, hygiene steps, or safety instructions as complete or universally safe; a teacher must choose and supervise any real routine.",
    "Do not suggest that a visual aid replaces group routines, active adult mediation, direct practice, playground supervision, or individualized intervention.",
    "Use interest motifs only as optional decoration, separate from the main visual support.",
    "Put all Hebrew instructions outside the artwork in the existing RTL document flow.",
  ],
  imageDirections: {
    "kt-transition-board":
      "Draw two large, equally weighted empty picture cards in a clear Hebrew right-to-left first/next arrangement with one gentle connector; do not prefill the routine, add a timer, or imply the transition must happen.",
    "kt-activity-steps":
      "Draw two or three large empty picture cards in a right-to-left sequence, with subtle connectors and ample space for teacher-chosen activity symbols; no numbers, written steps, or ready-made academic content.",
    "kt-choice-board":
      "Draw two equally sized, clearly separated empty choice cards and a small optional blank request area; no prefilled AAC symbols, faces, rankings, or correct/incorrect marks.",
    "kt-turn-taking":
      "Draw two equal play areas with a shared neutral turn token and a short alternating path; no people, winners, points, rewards, or compliance cues.",
    "kt-personal-routine":
      "Draw two or three large blank routine-step cards in a right-to-left sequence; show no food, bathroom, water, soap, hazards, or assumed routine symbols.",
  },
};
