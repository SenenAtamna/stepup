import { PROFESSION_QUESTIONNAIRES } from "@/generated/profession-questionnaires";
import kindergartenTeacherProfile from "./kindergarten-teacher-professional-profile.json";

export type QuestionnaireStorageKey =
  | "sensory"
  | "motor_gross"
  | "motor_fine"
  | "social"
  | "cognitive"
  | "adl";

export type QuestionnaireAnswerType = "single" | "multiple";

export interface FormQuestion {
  readonly id: string;
  readonly text: string;
  readonly answerType: QuestionnaireAnswerType;
  readonly storageKey: QuestionnaireStorageKey;
  readonly options: readonly string[];
}

export interface DomainSection {
  readonly id: string;
  readonly label: string;
  readonly labelEn: string;
  readonly notesStorageKey: QuestionnaireStorageKey;
  readonly questions: readonly FormQuestion[];
}

export interface ProfessionFormConfig {
  readonly professionKey: string;
  readonly professionLabel: string;
  readonly aliases: readonly string[];
  readonly domains: readonly DomainSection[];
}

export interface OccupationalTherapySessionFormConfig {
  readonly professionKey: "occupational_therapist";
  readonly professionLabel: "ריפוי בעיסוק";
  readonly title: "תיעוד מפגש יומי - ריפוי בעיסוק";
  readonly sessionSettingOptions: readonly string[];
  readonly focusDomainOptions: readonly string[];
  readonly sensoryRegulationOptions: readonly string[];
  readonly motorQualityOptions: readonly string[];
  readonly assistanceLevelOptions: readonly string[];
  readonly quickTags: readonly string[];
}

export interface SpeechLanguageSessionFormConfig {
  readonly professionKey: "speech_language_pathologist";
  readonly professionLabel: "קלינאות תקשורת";
  readonly title: "תיעוד מפגש יומי - קלינאות תקשורת";
  readonly sessionSettingOptions: readonly string[];
  readonly communicationModeOptions: readonly string[];
  readonly languageDomainOptions: readonly string[];
  readonly speechClarityOptions: readonly string[];
  readonly cueTypeOptions: readonly string[];
  readonly quickTags: readonly string[];
}

export interface PhysicalTherapySessionFormConfig {
  readonly professionKey: "physical_therapist";
  readonly professionLabel: "פיזיותרפיה";
  readonly title: "תיעוד מפגש יומי - פיזיותרפיה";
  readonly activitySpaceOptions: readonly string[];
  readonly motorDomainOptions: readonly string[];
  readonly postureBalanceOptions: readonly string[];
  readonly enduranceOptions: readonly string[];
  readonly supportSafetyOptions: readonly string[];
  readonly quickTags: readonly string[];
}

export interface EmotionalTherapySessionFormConfig {
  readonly professionKey: "emotional_therapist";
  readonly professionLabel: "טיפול רגשי";
  readonly title: "תיעוד מפגש יומי - טיפול רגשי";
  readonly sessionSettingOptions: readonly string[];
  readonly expressionMediumOptions: readonly string[];
  readonly frustrationToleranceOptions: readonly string[];
  readonly therapeuticAllianceOptions: readonly string[];
  readonly quickTags: readonly string[];
}

export interface BehaviorAnalysisSessionFormConfig {
  readonly professionKey: "behavior_analyst";
  readonly professionLabel: "ניתוח התנהגות (ABA)";
  readonly title: "תיעוד מפגש יומי - ניתוח התנהגות";
  readonly interventionSettingOptions: readonly string[];
  readonly targetBehaviorFrequencyOptions: readonly string[];
  readonly instructionComplianceOptions: readonly string[];
  readonly replacementBehaviorOptions: readonly string[];
  readonly promptLevelOptions: readonly string[];
  readonly quickTags: readonly string[];
}

export interface ClassTeacherSessionFormConfig {
  readonly professionKey: "class_teacher";
  readonly professionLabel: "חינוך מיוחד והוראה מותאמת";
  readonly title: "תיעוד מפגש יומי - חינוך מיוחד";
  readonly learningSettingOptions: readonly string[];
  readonly executiveFunctioningOptions: readonly string[];
  readonly appliedAccommodationsOptions: readonly string[];
  readonly comprehensionLevelOptions: readonly string[];
  readonly socialParticipationOptions: readonly string[];
  readonly quickTags: readonly string[];
}

const OCCUPATIONAL_THERAPY_SESSION_FORM: OccupationalTherapySessionFormConfig = {
  professionKey: "occupational_therapist",
  professionLabel: "ריפוי בעיסוק",
  title: "תיעוד מפגש יומי - ריפוי בעיסוק",
  sessionSettingOptions: [
    "פרטני בחדר טיפול",
    "פרטני בליווי סייעת/משלבת",
    "התערבות בכיתה/גן",
    "קבוצה",
    "הדרכת צוות/הורים",
  ],
  focusDomainOptions: [
    "גרפומוטוריקה, אחיזה ועיצוב אותיות",
    "מוטוריקה עדינה ותיאום דו-ידני",
    "התארגנות במרחב המחברת והשולחן",
    "עצמאות ב-ADL (ילקוט, קלמר, כפתורים, אוכל)",
    "ויסות תחושתי והתארגנות לישיבה",
  ],
  sensoryRegulationOptions: [
    "מווסת ומאורגן למשימה",
    "עוררות יתר / תנועתיות וחיפוש תחושתי",
    "תת-עוררות / עייפות ונשמט על השולחן",
    "מוסחות גבוהה מגירויים סביבתיים",
  ],
  motorQualityOptions: [
    "שליטה ודיוק תואמי גיל",
    "קושי בוויסות כוח (לחץ חלש/חזק מדי)",
    "התעייפות שרירית מהירה / פיצוי תנוחתי",
    "קושי בתכנון תנועה (פרקסיס) / חציית קו אמצע",
  ],
  assistanceLevelOptions: [
    "עצמאי לחלוטין",
    "תיווך מילולי / סימון חזותי",
    "הדגמה (מודלינג)",
    "תיווך פיזי (Hand over hand)",
  ],
  quickTags: [
    "אחיזת עיפרון יעילה",
    "שיפור בהתארגנות במחברת",
    "זקוק לכרית תחושתית/פאוזת תנועה",
    "התעייפות בכתיבה ממושכת",
    "עצמאי במשימות שולחן",
    "שימוש מוצלח בתוחם/דף מודגש",
  ],
};

const SPEECH_LANGUAGE_SESSION_FORM: SpeechLanguageSessionFormConfig = {
  professionKey: "speech_language_pathologist",
  professionLabel: "קלינאות תקשורת",
  title: "תיעוד מפגש יומי - קלינאות תקשורת",
  sessionSettingOptions: [
    "פרטני בחדר טיפול",
    "פרטני בליווי סייעת/משלבת",
    "התערבות בכיתה/גן",
    "קבוצה",
    "הדרכת צוות/הורים",
  ],
  communicationModeOptions: [
    "מילולי דבור בלבד",
    "משולב (דיבור + ג'סטות)",
    "תת\"ח (לוח תקשורת / פלט קולי / אפליקציה)",
    "לא מילולי / קולי",
  ],
  languageDomainOptions: [
    "היגוי ומובנות דיבור",
    "אוצר מילים, שליפה והגדרות",
    "תחביר ומבנה משפט מורכב",
    "הבנת שפת הוראה והנחיות למידה",
    "פרגמטיקה ותקשורת חברתית (שיח, תורות)",
    "מודעות פונולוגית וטרום קריאה",
    "שטף דיבור",
  ],
  speechClarityOptions: [
    "מובן וברור לחלוטין",
    "מובן בהקשר / למאזין מוכר",
    "שיבושים מרובים / קושי בפענוח",
    "לא רלוונטי (תקשורת באמצעות תת\"ח)",
  ],
  cueTypeOptions: [
    "עצמאי (ללא רמז)",
    "רמז פונמי / שפתי",
    "רמז חזותי / סמל תת\"ח",
    "מודלינג וחיקוי ישיר",
  ],
  quickTags: [
    "יוזמה תקשורתית ספונטנית",
    "דיוק בהפקת פונמה נלמדת",
    "שימוש יעיל בתת\"ח בכיתה",
    "שליפת מילים טובה",
    "קושי בהבנת הוראה רב-שלבית",
    "שמירה על תור בשיחה",
  ],
};

const PHYSICAL_THERAPY_SESSION_FORM: PhysicalTherapySessionFormConfig = {
  professionKey: "physical_therapist",
  professionLabel: "פיזיותרפיה",
  title: "תיעוד מפגש יומי - פיזיותרפיה",
  activitySpaceOptions: [
    "אולם ספורט / חדר טיפול",
    "חצר המשחקים / מגרש",
    "מסדרונות ומדרגות ביה\"ס",
    "כיתה / גן",
  ],
  motorDomainOptions: [
    "מעברים ותנועה במרחב בי\"ס / מדרגות",
    "שיווי משקל דינמי וסטטי",
    "חיזוק חגורת כתפיים ויציבה בישיבה",
    "תיאום מוטוריקה גסה (ריצה, קפיצה, כדור)",
    "שימוש ותרגול באביזרי עזר / אורתוטיקה",
  ],
  postureBalanceOptions: [
    "שליטה ויציבה תקינה",
    "איבוד שיווי משקל קל / מנח מפצה",
    "חוסר יציבות / דורש תמיכה צמודה",
    "טונוס מוגבר / מופחת המגביל תנועה",
  ],
  enduranceOptions: [
    "סיבולת טובה לאורך כל המפגש",
    "התעייפות מתונה לקראת הסוף",
    "התעייפות מהירה / בקשת הפסקות מרובות",
    "סירוב משימה עקב עומס גופני",
  ],
  supportSafetyOptions: [
    "עצמאי ובטוח במרחב",
    "השגחה למניעת נפילות",
    "תמיכה במגע קל",
    "סיוע ותמיכה פיזית מלאה",
  ],
  quickTags: [
    "שיפור בשיווי משקל דינמי",
    "עליה/ירידה עצמאית במדרגות",
    "נעילת סדים/AFO תקינה",
    "התעייפות מהירה במאמץ",
    "ישיבה זקופה ללא תמיכה",
    "השתתפות פעילה במשחקי חצר",
  ],
};

const EMOTIONAL_THERAPY_SESSION_FORM: EmotionalTherapySessionFormConfig = {
  professionKey: "emotional_therapist",
  professionLabel: "טיפול רגשי",
  title: "תיעוד מפגש יומי - טיפול רגשי",
  sessionSettingOptions: [
    "פרטני בחדר טיפול",
    "דיאדי (הורה-ילד)",
    "קבוצה רגשית/חברתית",
    "הדרכת הורים / צוות",
  ],
  expressionMediumOptions: [
    "משחק סוציו-דרמטי / בובות ודמויות",
    "יצירה, חומרים ואומנות",
    "משחק קופסה מובנה (כללים, תורות, הפסד)",
    "שיח ועיבוד רגשי מילולי ישיר",
    "תנועה / פריקה גופנית",
  ],
  frustrationToleranceOptions: [
    "הכלה טובה ועמידה בכללים/הפסד",
    "קושי קל בגמישות / חוסר שקט שחלף",
    "הצפה רגשית / התפרצות כעס",
    "הסתגרות / הימנעות מוחלטת מאתגר",
  ],
  therapeuticAllianceOptions: [
    "קשר פתוח, משתף ונינוח",
    "זהיר / שמור אך משתף פעולה",
    "בדיקת גבולות אינטנסיבית",
    "התנגדות / קושי ביצירת קשר",
  ],
  quickTags: [
    "הבעת רגש מילולית ישירה",
    "הכלה מוצלחת של הפסד במשחק",
    "משחק סימבולי עשיר",
    "גמישות בקבלת שינויים",
    "הצפה רגשית בעת תסכול",
    "חיזוק הברית הטיפולית",
  ],
};

const BEHAVIOR_ANALYSIS_SESSION_FORM: BehaviorAnalysisSessionFormConfig = {
  professionKey: "behavior_analyst",
  professionLabel: "ניתוח התנהגות (ABA)",
  title: "תיעוד מפגש יומי - ניתוח התנהגות",
  interventionSettingOptions: [
    "כיתה / חדר ספח",
    "חצר ומרחב פתוח",
    "חדר טיפולים פרטני",
    "הדרכת משלבת / צוות",
  ],
  targetBehaviorFrequencyOptions: [
    "לא הופיעה כלל (0 מקרים)",
    "תדירות נמוכה (1-2 מקרים)",
    "תדירות בינונית (3-5 מקרים)",
    "תדירות גבוהה / חריגה (מעל 5)",
  ],
  instructionComplianceOptions: [
    "היענות מהירה להוראה ראשונה",
    "היענות לאחר תזכורת / ספירה",
    "היענות רק בתיווך צמוד",
    "סרבנות מתמשכת / בריחה ממשימה",
  ],
  replacementBehaviorOptions: [
    "שימוש עצמאי (בקשת הפסקה / עזרה)",
    "שימוש בהתנהגות חילופית בהזכרה",
    "חזרה לדפוס ישן ללא שימוש בחילופית",
    "לא נדרש במפגש",
  ],
  promptLevelOptions: [
    "עצמאי (גמילה מלאה מתיווך)",
    "רמז מילולי / מחווה חזותית",
    "הדגמה (מודלינג)",
    "תיווך פיזי חלקי / מלא",
  ],
  quickTags: [
    "היענות להוראה ראשונה",
    "דחיית סיפוקים מוצלחת",
    "שימוש עצמאי בבקשת הפסקה",
    "כלכלת אסימונים יעילה",
    "הופעת התנהגות נמנעת",
    "גמילה מתיווך פיזי",
  ],
};

const CLASS_TEACHER_SESSION_FORM: ClassTeacherSessionFormConfig = {
  professionKey: "class_teacher",
  professionLabel: "חינוך מיוחד והוראה מותאמת",
  title: "תיעוד מפגש יומי - חינוך מיוחד",
  learningSettingOptions: [
    "שיעור פרטני / מוקד הוראה",
    "קבוצת למידה קטנה",
    "מליאת הכיתה",
    "מרחב גן",
  ],
  executiveFunctioningOptions: [
    "התארגנות עצמאית והתחלת משימה מהירה",
    "דרש תזכורת להוצאת ציוד והתחלה",
    "קושי ניכר ביוזמת משימה (Initiation)",
    "מוסחות גבוהה / איבוד ציוד",
  ],
  appliedAccommodationsOptions: [
    "לוח זמנים חזותי ופירוק משימה לשלבים",
    "הקראת שאלות והנגשה שפתית",
    "צמצום כמות משימות / דף מותאם",
    "הפסקת תנועה יזומה",
    "תיווך צמוד של משלבת / מורה",
  ],
  comprehensionLevelOptions: [
    "שליטה מלאה ויישום עצמאי",
    "הבנה טובה לאחר תיווך והדגמה",
    "הבנה חלקית / נדרש תרגול מרובה",
    "פער משמעותי בהבנת המושג",
  ],
  socialParticipationOptions: [
    "השתתפות פעילה ומכבדת",
    "המתנה בתור והצבעה",
    "התפרצות לשיח / קושי להמתין",
    "פסיביות / הימנעות מהשתתפות",
  ],
  quickTags: [
    "התמדה מלאה לאורך השיעור",
    "עבודה עצמאית לפי שלבים",
    "הבנה מהירה של הנושא החדש",
    "סיום משימה בזמן",
    "השתתפות יפה בדיון",
    "נדרש צמצום גירויים",
  ],
};

const ROLE_MATCH_ORDER = [
  "speech_language_pathologist",
  "physical_therapist",
  "occupational_therapist",
  "class_teacher",
  "behavior_analyst",
  "emotional_therapist",
] as const;

const configs = PROFESSION_QUESTIONNAIRES as unknown as Record<
  string,
  {
    readonly key: string;
    readonly professionLabel: string;
    readonly aliases: readonly string[];
    readonly categories: readonly DomainSection[];
  }
>;

function toFormConfig(key: string): ProfessionFormConfig {
  const source = configs[key] || configs.generic;
  return {
    professionKey: source.key,
    professionLabel: source.professionLabel,
    aliases: source.aliases,
    domains: source.categories,
  };
}

export const APP_PROFESSIONS = ROLE_MATCH_ORDER.map((key) => ({
  key,
  label: configs[key].professionLabel,
}));

export const APP_PROFESSION_LABELS = APP_PROFESSIONS.map((item) => item.label);

/**
 * Resolves the therapist role against aliases stored in the reviewed Markdown
 * questionnaire. Missing or unknown roles deliberately receive the neutral
 * developmental questionnaire rather than another profession's questions.
 */
export function getProfessionFormConfig(
  profession?: string | null,
): ProfessionFormConfig {
  const normalized = profession?.trim().toLocaleLowerCase("he-IL");
  if (!normalized) return toFormConfig("generic");

  for (const key of ROLE_MATCH_ORDER) {
    const config = configs[key];
    if (
      config.aliases.some((alias) =>
        normalized.includes(alias.toLocaleLowerCase("he-IL")),
      )
    ) {
      return toFormConfig(key);
    }
  }
  return toFormConfig("generic");
}

/**
 * Organization-only profile resolver. Kindergarten teacher is deliberately
 * excluded from the private therapist profession list and uses its own JSON
 * profile questionnaire in organization child records.
 */
export function getOrganizationProfessionFormConfig(
  profession?: string | null,
): ProfessionFormConfig {
  const normalized = profession?.trim().toLocaleLowerCase("he-IL");
  if (normalized === "גננת" || normalized === "kindergarten_teacher") {
    return {
      professionKey: kindergartenTeacherProfile.key,
      professionLabel: kindergartenTeacherProfile.professionLabel,
      aliases: kindergartenTeacherProfile.aliases,
      domains: kindergartenTeacherProfile.domains as unknown as readonly DomainSection[],
    };
  }
  return getProfessionFormConfig(profession);
}

export function getProfessionLabel(profession?: string | null): string {
  return getProfessionFormConfig(profession).professionLabel;
}

export function getOccupationalTherapySessionForm(
  profession?: string | null,
): OccupationalTherapySessionFormConfig | null {
  return getProfessionFormConfig(profession).professionKey === "occupational_therapist"
    ? OCCUPATIONAL_THERAPY_SESSION_FORM
    : null;
}

export function getSpeechLanguageSessionForm(
  profession?: string | null,
): SpeechLanguageSessionFormConfig | null {
  return getProfessionFormConfig(profession).professionKey === "speech_language_pathologist"
    ? SPEECH_LANGUAGE_SESSION_FORM
    : null;
}

export function getPhysicalTherapySessionForm(
  profession?: string | null,
): PhysicalTherapySessionFormConfig | null {
  return getProfessionFormConfig(profession).professionKey === "physical_therapist"
    ? PHYSICAL_THERAPY_SESSION_FORM
    : null;
}

export function getEmotionalTherapySessionForm(
  profession?: string | null,
): EmotionalTherapySessionFormConfig | null {
  return getProfessionFormConfig(profession).professionKey === "emotional_therapist"
    ? EMOTIONAL_THERAPY_SESSION_FORM
    : null;
}

export function getBehaviorAnalysisSessionForm(
  profession?: string | null,
): BehaviorAnalysisSessionFormConfig | null {
  return getProfessionFormConfig(profession).professionKey === "behavior_analyst"
    ? BEHAVIOR_ANALYSIS_SESSION_FORM
    : null;
}

export function getClassTeacherSessionForm(
  profession?: string | null,
): ClassTeacherSessionFormConfig | null {
  return getProfessionFormConfig(profession).professionKey === "class_teacher"
    ? CLASS_TEACHER_SESSION_FORM
    : null;
}

export function getDomainLabelsForAI(profession?: string | null): string {
  return getProfessionFormConfig(profession).domains
    .map(
      (domain, index) =>
        `Domain ${index + 1}: ${domain.labelEn} (${domain.label})`,
    )
    .join("\n");
}