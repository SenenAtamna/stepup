import type { WorksheetProfessionModule } from "./types";

export const SPECIAL_EDUCATION_WORKSHEETS: WorksheetProfessionModule = {
  key: "special_education",
  label: "חינוך מיוחד והוראה מותאמת",
  implementation: "implemented",
  templateIds: ["cut-paste-pattern", "matching-objects"],
  templateTitles: {
    "cut-paste-pattern": "מחלקים משימה לצעדים",
    "matching-objects": "ממיינים ומארגנים",
  },
  templateSkills: {
    "cut-paste-pattern": "פירוק משימה ורצף חזותי",
    "matching-objects": "מיון חזותי וארגון ציוד",
  },
  templateInstructions: {
    "cut-paste-pattern":
      "בחרו יחד משימה לימודית או שגרתית מוכרת, וכתבו או ציירו בכרטיסים את הצעדים שלה. אפשר להציג צעד אחד בכל פעם, לשנות את הרצף או לעצור; הדף אינו בודק קריאה, כתיבה או חשבון.",
    "matching-objects":
      "הוסיפו בכרטיסים סמלים או ציורים מוכרים של פריטים, ואז התאימו או מיינו אותם לקבוצות שנבחרו מראש. אפשר להשאיר כרטיסים ריקים או לשנות את הקבוצות לפי חומר הלימוד.",
  },
  defaultFallbackTemplateId: "cut-paste-pattern",
  goalMappings: [
    {
      id: "break-task-into-steps",
      categories: [],
      phrases: [
        "פירוק משימה מורכבת לשלבים ברורים",
        "תכנון וארגון שלבי עבודה",
        "הבנת הוראות לימודיות רב-שלביות",
        "הבנת הוראות מורכבות ורב-שלביות",
        "שני שלבים עוקבים לפי כרטיס רצף",
      ],
      templateIds: ["cut-paste-pattern"],
      sources: [
        "Approved special-education clinical goals: decompose a complex task into clear steps",
        "GOAL_BANK: planning and organizing work steps and understanding multi-step learning instructions",
        "Approved ecological special-education goal: use a visual sequence to break down a task",
      ],
    },
    {
      id: "organize-and-sort-materials",
      categories: [],
      phrases: [
        "התארגנות עצמאית עם ציוד האישי",
        "התארגנות עצמאית עם הציוד האישי",
        "סידור עצמאי של הילקוט",
        "סידור הילקוט בהתאם למערכת השעות",
        "שמירה על סדר וניקיון סביבת העבודה האישית",
        "מיון חזותי של ציוד הלמידה",
      ],
      templateIds: ["matching-objects"],
      sources: [
        "GOAL_BANK: independence and organization, including school materials and workspace",
      ],
    },
  ],
  interestThemes: {
    vehicles: { label: "כלי רכב", visualCue: "small, simple vehicle outlines as optional decoration" },
    dinosaurs: { label: "דינוזאורים", visualCue: "friendly dinosaur outlines as optional decoration" },
    animals: { label: "בעלי חיים", visualCue: "friendly animal outlines as optional decoration" },
    nature: { label: "טבע", visualCue: "simple leaves and flowers as optional decoration" },
    music: { label: "מוזיקה", visualCue: "simple music-note outlines as optional decoration" },
    building: { label: "בנייה", visualCue: "simple block outlines as optional decoration" },
  },
  interestFallbackTemplateIds: {
    vehicles: "matching-objects",
    dinosaurs: "matching-objects",
    animals: "matching-objects",
    nature: "matching-objects",
    music: "matching-objects",
    building: "matching-objects",
  },
  imageStyle:
    "Clear, low-clutter visual supports for special education: short ordered steps, large sorting areas, and familiar visual choices with generous spacing.",
  imageSafety: [
    "Use a printable A4 portrait page with high contrast, clear grouping, and simple blank areas for teacher-added symbols or drawings.",
    "Do not render child names, identifying details, diagnoses, individualized educational records, or the learner's actual goal in the artwork.",
    "Do not pretend the template assesses reading, writing, math, comprehension, or academic mastery.",
    "Keep interest motifs optional and decorative; they must not obscure the learning organizer.",
    "Do not use scores, grades, deficit labels, stigmatizing symbols, or pressure to finish.",
    "Add Hebrew instructions separately in RTL.",
  ],
  imageDirections: {
    "cut-paste-pattern":
      "Show a simple left-to-right or right-to-left sequence of two to four large blank step cards, connected by subtle arrows, with blank removable cards below; no prefilled academic questions or text.",
    "matching-objects":
      "Show two large empty sorting areas with several blank picture cards below, spaced clearly for matching or grouping; do not preselect categories or include letters, numbers, or school grades.",
  },
};
