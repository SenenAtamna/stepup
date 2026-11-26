import type { WorksheetProfessionModule } from "./types";

export const OCCUPATIONAL_THERAPY_WORKSHEETS: WorksheetProfessionModule = {
  key: "occupational_therapy",
  label: "ריפוי בעיסוק",
  implementation: "implemented",
  templateIds: [
    "coloring-garden",
    "coloring-weather",
    "cut-paste-shapes",
    "cut-paste-pattern",
    "maze-garden",
    "maze-home",
    "matching-shapes",
    "matching-objects",
    "tracing-curves",
    "tracing-paths",
  ],
  defaultFallbackTemplateId: "coloring-garden",
  goalMappings: [
    {
      id: "fine-motor-and-graphomotor",
      categories: ["מוטוריקה עדינה", "מוטוריקה עדינה וכתיבה", "motor_fine"],
      phrases: [
        "מוטוריקה עדינה", "אחיזת עיפרון", "אחיזה פונקציונלית", "אחיזה תפקודית",
        "גזירה", "מספריים", "הפרדת תנועה באצבעות", "מניפולציה של חפצים",
        "ויסות כוח", "גרפומוטור", "גרפו מוטורי", "כתיבה", "שמירה על שורות",
        "שליטה בקו", "תיאום עין-יד", "תיאום עין–יד", "קשתות כף היד",
      ],
      templateIds: ["cut-paste-shapes", "tracing-curves", "tracing-paths", "coloring-garden"],
      sources: [
        "GOAL_BANK: מוטוריקה עדינה",
        "GOAL_BANK: מוטוריקה עדינה וכתיבה",
        "OT early-childhood goal bank: motor_fine",
        "Comprehensive approved OT goals: handwriting, scissors, and hand control",
      ],
    },
    {
      id: "visual-perception-and-matching",
      categories: ["תפיסה חזותית", "קשב חזותי", "visual_perception"],
      phrases: [
        "סריקה חזותית", "הבחנה חזותית", "תפיסה חזותית", "התאמה חזותית",
        "התאמת צורות", "התאמת פריטים", "זיהוי צורות", "הבדלים בין תמונות",
        "דמות ורקע", "זיכרון עבודה חזותי", "מיקוד חזותי",
      ],
      templateIds: ["matching-shapes", "matching-objects"],
      sources: [
        "GOAL_BANK: קוגניטיבי",
        "Comprehensive approved OT goals: visual perception and scanning",
      ],
    },
    {
      id: "visual-sequencing-and-motor-planning",
      categories: ["תכנון וארגון", "תפקודים ניהוליים", "visual_sequencing"],
      phrases: [
        "רצף חזותי", "רצף פעולות", "סידור רצף", "השלמת רצף", "תכנון מוטורי",
        "תכנון תנועה", "תכנון מסלול", "פתרון בעיות חזותי", "תכנון וארגון שלבי עבודה",
      ],
      templateIds: ["cut-paste-pattern", "maze-garden", "maze-home"],
      sources: [
        "GOAL_BANK: קוגניטיבי",
        "OT early-childhood goal bank: motor_gross and guided movement planning",
        "Comprehensive approved OT goals: planning and sequencing",
      ],
    },
    {
      id: "daily-living-and-self-care",
      categories: ["עצמאות (ADL)", "adl"],
      phrases: [
        "לבוש", "רכיסת כפתורים", "רוכסנים", "שטיפת ידיים", "היגיינה אישית",
        "עצמאות באכילה", "סכו\"ם", "הכנת הילקוט", "ציוד אישי",
      ],
      templateIds: [],
      sources: [
        "GOAL_BANK: עצמאות (ADL)",
        "OT early-childhood goal bank: adl",
        "Comprehensive approved OT goals: dressing, organization, eating, and hygiene",
      ],
    },
    {
      id: "gross-motor-and-balance",
      categories: ["מוטוריקה גסה", "motor_gross"],
      phrases: [
        "שיווי משקל", "מוטוריקה גסה", "תיאום עין-יד במשחקי כדור",
        "רצף תנועתי", "מסלול מכשולים", "חציית קו אמצע",
      ],
      templateIds: [],
      sources: [
        "GOAL_BANK: מוטוריקה גסה",
        "OT early-childhood goal bank: motor_gross",
        "Comprehensive approved OT goals: bilateral coordination and movement",
      ],
    },
    {
      id: "sensory-regulation",
      categories: ["ויסות חושי", "sensory"],
      phrases: [
        "ויסות חושי", "אסטרטגיות הרגעה", "סבילות למגע", "חיפוש תנועה",
        "מודעות גוף", "הפסקות תנועה",
      ],
      templateIds: [],
      sources: [
        "GOAL_BANK: ויסות חושי",
        "OT early-childhood goal bank: sensory",
        "Comprehensive approved OT goals: sensory regulation",
      ],
    },
    {
      id: "social-emotional-participation",
      categories: ["חברתי-רגשי", "social"],
      phrases: [
        "משחק משותף", "תור במשחק", "יזום אינטראקציה", "הבעת רגשות",
        "התמודדות עם תסכול", "ביטחון עצמי",
      ],
      templateIds: [],
      sources: [
        "GOAL_BANK: חברתי-רגשי",
        "OT early-childhood goal bank: social participation",
      ],
    },
  ],
  interestThemes: {
    vehicles: { label: "כלי רכב", visualCue: "small, simple vehicle-shaped decorative details" },
    dinosaurs: { label: "דינוזאורים", visualCue: "friendly, non-threatening dinosaur silhouettes" },
    animals: { label: "בעלי חיים", visualCue: "friendly animal silhouettes" },
    nature: { label: "טבע", visualCue: "leaves, flowers, and simple outdoor details" },
    music: { label: "מוזיקה", visualCue: "simple musical-note and instrument details" },
    building: { label: "בנייה", visualCue: "blocks and simple construction shapes" },
  },
  interestFallbackTemplateIds: {
    vehicles: "matching-objects",
    dinosaurs: "maze-garden",
    animals: "maze-garden",
    nature: "maze-garden",
    music: "coloring-garden",
    building: "cut-paste-pattern",
  },
  imageStyle:
    "Child-friendly, uncluttered black-and-white line art for a printable occupational-therapy worksheet; generous whitespace, clear contours, and large touch-friendly shapes.",
  imageSafety: [
    "A4 portrait composition with a clear printable safe margin.",
    "Do not render words, letters, numbers, names, faces, or identifying details in the artwork.",
    "Do not include child records, diagnoses, session notes, or other personal or clinical data.",
    "Keep the selected activity's visual task unambiguous; interest motifs are decorative and must not replace the task.",
    "Use calm, neutral, non-stereotyped imagery without hazards or medical claims.",
    "All instructions and labels are added separately by the application in Hebrew RTL.",
  ],
};
