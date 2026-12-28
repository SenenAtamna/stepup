import express from "express";
import request from "supertest";
import JSZip from "jszip";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLibraryProfessionQuestionnaire } from "../src/routes/smart-content/library";

vi.mock("../src/lib/ai-usage-caps", () => ({
  enforceAiUsageCap: async () => true,
}));

type MockPromptCall = [
  systemPrompt: string,
  userPrompt: string,
  config: {
    model: string;
    temperature: number;
    maxTokens: number;
    timeoutMs?: number;
    responseFormat?: unknown;
    reasoningEffort?: "low";
  },
  expectedType: string,
  redaction: Record<string, unknown>,
  retry: {
    maxAttempts?: number;
    overallTimeoutMs?: number;
    fallbackModel?: string;
    disableQualityEscalation?: boolean;
    logCallDiagnostics?: boolean;
    usageContext?: Record<string, unknown>;
    suppressClinicalContentLogs?: boolean;
    route?: string;
  },
];
type QuestionnaireEvidenceCall = {
  selectedDomainIds: string[];
  includeInternalIdentifiers: boolean;
  child: unknown;
};

const fixtures = vi.hoisted(() => ({
  child: {
    id: "4a448e27-5e77-4dd3-a94a-1b2f28f0b111",
    therapist_id: "therapist-synthetic",
    name: "שם ילד סינתטי",
    age: 5,
    diagnosis: "",
    sensory_status: "תמיכה חזותית",
    sensory_notes: "רמזים פשוטים [question:ot_sens_01] והתאמה חזותית",
    motor_fine_status: "תרגול הדרגתי",
    motor_fine_notes: "",
    motor_gross_status: "",
    motor_gross_notes: "",
    social_status: "מסגרת קטנה",
    social_notes: "",
    cognitive_status: "",
    cognitive_notes: "",
    adl_status: "",
    adl_notes: "",
    strengths: "מתמיד במשחק",
    adaptations: "זמן תגובה נוסף",
  },
  user: { id: "therapist-synthetic" },
  profile: { profession: "ריפוי בעיסוק" },
  tables: [] as string[],
  organizationTables: [] as string[],
  organizationId: "77777777-7777-4777-8777-777777777777",
  organizationChild: {
    id: "88888888-8888-4888-8888-888888888888",
    organization_id: "77777777-7777-4777-8777-777777777777",
    name: "שם ילד ארגוני סינתטי",
    age: 5,
    class_name: "גן סינתטי",
  },
  organizationProfile: {
    profession: "ריפוי בעיסוק",
    content: {
      diagnosis: "",
      diagnosisStatus: "none",
      background: "מתנסה במשחק מובנה בסביבה מוכרת.",
      selectedDomainIds: ["sensory_processing"],
      answers: { ot_sens_01: ["מגע עמוק (חיבוקים, לחץ על ידיים)"] },
      notes: {},
      strengths: "מתעניין/ת במשחקי בנייה.",
      adaptations: "זמן תגובה נוסף.",
    },
  },
  organizationGoals: [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      title: "מטרה מאושרת במוטוריקה עדינה",
      category: "motor_fine",
      source_metadata: { profession: "ריפוי בעיסוק" },
      owner_therapist_id: "therapist-synthetic",
      created_by: "therapist-synthetic",
    },
    {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      title: "מטרה ממקצוע אחר שאסור לכלול",
      category: "communication_language",
      source_metadata: { profession: "קלינאות תקשורת" },
      owner_therapist_id: "therapist-synthetic",
      created_by: "therapist-synthetic",
    },
  ],
  organizationAssignmentAllowed: true,
  updatedPlan: null as Record<string, unknown> | null,
  organizationFilters: [] as Array<{ table: string; column: string; value: unknown }>,
  persistedPlan: null as Record<string, unknown> | null,
  existingAnnualPlan: null as Record<string, unknown> | null,
  activePlanLookupErrorCode: "",
  insertErrorCode: "",
  loadedProfession: "",
  prompts: [] as MockPromptCall[],
  questionnaireEvidenceCalls: [] as QuestionnaireEvidenceCall[],
  aiResponse: null as any,
  aiResponseQueue: [] as any[],
  activityResponseQueue: [] as any[],
  defaultCoreResponse: null as any,
  makeDefaultActivityResponse: null as any,
}));

function generatedResponse() {
  return {
    overview: "התוכנית מתחילה בבניית אחיזה יציבה בגזירה, ממשיכה לדיוק בצורות משתנות ומסתיימת בשימוש עצמאי במיומנות בתוך יצירה.",
    principles: [
      "נשתמש ברמזים חזותיים פשוטים כדי לתמוך בהתמדה במשימה.",
      "נבנה את מיומנות הגזירה בהדרגה תוך שמירה על זמן תגובה נוסף.",
      "נחבר את התרגול לתחומי עניין ומשחק כדי לעודד בחירה פעילה.",
    ],
    goals: [{
      goalIndex: 0,
      practicalGuidance: {
        whatToDo: [
          "נציגים קו רחב וברור לפני תחילת החיתוך.",
          "נאפשר בחירה בין צבעי נייר כדי לעודד יוזמה.",
        ],
        whatToAvoid: [
          "לא נמהר להזיז את הידיים במקום לאפשר תכנון.",
          "נימנע מדף עמוס בקווים קטנים בתחילת התרגול.",
        ],
        realTimeMediationExample: "כשנעצרים בפנייה, אצביע על הסימון הבא ואמתין לפני שאציע עזרה נוספת.",
        ifTooHard: "נחזור לרצועת נייר רחבה ונקצר את המסלול כדי לאפשר הצלחה הדרגתית.",
        ifTooEasy: "נוסיף פנייה מעוגלת ונאפשר לבחור כיצד לשלב את הצורה בתוצר.",
        recommendedMaterials: ["נייר צבעוני עבה", "מספריים מותאמים לגיל", "טוש לסימון מסלול"],
      },
      periods: [
        {
          supportLevel: "full",
          objective: "יגזור/תגזור קווים ישרים קצרים תוך אחיזה יציבה במספריים ובסיוע מותאם.",
          strategies: ["נחלק את הדף לרצועות רחבות לתרגול מדורג.", "נשלב בחירה בין צבעים לפני תחילת הגזירה."],
          mediation: ["נציג הדגמה מלאה לפתיחה וסגירה של המספריים.", "נשתמש במסלול חזותי רחב ובתמיכה קרובה."],
          activities: ["גזירת רצועות נייר צבעוניות לאורך קו ישר.", "יצירת שוליים חתוכים סביב כרטיסי תמונה."],
          sessionActivityBank: [
            { channel: "משחק", activity: "נשחק בשליחויות קצרות ונגזור רצועות כדי להגיע לתמונה המבוקשת." },
            { channel: "יצירה", activity: "נכין קולאז׳ פשוט מגזירת צורות גדולות לאורך מסלול מסומן." },
            { channel: "עזרים וחומרים", activity: "נשתמש במספריים ובנייר במרקמים שונים לתרגול גזירה בקו רחב." },
          ],
          successIndicators: ["יגזור/תגזור 4 מתוך 5 קווים תוך שמירה על אחיזה בטוחה."],
        },
        {
          supportLevel: "partial",
          objective: "יגזור/תגזור צורות פשוטות עם שינויי כיוון תוך הפחתת הסיוע במהלך המשימה.",
          strategies: ["נעלה בהדרגה את מורכבות הצורות בכל דף.", "נעודד עצירה ותכנון לפני שינוי כיוון."],
          mediation: ["ניתן רמז חזותי חלקי בנקודות פנייה.", "נפחית בהדרגה את התמיכה ביד ונמתין לתגובה."],
          activities: ["גזירת ריבועים ומשולשים לאורך קווים מסומנים.", "הכנת קולאז' מצורות גזורות לבחירת הילד/ה."],
          sessionActivityBank: [
            { channel: "תנועה", activity: "ננוע בין תחנות גזירה קצרות ונבחר בכל תחנה צורה עם שינוי כיוון." },
            { channel: "שגרה תפקודית", activity: "נכין כרטיס אישי ונגזור צורות בגודל משתנה לאורך מסלולים מודפסים." },
            { channel: "תחנות פעילות", activity: "נשלב גזירת ריבועים ומשולשים בתחנה אחת והרכבתם לתמונה בתחנה אחרת." },
          ],
          successIndicators: ["ישלים/תשלים 4 מתוך 5 פניות עם רמז אחד לכל היותר."],
        },
        {
          supportLevel: "independent",
          objective: "ישתמש/תשתמש בגזירה עצמאית של צורות מורכבות כחלק מיצירה חדשה.",
          strategies: ["נציע בחירה בין דגמים מורכבים המתאימים לגיל.", "נזמין שילוב של צורות גזורות בתוצר אישי."],
          mediation: ["נאפשר תכנון וביצוע עצמאי לפני מתן משוב קצר.", "נזכיר בקצרה לבדוק את המסלול רק אם מתעורר צורך."],
          activities: ["גזירת צורה מעוגלת מתוך מסלול משתנה.", "בניית תמונה מקורית מצורות מורכבות שנגזרו."],
          sessionActivityBank: [
            { channel: "שיחה וסיפור", activity: "נבחר סיפור קצר ונגזור צורות שיופיעו בו, תוך תכנון עצמאי של המסלול." },
            { channel: "משימה יומיומית", activity: "נכין קישוט לשולחן ונשלב גזירת צורות מורכבות לפי בחירה." },
            { channel: "יצירה", activity: "ניצור תמונה חדשה מחלקים גזורים ונשנה את הצורה לפי רעיון אישי." },
          ],
          successIndicators: ["יגזור/תגזור 4 מתוך 5 צורות חדשות באופן עצמאי בשלושה תרגולים."],
        },
      ],
    }],
    sessionBlocks: [
      {
        periodIndex: 0,
        blocks: [
          { guidance: "פותחים בפירוק המשימה ובבחירת חומרי עבודה מתאימים." },
          { guidance: "מתרגלים ברצף קצר ומשנים בהדרגה את רמת הקושי." },
          { guidance: "מסיימים בהתנסות עצמאית ובמשוב ממוקד על התהליך." },
        ],
      },
      {
        periodIndex: 1,
        blocks: [
          { guidance: "מתחילים ברענון קצר של המיומנות שנלמדה קודם." },
          { guidance: "מתקדמים למשימות מורכבות ומשלבים בחירה פעילה." },
          { guidance: "בודקים שימוש במיומנות במשימה חדשה ומסכמים התקדמות." },
        ],
      },
      {
        periodIndex: 2,
        blocks: [
          { guidance: "פותחים בתכנון עצמאי של תוצר קצר ומותאם לגיל." },
          { guidance: "מתרגלים שילוב של גזירה במספר שלבים של יצירה." },
          { guidance: "מסיימים בהכללה, הערכה קצרה ותכנון המשך אישי." },
        ],
      },
    ],
    parentRecommendations: [
      "בזמן יצירה בבית, הציעו לגזור יחד רצועת נייר רחבה; הדגימו פתיחה וסגירה פעם אחת ושבחו כל ניסיון, בלי למהר לתקן.",
      "לפני הכנת כרטיס או קישוט, תנו לבחור צורה פשוטה ולסמן קו ברור; עודדו הפסקה קצרה אם היד מתעייפת ושלבו זאת בפעילות יצירה קצרה.",
      "כשהגזירה נעשית נוחה יותר, הציעו צורה חדשה כחלק מהכנת מתנה; המתינו לביצוע עצמאי והציעו עזרה רק לאחר בקשה או סימן קושי.",
    ],
    classroomActivities: [
      "נכין פינת יצירה עם מסלולי גזירה בשלוש רמות ונאפשר בחירה של חומר בכל מפגש.",
      "נשלב הכנת כרטיסים לתצוגה בכיתה כדי לתרגל גזירה כחלק מפעילות קבוצתית קצרה.",
    ],
  };
}

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: fixtures.user }, error: null }) },
    from: (table: string) => {
      fixtures.tables.push(table);
      const query: any = {
        select: () => query,
        update: () => query,
        insert: (value: Record<string, unknown>) => {
          fixtures.persistedPlan = value;
          fixtures.existingAnnualPlan = {
            id: "44444444-4444-4444-8444-444444444444",
            ...value,
          };
          return query;
        },
        eq: () => query,
        is: () => query,
        maybeSingle: async () => table === "children"
          ? { data: fixtures.child, error: null }
          : table === "profiles"
            ? { data: fixtures.profile, error: null }
            : table === "annual_work_plans"
              ? {
                  data: fixtures.existingAnnualPlan,
                  error: fixtures.activePlanLookupErrorCode
                    ? { code: fixtures.activePlanLookupErrorCode }
                    : null,
                }
            : { data: null, error: null },
        single: async () => ({
          data: fixtures.insertErrorCode ? null : {
            id: "44444444-4444-4444-8444-444444444444",
            ...(fixtures.persistedPlan || {}),
          },
          error: fixtures.insertErrorCode ? { code: fixtures.insertErrorCode } : null,
        }),
      };
      return query;
    },
  }),
}));

vi.mock("../src/routes/school-clinic", () => {
  const organizationAdmin = () => ({
    from: (table: string) => {
      fixtures.organizationTables.push(table);
      let updateValue: Record<string, unknown> | null = null;
      const query: any = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          fixtures.organizationFilters.push({ table, column, value });
          return query;
        },
        is: () => query,
        limit: () => query,
        update: (value: Record<string, unknown>) => {
          updateValue = value;
          fixtures.updatedPlan = value;
          return query;
        },
        insert: (value: Record<string, unknown>) => {
          fixtures.persistedPlan = value;
          return query;
        },
        single: async () => ({
          data: { id: "55555555-5555-4555-8555-555555555555" },
          error: null,
        }),
        maybeSingle: async () => {
          if (table === "annual_work_plans" && updateValue) {
            return { data: { id: "44444444-4444-4444-8444-444444444444" }, error: null };
          }
          if (table === "school_clinic_children") return { data: fixtures.organizationChild, error: null };
          if (table === "school_clinic_child_profiles") return { data: fixtures.organizationProfile, error: null };
          if (table === "annual_work_plans") {
            return {
              data: fixtures.existingAnnualPlan,
              error: fixtures.activePlanLookupErrorCode ? { code: fixtures.activePlanLookupErrorCode } : null,
            };
          }
          return { data: null, error: null };
        },
        then: (resolve: (value: unknown) => unknown) => Promise.resolve({
          data: table === "school_clinic_goals" ? fixtures.organizationGoals : [],
          error: null,
        }).then(resolve),
      };
      return query;
    },
  });
  return {
    authenticate: async () => ({
      organizationId: fixtures.organizationId,
      user: fixtures.user,
      caller: {},
      admin: organizationAdmin(),
      profile: { profession: "ריפוי בעיסוק" },
    }),
    hasDocumentingChildAssignment: async () => fixtures.organizationAssignmentAllowed,
    isOrganizationProfileComplete: (content: unknown) => {
      const profile = content && typeof content === "object" && !Array.isArray(content)
        ? content as Record<string, unknown>
        : {};
      const answers = profile.answers && typeof profile.answers === "object" && !Array.isArray(profile.answers)
        ? profile.answers as Record<string, unknown>
        : {};
      const notes = profile.notes && typeof profile.notes === "object" && !Array.isArray(profile.notes)
        ? profile.notes as Record<string, unknown>
        : {};
      const evidenceCount =
        Object.values(answers).filter((options) =>
          Array.isArray(options) && options.some((item) =>
            typeof item === "string" && item.trim(),
          ),
        ).length
        + Object.values(notes).filter((note) =>
          typeof note === "string" && note.trim(),
        ).length;
      return Boolean(
        profile.background
        && (Array.isArray(profile.selectedDomainIds)
          ? profile.selectedDomainIds.length > 0
            && evidenceCount >= profile.selectedDomainIds.length
          : evidenceCount > 0),
      );
    },
    filterOrganizationProfileToSelectedDomains: (content: unknown) => content,
    normalizeOrganizationProfileContent: (content: unknown) =>
      content && typeof content === "object" && !Array.isArray(content)
        ? content as Record<string, unknown>
        : null,
    buildOrganizationProfileAiContext: (content: unknown) => {
      const profile = content && typeof content === "object" && !Array.isArray(content)
        ? content as Record<string, unknown>
        : {};
      const answers = profile.answers && typeof profile.answers === "object" && !Array.isArray(profile.answers)
        ? profile.answers as Record<string, unknown>
        : {};
      return {
        diagnosis: profile.diagnosisStatus === "none"
          ? { status: "none", details: null, clusters: [], functionalFocuses: [] }
          : {
              status: typeof profile.diagnosisStatus === "string"
                ? profile.diagnosisStatus
                : "in_evaluation",
              details: typeof profile.diagnosis === "string" ? profile.diagnosis : null,
              clusters: [],
              functionalFocuses: [],
            },
        background: typeof profile.background === "string" ? profile.background : null,
        strengths: typeof profile.strengths === "string" ? profile.strengths : null,
        adaptations: typeof profile.adaptations === "string" ? profile.adaptations : null,
        selectedDomains: Object.values(answers).flatMap((answersForDomain) =>
          Array.isArray(answersForDomain)
            ? [{
                domain: "תחום שנבחר",
                answers: answersForDomain
                  .filter((answer): answer is string => typeof answer === "string")
                  .map((answer) => ({
                    question: "שאלה מקצועית",
                    selectedAnswers: [answer],
                  })),
                clinicianAuthoredDomainExpansion: null,
                questionSpecificClinicianNotes: [],
              }]
            : [],
        ),
      };
    },
  };
});

vi.mock("../src/lib/subscription", () => ({
  checkSubscriptionAccess: async () => ({ allowed: true }),
}));

vi.mock("../src/lib/session-preparation-goals", () => ({
  loadSessionPreparationGoals: async (_supabase: unknown, _childId: string, _child: unknown, profession: string) => {
    fixtures.loadedProfession = profession;
    return [{
      id: "approved-goal-database-id",
      description: "שם ילד סינתטי מתרגל מוטוריקה עדינה באמצעות גזירה",
      category: "מוטוריקה עדינה",
      profession: "ריפוי בעיסוק",
      status: "approved",
    }];
  },
}));

vi.mock("@workspace/integrations-openai-ai-server", () => ({
  getOpenAIQualityModel: () => "gpt-6.1-sol",
  normalizeOpenAIModel: (model: string | undefined, fallback: string) =>
    model === "gpt-4o" || model === "gpt-5-mini" || model === "gpt-5"
      ? "gpt-6.1-sol"
      : model || fallback,
}));

vi.mock("../src/routes/smart-content/engine", () => ({
  buildQuestionnaireEvidenceContext: (
    child: unknown,
    _profession: string,
    selectedDomainIds: readonly string[],
    includeInternalIdentifiers: boolean,
  ) => {
    fixtures.questionnaireEvidenceCalls.push({
      selectedDomainIds: [...selectedDomainIds],
      includeInternalIdentifiers,
      child,
    });
    return "תשובות והערות מתוך התחומים שנבחרו בלבד";
  },
  callOpenAIWithRetry: async (...args: MockPromptCall) => {
    fixtures.prompts.push(args);
    if (args[3] === "annual_work_plan_activities") {
      return fixtures.activityResponseQueue.shift() || fixtures.makeDefaultActivityResponse(args[1]);
    }
    return fixtures.aiResponseQueue.shift() || fixtures.aiResponse || fixtures.defaultCoreResponse;
  },
  normalizeProfession: () => "ריפוי בעיסוק",
}));

import annualWorkPlansRouter, {
  buildAnnualWorkPlanPrompts,
} from "../src/routes/annual-work-plans";

beforeEach(() => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://synthetic.invalid");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "synthetic-anon-key");
  fixtures.defaultCoreResponse = generatedResponse();
  fixtures.defaultCoreResponse.goals[0].periods = fixtures.defaultCoreResponse.goals[0].periods.map(
    ({ sessionActivityBank: _sessionActivityBank, ...period }: any) => period,
  );
  fixtures.makeDefaultActivityResponse = (userPrompt: string) => {
    const activityData = generatedResponse();
    const activityBanks = activityData.goals[0].periods.map((period: any, periodIndex: number) => ({
      goalIndex: 0,
      periodIndex,
      ideas: period.sessionActivityBank,
    }));
    const outlineMatch = userPrompt.match(/<session_assignment_outline>([\s\S]*?)<\/session_assignment_outline>/u);
    if (!outlineMatch) return { activityBanks };
    const outline = JSON.parse(outlineMatch[1]);
    return {
      activityBanks,
      sessionActivities: outline.map((item: any) => ({
        sessionNumber: item.sessionNumber,
        goalIndex: item.goalIndex,
        periodIndex: item.periodIndex,
        channel: "משחק",
        activity: `${item.goalDescription} במשימה מעשית מגוונת מספר ${item.sessionNumber}, עם בחירה עצמאית של אופן התרגול.`,
      })),
    };
  };
});

afterEach(() => {
  vi.unstubAllEnvs();
  fixtures.tables.length = 0;
  fixtures.organizationTables.length = 0;
  fixtures.organizationAssignmentAllowed = true;
  fixtures.updatedPlan = null;
  fixtures.organizationFilters = [];
  fixtures.organizationChild.name = "שם ילד ארגוני סינתטי";
  fixtures.organizationProfile.profession = "ריפוי בעיסוק";
  fixtures.organizationProfile.content = {
    diagnosis: "",
    diagnosisStatus: "none",
    background: "מתנסה במשחק מובנה בסביבה מוכרת.",
    selectedDomainIds: ["sensory_processing"],
    answers: { ot_sens_01: ["מגע עמוק (חיבוקים, לחץ על ידיים)"] },
    notes: {},
    strengths: "מתעניין/ת במשחקי בנייה.",
    adaptations: "זמן תגובה נוסף.",
  };
  fixtures.child.diagnosis = "";
  fixtures.child.sensory_notes = "רמזים פשוטים [question:ot_sens_01] והתאמה חזותית";
  fixtures.child.sensory_status = "תמיכה חזותית";
  fixtures.child.motor_fine_status = "תרגול הדרגתי";
  fixtures.child.motor_gross_status = "";
  fixtures.child.social_status = "מסגרת קטנה";
  fixtures.child.cognitive_status = "";
  fixtures.child.adl_status = "";
  fixtures.persistedPlan = null;
  fixtures.existingAnnualPlan = null;
  fixtures.activePlanLookupErrorCode = "";
  fixtures.insertErrorCode = "";
  fixtures.loadedProfession = "";
  fixtures.prompts.length = 0;
  fixtures.questionnaireEvidenceCalls.length = 0;
  fixtures.aiResponseQueue.length = 0;
  fixtures.activityResponseQueue.length = 0;
  fixtures.defaultCoreResponse = null;
  fixtures.makeDefaultActivityResponse = null;
  fixtures.aiResponse = null;
});

describe("annual work plan API", () => {
  it("keeps approved Goal titles separate from future-action periodic Objectives", () => {
    const prompts = buildAnnualWorkPlanPrompts({
      profession: "ריפוי בעיסוק",
      ageBand: "3–6",
      supportSummary: [],
      sessionLayout: [],
      goals: [{
        description: "קידום השתתפות ותקשורת במפגש",
        category: "חברתי",
        suggestedObjectives: ["התלמיד/ה ישתתף/תשתתף במשחק משותף."],
      }],
    });

    expect(prompts.system).toContain("שם פעולה כללי");
    expect(prompts.system).toContain("יעד תקופתי מתחיל בפועל עתיד נצפה");
    expect(prompts.system).toContain("suggestedObjectives");
    expect(prompts.user).toContain("קידום השתתפות ותקשורת במפגש");
    expect(prompts.user).toContain("התלמיד/ה ישתתף/תשתתף במשחק משותף.");
  });

  it("generates and persists a plan without treatment sessions, schedule, or required frequency", async () => {
    const app = express();
    app.use(express.json());
    const routeErrors = vi.fn();
    const routeEvents: Array<Record<string, unknown>> = [];
    app.use((req, _res, next) => {
      (req as any).log = {
        error: routeErrors,
        info: (fields: Record<string, unknown>) => routeEvents.push(fields),
      };
      next();
    });
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .send({ childId: fixtures.child.id });

    expect(response.status, JSON.stringify(routeErrors.mock.calls)).toBe(200);
    expect(routeEvents.map((event) => event.event)).toEqual(expect.arrayContaining([
      "annual_plan.generate_started",
      "annual_plan.save_succeeded",
      "annual_plan.generate_succeeded",
    ]));
    const serializedEvents = JSON.stringify(routeEvents);
    expect(serializedEvents).not.toContain(fixtures.child.name);
    expect(serializedEvents).not.toContain(fixtures.child.id);
    expect(serializedEvents).not.toContain("synthetic-test-token");
    expect(response.body.annualPlan.profession).toBe("ריפוי בעיסוק");
    expect(response.body.annualPlan.goals).toHaveLength(1);
    expect(response.body.annualPlan.goals[0].id).toBe("goal-1");
    expect(response.body.annualPlan.goals[0].description).not.toContain(fixtures.child.name);
    expect(response.body.annualPlan.goals[0].matchingTemplateTitle).toBeTruthy();
    expect(response.body.annualPlan.parentRecommendations).toHaveLength(3);
    expect(response.body.annualPlan.classroomActivities).toHaveLength(2);
    expect(response.body.annualPlan.principles).toHaveLength(3);
    expect(response.body.annualPlan.goals[0].practicalGuidance.whatToDo).toHaveLength(2);
    expect(response.body.annualPlan.goals[0].practicalGuidance.whatToAvoid).toHaveLength(2);
    expect(response.body.annualPlan.goals[0].practicalGuidance.recommendedMaterials).toHaveLength(3);
    expect(response.body.annualPlan.goals[0].periods[0].sessionActivityBank).toHaveLength(3);
    expect(response.body.annualPlan.sessionActivities).toBeUndefined();
    expect(response.body.annualPlan.sessionBreakdown).toHaveLength(3);
    expect(response.body.annualPlan.sessionBreakdown.every((period: any) =>
      period.sessionEstimate === undefined &&
      period.blocks.length === 3 &&
      period.blocks.every((block: any) => block.sessionStart === undefined && block.sessionEnd === undefined),
    )).toBe(true);
    expect(response.body).not.toHaveProperty("quota");
    expect(response.body).not.toHaveProperty("fileName");
    expect(response.body.docxBase64).toBeTruthy();
    expect(fixtures.tables).toEqual(["children", "profiles", "annual_work_plans", "annual_work_plans"]);
    expect(fixtures.tables).not.toContain("sessions");
    expect(fixtures.persistedPlan).toMatchObject({
      scope: "private",
      organization_id: null,
      child_id: fixtures.child.id,
      therapist_id: fixtures.user.id,
      plan_json: response.body.annualPlan,
    });
    expect(JSON.stringify(fixtures.persistedPlan)).not.toContain(fixtures.child.name);
    expect(fixtures.loadedProfession).toBe("ריפוי בעיסוק");

    const [systemPrompt, userPrompt, coreConfig, , redaction, retry] = fixtures.prompts[0];
    expect(systemPrompt).toContain("שמות המטרות המאושרות נשארים בדיוק כפי שנמסרו");
    expect(coreConfig.maxTokens).toBe(28000);
    expect(coreConfig.reasoningEffort).toBe("low");
    expect(retry.fallbackModel).toBe("gpt-6.1-sol");
    expect(retry.logCallDiagnostics).toBe(true);
    expect(`${systemPrompt}\n${userPrompt}`).not.toContain(fixtures.child.name);
    expect(userPrompt).toContain("תחילת שנה");
    expect(userPrompt).toContain("הילד/ה מתרגל מוטוריקה עדינה באמצעות גזירה");
    expect(userPrompt).toContain("זמן תגובה נוסף");
    expect(userPrompt).not.toContain("[question:");
    expect(response.body.annualPlan.supportSummary.join(" ")).not.toContain("[question:");
    expect(redaction.patientName).toBe(fixtures.child.name);
    expect(retry.usageContext.taskType).toBe("annual_work_plan");
    expect(userPrompt).not.toContain("approved-goal-database-id");
    expect(coreConfig.model).toBe("gpt-6.1-sol");
    expect(fixtures.prompts).toHaveLength(2);
    expect(fixtures.prompts[1][3]).toBe("annual_work_plan_activities");
    expect(fixtures.prompts[1][2].maxTokens).toBeGreaterThanOrEqual(20000);
    expect(fixtures.prompts[1][2].reasoningEffort).toBe("low");
    expect(fixtures.prompts[1][5].fallbackModel).toBe("gpt-6.1-sol");

    const zip = await JSZip.loadAsync(Buffer.from(response.body.docxBase64, "base64"));
    const documentXml = await zip.file("word/document.xml")!.async("string");
    expect(documentXml).not.toContain("[question:");
    expect(documentXml).not.toContain(fixtures.child.name);
    expect(documentXml).not.toContain(fixtures.child.id);
  });

  it("allows a complete two-domain selection and sends only those domains with diagnosis status", async () => {
    const questionnaire = getLibraryProfessionQuestionnaire("ריפוי בעיסוק");
    const selectedDomains = questionnaire.categories.slice(0, 2);
    const unselectedDomain = questionnaire.categories[3];
    const statusFields: Record<string, string> = {
      sensory: "sensory_status",
      motor_gross: "motor_gross_status",
      motor_fine: "motor_fine_status",
      social: "social_status",
      cognitive: "cognitive_status",
      adl: "adl_status",
    };
    Object.keys(statusFields).forEach((key) => {
      (fixtures.child as any)[statusFields[key]] = "";
    });
    fixtures.child.sensory_notes =
      `[stepup:selected-domains:v1] ${selectedDomains.map((domain) => domain.id).join(",")}`;
    fixtures.child.diagnosis =
      "בבירור אבחוני: קשב וריכוז (מוקדים תפקודיים: קשב ותפקוד ניהולי)";
    for (const domain of [...selectedDomains, unselectedDomain]) {
      const question = domain.questions[0];
      const field = statusFields[domain.notesStorageKey];
      (fixtures.child as any)[field] = [
        (fixtures.child as any)[field],
        `[question:${question.id}] ${question.options[0]}`,
      ].filter(Boolean).join("\n");
    }

    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .send({ childId: fixtures.child.id });

    expect(response.status).toBe(200);
    expect(fixtures.questionnaireEvidenceCalls).toEqual([expect.objectContaining({
      selectedDomainIds: selectedDomains.map((domain) => domain.id),
      includeInternalIdentifiers: false,
    })]);
    const scopedChild = fixtures.questionnaireEvidenceCalls[0].child as Record<string, unknown>;
    expect(String(scopedChild[statusFields[unselectedDomain.notesStorageKey]] || ""))
      .not.toContain(`[question:${unselectedDomain.questions[0].id}]`);
    const userPrompt = fixtures.prompts[0][1] as string;
    expect(userPrompt).toContain("in_evaluation");
    expect(userPrompt).toContain("קשב ותפקוד ניהולי");
    expect(userPrompt).not.toContain("[stepup:selected-domains:");
    expect(userPrompt).not.toContain(`[question:${unselectedDomain.questions[0].id}]`);
    expect(userPrompt).not.toContain("שם ילד סינתטי");
  });

  it("returns HTTP 400 when one of four selected private domains is incomplete", async () => {
    const questionnaire = getLibraryProfessionQuestionnaire("ריפוי בעיסוק");
    const selectedDomains = questionnaire.categories.slice(0, 4);
    const statusFields: Record<string, string> = {
      sensory: "sensory_status",
      motor_gross: "motor_gross_status",
      motor_fine: "motor_fine_status",
      social: "social_status",
      cognitive: "cognitive_status",
      adl: "adl_status",
    };
    Object.keys(statusFields).forEach((key) => {
      (fixtures.child as any)[statusFields[key]] = "";
    });
    fixtures.child.sensory_notes =
      `[stepup:selected-domains:v1] ${selectedDomains.map((domain) => domain.id).join(",")}`;
    for (const domain of selectedDomains.slice(0, 3)) {
      const question = domain.questions[0];
      const field = statusFields[domain.notesStorageKey];
      (fixtures.child as any)[field] = [
        (fixtures.child as any)[field],
        `[question:${question.id}] ${question.options[0]}`,
      ].filter(Boolean).join("\n");
    }

    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .send({ childId: fixtures.child.id });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe("child_profile_incomplete");
    expect(fixtures.prompts).toHaveLength(0);
    expect(fixtures.persistedPlan).toBeNull();
  });

  it("rejects arbitrary request keys instead of silently accepting extra payload", async () => {
    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .send({ childId: fixtures.child.id, notes: "unbounded free text" });
    expect(response.status).toBe(400);
  });

  it("blocks a second generation before calling AI when an active annual plan exists", async () => {
    fixtures.existingAnnualPlan = {
      id: "44444444-4444-4444-8444-444444444444",
      scope: "private",
      child_id: fixtures.child.id,
      profession: "occupational_therapy",
      is_active: true,
    };
    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .send({ childId: fixtures.child.id });

    expect(response.status).toBe(409);
    expect(response.body.error).toContain("התאמות לאמצע שנה מתבצעות דרך רצף המפגשים המסתגל");
    expect(fixtures.prompts).toHaveLength(0);
    expect(fixtures.persistedPlan).toBeNull();
    expect(fixtures.tables).toEqual(["children", "profiles", "annual_work_plans"]);
  });

  it("fails closed without calling AI if the active-plan check is unavailable", async () => {
    fixtures.activePlanLookupErrorCode = "08006";
    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .send({ childId: fixtures.child.id });

    expect(response.status).toBe(503);
    expect(response.body.error).toContain("לא ניתן לבדוק כרגע אם קיימת תוכנית שנתית");
    expect(response.body.error).toContain("לא בוצעה הפקה");
    expect(fixtures.prompts).toHaveLength(0);
  });

  it("returns 409 if another request creates the active plan during generation", async () => {
    fixtures.insertErrorCode = "23505";
    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .send({ childId: fixtures.child.id });

    expect(response.status).toBe(409);
    expect(response.body.error).toContain("התאמות לאמצע שנה מתבצעות דרך רצף המפגשים המסתגל");
    expect(fixtures.persistedPlan).not.toBeNull();
  });

  it("generates normally when no active plan exists", async () => {
    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .send({ childId: fixtures.child.id });

    expect(response.status).toBe(200);
    expect(fixtures.prompts).toHaveLength(2);
  });

  it("uses the annual-plan model override for both focused AI calls", async () => {
    vi.stubEnv("ANNUAL_WORK_PLAN_MODEL", "gpt-5-mini");
    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .send({ childId: fixtures.child.id });

    expect(response.status).toBe(200);
    expect(fixtures.prompts).toHaveLength(2);
    expect(fixtures.prompts.map((call: any[]) => call[2].model)).toEqual(["gpt-6.1-sol", "gpt-6.1-sol"]);
  });

  it("generates and verifies a synthetic annual-plan DOCX through the API route", async () => {
    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .send({ childId: fixtures.child.id, estimatedSessions: 36 });

    expect(response.status).toBe(200);
    expect(response.body.annualPlan.estimatedSessions).toBe(36);
    expect(response.body.annualPlan.parentRecommendations.length).toBeGreaterThanOrEqual(3);
    expect(response.body.annualPlan.parentRecommendations.length).toBeLessThanOrEqual(4);
    expect(response.body.annualPlan.principles).toHaveLength(3);
    expect(response.body.annualPlan.sessionBreakdown.map((period: any) => [period.sessionStart, period.sessionEnd]))
      .toEqual([[1, 12], [13, 24], [25, 36]]);
    expect(response.body.annualPlan.sessionBreakdown.map((period: any) =>
      period.blocks.map((block: any) => [block.sessionStart, block.sessionEnd]),
    )).toEqual([
      [[1, 4], [5, 8], [9, 12]],
      [[13, 16], [17, 20], [21, 24]],
      [[25, 28], [29, 32], [33, 36]],
    ]);
    expect(response.body.annualPlan.sessionBreakdown.every((period: any) =>
      period.goalAllocations[0].sessionCount === period.sessionEstimate,
    )).toBe(true);
    expect(response.body.annualPlan.sessionActivities).toHaveLength(36);
    expect(response.body.annualPlan.sessionActivities.map((item: any) => item.sessionNumber))
      .toEqual(Array.from({ length: 36 }, (_, index) => index + 1));
    const coreCall = fixtures.prompts[0];
    const activityCall = fixtures.prompts[1];
    expect(coreCall[1]).not.toContain("<session_assignment_outline>");
    expect(activityCall[1]).toContain("<session_assignment_outline>");
    expect(activityCall[1]).toContain('"sessionNumber":36');
    expect(activityCall[1]).toContain('"goalDescription":"הילד/ה מתרגל מוטוריקה עדינה באמצעות גזירה"');
    expect(coreCall[2].responseFormat).toMatchObject({
      type: "json_schema",
      json_schema: { name: "annual_work_plan", strict: true },
    });
    expect(coreCall[2].responseFormat.json_schema.schema.properties.goals.items.properties.goalIndex.enum)
      .toEqual([0]);
    expect(coreCall[2].responseFormat.json_schema.schema.properties.goals.items.properties.periods.items.properties.supportLevel)
      .toEqual({ type: "string", enum: ["full", "partial", "independent"] });
    expect(activityCall[2].responseFormat).toMatchObject({
      type: "json_schema",
      json_schema: { name: "annual_work_plan_activities", strict: true },
    });
    expect(activityCall[2].responseFormat.json_schema.schema.properties.sessionActivities.items.properties.sessionNumber.enum)
      .toHaveLength(36);
    expect(activityCall[2].responseFormat.json_schema.schema.properties.sessionActivities.items.properties.goalIndex.enum)
      .toEqual([0]);
    expect(activityCall[2].responseFormat.json_schema.schema.properties.sessionActivities.items.properties.periodIndex.enum)
      .toEqual([0, 1, 2]);
    expect(response.body.annualPlan.sessionActivities.every((item: any, index: number, list: any[]) =>
      index === 0 || item.activity !== list[index - 1].activity,
    )).toBe(true);
    expect(`${JSON.stringify(response.body.annualPlan)} ${response.body.docxBase64}`).not.toContain(fixtures.child.name);

    const docx = Buffer.from(response.body.docxBase64, "base64");
    const zip = await JSZip.loadAsync(docx);
    const documentXml = await zip.file("word/document.xml")!.async("string");
    expect(documentXml).toContain('w:w="11905"');
    expect(documentXml).toContain('w:h="16837"');
    expect(documentXml).toContain("<w:bidi/>");
    expect(documentXml).toContain("<w:rtl/>");
    expect(documentXml).toContain('w:val="he-IL"');
    expect(documentXml).not.toContain("<w:bidiVisual");
    expect(documentXml).toContain("המלצות מעשיות להורים לבית");
    expect(documentXml).toContain("חלוקת מפגשים ובלוקים");
    expect(documentXml).toContain("מפגשים 1–12");
    expect(documentXml).toContain("1–4");
    expect(documentXml).toContain("חלוקה בין מטרות");
    expect(documentXml).toContain("תמיכות, התאמות וחוזקות");
    expect(documentXml).not.toContain("התאמות ותמיכות:");
    expect(documentXml).not.toContain(fixtures.child.name);
    expect(documentXml).not.toContain(fixtures.child.id);

    if (process.env.ANNUAL_WORK_PLAN_E2E_OUTPUT === "1") {
      const outputDirectory = fileURLToPath(new URL("../../../generated-artifacts/", import.meta.url));
      await mkdir(outputDirectory, { recursive: true });
      await writeFile(`${outputDirectory}annual-work-plan-e2e-synthetic.docx`, docx);
    }
  });

  it("creates exactly one numbered session when the annual estimate is one", async () => {
    fixtures.aiResponse = generatedResponse();
    fixtures.aiResponse.sessionBlocks[0].blocks = [fixtures.aiResponse.sessionBlocks[0].blocks[0]];
    fixtures.aiResponse.sessionBlocks.forEach((period: any, periodIndex: number) => {
      period.blocks.forEach((block: any, blockIndex: number) => {
        if (periodIndex !== 0 || blockIndex !== 0) {
          block.guidance = "הנחיה כללית לבלוק ללא מפגש שנתי משויך";
        }
      });
    });
    const app = express();
    app.use(express.json());
    const routeErrors: Array<Record<string, unknown>> = [];
    app.use((req: any, _res, next) => {
      req.log = {
        warn: () => undefined,
        error: (fields: Record<string, unknown>) => routeErrors.push(fields),
      };
      next();
    });
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .send({ childId: fixtures.child.id, estimatedSessions: 1 });

    expect(response.status, JSON.stringify(routeErrors)).toBe(200);
    expect(response.body.annualPlan.sessionActivities).toHaveLength(1);
    expect(response.body.annualPlan.sessionActivities[0].sessionNumber).toBe(1);
    expect(response.body.annualPlan.sessionBreakdown.reduce(
      (sum: number, period: any) => sum + (period.sessionEstimate ?? 0),
      0,
    )).toBe(1);
  });

  it("repairs one semantic failure and returns a complete plan", async () => {
    const partial = generatedResponse();
    partial.goals[0].periods[0].objective = "";
    partial.goals[0].periods[0].mediation = ["מתן רמז חזותי קצר בהתאם לשלב התרגול."];
    fixtures.aiResponseQueue.push(partial, generatedResponse());
    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .send({ childId: fixtures.child.id });

    expect(response.status).toBe(200);
    expect(fixtures.prompts).toHaveLength(3);
    expect(fixtures.prompts[1][1]).toContain("missing_period_objective|goal=0|period=0");
    expect(fixtures.prompts[1][1]).toContain("insufficient_period_mediation|goal=0|period=0");
    expect(fixtures.prompts[1][1]).toContain("מיקום: מטרה 1, תקופת תחילת שנה");
    expect(fixtures.prompts[1][1]).toContain("<previous_plan_json>");
    expect(fixtures.prompts[1][5]).toMatchObject({ maxAttempts: 1 });
    expect(fixtures.prompts[0][2].responseFormat).toMatchObject({
      type: "json_schema",
      json_schema: { strict: true },
    });
  });

  it("accepts natural Hebrew mediation wording when structured support levels progress", async () => {
    fixtures.aiResponse = generatedResponse();
    fixtures.aiResponse.goals[0].periods[0].mediation = [
      "נפרוס לוח תמונות שמציג את סדר הפעולות ונבצע את התרגיל יחד שלב אחר שלב.",
      "נשב לצד הילד/ה ונראה כיצד מחזיקים את החומר לפני שמתחילים במשימה.",
    ];
    fixtures.aiResponse.goals[0].periods[1].mediation = [
      "נצביע על הכיוון הבא רק לאחר המתנה, ונאפשר להמשיך בכל שלב מוכר.",
      "נשאיר לילד/ה זמן לבחור את הדרך ולהתקדם לפני שנוסיף הכוונה נוספת.",
    ];
    fixtures.aiResponse.goals[0].periods[2].mediation = [
      "לאחר בחירת החומר והכנת הסביבה, נאפשר לבצע את הרצף בסביבה חדשה.",
      "נמתין לבחירת מסלול חדש ולביצועו, ונשוחח לאחר סיום המשימה.",
    ];

    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .send({ childId: fixtures.child.id });

    expect(response.status).toBe(200);
    expect(fixtures.prompts).toHaveLength(2);
  });

  it("rejects a reversed structured support-level sequence", async () => {
    fixtures.aiResponse = generatedResponse();
    fixtures.aiResponse.goals[0].periods[1].supportLevel = "full";

    const app = express();
    app.use(express.json());
    const routeEvents: Array<Record<string, unknown>> = [];
    app.use((req, _res, next) => {
      (req as any).log = { info: (fields: Record<string, unknown>) => routeEvents.push(fields) };
      next();
    });
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .send({ childId: fixtures.child.id });

    expect(response.status).toBe(503);
    const failureEvent = routeEvents.find((event) => event.event === "annual_plan.generate_failed");
    expect(failureEvent).toMatchObject({
      stage: "ai_core",
      statusCode: 503,
      errorCode: "annual_plan_validation_failed",
    });
    expect(JSON.stringify(routeEvents)).not.toContain(fixtures.child.id);
    expect(JSON.stringify(routeEvents)).not.toContain(fixtures.child.name);
    expect(fixtures.prompts).toHaveLength(2);
    expect(fixtures.prompts[1][1]).toContain("invalid_support_level_progression|goal=0");
  });

  it("rejects identical mediation text across annual periods", async () => {
    fixtures.aiResponse = generatedResponse();
    const repeatedMediation = [
      "נציג מסלול צבעוני ונבצע יחד את המשימה תוך המתנה לתגובה.",
      "נחלק את החומרים לקבוצות ברורות ונשמור על סביבת עבודה מאורגנת.",
    ];
    fixtures.aiResponse.goals[0].periods.forEach((period: any) => {
      period.mediation = [...repeatedMediation];
    });

    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .send({ childId: fixtures.child.id });

    expect(response.status).toBe(503);
    expect(fixtures.prompts[1][1]).toContain("repeated_mediation|goal=0");
  });

  it("repairs a numbered activity mapped to a different period than the server outline", async () => {
    fixtures.aiResponse = generatedResponse();
    fixtures.aiResponse.sessionBlocks[0].blocks = [fixtures.aiResponse.sessionBlocks[0].blocks[0]];
    fixtures.aiResponse.sessionBlocks.forEach((period: any, periodIndex: number) => {
      period.blocks.forEach((block: any, blockIndex: number) => {
        if (periodIndex !== 0 || blockIndex !== 0) {
          block.guidance = "הנחיה כללית לבלוק ללא מפגש שנתי משויך";
        }
      });
    });
    const activityData = generatedResponse();
    fixtures.activityResponseQueue.push({
      activityBanks: activityData.goals[0].periods.map((period: any, periodIndex: number) => ({
        goalIndex: 0,
        periodIndex,
        ideas: period.sessionActivityBank,
      })),
      sessionActivities: [{
        sessionNumber: 1,
        goalIndex: 0,
        periodIndex: 1,
        channel: "משחק",
        activity: "פעילות סינתטית מתוכננת לתרגול מטרה במפגש הראשון.",
      }],
    });

    const app = express();
    app.use(express.json());
    const routeErrors: Array<Record<string, unknown>> = [];
    app.use((req: any, _res, next) => {
      req.log = { warn: () => undefined, error: (fields: Record<string, unknown>) => routeErrors.push(fields) };
      next();
    });
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .send({ childId: fixtures.child.id, estimatedSessions: 1 });

    expect(response.status, JSON.stringify(routeErrors)).toBe(200);
    expect(fixtures.prompts).toHaveLength(3);
    expect(fixtures.prompts[2][1]).toContain("session_activity_assignment_mismatch|session=1");
    expect(response.body.annualPlan.sessionActivities[0].sessionNumber).toBe(1);
  });

  it("rejects placeholder and repeated-period text instead of returning a shallow plan", async () => {
    fixtures.aiResponse = generatedResponse();
    fixtures.aiResponse.goals[0].periods[1].objective = fixtures.aiResponse.goals[0].periods[0].objective;
    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .send({ childId: fixtures.child.id });
    expect(response.status).toBe(503);
  });

  it("rejects duplicated strategy text when it is repeated as mediation", async () => {
    fixtures.aiResponse = generatedResponse();
    fixtures.aiResponse.goals[0].periods[0].mediation[0] =
      fixtures.aiResponse.goals[0].periods[0].strategies[0];
    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .send({ childId: fixtures.child.id });
    expect(response.status).toBe(503);
  });

  it("generates organization plans from organization-only profile and profession-approved goals", async () => {
    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .set("x-organization-id", fixtures.organizationId)
      .send({ childId: fixtures.organizationChild.id });

    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(fixtures.organizationTables).toEqual(expect.arrayContaining([
      "school_clinic_children",
      "school_clinic_child_profiles",
      "school_clinic_goals",
      "annual_work_plans",
    ]));
    expect(fixtures.tables).not.toContain("children");
    expect(fixtures.tables).not.toContain("profiles");
    expect(fixtures.persistedPlan).toMatchObject({
      scope: "organization",
      organization_id: fixtures.organizationId,
      child_id: fixtures.organizationChild.id,
      profession: "occupational_therapy",
    });
    expect((fixtures.persistedPlan?.plan_json as any).goals).toHaveLength(1);
    expect((fixtures.persistedPlan?.plan_json as any).goals[0].category).toBe("motor_fine");
    expect(fixtures.prompts[0][1]).toContain("מתעניין/ת במשחקי בנייה");
    expect(fixtures.prompts[0][1]).toContain("מטרה מאושרת במוטוריקה עדינה");
    expect(fixtures.prompts[0][1]).not.toContain("מטרה ממקצוע אחר");
    expect(fixtures.prompts[0][1]).not.toContain(fixtures.organizationChild.name);
    expect(fixtures.prompts[0][1]).not.toContain(fixtures.organizationChild.id);
    expect(fixtures.prompts[0][5].usageContext).not.toHaveProperty("childId");
  });

  it("returns HTTP 400 when an organizational selected domain is incomplete", async () => {
    fixtures.organizationProfile.content.selectedDomainIds = [
      "sensory_processing",
      "motor_fine",
    ];
    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);

    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .set("x-organization-id", fixtures.organizationId)
      .send({ childId: fixtures.organizationChild.id });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe("organization_profile_incomplete");
    expect(fixtures.prompts).toHaveLength(0);
    expect(fixtures.persistedPlan).toBeNull();
  });

  it("returns a safe profession-mismatch code before generating an organization plan", async () => {
    fixtures.organizationProfile.profession = "קלינאות תקשורת";
    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);

    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .set("x-organization-id", fixtures.organizationId)
      .send({ childId: fixtures.organizationChild.id });

    expect(response.status).toBe(422);
    expect(response.body.code).toBe("profile_profession_mismatch");
    expect(fixtures.prompts).toHaveLength(0);
    expect(fixtures.persistedPlan).toBeNull();
    expect(JSON.stringify(response.body)).not.toContain(fixtures.organizationChild.name);
    expect(JSON.stringify(response.body)).not.toContain(fixtures.organizationChild.id);
  });

  it("rejects read-only organization managers without an active documenting assignment", async () => {
    fixtures.organizationAssignmentAllowed = false;
    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .set("x-organization-id", fixtures.organizationId)
      .send({ childId: fixtures.organizationChild.id });

    expect(response.status).toBe(403);
    expect(fixtures.organizationTables).toEqual([]);
    expect(fixtures.prompts).toHaveLength(0);
  });

  it("replaces only an explicitly confirmed organization basic draft after successful generation", async () => {
    fixtures.existingAnnualPlan = {
      id: "66666666-6666-4666-8666-666666666666",
      therapist_id: "therapist-synthetic",
      updated_at: "2026-12-02T00:00:00.000Z",
      plan_json: {
        overview: "טיוטת בסיס הכוללת את המטרות המאושרות בלבד. יש להשלים פעילויות, אסטרטגיות ומדדי הצלחה לפני שימוש.",
        supportSummary: [],
        sessionBreakdown: [],
        principles: [],
        goals: [{
          id: "goal-1",
          description: "מטרה מאושרת",
          periods: [],
          practicalGuidance: {
            whatToDo: [],
            whatToAvoid: [],
            realTimeMediationExample: "",
            ifTooHard: "",
            ifTooEasy: "",
            recommendedMaterials: [],
          },
        }],
        parentRecommendations: [],
        classroomActivities: [],
      },
    };
    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .set("x-organization-id", fixtures.organizationId)
      .send({ childId: fixtures.organizationChild.id, replaceBasicDraft: true });

    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(fixtures.updatedPlan).toMatchObject({
      therapist_id: "therapist-synthetic",
      plan_json: { overview: generatedResponse().overview },
    });
    expect(fixtures.organizationFilters).toContainEqual({
      table: "annual_work_plans",
      column: "updated_at",
      value: "2026-12-02T00:00:00.000Z",
    });
    expect(fixtures.organizationFilters.some((filter) =>
      filter.table === "annual_work_plans" && filter.column === "plan_json",
    )).toBe(false);
    expect(fixtures.persistedPlan).toBeNull();
  });

  it("never replaces an active complete organization plan even when replacement is requested", async () => {
    fixtures.existingAnnualPlan = {
      id: "66666666-6666-4666-8666-666666666666",
      plan_json: { overview: "תוכנית מלאה", sessionBreakdown: [{ label: "תחילת שנה" }] },
    };
    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .set("x-organization-id", fixtures.organizationId)
      .send({ childId: fixtures.organizationChild.id, replaceBasicDraft: true });

    expect(response.status).toBe(409);
    expect(fixtures.prompts).toHaveLength(0);
    expect(fixtures.updatedPlan).toBeNull();
  });
});
