import type { WorksheetProfessionModule } from "./types";

export const EMOTIONAL_THERAPY_WORKSHEETS: WorksheetProfessionModule = {
  key: "emotional_therapy",
  label: "טיפול רגשי",
  implementation: "implemented",
  templateIds: ["coloring-garden"],
  templateInstructions: {
    "coloring-garden":
      "אפשר לבחור צבעים, להוסיף ציור או פרט משלכם, או להשאיר חלקים ריקים. אין דרך נכונה או לא נכונה ליצור; אפשר לבחור, לשנות או לעצור לפי הצורך.",
  },
  defaultFallbackTemplateId: "coloring-garden",
  goalMappings: [
    {
      id: "open-ended-creative-expression",
      categories: [],
      phrases: [
        "נכון או לא נכון",
        "ללא תוצר מוגדר",
        "ביטוי עצמי",
        "חקירה ויצירה בחומרי אמנות",
        "יצירה בחומרים",
      ],
      templateIds: ["coloring-garden"],
      sources: [
        "Approved emotional-therapy goals: creative activity without right or wrong",
        "Emotional therapy GOAL_BANK: creative play and artistic self-expression",
      ],
    },
    {
      id: "calm-materials-and-self-efficacy",
      categories: [],
      phrases: [
        "שימוש מבוקר בחומרים לצורך ויסות רגשי",
        "הפחתת הצפה",
        "תחושת המסוגלות",
        "נקודות חוזק",
        "ביטחון עצמי במשימות חדשות",
        "תחושת המסוגלות והביטחון העצמי",
      ],
      templateIds: ["coloring-garden"],
      sources: [
        "Emotional therapy GOAL_BANK: regulated art materials and reduced overwhelm",
        "Approved emotional-therapy goals: self-efficacy and strengths",
      ],
    },
  ],
  interestThemes: {
    vehicles: { label: "כלי רכב", visualCue: "small, calm vehicle outlines as optional decoration" },
    dinosaurs: { label: "דינוזאורים", visualCue: "friendly, non-threatening dinosaur outlines as optional decoration" },
    animals: { label: "בעלי חיים", visualCue: "friendly animal outlines as optional decoration" },
    nature: { label: "טבע", visualCue: "simple leaves and flowers as optional decoration" },
    music: { label: "מוזיקה", visualCue: "simple musical-note outlines as optional decoration" },
    building: { label: "בנייה", visualCue: "simple block outlines as optional decoration" },
  },
  interestFallbackTemplateIds: {
    vehicles: "coloring-garden",
    dinosaurs: "coloring-garden",
    animals: "coloring-garden",
    nature: "coloring-garden",
    music: "coloring-garden",
    building: "coloring-garden",
  },
  imageStyle:
    "Gentle, inclusive black-and-white open-ended art activity for emotional therapy; calm organic outlines, generous white space, no performance cues or emotional assumptions.",
  imageSafety: [
    "Use a printable A4 portrait layout with large, open shapes and safe margins.",
    "Creative work is optional and non-evaluative: do not imply a right answer, a required finished product, or a required emotional disclosure.",
    "Do not guess, label, or represent the learner's feelings; do not use mood-coded colors or diagnostic symbols.",
    "Do not render words, letters, numbers, names, faces, identifying details, diagnoses, or clinical records.",
    "Keep optional interest motifs decorative and neutral; the learner may leave any area blank or stop.",
    "This activity is a supportive creative aid only and does not replace therapy or a structured emotional intervention.",
    "All instructions are added separately in Hebrew RTL.",
  ],
  imageDirections: {
    "coloring-garden":
      "Show a quiet, abstract garden of large open organic shapes, leaves, and petals with plenty of blank space. Do not depict a specific mood or prescribe colors; allow free modification and incomplete work.",
  },
};
