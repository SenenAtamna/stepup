import type { WorksheetProfessionModule } from "./types";

export const PHYSICAL_THERAPY_WORKSHEETS: WorksheetProfessionModule = {
  key: "physical_therapy",
  label: "פיזיותרפיה",
  implementation: "implemented",
  templateIds: [
    "tracing-curves",
    "maze-garden",
    "tracing-paths",
    "maze-home",
  ],
  templateInstructions: {
    "tracing-curves":
      "עקבו בעיניים או בכלי כתיבה אחר הקו החזותי, החוצה את מרכז הדף, במנח נוח ונתמך לפי הנחיית הפיזיותרפיסט/ית.",
    "maze-garden":
      "עקבו באצבע או בעיפרון אחר המסלול החזותי הרחב. אפשר לתכנן את הדרך יחד; זו פעילות שולחנית ולא תרגול הליכה או שיווי משקל.",
    "tracing-paths":
      "עקבו בעיניים או בכלי כתיבה אחר המסלולים החזותיים החוצים את מרכז הדף. התרגול החזותי אינו מחליף תרגול תנועתי.",
    "maze-home":
      "תכננו ועקבו אחר המסלול החזותי בקצב נוח. זו פעילות שולחנית בלבד, ללא תרגול מדרגות, הליכה או שיווי משקל.",
  },
  defaultFallbackTemplateId: "tracing-curves",
  goalMappings: [
    {
      id: "visual-movement-route-planning",
      categories: [],
      phrases: [
        "מסלול מכשולים",
        "רצף תנועתי",
        "תכנון תנועה במרחב",
        "תכנון תנועה",
        "תכנון מסלול",
        "מסלול תנועה",
        "מעקב אחר מסלול",
      ],
      templateIds: ["maze-garden", "maze-home", "tracing-paths"],
      sources: [
        "GOAL_BANK: מוטוריקה גסה — רצף תנועתי ותכנון תנועה במרחב",
        "Approved PT goals: visual route planning as a tabletop supplement only",
      ],
    },
    {
      id: "posture-and-midline-visual-tracking",
      categories: [],
      phrases: [
        "זקיפות במהלך ישיבה",
        "סימטריה יציבתית",
        "חיזוק קו האמצע",
        "קו האמצע",
        "יישור הגו",
        "מעקב קו אמצע",
      ],
      templateIds: ["tracing-curves", "tracing-paths"],
      sources: [
        "GOAL_BANK: יציבה ויישור — זקיפות, סימטריה וקו אמצע",
        "Approved PT goals: visual tracking may accompany therapist-directed motor work",
      ],
    },
  ],
  interestThemes: {
    vehicles: { label: "כלי רכב", visualCue: "small, simple vehicle silhouettes as optional route markers" },
    dinosaurs: { label: "דינוזאורים", visualCue: "friendly, non-threatening dinosaur silhouettes as optional route markers" },
    animals: { label: "בעלי חיים", visualCue: "friendly animal silhouettes as optional route markers" },
    nature: { label: "טבע", visualCue: "simple leaves and flowers as optional route markers" },
    music: { label: "מוזיקה", visualCue: "simple musical-note motifs as optional route markers" },
    building: { label: "בנייה", visualCue: "simple blocks as optional route markers" },
  },
  interestFallbackTemplateIds: {
    vehicles: "maze-garden",
    dinosaurs: "maze-garden",
    animals: "maze-garden",
    nature: "maze-garden",
    music: "tracing-curves",
    building: "maze-home",
  },
  imageStyle:
    "Clean, uncluttered black-and-white visual-tracking and route-planning worksheet for physical therapy; large clear paths, generous whitespace, high-contrast contours, no body-position demonstration.",
  imageSafety: [
    "Use an A4 portrait composition with printable safe margins.",
    "The worksheet is a seated visual-planning or visual-tracking supplement only; it does not replace physical movement practice.",
    "Do not depict or instruct stair climbing, unsupported standing, balance challenges, gait training, or weight-bearing exercises.",
    "Do not render words, letters, numbers, names, faces, identifying details, diagnoses, or clinical records in artwork.",
    "Keep any selected interest motif decorative and secondary to the visual route or tracking task.",
    "Add all instructions separately in Hebrew RTL and retain an open, uncluttered work area.",
  ],
  imageDirections: {
    "tracing-curves":
      "Create a few broad, easy curves that cross a subtle vertical center guide from left to right, with clear unlettered start and finish dots; keep the page suitable for seated visual tracking.",
    "maze-garden":
      "Create a simple wide-path visual maze with one clear route and friendly decorative landmarks; depict no stairs, unstable surfaces, or physical movement.",
    "tracing-paths":
      "Create several spacious left-to-right paths that cross the page center, with clear unlettered start and finish markers and no narrow or crowded turns.",
    "maze-home":
      "Create a moderately complex but solvable wide-path maze for visual planning at a table; avoid any visual suggestion of gait, stairs, or balance practice.",
  },
};
