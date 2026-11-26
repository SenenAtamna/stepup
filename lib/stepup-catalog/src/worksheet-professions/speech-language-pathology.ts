import type { WorksheetProfessionModule } from "./types";

export const SPEECH_LANGUAGE_PATHOLOGY_WORKSHEETS: WorksheetProfessionModule = {
  key: "speech_language_pathology",
  label: "קלינאות תקשורת",
  implementation: "implemented",
  templateIds: [
    "slp-speech-sounds",
    "slp-vocabulary-network",
    "slp-listening-sequence",
    "slp-dialogue-turns",
    "slp-aac-choice-board",
  ],
  defaultFallbackTemplateId: "slp-vocabulary-network",
  goalMappings: [
    {
      id: "speech-sounds-and-phonology",
      categories: ["slp_articulation_phonology"],
      phrases: [
        "הפקת הגה", "הפקת פונמה", "הפקת צליל", "צליל המטרה", "היגוי מדויק",
        "מובנות הדיבור", "מובנות דיבור", "מודעות פונולוגית", "פונמה פותחת",
        "פירוק מילה להברות", "מיזוג הברות", "חריזה",
      ],
      templateIds: ["slp-speech-sounds"],
      sources: [
        "GOAL_BANK: דיבור ומבנה",
        "Approved SLP goal bank: articulation and phonological awareness",
        "Ecological approved goals: slp_articulation_phonology",
        "Comprehensive approved SLP goals: speech intelligibility and phonological awareness",
      ],
    },
    {
      id: "vocabulary-retrieval-and-definition",
      categories: ["slp_vocabulary_semantics"],
      phrases: [
        "אוצר מילים", "שליפת מילים", "שליפה לקסיקלית", "הגדרת מילים",
        "הגדרה עצמית של מילים", "רשתות סמנטיות", "מפה סמנטית",
        "קטגוריה סמנטית", "שיום", "מילים נרדפות",
      ],
      templateIds: ["slp-vocabulary-network"],
      sources: [
        "GOAL_BANK: שפה ביטויית",
        "Approved SLP goal bank: expressive vocabulary and word retrieval",
        "Ecological approved goals: slp_vocabulary_semantics",
        "Comprehensive approved SLP goals: semantic networks and word definition",
      ],
    },
    {
      id: "language-comprehension-and-sequencing",
      categories: [],
      phrases: [
        "הבנת הוראות", "הוראה מורכבת", "הוראות מורכבות", "הוראה רב-שלבית",
        "הוראה רב שלבית", "רצף הוראות", "ביצוע שני שלבים", "ביצוע שלושה שלבים",
        "ארגון סיפור ברצף", "סיפור ברצף", "רצף אירועים", "מיומנויות נרטיביות",
        "שחזור סיפור", "הבנת הנשמע", "הסקת מסקנות מתוך סיפור",
      ],
      templateIds: ["slp-listening-sequence"],
      sources: [
        "GOAL_BANK: שפה קולטת and שפה ביטויית",
        "Approved early-childhood SLP goals: understanding instructions and stories",
        "Comprehensive approved SLP goals: narrative sequencing and listening comprehension",
      ],
    },
    {
      id: "pragmatics-and-reciprocal-conversation",
      categories: ["slp_pragmatics_aac"],
      phrases: [
        "תקשורת פרגמטית", "תקשורת חברתית", "יוזמה תקשורתית", "יוזמה והדדיות",
        "הדדיות בתקשורת", "יזימת תור", "המתנה בתור בשיח", "ניהול שיח הדדי",
        "תורות דיבור", "שמירת נושא השיחה", "תיקון כשל תקשורתי",
        "פנייה לילד או למבוגר", "תקשורת פונקציונלית", "בקשת משחק",
        "אמצעי תקשורת מותאם", "תת\"ח", "תת״ח", "תקשורת תומכת וחליפית",
        "הבעת רצון", "הבעת סירוב", "בקשת הפסקה",
      ],
      templateIds: ["slp-dialogue-turns", "slp-aac-choice-board"],
      sources: [
        "GOAL_BANK: תקשורת פרגמטית",
        "Approved early-childhood SLP goals: initiation and reciprocal communication",
        "Ecological approved goals: slp_pragmatics_aac",
        "Comprehensive approved SLP goals: turn-taking, communication repair, and AAC",
      ],
    },
  ],
  interestThemes: {
    vehicles: { label: "כלי רכב", visualCue: "small, simple vehicle motifs used only as optional decoration" },
    dinosaurs: { label: "דינוזאורים", visualCue: "friendly, non-threatening dinosaur silhouettes used only as optional decoration" },
    animals: { label: "בעלי חיים", visualCue: "friendly animal silhouettes used only as optional decoration" },
    nature: { label: "טבע", visualCue: "leaves and flowers used only as optional decoration" },
    music: { label: "מוזיקה", visualCue: "simple musical-note motifs used only as optional decoration" },
    building: { label: "בנייה", visualCue: "simple blocks and construction motifs used only as optional decoration" },
  },
  interestFallbackTemplateIds: {
    vehicles: "slp-listening-sequence",
    dinosaurs: "slp-vocabulary-network",
    animals: "slp-vocabulary-network",
    nature: "slp-listening-sequence",
    music: "slp-speech-sounds",
    building: "slp-listening-sequence",
  },
  imageStyle:
    "Child-friendly, uncluttered black-and-white line art for a Hebrew speech-language pathology worksheet; use clear pictogram-like shapes, generous whitespace, and simple visual groupings.",
  imageSafety: [
    "Lay out the illustration for an A4 portrait printable page with clear safe margins.",
    "Do not render words, letters, numbers, names, phonetic symbols, target sounds, faces, or identifying details in the artwork.",
    "Do not include child records, diagnoses, session notes, or any personal or clinical data.",
    "Keep the language activity visually clear; an optional interest motif must remain secondary and never replace the communication task.",
    "Do not depict forced eye contact, forced speech, food tasting, oral-motor exercises, or a universal AAC vocabulary.",
    "Use neutral, accessible visuals; support spoken language, gestures, pointing, and the learner's established AAC system equally.",
    "Add all instructions and labels separately in Hebrew RTL; leave blank visual fields when a therapist must choose the target.",
  ],
  imageDirections: {
    "slp-speech-sounds":
      "Show a simple three-stage practice path from sound-wave cue to syllable rhythm to a blank picture card; leave the specific speech target for the therapist to choose orally.",
    "slp-vocabulary-network":
      "Show one central blank picture card connected to open semantic clue bubbles for category, use, feature, and place; do not prefill a target word.",
    "slp-listening-sequence":
      "Show three to five spacious picture frames that can be ordered after a spoken instruction or short story; use simple neutral scene cues and no printed sequence numbers.",
    "slp-dialogue-turns":
      "Show two neutral conversation partners as abstract empty speech bubbles with alternating turn tokens; avoid facial-expression scoring or eye-contact prompts.",
    "slp-aac-choice-board":
      "Show a spacious grid of blank picture cells and a short blank message strip; the therapist or learner supplies symbols from the learner's established AAC system.",
  },
};
