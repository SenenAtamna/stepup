import type { PlanDocumentContent } from "@workspace/stepup-catalog/plan-documents";
import { emptyEcoContext, type EcoPlan } from "@workspace/stepup-catalog/ecological-types";
import { buildEcologicalDocx } from "./ecological-docx";
import { buildOrganizationPlanDocx, buildTachiInclusionDocx } from "./tachi-docx";

export type LandingDocumentExampleKind = "individual" | "ecological" | "tachi";

export const LANDING_SAMPLE_PROFESSIONS = {
  occupational_therapist: "ריפוי בעיסוק",
  speech_language_pathologist: "קלינאות תקשורת",
  physical_therapist: "פיזיותרפיה",
  emotional_therapist: "טיפול רגשי",
  behavior_analyst: "ניתוח התנהגות (ABA)",
  class_teacher: "חינוך מיוחד והוראה מותאמת",
  kindergarten_teacher: "גננת",
} as const;

export type LandingSampleProfession = keyof typeof LANDING_SAMPLE_PROFESSIONS;

const SAMPLE_DATE = "2026-11-01T09:00:00.000Z";
const SAMPLE_NOTICE = "דוגמה להמחשה בלבד — כל השמות והנתונים במסמך בדויים ואינם מתעדים תלמיד/ה אמיתי/ת.";

const PERSONAL_EXAMPLES: Record<LandingSampleProfession, {
  focus: string;
  challenge: string;
  goal: string;
  objectives: [string, string, string];
  adaptations: string;
  strategies: string;
}> = {
  occupational_therapist: {
    focus: "מוטוריקה עדינה, תכנון פעולה ועצמאות בשגרת יצירה",
    challenge: "ארגון חומרים והתמדה ברצף של כמה שלבי עבודה.",
    goal: "התלמיד/ה ישלים/תשלים משימת יצירה קצרה תוך ארגון החומרים ושימוש בכלי עבודה מותאמים.",
    objectives: [
      "במשך 4 שבועות, יבחר/תבחר כלי וחומר אחד מתוך שתי אפשרויות ב־4 מתוך 5 הזדמנויות.",
      "במשך 8 שבועות, ישלים/תשלים רצף של 3 שלבי יצירה עם תזכורת חזותית אחת לכל היותר ב־4 מתוך 5 ניסיונות.",
      "עד סוף התקופה, יארגן/תארגן את החומרים ויחזיר/תחזיר אותם למקום עם רמז מילולי אחד לכל היותר ב־4 מתוך 5 מפגשים.",
    ],
    adaptations: "התאמה: כלי אחיזה מותאם; שינוי: חלוקת הפעילות לשלבים; חלופה: בחירה בהדבקה או במיון במקום גזירה.",
    strategies: "הדגמה קצרה, תרגול מדורג והפחתת רמזים בהתאם לביצוע.",
  },
  speech_language_pathologist: {
    focus: "הבנת הוראות, הבעת בחירה והשתתפות בתור בשיחה",
    challenge: "יוזמה של מסר ושמירה על רצף תקשורתי בפעילות משותפת.",
    goal: "התלמיד/ה יביע/תביע בחירה או צורך וייקח/תיקח תור בשיחה קצרה בפעילות משותפת.",
    objectives: [
      "במשך 4 שבועות, יבחר/תבחר בין שתי אפשרויות באמצעות אמצעי התקשורת המתאים ב־4 מתוך 5 הזדמנויות.",
      "במשך 8 שבועות, יענה/תענה או ייזום/תיזום מסר רלוונטי אחד בשיחה קצרה ב־3 מתוך 4 פעילויות.",
      "עד סוף התקופה, יחליף/תחליף שני תורות תקשורת רצופים בתיווך פוחת ב־4 מתוך 5 הזדמנויות.",
    ],
    adaptations: "התאמה: תמונות ומילות מפתח; שינוי: הארכת זמן ההמתנה; חלופה: הצבעה או שימוש באמצעי תקשורת תומכת.",
    strategies: "מודלינג, הרחבת מסרים ומשחקי תורות עם הפחתה הדרגתית של התיווך.",
  },
  physical_therapist: {
    focus: "שיווי משקל, תכנון תנועה והשתתפות במעבר בין פעילויות",
    challenge: "תכנון רצף תנועה ושמירה על בטיחות במעבר בין תחנות.",
    goal: "התלמיד/ה יעבור/תעבור בין שתי תחנות פעילות תוך שמירה על יציבה בטוחה ותמיכה מותאמת.",
    objectives: [
      "במשך 4 שבועות, יעבור/תעבור במסלול של 3 תחנות עם הדגמה אחת ב־4 מתוך 5 ניסיונות.",
      "במשך 8 שבועות, יעלה/תעלה וירד/תרד מדרגה מותאמת תוך שימוש במעקה לפי הצורך ב־4 מתוך 5 הזדמנויות.",
      "עד סוף התקופה, ישלים/תשלים מעבר בין שתי פעילויות עם רמז חזותי בלבד ב־4 מתוך 5 ימי פעילות.",
    ],
    adaptations: "התאמה: מסלול יציב ומותאם; שינוי: הפחתת גובה התחנה; חלופה: מעבר לצד משטח תמיכה לפי הצורך.",
    strategies: "הדגמה, תרגול בסביבה בטוחה ומעקב אחר רמת התמיכה הנדרשת.",
  },
  emotional_therapist: {
    focus: "זיהוי רגשות, הבעת צורך ובחירת דרך לוויסות",
    challenge: "זיהוי מוקדם של קושי ובקשת תמיכה לפני הפסקת הפעילות.",
    goal: "התלמיד/ה יזהה/תזהה מצב של קושי ויבחר/תבחר דרך מוסכמת לבקש תמיכה או הפסקה.",
    objectives: [
      "במשך 4 שבועות, יבחר/תבחר סמל או מילה המתארים רגש מתוך שתי אפשרויות ב־4 מתוך 5 הזדמנויות.",
      "במשך 8 שבועות, יבקש/תבקש עזרה או הפסקה לפני עזיבת הפעילות ב־3 מתוך 4 מצבים מתאימים.",
      "עד סוף התקופה, יחזור/תחזור לפעילות לאחר שימוש באסטרטגיית ויסות שנבחרה ב־4 מתוך 5 הזדמנויות.",
    ],
    adaptations: "התאמה: כרטיס רגשות; שינוי: שיחה בסביבה שקטה; חלופה: בחירת סמל או תנועה מוסכמת.",
    strategies: "שיקוף רגשי, תרגול בחירה באסטרטגיה ותיווך מותאם בקצב התלמיד/ה.",
  },
  behavior_analyst: {
    focus: "השתתפות, מעבר בין פעילויות ושימוש בתגובה חלופית",
    challenge: "התחלת מעבר מתוכנן ושימוש בתגובה חלופית באופן עצמאי.",
    goal: "התלמיד/ה יבצע/תבצע מעבר מתוכנן בין פעילויות תוך שימוש בתגובה חלופית מוסכמת.",
    objectives: [
      "במשך 4 שבועות, יגיב/תגיב ללוח חזותי ויתחיל/תתחיל מעבר בתוך 2 דקות ב־4 מתוך 5 הזדמנויות.",
      "במשך 8 שבועות, יבקש/תבקש עזרה או זמן נוסף באמצעות תגובה חלופית ב־4 מתוך 5 הזדמנויות מתאימות.",
      "עד סוף התקופה, ישלים/תשלים מעבר עם רמז אחד לכל היותר ב־4 מתוך 5 ימי פעילות.",
    ],
    adaptations: "התאמה: לוח קודם–אחר כך; שינוי: התרעה מוקדמת; חלופה: בחירה בין שתי דרכי מעבר מוסכמות.",
    strategies: "חיזוק תגובה חלופית, תיעוד עקבי והפחתה מדורגת של תזכורות.",
  },
  class_teacher: {
    focus: "השתתפות בלמידה, הבנת הוראות והשלמת משימה מותאמת",
    challenge: "התחלת משימה, ארגון שלבים והצגת תוצר בדרך נגישה.",
    goal: "התלמיד/ה ישתתף/תשתתף במשימה כיתתית מותאמת ויציג/תציג תוצר בהתאם ליעד הלימודי.",
    objectives: [
      "במשך 4 שבועות, יתחיל/תתחיל משימה לאחר הצגת הוראה אחת וצעד פתיחה חזותי ב־4 מתוך 5 שיעורים.",
      "במשך 8 שבועות, ישלים/תשלים 3 מתוך 4 שלבי משימה בעזרת התאמה מוסכמת ב־4 מתוך 5 הזדמנויות.",
      "עד סוף התקופה, יציג/תציג תשובה או תוצר בדרך שנבחרה מראש ב־4 מתוך 5 משימות.",
    ],
    adaptations: "התאמה: דף מובנה והוראה מפורקת; שינוי: צמצום היקף הכתיבה; חלופה: מענה בעל פה או באמצעות בחירה.",
    strategies: "הוראה מפורשת, בדיקת הבנה ומשוב ממוקד תוך קידום עצמאות.",
  },
  kindergarten_teacher: {
    focus: "השתתפות בשגרות הגן, מפגש קבוצתי והבעת בחירה",
    challenge: "הצטרפות לפעילות קבוצתית ומעבר בין שגרות היום.",
    goal: "התלמיד/ה ישתתף/תשתתף בשגרה קבוצתית ויביע/תביע בחירה או צורך באמצעי המתאים.",
    objectives: [
      "במשך 4 שבועות, יצטרף/תצטרף למפגש לאחר הכנה חזותית ויישאר/תישאר במשך 5 דקות ב־4 מתוך 5 ימים.",
      "במשך 8 שבועות, יביע/תביע בחירה או צורך במהלך פעילות גנית ב־4 מתוך 5 הזדמנויות.",
      "עד סוף התקופה, יעבור/תעבור לפעילות הבאה עם תזכורת חזותית אחת לכל היותר ב־4 מתוך 5 מעברים.",
    ],
    adaptations: "התאמה: לוח חזותי של שגרות; שינוי: התחלה בקבוצה קטנה; חלופה: הצטרפות הדרגתית דרך בחירת תפקיד.",
    strategies: "הכנה מראש, תרגול בתוך שגרת הגן והפחתת תיווך לפי תגובת הילד/ה.",
  },
};

function personalTalaInput(profession: LandingSampleProfession) {
  const label = LANDING_SAMPLE_PROFESSIONS[profession];
  const example = PERSONAL_EXAMPLES[profession];
  const content: PlanDocumentContent = {
    values: {
      discipline_role: label,
      service_delivery_model: ["תרגול מותאם בסביבה הטבעית"],
      weekly_allocation_hours: 1,
      assessment_sources: ["תצפית מובנית", "שיח עם הצוות"],
      domain_strengths: example.focus,
      domain_challenges: example.challenge,
      review_date: "2027-01-15",
      progress_status: "תוכנית דוגמה — טרם הוערכה",
      evaluation_evidence: "נתוני המחשה בדויים בלבד.",
      parent_home_recommendations: "המלצה בדויה: לתרגל פעילות קצרה בתיאום עם הצוות.",
    },
    repeatSections: {
      discipline_goals: [{
        id: `sample-${profession}-goal`,
        values: {
          goal_domain_category: label,
          long_term_goal: example.goal,
          measurable_objectives: example.objectives.map((objective, index) => `${index + 1}. ${objective}`).join("\n"),
          success_indicators: "עמידה במדד בכל אחד משלושת היעדים, בהתאם לתקופת המדידה.",
          intervention_strategies: `${example.strategies}\n${example.adaptations}`,
          carryover_recommendations: "העברה לשגרה בתיאום עם המשפחה והצוות.",
          timeline: "עד סוף שנת הלימודים",
        },
      }],
    },
  };

  return {
    documentType: "individual_discipline_tala" as const,
    childName: "תלמיד/ה לדוגמה (נתון בדוי)",
    age: 5,
    schoolYear: "תשפ״ז",
    period: "תחילת שנה",
    status: "submitted" as const,
    version: 1,
    authorName: "איש/אשת מקצוע לדוגמה",
    professionLabel: label,
    updatedAt: SAMPLE_DATE,
    generatedAt: SAMPLE_DATE,
    content,
    overarchingGoalLabels: {},
    demoLabel: SAMPLE_NOTICE,
  };
}

function tachiInput() {
  const profileId = "sample-profile-domain";
  const goalId = "sample-tachi-goal";
  const objectiveValues = [
    {
      objective: "יתחיל/תתחיל משימה לאחר בחירת צעד ראשון מתוך שתי אפשרויות.",
      success_criteria: "בתוך 2 דקות, ב־4 מתוך 5 הזדמנויות.",
      timeframe: "עד סוף החודש הראשון",
      accommodation_types: ["התאמה"],
      accommodations: "כרטיס חזותי המציג את הצעד הראשון.",
      responsible_role: "מחנכת הכיתה",
    },
    {
      objective: "ישלים/תשלים שלושה שלבי עבודה בעזרת רשימת שלבים קצרה.",
      success_criteria: "3 מתוך 4 שלבים, ב־4 מתוך 5 משימות.",
      timeframe: "עד אמצע השנה",
      accommodation_types: ["שינוי"],
      accommodations: "חלוקת המשימה ליחידות קצרות והפסקה מתוכננת.",
      responsible_role: "מורת שילוב",
    },
    {
      objective: "יבקש/תבקש עזרה או התאמה לפני הפסקת העבודה.",
      success_criteria: "ב־4 מתוך 5 הזדמנויות מתאימות.",
      timeframe: "עד סוף שנת הלימודים",
      accommodation_types: ["חלופה"],
      accommodations: "בחירה בין סימן מוסכם, מילה או כרטיס עזרה.",
      responsible_role: "צוות רב־מקצועי",
    },
  ];
  return {
    documentType: "tachi_inclusion_plan" as const,
    childName: "תלמיד/ה לדוגמה (נתון בדוי)",
    age: 9,
    className: "כיתה ד׳ (דוגמה)",
    organizationName: "מסגרת חינוכית לדוגמה",
    schoolYear: "תשפ״ז",
    period: "גיבוש תחילת שנה",
    status: "draft" as const,
    version: 1,
    authorName: "צוות לדוגמה",
    updatedAt: SAMPLE_DATE,
    generatedAt: SAMPLE_DATE,
    content: {
      values: {
        evaluation_stage: "גיבוש תחילת שנה",
        student_strengths_and_interests: "מתמיד/ה במשימה כאשר הצעד הראשון ברור ויש אפשרות בחירה.",
        student_voice: "מעדיף/ה לבחור את סדר הפעילויות.",
        parent_requests: "המשפחה מבקשת לחזק עצמאות ולהציג מטרות באופן ברור.",
        support_services_allocated: ["הוראה מותאמת", "התייעצות עם צוות פרא־רפואי"],
        intervention_models: ["הוראה מפורשת", "תרגול מדורג", "העברה לשגרה"],
        aide_eligibility: "כן",
        aide_role_definition: "להציג רמז חזותי, להמתין ליוזמת התלמיד/ה ולהפחית רמזים בהדרגה.",
        parent_guardian_names: "הורה לדוגמה א׳\nהורה לדוגמה ב׳",
      },
      repeatSections: {
        functional_profile: [{
          id: profileId,
          values: {
            functional_domain: "למידה ועצמאות",
            strengths: "מגיב/ה היטב להדגמה ולבחירה.",
            support_focus: "ארגון רצף עבודה ובקשת עזרה בזמן.",
            documented_evidence: "תצפית לדוגמה שנוצרה לצורך המחשה.",
          },
        }],
        tachi_goals: [{
          id: goalId,
          values: {
            goal_area: "השתתפות ועצמאות בלמידה",
            annual_goal: "ישתתף/תשתתף במשימה לימודית ויציג/תציג תוצר בדרך נגישה.",
            class_curriculum_link: "זיקה בדויה ליעד כיתתי של עבודה לפי שלבים.",
            goal_baseline: "נדרשת הצגת צעד ראשון ותזכורת חזותית.",
            goal_success_criteria: "ב־4 מתוך 5 הזדמנויות לאורך תקופת המדידה.",
            goal_timeframe: "עד סוף שנת הלימודים",
            goal_responsible_role: "מחנכת הכיתה",
          },
          objectives: objectiveValues.map((values, index) => ({
            id: `sample-tachi-objective-${index + 1}`,
            values,
          })),
        }],
      },
    },
    overarchingGoalLabels: {},
    teamMembers: [
      { id: "sample-manager", name: "מנהל/ת לדוגמה", role: "מנהל/ת המסגרת", isManager: true },
      { id: "sample-class-teacher", name: "מחנכת לדוגמה", profession: "מחנכת הכיתה", role: "מחנכת הכיתה" },
      { id: "sample-inclusion-teacher", name: "מורת שילוב לדוגמה", profession: "מורת שילוב", role: "מורת שילוב" },
    ],
    demoLabel: SAMPLE_NOTICE,
  };
}

function ecologicalPlan(): EcoPlan {
  const sourceId = "sample-ecological-source";
  const goalCandidateId = "sample-ecological-goal";
  const objectiveCandidateId = "sample-ecological-objective";
  const source = {
    id: sourceId,
    organization_id: "sample-organization",
    child_id: "sample-child",
    school_year: "תשפ״ז",
    period: "beginning",
    author_id: "sample-author",
    author_name: "צוות רב־מקצועי לדוגמה",
    profession: "kindergarten_teacher",
    version: 1,
    created_at: SAMPLE_DATE,
    content: {
      answers: {},
      notes: {},
      environmentAnswers: {},
      environmentNotes: {},
      domainEvidence: { participation: "תצפית בדויה על השתתפות בפעילות קבוצתית." },
    },
  };
  const makeCandidate = (
    id: string,
    goal: string,
    activity: string,
  ) => ({
    id,
    profession: "kindergarten_teacher",
    domainId: "participation",
    domainLabel: "השתתפות חברתית",
    goal,
    activity,
    materials: "כרטיס בחירה בדוי",
    adaptations: ["הצגת שתי אפשרויות חזותיות"],
    source: "approved_goal_bank",
    ageMin: 3,
    ageMax: 6,
    evidenceContributionIds: [sourceId],
  });
  const content = {
    schemaVersion: 1,
    configVersion: 1,
    educationalSettingType: "special_ed_kindergarten",
    context: {
      ...emptyEcoContext(),
      institution: "גן לדוגמה",
      childWishes: "הילד/ה בוחר/ת בפעילות משותפת.",
      parentRequests: "המשפחה מעוניינת בעדכון תקופתי.",
      team: "גננת, קלינאית תקשורת ומרפאה בעיסוק — תפקידי דוגמה.",
      meetingDetails: "פרטי הישיבה בדויים ונועדו להמחשה.",
    },
    goals: [{
      candidateId: goalCandidateId,
      environmentIds: ["group_activity"],
      timeline: "עד סוף שנת הלימודים",
      evaluation: "השתתפות ב־4 מתוך 5 פעילויות מתועדות.",
      objectives: [{
        candidateId: objectiveCandidateId,
        timeline: "עד אמצע השנה",
        evaluation: "יצטרף/תצטרף לאחר תזכורת אחת ב־4 מתוך 5 הזדמנויות.",
      }],
      overarchingGoalIds: ["sample-overarching-goal"],
    }],
    candidates: [
      makeCandidate(goalCandidateId, "ישתתף/תשתתף בפעילות קבוצתית בגן.", "בחירה והשתתפות בתור."),
      makeCandidate(objectiveCandidateId, "יצטרף/תצטרף לפעילות לאחר הזמנה אחת.", "תרגול תור בקבוצה קטנה."),
    ],
    sources: [source],
    environments: [{ id: "group_activity", label: "מפגש קבוצתי בגן" }],
    overarchingGoals: [{
      id: "sample-overarching-goal",
      label: "השתתפות בפעילות משותפת",
      status: "מאושרת לדוגמה",
    }],
    professionalProfileFallbacks: [{
      sourceId,
      profession: "kindergarten_teacher",
      strengths: ["מגיב/ה היטב לבחירה מתוך שתי אפשרויות."],
      supportFocuses: ["נדרשת הכנה לפני הצטרפות לקבוצה."],
      homeRecommendations: ["המלצה בדויה לתרגול בחירה בשגרה."],
    }],
    child: { name: "ילד/ה לדוגמה (נתון בדוי)", age: 5 },
    gaps: [],
    demoLabel: SAMPLE_NOTICE,
    fictionalDemo: true,
  } as EcoPlan["content"] & { demoLabel: string; fictionalDemo: boolean };
  return {
    id: "sample-ecological-plan",
    version: 1,
    school_year: "תשפ״ז",
    period: "beginning",
    status: "draft",
    created_at: SAMPLE_DATE,
    author_name: "צוות לדוגמה",
    content,
  };
}

export async function buildLandingDocumentExampleDocx(
  kind: LandingDocumentExampleKind,
  profession?: LandingSampleProfession,
): Promise<Buffer> {
  if (kind === "individual") {
    if (!profession || !Object.prototype.hasOwnProperty.call(PERSONAL_EXAMPLES, profession)) {
      throw new Error("יש לבחור אחד משבעת המקצועות לדוגמה.");
    }
    return buildOrganizationPlanDocx(personalTalaInput(profession));
  }
  if (kind === "ecological") return buildEcologicalDocx(ecologicalPlan());
  if (kind === "tachi") return buildTachiInclusionDocx(tachiInput());
  throw new Error("סוג המסמך לדוגמה אינו תקין.");
}
