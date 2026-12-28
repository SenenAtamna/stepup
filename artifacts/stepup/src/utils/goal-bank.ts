import { SupabaseClient } from '@supabase/supabase-js';
import { KINDERGARTEN_TEACHER_GOAL_BANK } from '@/generated/kindergarten-teacher-goal-bank';
import {
  getApprovedClinicalGoals,
  normalizeApprovedCatalogProfession,
  normalizeApprovedGoalText,
} from '@workspace/stepup-catalog/approved-clinical-goal-catalog';

export const GOAL_BANK: Record<string, string[]> = {
  // --- OT (Occupational Therapy) ---
  "מוטוריקה עדינה": [
    "שיפור אחיזת עיפרון לאחיזה פונקציונלית (טריפוד)",
    "גזירה מדויקת לאורך קו ישר/מעוקל",
    "שיפור הפרדת תנועה באצבעות כף היד",
    "מניפולציה של חפצים קטנים בתוך כף היד",
    "שיפור כוח לחיצה וויסות כוח בכתיבה",
    "העתקת צורות גיאומטריות מורכבות",
    "שיפור קצב הכתיבה ושמירה על שורות"
  ],
  "מוטוריקה גסה": [
    "שיפור שיווי משקל סטטי על רגל אחת (10 שניות)",
    "שיפור יציבה וזקיפות במהלך ישיבה ליד שולחן",
    "חיזוק חגורת כתפיים ויציבות פרוקסימלית",
    "שיפור תיאום עין-יד במשחקי כדור",
    "ביצוע רצף תנועתי מורכב (מסלול מכשולים)",
    "שיפור חציית קו אמצע בתנועה"
  ],
  "ויסות חושי": [
    "שיפור היכולת להישאר בתוך 'מרחב הלמידה' (Green Zone)",
    "שימוש עצמאי באסטרטגיות הרגעה בעת מוצפות",
    "שיפור הסבילות למגע בחומרים מגוונים",
    "הפחתת חיפוש תנועה אינטנסיבי במהלך משימות ישיבה",
    "שיפור מודעות גוף ותכנון תנועה במרחב"
  ],
  "עצמאות (ADL)": [
    "רכישת מיומנות רכיסת כפתורים ורוכסנים",
    "שיפור עצמאות באכילה ושימוש נכון בסכו\"ם",
    "התארגנות עצמאית עם ציוד אישי (תיק/קלמר)",
    "שיפור מיומנויות היגיינה אישית",
    "קשירת שרוכים באופן עצמאי"
  ],
  "חברתי-רגשי": [
    "שיפור היכולת להמתין בתור ולשחק במשחק משותף",
    "התמודדות מותאמת עם תסכול בעת הפסד או קושי",
    "שיפור היכולת ליזום אינטראקציה חברתית עם קבוצת השווים",
    "הבעת רגשות וצרכים באופן מילולי ומותאם",
    "שיפור תחושת המסוגלות והביטחון העצמי במשימות חדשות"
  ],
  "קוגניטיבי": [
    "שיפור משך הקשב והריכוז במשימה רציפה",
    "שיפור תפקודי ניהול: תכנון וארגון שלבי עבודה",
    "שיפור זיכרון עבודה חזותי ושמיעתי",
    "פיתוח גמישות מחשבתית במצבי פתרון בעיות",
    "שיפור היכולת לעבור בין משימות ללא קושי"
  ],
  
  // --- SLP (Speech-Language Pathology) ---
  "שפה ביטויית": [
    "שיפור הפקת משפטים מורכבים במבנה דקדוקי תקין",
    "הרחבת אוצר המילים הפעיל (פעלים, תארים)",
    "שיפור היכולת לארגן סיפור ברצף הגיוני",
    "שיפור שליפת מילים בשיח שוטף"
  ],
  "שפה קולטת": [
    "שיפור הבנת הוראות מורכבות ורב-שלביות",
    "הבנת מושגי מרחב וזמן",
    "שיפור הבנת שאלות מסוג מתי, מדוע, כיצד",
    "הסקת מסקנות מתוך סיפור מוקרא"
  ],
  "תקשורת פרגמטית": [
    "שמירה על קשר עין תואם במהלך שיחה",
    "יזימת תור והמתנה בתור בשיח (Turn-taking)",
    "זיהוי והבעת רגשות באופן מותאם להקשר",
    "תיקון כשלים תקשורתיים באופן עצמאי"
  ],
  "דיבור ומבנה": [
    "שיפור מובנות הדיבור בשיח ספונטני",
    "הפקת הגה יציב בהברות ובמילים",
    "שיפור שטף הדיבור והפחתת גמגום",
    "חיזוק שרירי הפה והלשון (תנועתיות)"
  ],
  
  // --- PT (Physical Therapy) ---
  "יציבה ויישור": [
    "שיפור סימטריה יציבתית בעמידה ובישיבה",
    "חיזוק קו האמצע ויישור הגו",
    "שיפור מנח כפות הרגליים בעמידה",
    "הפחתת הטיית אגן במנחים נייחים"
  ],
  "הליכה וניידות": [
    "שיפור תבנית ההליכה (Gait cycle) וסימטריה",
    "עלייה וירידת מדרגות בחילוף רגליים",
    "שיפור יכולת הריצה והימנעות מנפילות",
    "ניידות עצמאית בשינויי משטחים (דשא, חול, מדרכות)"
  ],
  
  // --- EDU (Special Education) ---
  "מיומנויות למידה ואקדמיה": [
    "שיפור יכולת זיהוי אותיות וקריאת מילים/משפטים",
    "הבנת הנקרא מתוך טקסטים קצרים ומענה על שאלות",
    "רכישת מושגים מתמטיים בסיסיים ופתרון תרגילים",
    "שיפור היכולת להעתיק במדויק מן הלוח למחברת",
    "שיפור היכולת להשלים משימות כיתתיות בזמן מוגדר",
    "הבנת הוראות לימודיות רב-שלביות וביצוען באופן עצמאי"
  ],
  "שפה ותקשורת": [
    "הרחבת אוצר מילים פעיל ושימוש במשפטים מורכבים בשיח",
    "שיפור הבעה בעל פה והסברת רעיונות/נושאים בצורה ברורה",
    "שימוש עצמאי בתקשורת תומכת וחליפית (תת\"ח) בכיתה",
    "שיפור שאלת שאלות לשם קבלת מידע או עזרה בלימודים",
    "הבנת מושגים מופשטים מתוך חומר הלימוד"
  ],
  "חברתי-רגשי (חינוך)": [
    "שיפור יצירת קשר חיובי והצטרפות למשחק עם קבוצת השווים",
    "שיתוף פעולה ועבודה קבוצתית יעילה במשימות כיתתיות",
    "שיפור היכולת לפתור קונפליקטים חברתיים בדרכי נועם",
    "פיתוח דימוי עצמי חיובי ותחושת מסוגלות בלמידה",
    "שיתוף מילולי של תחושות וחוויות רגשיות מול הצוות"
  ],
  "התנהגות וויסות עצמי": [
    "קבלת גבולות וחוקי הכיתה/בית הספר וציות להם",
    "שיפור ויסות ההתנהגות והיכולת להישאר ישוב במהלך השיעור",
    "פיתוח אסטרטגיות להתמודדות מותאמת עם תסכול לימודי",
    "מעברים חלקים ומהירים יותר בין שיעורים ופעילויות",
    "הפחתת מוסחות ושיפור מיקוד הקשב במהלך משימות עצמאיות"
  ],
  "מוטוריקה עדינה וכתיבה": [
    "שיפור אחיזת עיפרון/עט לאחיזה נוחה ופונקציונלית",
    "דיוק במשימות גזירה, הדבקה וצביעה בתוך גבולות",
    "התארגנות נכונה במחברת ושמירה על סדר הכתיבה",
    "שיפור קצב הכתיבה לצורך השלמת מטלות בזמן השיעור"
  ],
  "עצמאות והתארגנות": [
    "התארגנות עצמאית עם ציוד האישי בתחילת שיעור ובסופו",
    "סידור עצמאי של הילקוט בהתאם למערכת השעות",
    "שמירה על סדר וניקיון סביבת העבודה האישית בכיתה",
    "עצמאות מגוונת במרחב בית הספר (מעברים, שירותים, אכילה)"
  ],
  
  // --- ABA (Behavior Analysis) ---
  "קשיי התנהגות והתנהגות מאתגרת": [
    "הפחתת תדירות התפרצויות הזעם והבכי במהלך היום",
    "הפחתת גילויי אלימות פיזית (הכאה, בעיטה) מול אחרים",
    "רכישת התנהגויות חלופיות למניעת הרס חפצים ורכוש",
    "שיפור היענות להוראות מבוגר והפחתת סרבנות",
    "הפחתת התנהגויות בריחה מן החדר או מן הפעילות המתוכננת"
  ],
  "תקשורת פונקציונלית והבעת צרכים": [
    "שימוש עצמאי בתקשורת תפקודית (FCT) להבעת צורך",
    "בקשת חפצים או פעילויות מבוקשים בצורה מילולית/סמלית",
    "הבעת מחאה או סירוב בצורה מותאמת ללא קשיי התנהגות",
    "פנייה עצמאית לעזרה מול קושי או תסכול במשימה",
    "שימוש יעיל בלוח מחוונים או תקשורת תומכת (תת\"ח)"
  ],
  "ויסות עצמי והרגעה": [
    "שימוש באסטרטגיות הרגעה עצמית בעת הופעת סימני מוצפות",
    "דחיית סיפוקים והמתנה לקבלת חיזוק למשך זמן מוגדר",
    "מעברים חלקים בין פעילויות וקבלה של שינויים בשגרה",
    "התמודדות מותאמת עם מצבי תסכול או הפסד במשחק"
  ],
  "מיומנויות חברתיות": [
    "שיתוף פעולה במשחק משותף תוך קבלת כללי המשחק",
    "הקפדה על חלוקת תפקידים ושמירה על תורות במשחקי חברה",
    "יזימת אינטראקציה חברתית חיובית עם בני הגיל",
    "הבנת קודים חברתיים מובלעים והתנהגות בהתאם אליהם"
  ],
  "עצמאות ומיומנויות יומיומיות (ADL)": [
    "ביצוע עצמאי של שגרת הגעה והתארגנות עם הציוד האישי",
    "עצמאות מלאה בשימוש בשירותים ובגמילה",
    "אכילה ושתייה עצמאית ושמירה על ניקיון סביבת האוכל",
    "לבוש ונעילת נעליים ללא תיווך מבוגר"
  ],
  "מיומנויות למידה ושיתוף פעולה": [
    "שיפור משך הישיבה ושיתוף הפעולה ליד שולחן העבודה",
    "התחלת משימות למידה בתוך זמן מוגדר מקבלת ההנחיה",
    "התמדה בביצוע מטלות עצמאיות לאורך 10 דקות רצופות",
    "הקשבה להנחיות קבוצתיות וביצוען ללא ליווי צמוד"
  ],
  
  // --- Emotional Therapy (טיפול רגשי) ---
  "קשר טיפולי והתנהגות בחדר": [
    "ביסוס קשר בטוח עם המטפל",
    "העמקת הפתיחות לשיתוף רגשי",
    "קבלה והבנה של גבולות וחוקי חדר הטיפולים",
    "שיפור ההתחייבות וההתמדה בטיפול"
  ],
  "ביטוי יצירתי ומשחק": [
    "שימוש במשחק דמיוני לעיבוד תכנים רגשיים",
    "חקירה ויצירה בחומרי אמנות מגוונים לצורך ביטוי עצמי",
    "שימוש מבוקר בחומרים לצורך ויסות רגשי (הפחתת הצפה)"
  ],
  "חברתי-רגשי (טיפול רגשי)": [
    "שיפור פתרון קונפליקטים חברתיים בשיח",
    "פיתוח הבנה ופרשנות נכונה של סיטואציות חברתיות מורכבות",
    "שיפור שיתוף פעולה והדדיות במשחק משותף"
  ],
  "תפקוד רגשי וזהות עצמית": [
    "חיזוק תחושת המסוגלות והביטחון העצמי",
    "העמקת וגיבוש הזהות העצמית והייצוג העצמי",
    "שיפור הוויסות הרגשי והפחתת הצפה/חרדה במצבי מעבר",
    "זיהוי ושיום רגשות אישיים בסיטואציות יומיומיות"
  ]
};

type KindergartenGoalSource = {
  id: string;
  domain: string;
  min_age: number;
  max_age: number;
  goal: string;
  overarching_goal: string;
  objectives?: string[];
};

const kindergartenGoalSources =
  KINDERGARTEN_TEACHER_GOAL_BANK.goals as unknown as KindergartenGoalSource[];

export type GoalBankOption = {
  id?: string;
  description: string;
  suggestedObjectives?: string[];
};

type GoalBankOptionMap = Record<string, GoalBankOption[]>;

function addGoalBankOption(
  grouped: GoalBankOptionMap,
  category: string,
  option: GoalBankOption,
) {
  const objectives = [...new Set((option.suggestedObjectives ?? [])
    .map((value) => value.trim())
    .filter(Boolean))];
  const existing = grouped[category]?.find(
    (candidate) => candidate.description === option.description,
  );
  if (existing) {
    existing.suggestedObjectives = [...new Set([
      ...(existing.suggestedObjectives ?? []),
      ...objectives,
    ])];
    return;
  }
  if (!grouped[category]) grouped[category] = [];
  grouped[category].push({
    ...option,
    ...(objectives.length ? { suggestedObjectives: objectives } : {}),
  });
}

function bankOptionsFromTextMap(
  bank: Record<string, string[]>,
): GoalBankOptionMap {
  return Object.fromEntries(Object.entries(bank).map(([category, goals]) => [
    category,
    goals.map((description) => ({ description })),
  ]));
}

/**
 * Stored prompts and bank entries keep their canonical wording, while the
 * therapist-facing wizard stays Hebrew-only.
 */
export function displayClinicalText(value: string): string {
  return value
    .replace(/\bEmotional Regulation\b/gi, "ויסות רגשי")
    .replace(/\bCognitive and Executive Functioning\b/gi, "תפקוד קוגניטיבי וניהולי")
    .replace(/\bCommunication and Language\b/gi, "תקשורת ושפה")
    .replace(/\bSocial Participation and Play\b/gi, "השתתפות חברתית ומשחק")
    .replace(/\bSensory Processing\b/gi, "עיבוד חושי")
    .replace(/\bMotor Function\b/gi, "תפקוד מוטורי")
    .replace(/\bAdaptive Daily Living\b/gi, "תפקודי יום-יום ועצמאות")
    .replace(/\bLearning and Academic Participation\b/gi, "למידה והשתתפות אקדמית")
    .replace(/\bBehavior, Initiative and Independence\b/gi, "התנהגות, יוזמה ועצמאות")
    .replace(/\bHealth and Safety\b/gi, "בריאות ובטיחות")
    .replace(/\bmotor[\s_-]+gross\b/gi, "מוטוריקה גסה")
    .replace(/\bmotor[\s_-]+fine\b/gi, "מוטוריקה עדינה")
    .replace(/\bsocial[\s_-]+emotional\b/gi, "חברתי-רגשי")
    .replace(/\bActivities of Daily Living\s*\(ADL\)\b/gi, "מיומנויות חיים יומיומיות")
    .replace(/\bFunctional Communication(?:\s+Training)?\b/gi, "תקשורת תפקודית")
    .replace(/\bFCT\s*-\s*תקשורת תפקודית\b/gi, "תקשורת תפקודית")
    .replace(/\(\s*Green Zone\s*\)/gi, "(אזור ויסות מיטבי)")
    .replace(/\bGreen Zone\b/gi, "אזור ויסות מיטבי")
    .replace(/\(\s*Turn-taking\s*\)/gi, "(החלפת תורות)")
    .replace(/\bTurn-taking\b/gi, "החלפת תורות")
    .replace(/\(\s*Gait cycle\s*\)/gi, "(מחזור ההליכה)")
    .replace(/\bGait cycle\b/gi, "מחזור ההליכה")
    .replace(/\s*\(\s*FCT\s*\)/gi, "")
    .replace(/\bFCT\b/gi, "תקשורת תפקודית")
    .replace(/\s*\(\s*ADL\s*\)/gi, "")
    .replace(/\bADL\b/gi, "מיומנויות חיים יומיומיות")
    .replace(/\bAAC\b/gi, "תקשורת תומכת וחליפית")
    .replace(/\bPECS\b/gi, "מערכת תקשורת באמצעות תמונות")
    .replace(/\(\s*antecedents\s*\)/gi, "(גורמים מקדימים)")
    .replace(/\bantecedents\b/gi, "גורמים מקדימים")
    .replace(/\(\s*reinforcers\s*\)/gi, "(מחזקים)")
    .replace(/\breinforcers\b/gi, "מחזקים")
    .replace(/\(\s*replacement behaviors\s*\)/gi, "(התנהגויות חלופיות)")
    .replace(/\breplacement behaviors\b/gi, "התנהגויות חלופיות")
    .replace(/\bASD\b/gi, "הספקטרום האוטיסטי")
    .replace(/\bIEP\b/gi, 'תל"א')
    .replace(/\bAI\b/gi, "המערכת");
}

const DOMAIN_LABELS: Record<string, string> = {
  emotional_regulation: "ויסות רגשי",
  cognitive_executive: "תפקוד קוגניטיבי וניהולי",
  communication_language: "תקשורת ושפה",
  social_participation_play: "השתתפות חברתית ומשחק",
  sensory_processing: "עיבוד חושי",
  motor_function: "תפקוד מוטורי",
  adaptive_daily_living: "תפקודי יום-יום ועצמאות",
  learning_academic_participation: "למידה והשתתפות אקדמית",
  behavior_initiative_independence: "התנהגות, יוזמה ועצמאות",
  health_safety: "בריאות ובטיחות",
  motor_gross: "מוטוריקה גסה",
  motor_fine: "מוטוריקה עדינה",
  sensory: "עיבוד חושי",
  social: "חברתי",
};

/**
 * Converts questionnaire domain identifiers and legacy English labels into
 * therapist-facing Hebrew without changing the stored identifiers.
 */
export function displayDomainLabel(value: string): string {
  return DOMAIN_LABELS[value] || displayClinicalText(value);
}

export function displayGoalText(value: string): string {
  return displayClinicalText(value);
}

export function displayGoalCategory(value: string): string {
  if (value === "עצמאות (ADL)") {
    return "עצמאות ומיומנויות חיים יומיומיות";
  }
  return DOMAIN_LABELS[value] || displayClinicalText(value);
}

export function searchGoalBank(
  goalBank: Record<string, string[]>,
  searchTerm: string,
): Array<{ category: string; goal: string }> {
  const query = searchTerm.trim().toLocaleLowerCase();
  if (!query) return [];

  return Object.entries(goalBank).flatMap(([category, goals]) =>
    goals
      .filter((goal) => displayGoalText(goal).toLocaleLowerCase().includes(query))
      .map((goal) => ({ category, goal })),
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// PROFESSION → GOAL CATEGORIES MAPPING
// ─────────────────────────────────────────────────────────────────────────────

const PROFESSION_GOAL_CATEGORIES: Record<string, string[]> = {
  "ריפוי בעיסוק": [
    "מוטוריקה עדינה", "מוטוריקה גסה", "ויסות חושי",
    "עצמאות (ADL)", "חברתי-רגשי", "קוגניטיבי"
  ],
  "קלינאית תקשורת": [
    "שפה ביטויית", "שפה קולטת", "תקשורת פרגמטית", "דיבור ומבנה"
  ],
  "פיזיותרפיה": [
    "יציבה ויישור", "הליכה וניידות"
  ],
  "חינוך (חינוך מיוחד)": [
    "מיומנויות למידה ואקדמיה", "שפה ותקשורת",
    "חברתי-רגשי (חינוך)", "התנהגות וויסות עצמי",
    "מוטוריקה עדינה וכתיבה", "עצמאות והתארגנות"
  ],
  "מנתח/ת התנהגות": [
    "קשיי התנהגות והתנהגות מאתגרת", "תקשורת פונקציונלית והבעת צרכים",
    "ויסות עצמי והרגעה", "מיומנויות חברתיות",
    "עצמאות ומיומנויות יומיומיות (ADL)", "מיומנויות למידה ושיתוף פעולה"
  ],
  "טיפול רגשי": [
    "קשר טיפולי והתנהגות בחדר",
    "ביטוי יצירתי ומשחק",
    "חברתי-רגשי (טיפול רגשי)",
    "תפקוד רגשי וזהות עצמית"
  ],
};

/**
 * Normalizes a profession string to a canonical key using substring matching.
 */
function normalizeProfessionForGoalBank(profession: string): string {
  if (profession.includes('גננ') || profession.includes('kindergarten_teacher')) return 'גננת';
  if (profession.includes('קלינאי') || profession.includes('תקשורת')) return 'קלינאית תקשורת';
  if (profession.includes('פיזיו')) return 'פיזיותרפיה';
  if (profession.includes('ריפוי') || profession.includes('עיסוק')) return 'ריפוי בעיסוק';
  if (profession.includes('חינוך') || profession.includes('מחנך') || profession.includes('מחנכת') || profession.includes('מורה')) return 'חינוך (חינוך מיוחד)';
  if (profession.includes('מנתח') || profession.includes('התנהגות') || profession.includes('ABA')) return 'מנתח/ת התנהגות';
  if (profession.includes('רגש') || profession.includes('תרפי') || profession.includes('טיפול רגשי')) return 'טיפול רגשי';
  return 'ריפוי בעיסוק';
}

/**
 * Returns only the goal bank categories relevant to the given profession.
 * Falls back to the full GOAL_BANK if no profession is provided.
 */
export function getGoalBankForProfession(
  profession?: string | null,
  age?: number | null,
): Record<string, string[]> {
  if (!profession) return GOAL_BANK;
  const normalizedProfession = profession.trim().toLocaleLowerCase("he-IL");
  if (normalizedProfession.includes("גננ") || normalizedProfession.includes("kindergarten_teacher")) {
    return getKindergartenTeacherGoalBank(age);
  }
  const normalized = normalizeProfessionForGoalBank(profession);
  const categories = PROFESSION_GOAL_CATEGORIES[normalized];
  if (!categories) return GOAL_BANK;

  const filtered: Record<string, string[]> = {};
  for (const cat of categories) {
    if (GOAL_BANK[cat]) {
      filtered[cat] = GOAL_BANK[cat];
    }
  }
  return Object.keys(filtered).length > 0 ? filtered : GOAL_BANK;
}

function getKindergartenTeacherGoalBank(age?: number | null): Record<string, string[]> {
  const grouped: Record<string, string[]> = {};
  if (typeof age !== "number" || age < 3 || age > 6) return grouped;
  for (const goal of kindergartenGoalSources.filter(
    (candidate) => age >= candidate.min_age && age <= candidate.max_age,
  )) {
    if (!grouped[goal.domain]) grouped[goal.domain] = [];
    grouped[goal.domain].push(goal.overarching_goal || goal.goal);
  }
  return grouped;
}

export async function fetchGoalBankFromDB(
  supabase: SupabaseClient,
  profession: string,
  age?: number | null,
) {
  if (typeof age !== "number" || !Number.isFinite(age) || age < 3 || age > 18) {
    return {};
  }
  const normalizedProfession = profession.trim().toLocaleLowerCase("he-IL");
  const isKindergartenTeacher =
    normalizedProfession.includes("גננ")
    || normalizedProfession.includes("kindergarten_teacher");
  const catalogGoals = getApprovedClinicalGoals(profession, age);
  const sourceGoalForText = (text: string) => {
    const key = normalizeApprovedGoalText(text);
    if (!key) return undefined;
    if (isKindergartenTeacher) {
      const kindergartenGoal = kindergartenGoalSources.find((goal) =>
        normalizeApprovedGoalText(goal.goal) === key
        || normalizeApprovedGoalText(goal.overarching_goal) === key,
      );
      if (kindergartenGoal) {
        return {
          id: kindergartenGoal.id,
          base_goal: kindergartenGoal.goal,
          overarching_goal: kindergartenGoal.overarching_goal,
          suggestedObjectives: [
            kindergartenGoal.goal,
            ...(kindergartenGoal.objectives ?? []),
          ],
        };
      }
    }
    return catalogGoals.find((goal) =>
      normalizeApprovedGoalText(goal.base_goal) === key
      || (goal.suggestedObjectives ?? []).some(
        (objective) => normalizeApprovedGoalText(objective) === key,
      ),
    );
  };
  const displayCatalogGoal = (goal: { base_goal: string; overarching_goal?: string }) =>
    goal.overarching_goal || goal.base_goal;
  const existingKindergartenGoals = isKindergartenTeacher
    ? kindergartenGoalSources
      .filter((goal) => age >= goal.min_age && age <= goal.max_age)
      .map((goal) => ({
        id: goal.id,
        category: goal.domain,
        base_goal: goal.overarching_goal || goal.goal,
        overarching_goal: goal.overarching_goal,
        suggestedObjectives: [goal.goal, ...(goal.objectives ?? [])],
      }))
    : [];
  const fromCatalog = () => {
    const grouped: GoalBankOptionMap = {};
    for (const goal of [...existingKindergartenGoals, ...catalogGoals]) {
      const text = goal.overarching_goal || goal.base_goal;
      if (!normalizeApprovedGoalText(text)) continue;
      addGoalBankOption(grouped, goal.category, {
        id: goal.id,
        description: text,
        suggestedObjectives: goal.suggestedObjectives
          ? [...goal.suggestedObjectives]
          : undefined,
      });
    }
    return grouped;
  };
  const mergeRowsAndCatalog = (rows: unknown[]): GoalBankOptionMap => {
    const grouped: GoalBankOptionMap = {};
    for (const item of rows) {
      const row = item && typeof item === "object" && !Array.isArray(item)
        ? item as Record<string, unknown>
        : {};
      if (
        typeof row.base_goal !== "string"
        || !row.base_goal.trim()
        || (typeof age === "number" && Number.isFinite(age)
          && (typeof row.age_min !== "number" || typeof row.age_max !== "number"
            || age < row.age_min || age > row.age_max))
      ) continue;
      const text = typeof age === "number" && age <= 6 && typeof row.goal_he === "string"
        && row.goal_he.trim() ? row.goal_he.trim() : row.base_goal.trim();
      const catalogGoal = sourceGoalForText(row.base_goal);
      const displayText = catalogGoal
        ? displayCatalogGoal(catalogGoal)
        : text;
      if (!normalizeApprovedGoalText(displayText)) continue;
      const category = typeof age === "number" && age <= 6 && typeof row.category_he === "string"
        && row.category_he.trim() ? row.category_he.trim()
        : typeof row.category === "string" && row.category.trim() ? row.category.trim() : "מטרות מאושרות";
      const rowObjectives = Array.isArray(row.short_term_objectives)
        ? row.short_term_objectives.flatMap((objective) =>
            objective && typeof objective === "object"
              && typeof (objective as Record<string, unknown>).objective === "string"
              ? [(objective as Record<string, string>).objective]
              : [],
          )
        : [];
      addGoalBankOption(grouped, category, {
        id: typeof row.id === "string" ? row.id : catalogGoal?.id,
        description: displayText,
        suggestedObjectives: [
          ...(catalogGoal?.suggestedObjectives ?? []),
          ...rowObjectives,
        ],
      });
    }
    for (const goal of [...existingKindergartenGoals, ...catalogGoals]) {
      const text = goal.overarching_goal || goal.base_goal;
      if (!normalizeApprovedGoalText(text)) continue;
      addGoalBankOption(grouped, goal.category, {
        id: goal.id,
        description: text,
        suggestedObjectives: goal.suggestedObjectives
          ? [...goal.suggestedObjectives]
          : undefined,
      });
    }
    return grouped;
  };
  const catalogBank = fromCatalog();
  try {
    const canonicalProfession =
      normalizeApprovedCatalogProfession(profession) || profession;
    const professionLookupValues = canonicalProfession === "חינוך (חינוך מיוחד)"
      ? [canonicalProfession, "חינוך מיוחד", "הוראה מותאמת", "מחנך", "מחנכת"]
      : [canonicalProfession];
    const { data, error } = await supabase
      .from('goal_bank')
      .select('*')
      .in('profession', professionLookupValues);
    if (error || !data || data.length === 0) {
      if (Object.keys(catalogBank).length > 0) return catalogBank;
      // Return only profession-relevant goals instead of entire bank
      return bankOptionsFromTextMap(getGoalBankForProfession(profession));
    }
    return mergeRowsAndCatalog(data as unknown[]);
  } catch (e) {
    console.error('Error fetching goal bank from DB:', e);
    if (Object.keys(catalogBank).length > 0) return catalogBank;
    return bankOptionsFromTextMap(getGoalBankForProfession(profession));
  }
}