import type { WorksheetProfessionModule } from "./types";

export const BEHAVIOR_ANALYSIS_WORKSHEETS: WorksheetProfessionModule = {
  key: "behavior_analysis",
  label: "ניתוח התנהגות",
  implementation: "implemented",
  templateIds: ["matching-shapes", "cut-paste-pattern"],
  templateTitles: {
    "matching-shapes": "בוחרים מה עכשיו",
    "cut-paste-pattern": "רצף צעדים קצר",
  },
  templateSkills: {
    "matching-shapes": "בחירה חזותית בין אפשרויות",
    "cut-paste-pattern": "רצף חזותי של שלבים",
  },
  templateInstructions: {
    "matching-shapes":
      "הציגו שתי אפשרויות שוות וברורות. אפשר לבחור, להצביע, לשנות בחירה או לבקש עזרה או הפסקה; אין חובה לבחור או להשלים.",
    "cut-paste-pattern":
      "סדרו יחד רצף קצר של שניים או שלושה שלבים מוכרים. אפשר לשנות את הרצף, לעצור או לבחור רק שלב אחד; הדף אינו מחייב השלמה.",
  },
  defaultFallbackTemplateId: "matching-shapes",
  goalMappings: [
    {
      id: "predictable-transitions-and-choice",
      categories: [],
      phrases: [
        "הכנה צפויה למעבר",
        "מעבר מפעילות מועדפת",
        "פעילות ההמשך",
        "פעילויות ההמשך",
        "יבחר בין שתי פעילויות",
        "בחירה בין שתי פעילויות",
        "יבחר אם לחזור לפעילות",
        "הפחתת חרדה ואי-ודאות לפני סיום פעילות מועדפת",
        "מעברים חלקים בין פעילויות",
        "קבלה של שינויים בשגרה",
      ],
      templateIds: ["matching-shapes"],
      sources: [
        "Approved early-childhood behavior goals: visual transition preparation and choice",
        "Approved behavior-analysis goals: reducing uncertainty before an activity transition",
      ],
    },
    {
      id: "short-predictable-task-steps",
      categories: [],
      phrases: [
        "יצירת מומנטום חיובי",
        "שלבים מוכרים בפעילות",
        "שני שלבים מוכרים",
        "צעד פעילות קצר",
        "מקטעי משימה",
        "משימות קצרות",
        "שלב אחד בפעילות קצרה",
        "רצף חזותי",
        "התחלת משימות למידה בתוך זמן מוגדר",
      ],
      templateIds: ["cut-paste-pattern"],
      sources: [
        "GOAL_BANK: positive behavioral momentum and short learning tasks",
        "Approved early-childhood behavior goals: short, predictable steps",
      ],
    },
    {
      id: "functional-break-or-help-choice",
      categories: [],
      phrases: [
        "בקשת הפסקה או עזרה",
        "יבקש הפסקה או עזרה",
        "פנייה מילולית/חזותית תקנית לקבלת הפוגה",
        "פנייה עצמאית לעזרה מול קושי",
        "שימוש עצמאי בתקשורת תפקודית",
      ],
      templateIds: ["matching-shapes"],
      sources: [
        "Approved early-childhood behavior goals: request help or a break using the agreed communication method",
        "GOAL_BANK: functional communication and expressing needs",
      ],
    },
  ],
  interestThemes: {
    vehicles: { label: "כלי רכב", visualCue: "small, calm vehicle outlines as optional decoration" },
    dinosaurs: { label: "דינוזאורים", visualCue: "friendly, non-threatening dinosaur outlines as optional decoration" },
    animals: { label: "בעלי חיים", visualCue: "friendly animal outlines as optional decoration" },
    nature: { label: "טבע", visualCue: "simple leaves and flowers as optional decoration" },
    music: { label: "מוזיקה", visualCue: "simple music-note outlines as optional decoration" },
    building: { label: "בנייה", visualCue: "simple block outlines as optional decoration" },
  },
  interestFallbackTemplateIds: {
    vehicles: "matching-shapes",
    dinosaurs: "matching-shapes",
    animals: "matching-shapes",
    nature: "matching-shapes",
    music: "matching-shapes",
    building: "matching-shapes",
  },
  imageStyle:
    "Low-clutter, predictable black-and-white visual choice and short-step worksheet for behavior analysis; equal-status options, spacious cards, clear sequence, no score or compliance pressure.",
  imageSafety: [
    "Use a printable A4 portrait composition with generous spacing and a small number of visual elements.",
    "Do not show scores, behavior frequency charts, token economies, reward symbols, compliance marks, or stigmatizing behavior imagery.",
    "Keep choices equal and non-coercive; allow changing a choice, asking for help or a break, and stopping.",
    "Do not imply that a worksheet replaces functional behavior assessment, real-time data collection, reinforcement planning, or an individualized behavior intervention.",
    "Do not render words, letters, numbers, names, faces, identifying details, diagnoses, or clinical records in artwork.",
    "Use optional interest motifs only as neutral decoration, never as a reward or reinforcer.",
    "Add instructions separately in Hebrew RTL.",
  ],
  imageDirections: {
    "matching-shapes":
      "Show two equally prominent, spacious blank choice cards and a small open area for the therapist to add agreed visual symbols; include no preferred/rejected styling, scores, checkmarks, or prefilled behavioral symbols.",
    "cut-paste-pattern":
      "Show a short row of two or three large empty step cards and a few detachable blank cards for a predictable sequence; use clear spacing and no numbers, reward tokens, or required-completion marks.",
  },
};
