import { ECOLOGICAL_APPROVED_CLINICAL_GOALS } from "./ecological-approved-clinical-goals";

export const PROFILE_GOAL_DOMAIN_IDS = [
  "emotional_regulation",
  "cognitive_executive",
  "communication_language",
  "social_participation_play",
  "sensory_processing",
  "motor_function",
  "adaptive_daily_living",
  "learning_academic_participation",
  "behavior_independence",
  "health_safety",
  "kindergarten_routines",
  "kindergarten_communication",
  "kindergarten_play_social",
  "kindergarten_transitions",
] as const;

export type ProfileGoalDomainId = (typeof PROFILE_GOAL_DOMAIN_IDS)[number];

export type CatalogDiagnosisCluster =
  | "asd_communication"
  | "adhd_executive"
  | "dcd_apraxia"
  | "speech_apraxia_cas"
  | "language_developmental_delay"
  | "sensory_modulation"
  | "cp_neuromotor"
  | "learning_disability"
  | "emotional_behavioral";

export type ApprovedClinicalGoalCatalogItem = {
  id: string;
  profession: "ריפוי בעיסוק" | "קלינאות תקשורת" | "פיזיותרפיה";
  category: string;
  base_goal: string;
  minAge: number;
  maxAge: number;
  domainIds: readonly ProfileGoalDomainId[];
  diagnosisClusters?: readonly CatalogDiagnosisCluster[];
  indicators: readonly string[];
  strategies: readonly string[];
};

type AgeBandKey = "3_6" | "6_12" | "13_18";
type GoalFamily = {
  profession: ApprovedClinicalGoalCatalogItem["profession"];
  key: string;
  category: string;
  domainIds: readonly ProfileGoalDomainId[];
  diagnosisClusters: readonly CatalogDiagnosisCluster[];
  goals: Readonly<Record<AgeBandKey, readonly [string, string, string, string]>>;
};

const AGE_BANDS: ReadonlyArray<{
  key: AgeBandKey;
  minAge: number;
  maxAge: number;
}> = [
  { key: "3_6", minAge: 3, maxAge: 6 },
  { key: "6_12", minAge: 6, maxAge: 12 },
  { key: "13_18", minAge: 13, maxAge: 18 },
];

const GOAL_FAMILIES: readonly GoalFamily[] = [
  {
    profession: "ריפוי בעיסוק",
    key: "executive_planning",
    category: "תכנון משימה ותפקוד ניהולי",
    domainIds: ["cognitive_executive", "behavior_independence", "learning_academic_participation"],
    diagnosisClusters: ["adhd_executive", "dcd_apraxia"],
    goals: {
      "3_6": [
        "ישלים רצף משחק בן שלושה שלבים בעזרת תמונות, ויבדוק מה נותר לפני המעבר לפעילות הבאה.",
        "יתחיל משימת בנייה או יצירה בתוך שתי דקות מבחירתה, בעזרת רמז חזותי אחד לכל היותר.",
        "יבחר בין שתי דרכי ביצוע של משימה ויתמיד בה עד השלמת שני שלבים.",
        "יאסוף את חומרי הפעילות לפי רצף חזותי של שלושה צעדים בתום המשחק.",
      ],
      "6_12": [
        "יתכנן משימת כיתה בת ארבעה שלבים, יבצע אותה ויבדוק את השלמתה בעזרת אסטרטגיית תכנון-ביצוע-בדיקה.",
        "יתחיל משימה לימודית בתוך שתי דקות באמצעות סימון חזותי של הצעד הראשון.",
        "יחלק מטלה ארוכה לשלושה מקטעים ויחזור אליה לאחר הפסקה מתוכננת.",
        "יארגן את הציוד הדרוש למשימה לפי רשימה קצרה ויבדוק שחסר פריט אחד לכל היותר.",
      ],
      "13_18": [
        "יתכנן מטלת לימוד בת ארבעה שלבים, יעקוב אחר התקדמותה ויבדוק את התוצר לפני מסירה.",
        "יתחיל משימה עצמאית בתוך חמש דקות מהמועד שקבע, בעזרת תזכורת או טיימר לפי בחירתו.",
        "יתאים את חלוקת הזמן למשימה ויעדכן את התוכנית כאשר שלב מתארך.",
        "יבחר אסטרטגיית ארגון אחת ויישם אותה לאורך שבוע לימודים לצורך מעקב אחר מטלות.",
      ],
    },
  },
  {
    profession: "ריפוי בעיסוק",
    key: "daily_living",
    category: "עצמאות בשגרות יום־יום והתארגנות",
    domainIds: ["adaptive_daily_living", "behavior_independence", "health_safety", "cognitive_executive"],
    diagnosisClusters: ["adhd_executive", "dcd_apraxia", "cp_neuromotor", "sensory_modulation"],
    goals: {
      "3_6": [
        "ישלים שלושה שלבים בשגרת לבוש בעזרת רצף חזותי ובהפחתה הדרגתית של תיווך.",
        "יבצע שני שלבים בשגרת שירותים או שטיפת ידיים בעזרת רמז מוסכם, ללא דילוג על שלב בטיחותי.",
        "ישתתף בארוחה בבחירת כלי מותאם ויבקש עזרה או הפסקה באמצעי תקשורת מוסכם.",
        "יבחר שלב חשיפה אחד למרקם מזון שאושר מראש, ללא כפייה ובהתאם להנחיית הצוות.",
      ],
      "6_12": [
        "יארגן ילקוט לפי מערכת ורשימת ציוד, ויבדוק את תכולתו לפני יציאה מהכיתה.",
        "ישלים שגרת התארגנות בוקר בת ארבעה שלבים בעזרת לוח אישי ויפחית רמזים לאורך זמן.",
        "ישמור על שולחן עבודה מאורגן במהלך מטלה ויחזיר את הציוד למקום בסיומה.",
        "יבצע שגרת היגיינה אישית בת שלושה שלבים בעזרת תזכורת עצמית שנבחרה מראש.",
      ],
      "13_18": [
        "יתכנן ויבצע שגרת התארגנות אישית בת ארבעה שלבים לקראת יום לימודים או פעילות בקהילה.",
        "יכין ציוד לימודי לפי מערכת שבועית ויבדוק את הרשימה לפני יציאה מהבית.",
        "ינהל משימה יומיומית בבית, כגון הכנת חפצים ליום הבא, בעזרת כלי תזמון לפי בחירתו.",
        "יבחר התאמה מעשית לשגרת אכילה או היגיינה ויבקש אותה באופן עצמאי בעת הצורך.",
      ],
    },
  },
  {
    profession: "ריפוי בעיסוק",
    key: "motor_learning",
    category: "מוטוריקה עדינה, כתיבה והשתתפות בלמידה",
    domainIds: ["motor_function", "learning_academic_participation", "cognitive_executive"],
    diagnosisClusters: ["dcd_apraxia", "learning_disability", "adhd_executive"],
    goals: {
      "3_6": [
        "ישתמש באחיזה תפקודית מותאמת כדי ליצור ארבעה סימנים מכוונים במהלך פעילות יצירה.",
        "יגזור מסלול קצר במספריים מותאמים, תוך שמירה על בטיחות ובתיווך שנקבע מראש.",
        "ישלים משימת ידיים בת שני שלבים תוך תיאום שתי הידיים ושימוש בהדגמה אחת לכל היותר.",
        "יעתיק צורה או דגם קצר תוך התייחסות לנקודת התחלה ולכיוון התנועה.",
      ],
      "6_12": [
        "יכתוב קטע קצר באחיזה נוחה ובקריאות המאפשרת לחבר/ה לכיתה לקרוא את עיקרו.",
        "יעתיק מהלוח שלוש שורות תוך שימוש בהתאמת ישיבה או דף שנבחרה לפי הצורך.",
        "ישלים משימה גרפומוטורית בת שלושה שלבים תוך ויסות לחץ העיפרון לפי דגם חזותי.",
        "יבחר בין כתיבה ידנית להקלדה במטלה ממושכת וישלים את התוצר במסגרת הזמן שנקבעה.",
      ],
      "13_18": [
        "יפיק סיכום לימודי קצר בכתב יד או בהקלדה, בפורמט קריא ונוח לשימוש חוזר.",
        "ישתמש בהתאמת כתיבה מוסכמת כדי להשלים מטלה לימודית ממושכת באופן עצמאי.",
        "יתכנן את מיקום החומר על הדף וישמור על ארגון חזותי לאורך משימה כתובה.",
        "יבחר כלי דיגיטלי או אביזר אחיזה מתאים ויישם אותו בשתי מטלות לימוד שבועיות.",
      ],
    },
  },
  {
    profession: "ריפוי בעיסוק",
    key: "regulation_participation",
    category: "ויסות חושי, השתתפות חברתית ובטיחות",
    domainIds: ["sensory_processing", "emotional_regulation", "social_participation_play", "communication_language", "health_safety"],
    diagnosisClusters: ["sensory_modulation", "emotional_behavioral", "asd_communication"],
    goals: {
      "3_6": [
        "יבחר אסטרטגיית ויסות אחת מתוך שתי אפשרויות ויחזור למשחק לאחר הפסקה מתוכננת.",
        "יעבור בין שתי פעילויות בעזרת הכנה חזותית ויביע צורך בעזרה או בזמן נוסף.",
        "ישתתף במשחק משותף במשך שלושה תורות תוך שימוש במילים, במחווה או באמצעי תקשורת מותאם.",
        "יזהה סימן עצירה מוסכם וישמור מרחק בטוח במרחב משחק פעיל.",
      ],
      "6_12": [
        "יבחר כלי ויסות חושי מוסכם ויחזור לפעילות כיתתית לאחר שימוש בו.",
        "ישלים מעבר בין שתי משימות בעזרת לוח חזותי וידווח על צורך בהפסקה.",
        "ישתתף במשחק או בפעילות קבוצתית תוך המתנה לשני תורות ושימוש ברמז חברתי אחד לכל היותר.",
        "יזהה מצב מרחבי מסוכן ויבחר תגובת עצירה או פנייה לעזרת מבוגר.",
      ],
      "13_18": [
        "יזהה סימן אישי לעומס ויבחר אסטרטגיית ויסות מתאימה לפני חזרה לפעילות.",
        "יתכנן מעבר בין שתי התחייבויות יומיות תוך שימוש בתזכורת או בהתאמה חושית שבחר.",
        "ישתתף בפעילות חברתית משותפת ויביע העדפה, גבול או בקשת הבהרה באופן מותאם.",
        "יבצע בדיקת בטיחות קצרה לפני פעילות תנועתית או שימוש בציוד אישי.",
      ],
    },
  },
  {
    profession: "קלינאות תקשורת",
    key: "motor_speech_cas",
    category: "תכנון מוטורי־דיבורי ומובנות",
    domainIds: ["motor_function", "communication_language", "learning_academic_participation"],
    diagnosisClusters: ["speech_apraxia_cas", "language_developmental_delay"],
    goals: {
      "3_6": [
        "יפיק רצף דו־הברתי מוכר בעקביות בעזרת מודל חזותי או רב־חושי מדורג.",
        "יתקדם מצליל או הברה למילה קצרה לפי רצף תרגול שנבחר במפגש.",
        "ישתמש במילה מתורגלת במהלך משחק מוכר לאחר רמז אחד לכל היותר.",
        "יבחר קצב דיבור נוח ויפיק צירוף קצר ומובן בשגרה מוכרת.",
      ],
      "6_12": [
        "יפיק מילה רב־הברתית מתורגלת באופן עקבי בשיחה על נושא מוכר.",
        "יתקדם מתרגול הברה למילה ולמשפט קצר לפי מדרג תיווך מוסכם.",
        "ישתמש באסטרטגיית האטה או פירוק מילה כדי לשפר מובנות במהלך דיווח קצר.",
        "יתקן אמירה שלא הובנה באמצעות חזרה, ניסוח חלופי או אמצעי תקשורת מוסכם.",
      ],
      "13_18": [
        "יפיק מילים רב־הברתיות שנבחרו לטיפול באופן עקבי בשיחה לימודית ובשיחה חברתית.",
        "ישתמש באסטרטגיית תכנון דיבור לפני אמירה ארוכה וישמור על מובנות המסר.",
        "יתקן אי־הבנה בשיח באמצעות חזרה ממוקדת או ניסוח חלופי שנבחר.",
        "יעביר מסר קצר ומובן בסיטואציה חדשה לאחר הכנה או תרגול מקדים.",
      ],
    },
  },
  {
    profession: "קלינאות תקשורת",
    key: "functional_aac",
    category: "תקשורת פונקציונלית ותת״ח",
    domainIds: ["communication_language", "social_participation_play", "behavior_independence", "emotional_regulation", "health_safety"],
    diagnosisClusters: ["asd_communication", "cp_neuromotor", "language_developmental_delay"],
    goals: {
      "3_6": [
        "ישתמש במילה, במחווה או בלוח סמלים כדי לבקש פריט או פעילות בשתי שגרות מוכרות.",
        "יביע בחירה או סירוב באמצעי התקשורת הזמין לו במהלך משחק וארוחה.",
        "יפנה לאדם מוכר כדי לבקש עזרה או הפסקה לפני עזיבת פעילות.",
        "ישתף מסר אחד על משחק או חוויה באמצעות דיבור או אמצעי תקשורת מותאם.",
      ],
      "6_12": [
        "ישתמש בלוח סמלים או במכשיר תקשורת כדי לבקש, לבחור ולשתף במהלך פעילות כיתתית.",
        "יביע סירוב, צורך בהפסקה או אי־נוחות באמצעי תקשורת מוסכם בשגרות היום.",
        "יפנה לבן/בת גיל או למבוגר כדי לפתוח אינטראקציה או לבקש סיוע.",
        "יתקן מסר שלא הובן באמצעות הוספת סמל, מילה או מחווה מתאימה.",
      ],
      "13_18": [
        "ישתמש באמצעי התקשורת המועדף כדי להביע בחירה, גבול או בקשת עזרה בלימודים ובקהילה.",
        "ישתף מידע אישי לבחירתו ויבקש הבהרה בשיחה עם אדם מוכר או חדש.",
        "יתקן אי־הבנה באמצעות ניסוח מחדש או מעבר לאמצעי תקשורת נגיש.",
        "ינהל חילוף קצר של מסרים עם בן/בת גיל ויבחר נושא או תגובה לשיחה.",
      ],
    },
  },
  {
    profession: "קלינאות תקשורת",
    key: "language_literacy",
    category: "שפה, נרטיב והשתתפות לימודית",
    domainIds: ["communication_language", "cognitive_executive", "learning_academic_participation"],
    diagnosisClusters: ["language_developmental_delay", "learning_disability", "adhd_executive"],
    goals: {
      "3_6": [
        "יבצע הוראה הקשורה לשני שלבים במהלך משחק או שגרת גן מוכרת.",
        "יתאר אירוע קצר באמצעות התחלה וסיום בעזרת תמונה או שאלה מכוונת.",
        "ישלוף מילה מתאימה לחפץ או לפעולה בשגרה מוכרת בעזרת רמז אחד לכל היותר.",
        "יזהה צליל פותח או חרוז במילים מוכרות במהלך משחק לשוני.",
      ],
      "6_12": [
        "יבצע הוראה לימודית בת שלושה שלבים לאחר חזרה אחת לכל היותר על הניסוח.",
        "יספר אירוע ברצף של שלושה חלקים בעזרת מילות קישור או מארגן חזותי.",
        "ישתמש באסטרטגיית שליפה או בהגדרה עצמית כדי להסביר מילה שנבחרה.",
        "יפיק סיכום בעל שלושה פרטים מרכזיים מתוך טקסט קצר שנלמד.",
      ],
      "13_18": [
        "יסכם טקסט או שיעור באמצעות רעיון מרכזי ושלושה פרטים תומכים.",
        "יארגן הסבר בעל פה או בכתב לפי רצף של פתיחה, מידע מרכזי וסיכום.",
        "ישתמש באסטרטגיית שליפה כדי להסביר מושג לימודי במילים שלו.",
        "יבקש הבהרה ויבצע הוראה מורכבת לאחר שיזהה שלב שאינו ברור.",
      ],
    },
  },
  {
    profession: "קלינאות תקשורת",
    key: "pragmatics_feeding",
    category: "שיח חברתי, השתתפות בארוחה ובטיחות",
    domainIds: ["social_participation_play", "adaptive_daily_living", "health_safety", "emotional_regulation", "sensory_processing", "communication_language"],
    diagnosisClusters: ["asd_communication", "sensory_modulation", "emotional_behavioral"],
    goals: {
      "3_6": [
        "ישתתף בשלושה תורות של משחק משותף באמצעות פנייה או תגובה מותאמת.",
        "יבקש עזרה, הפסקה או בחירה בזמן ארוחה באופן שהצוות מבין.",
        "ישתתף בשלב אחד של היכרות עם מרקם שאושר מראש, ללא כפייה ובהתאם לתוכנית המקצועית.",
        "יגיב לפנייה של ילד אחר או ייזום פנייה אחת במהלך פעילות משותפת.",
      ],
      "6_12": [
        "ישתתף בשיחה קבוצתית קצרה תוך המתנה לתור ושמירה על נושא משותף.",
        "יביע העדפה או צורך בזמן ארוחה באמצעות דיבור או אמצעי תקשורת מוסכם.",
        "ישתתף באכילה בטוחה לפי מרקמים ואסטרטגיות שאושרו בתוכנית המקצועית.",
        "יבקש הבהרה או יציע נושא חלופי כאשר השיחה נעצרת.",
      ],
      "13_18": [
        "ינהל שיחה קצרה עם בן/בת גיל תוך יוזמה, תגובה ושמירה על חילופי תורות.",
        "יביע העדפה, אי־נוחות או בקשת התאמה בזמן ארוחה באופן עצמאי.",
        "ישתתף בארוחה לפי תוכנית בטיחות והנחיות הצוות, וידווח על שינוי בתחושה.",
        "יזהה שהמסר לא הובן ויבחר דרך אחת להבהיר אותו לשותף/ה לשיחה.",
      ],
    },
  },
  {
    profession: "פיזיותרפיה",
    key: "mobility_coordination",
    category: "ניידות, שיווי משקל ותכנון תנועה",
    domainIds: ["motor_function", "health_safety", "sensory_processing"],
    diagnosisClusters: ["dcd_apraxia", "cp_neuromotor"],
    goals: {
      "3_6": [
        "יעבור בין שלושה מנחים תפקודיים במהלך משחק בעזרת התמיכה שנקבעה בבטיחות.",
        "יעלה וירד במספר מדרגות שנקבע מראש תוך שימוש במעקה או בעזר שאושר.",
        "ישלים מסלול תנועה קצר הכולל עצירה, שינוי כיוון והגעה לנקודת יעד.",
        "ישמור על שיווי משקל בזמן הושטת יד לשני צדדים במרחב משחק בטוח.",
      ],
      "6_12": [
        "יעלה וירד בגרם מדרגות מותאם תוך שימוש בדפוס צעד ובתמיכה שנקבעו.",
        "ישלים רצף תנועתי בן ארבעה שלבים הכולל שינוי כיוון ועצירה מבוקרת.",
        "יתפוס או ימסור כדור מותאם בארבעה חילופים תוך התאמת כוח וכיוון.",
        "ישמור על יציבות בשינויי משטח או כיוון במסלול שנבדק כבטוח.",
      ],
      "13_18": [
        "יתכנן ויבצע מסלול ניידות במסגרת או בקהילה תוך שימוש בטוח בעזרי הניידות שנקבעו.",
        "יעלה וירד במדרגות בסביבה מוכרת לפי דפוס הצעד והמעקה שהותאמו לו.",
        "ישלים רצף תנועה הכולל שלושה שינויי כיוון תוך ויסות מהירות ועצירה בטוחה.",
        "ישתתף בפעילות תנועתית מותאמת ויבצע את המעברים שסוכמו בתוכנית האישית.",
      ],
    },
  },
  {
    profession: "פיזיותרפיה",
    key: "posture_learning_adl",
    category: "יציבה, סיבולת והשתתפות בלמידה",
    domainIds: ["learning_academic_participation", "adaptive_daily_living", "cognitive_executive", "motor_function"],
    diagnosisClusters: ["cp_neuromotor", "dcd_apraxia", "adhd_executive"],
    goals: {
      "3_6": [
        "ישמור על מנח ישיבה מותאם בזמן פעילות שולחן קצרה, עם הפסקה או תמיכה שנקבעו מראש.",
        "ישתתף במפגש קבוצתי במשך הזמן שסוכם תוך שינוי תנוחה בטוח לפי הצורך.",
        "יעביר ציוד קל ובטוח בין שני מוקדי פעילות תוך שמירה על יציבות ותכנון מסלול.",
        "ישלים משימת משחק שולחנית בת שני שלבים תוך שימוש בהתאמת ישיבה שנבחרה.",
      ],
      "6_12": [
        "ישמור על מנח תפקודי בישיבה במהלך משימת למידה ויבחר הפסקת תנועה לפי התוכנית.",
        "יתארגן לישיבה בכיתה בעזרת התאמת שולחן או תמיכה שאושרה לצרכיו.",
        "יישא ציוד לימודי מותאם בין שתי סביבות תוך שמירה על בטיחות ועל קצב נוח.",
        "ישתתף במשימת כתיבה או עבודה שולחנית במשך פרק הזמן שסוכם עם שינוי תנוחה בטוח.",
      ],
      "13_18": [
        "ישתמש במנח ישיבה מותאם לאורך מטלת לימוד ויבצע שינוי תנוחה לפי הצורך.",
        "יתכנן הפסקות תנועה קצרות לאורך שיעור או מטלה ממושכת בהתאם לסיבולת שנקבעה.",
        "יעבור בין כיתה, מרחב לימוד וקהילה תוך שימוש בטוח בעזר או בהתאמה שנקבעו.",
        "יישא ציוד אישי מותאם במסלול יומי מוכר ויבחר דרך בטוחה להפחתת עומס.",
      ],
    },
  },
  {
    profession: "פיזיותרפיה",
    key: "movement_play_regulation",
    category: "משחק תנועתי, ויסות מאמץ והשתתפות חברתית",
    domainIds: ["social_participation_play", "emotional_regulation", "sensory_processing", "communication_language"],
    diagnosisClusters: ["dcd_apraxia", "sensory_modulation", "asd_communication"],
    goals: {
      "3_6": [
        "ישתתף במשחק תנועתי עם ילד נוסף במשך שלושה תורות תוך התאמת מהירות לתור.",
        "יבחר פעילות תנועתית אחת מתוך שתי אפשרויות ויבקש הפסקה כאשר יזדקק לה.",
        "ישתתף במשחק חצר מותאם תוך עצירה בסימן מוסכם ושמירה על מרחב בטוח.",
        "יחזור לפעילות לאחר שינוי תנועה או הפסקה קצרה בעזרת הכנה חזותית.",
      ],
      "6_12": [
        "ישתתף במשחק חצר קבוצתי תוך ביצוע תפקיד אחד ושמירה על כללי בטיחות.",
        "יתאים את עוצמת התנועה והמהירות למרחב ולפעילות שנבחרה.",
        "יבקש תור, שינוי או הפסקה במהלך פעילות גופנית קבוצתית.",
        "יחזור למשחק לאחר הפסקה קצרה באמצעות אסטרטגיית ויסות שנבחרה.",
      ],
      "13_18": [
        "יבחר פעילות גופנית קבוצתית מותאמת וישתתף בה לפי התפקיד והקצב שסוכמו.",
        "יתאים כוח ומהירות לפעילות ולמרחב תוך שמירה על כללי בטיחות מוסכמים.",
        "יביע העדפה או יבקש התאמה כדי להמשיך להשתתף בפעילות תנועתית עם בני גיל.",
        "יחזור לפעילות לאחר הפסקה מתוכננת ויעדכן את הצוות אם נדרשת התאמה נוספת.",
      ],
    },
  },
  {
    profession: "פיזיותרפיה",
    key: "endurance_safety_advocacy",
    category: "סיבולת, בטיחות ובקשת התאמות",
    domainIds: ["health_safety", "behavior_independence", "cognitive_executive", "communication_language", "adaptive_daily_living"],
    diagnosisClusters: ["cp_neuromotor", "adhd_executive", "sensory_modulation"],
    goals: {
      "3_6": [
        "יסמן עייפות, כאב או צורך בהפסקה באמצעי תקשורת מוסכם במהלך פעילות.",
        "יעצור בנקודת מנוחה שנקבעה ויחזור לפעילות לאחר בדיקת מוכנות עם מבוגר.",
        "יבצע שתי פעולות בטיחות לפני שימוש במתקן תנועה לפי תזכורת חזותית.",
        "יבחר התאמה או עזר תנועתי מתוך שתי אפשרויות שהצוות אישר.",
      ],
      "6_12": [
        "ידווח על עייפות, כאב או צורך במנוחה לפני המשך פעילות תנועתית.",
        "יתכנן שתי הפסקות קצרות במהלך פעילות ממושכת וישוב אליהן בזמן שנקבע.",
        "יבצע בדיקת בטיחות בת שלושה שלבים לפני מסלול תנועה מוכר.",
        "יבקש עזרה או התאמה לעזר ניידות כאשר תנאי הסביבה משתנים.",
      ],
      "13_18": [
        "יזהה סימני מאמץ ויבחר בין האטה, הפסקה או בקשת התאמה במהלך פעילות.",
        "יתכנן את חלוקת המאמץ בפעילות יומיומית ויעדכן את התוכנית בעת הצורך.",
        "ידווח באופן יזום על כאב, עייפות או שינוי בניידות לאדם המתאים.",
        "יבצע בדיקת בטיחות לפני מעבר בסביבה חדשה ויבחר עזר או ליווי לפי התוכנית.",
      ],
    },
  },
];

function hash32(value: string, seed: number): number {
  let hash = 0x811c9dc5 ^ seed;
  for (let index = 0; index < value.length; index++) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 0x01000193);
  }
  return hash >>> 0;
}

function stableUuid(value: string): string {
  const hex = [0, 1, 2, 3]
    .map((seed) => hash32(value, seed).toString(16).padStart(8, "0"))
    .join("");
  const variant = ((Number.parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const AGE_GOALS: ApprovedClinicalGoalCatalogItem[] = GOAL_FAMILIES.flatMap((family) =>
  AGE_BANDS.flatMap((band) =>
    family.goals[band.key].map((base_goal, index) => ({
      id: stableUuid(`${family.profession}:${family.key}:${band.key}:${index + 1}`),
      profession: family.profession,
      category: family.category,
      base_goal,
      minAge: band.minAge,
      maxAge: band.maxAge,
      domainIds: family.domainIds,
      diagnosisClusters: family.diagnosisClusters,
      indicators: [],
      strategies: [],
    })),
  ),
);

type EarlyGoalSource = {
  age_min: number;
  age_max: number;
  goals: Array<{ domain_id: string; goal: string }>;
};

const EARLY_SOURCE_DOMAINS: Record<string, {
  category: string;
  domainIds: readonly ProfileGoalDomainId[];
}> = {
  ot_graphomotor_writing: {
    category: "גרפומוטוריקה, כתיבה והשתתפות בלמידה",
    domainIds: ["motor_function", "learning_academic_participation", "cognitive_executive"],
  },
  ot_sensory_regulation: {
    category: "ויסות חושי והשתתפות בלמידה",
    domainIds: ["sensory_processing", "cognitive_executive", "emotional_regulation"],
  },
  ot_fine_motor_scissors: {
    category: "מוטוריקה עדינה ותפקוד יומיומי",
    domainIds: ["motor_function", "learning_academic_participation", "adaptive_daily_living"],
  },
  slp_articulation_phonology: {
    category: "היגוי, מובנות ומודעות פונולוגית",
    domainIds: ["motor_function", "communication_language", "learning_academic_participation"],
  },
  slp_vocabulary_semantics: {
    category: "אוצר מילים, שליפה ושפה",
    domainIds: ["communication_language", "cognitive_executive", "learning_academic_participation"],
  },
  slp_pragmatics_aac: {
    category: "תקשורת חברתית ותת״ח",
    domainIds: ["communication_language", "social_participation_play", "behavior_independence"],
  },
  pt_mobility_stairs: {
    category: "ניידות, שיווי משקל ובטיחות",
    domainIds: ["motor_function", "health_safety", "social_participation_play"],
  },
  pt_core_strength_posture: {
    category: "יציבה והשתתפות בפעילות שולחנית",
    domainIds: ["motor_function", "learning_academic_participation", "adaptive_daily_living"],
  },
};

const EARLY_SOURCE = ECOLOGICAL_APPROVED_CLINICAL_GOALS as unknown as Record<
  string,
  EarlyGoalSource
>;
const EARLY_PROFESSION_LABELS: Readonly<Record<string, ApprovedClinicalGoalCatalogItem["profession"]>> = {
  occupational_therapist: "ריפוי בעיסוק",
  speech_language_pathologist: "קלינאות תקשורת",
  physical_therapist: "פיזיותרפיה",
};

const EARLY_GOALS: ApprovedClinicalGoalCatalogItem[] = Object.entries(EARLY_PROFESSION_LABELS)
  .flatMap(([professionKey, profession]) =>
    (EARLY_SOURCE[professionKey]?.goals ?? []).flatMap((goal, index) => {
      const domain = EARLY_SOURCE_DOMAINS[goal.domain_id];
      if (!domain || typeof goal.goal !== "string" || !goal.goal.trim()) return [];
      return [{
        id: stableUuid(`early:${professionKey}:${goal.domain_id}:${index + 1}`),
        profession,
        category: domain.category,
        base_goal: goal.goal.trim(),
        minAge: EARLY_SOURCE[professionKey].age_min,
        maxAge: EARLY_SOURCE[professionKey].age_max,
        domainIds: domain.domainIds,
        indicators: [],
        strategies: [],
      }];
    }),
  );

export const APPROVED_GROUP_A_GOAL_CATALOG: readonly ApprovedClinicalGoalCatalogItem[] = [
  ...EARLY_GOALS,
  ...AGE_GOALS,
];

export function normalizeApprovedGoalText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0591-\u05C7]/gu, "")
    .toLocaleLowerCase("he-IL")
    .replace(/[״׳"'`.,:;!?()[\]{}<>/\\|־–—-]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

export function normalizeGroupAProfession(value: string): string | null {
  const normalized = value.trim().toLocaleLowerCase("he-IL");
  if (
    normalized.includes("occupational_therapist")
    || normalized.includes("occupational_therapy")
    || normalized.includes("ריפוי בעיסוק")
    || normalized.includes("מרפא")
  ) return "ריפוי בעיסוק";
  if (
    normalized.includes("speech_language_pathologist")
    || normalized.includes("speech_language_therapy")
    || normalized.includes("קלינאות תקשורת")
    || normalized.includes("קלינאית תקשורת")
  ) return "קלינאות תקשורת";
  if (
    normalized.includes("physical_therapist")
    || normalized.includes("physiotherapy")
    || normalized.includes("פיזיותרפ")
  ) return "פיזיותרפיה";
  return null;
}

export function getApprovedGroupAGoals(
  profession: string,
  age: number | null | undefined,
): ApprovedClinicalGoalCatalogItem[] {
  const canonicalProfession = normalizeGroupAProfession(profession);
  if (!canonicalProfession || typeof age !== "number" || !Number.isFinite(age)) return [];
  return APPROVED_GROUP_A_GOAL_CATALOG.filter(
    (goal) => goal.profession === canonicalProfession && age >= goal.minAge && age <= goal.maxAge,
  ).map((goal) => ({
    ...goal,
    domainIds: [...goal.domainIds],
    diagnosisClusters: goal.diagnosisClusters ? [...goal.diagnosisClusters] : undefined,
    indicators: [...goal.indicators],
    strategies: [...goal.strategies],
  }));
}
