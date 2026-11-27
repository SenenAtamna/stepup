import express from "express";
import request from "supertest";
import JSZip from "jszip";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
  child: {
    id: "4a448e27-5e77-4dd3-a94a-1b2f28f0b111",
    therapist_id: "therapist-synthetic",
    name: "שם ילד סינתטי",
    age: 5,
    sensory_status: "תמיכה חזותית",
    sensory_notes: "רמזים פשוטים",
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
  loadedProfession: "",
  prompts: [] as any[],
  aiResponse: null as any,
  reserve: vi.fn(),
  release: vi.fn(),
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
      periods: [
        {
          objective: "יגזור/תגזור קווים ישרים קצרים תוך אחיזה יציבה במספריים ובסיוע מותאם.",
          strategies: ["נחלק את הדף לרצועות רחבות לתרגול מדורג.", "נשלב בחירה בין צבעים לפני תחילת הגזירה."],
          mediation: ["נציג הדגמה מלאה לפתיחה וסגירה של המספריים.", "נשתמש במסלול חזותי רחב ובתמיכה קרובה."],
          activities: ["גזירת רצועות נייר צבעוניות לאורך קו ישר.", "יצירת שוליים חתוכים סביב כרטיסי תמונה."],
          successIndicators: ["יגזור/תגזור 4 מתוך 5 קווים תוך שמירה על אחיזה בטוחה."],
        },
        {
          objective: "יגזור/תגזור צורות פשוטות עם שינויי כיוון תוך הפחתת הסיוע במהלך המשימה.",
          strategies: ["נעלה בהדרגה את מורכבות הצורות בכל דף.", "נעודד עצירה ותכנון לפני שינוי כיוון."],
          mediation: ["ניתן רמז חזותי חלקי בנקודות פנייה.", "נפחית בהדרגה את התמיכה ביד ונמתין לתגובה."],
          activities: ["גזירת ריבועים ומשולשים לאורך קווים מסומנים.", "הכנת קולאז' מצורות גזורות לבחירת הילד/ה."],
          successIndicators: ["ישלים/תשלים 4 מתוך 5 פניות עם רמז אחד לכל היותר."],
        },
        {
          objective: "ישתמש/תשתמש בגזירה עצמאית של צורות מורכבות כחלק מיצירה חדשה.",
          strategies: ["נציע בחירה בין דגמים מורכבים המתאימים לגיל.", "נזמין שילוב של צורות גזורות בתוצר אישי."],
          mediation: ["נאפשר תכנון וביצוע עצמאי לפני מתן משוב קצר.", "נזכיר בקצרה לבדוק את המסלול רק אם מתעורר צורך."],
          activities: ["גזירת צורה מעוגלת מתוך מסלול משתנה.", "בניית תמונה מקורית מצורות מורכבות שנגזרו."],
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
  };
}

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: fixtures.user }, error: null }) },
    from: (table: string) => {
      fixtures.tables.push(table);
      const query: any = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({
          data: table === "children" ? fixtures.child : fixtures.profile,
          error: null,
        }),
      };
      return query;
    },
  }),
}));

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

vi.mock("../src/lib/worksheet-usage-quota", () => ({
  ANNUAL_WORK_PLAN_QUOTA_TASK_TYPE: "annual_work_plan_quota",
  WORKSHEET_DAILY_LIMIT: 5,
  WorksheetQuotaExceededError: class extends Error {},
  worksheetQuota: {
    reserve: fixtures.reserve,
    release: fixtures.release,
  },
}));

vi.mock("@workspace/integrations-openai-ai-server", () => ({
  getOpenAIQualityModel: () => "synthetic-test-model",
}));

vi.mock("../src/routes/smart-content/engine", () => ({
  callOpenAIWithRetry: async (...args: any[]) => {
    fixtures.prompts.push(args);
    return fixtures.aiResponse || generatedResponse();
  },
  normalizeProfession: () => "ריפוי בעיסוק",
}));

import annualWorkPlansRouter from "../src/routes/annual-work-plans";

beforeEach(() => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://synthetic.invalid");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "synthetic-anon-key");
  fixtures.reserve.mockReset().mockResolvedValue({
    id: "synthetic-quota-reservation",
    used: 1,
    remaining: 4,
    taskType: "annual_work_plan_quota",
  });
  fixtures.release.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fixtures.tables.length = 0;
  fixtures.loadedProfession = "";
  fixtures.prompts.length = 0;
  fixtures.aiResponse = null;
});

describe("annual work plan API", () => {
  it("generates an in-memory plan without a scheduled session or required frequency and omits child identifiers", async () => {
    const app = express();
    app.use(express.json());
    app.use("/api", annualWorkPlansRouter);
    const response = await request(app)
      .post("/api/annual-work-plans/generate")
      .set("Authorization", "Bearer synthetic-test-token")
      .send({ childId: fixtures.child.id });

    expect(response.status).toBe(200);
    expect(response.body.annualPlan.profession).toBe("ריפוי בעיסוק");
    expect(response.body.annualPlan.goals).toHaveLength(1);
    expect(response.body.annualPlan.goals[0].id).toBe("goal-1");
    expect(response.body.annualPlan.goals[0].description).not.toContain(fixtures.child.name);
    expect(response.body.annualPlan.goals[0].matchingTemplateTitle).toBeTruthy();
    expect(response.body.annualPlan.parentRecommendations).toHaveLength(3);
    expect(response.body.annualPlan.principles).toHaveLength(3);
    expect(response.body.annualPlan.sessionBreakdown).toHaveLength(3);
    expect(response.body.annualPlan.sessionBreakdown.every((period: any) =>
      period.sessionEstimate === undefined &&
      period.blocks.length === 3 &&
      period.blocks.every((block: any) => block.sessionStart === undefined && block.sessionEnd === undefined),
    )).toBe(true);
    expect(response.body.quota.remaining).toBe(4);
    expect(response.body.docxBase64).toBeTruthy();
    expect(fixtures.tables).toEqual(["children", "profiles"]);
    expect(fixtures.loadedProfession).toBe("ריפוי בעיסוק");
    expect(fixtures.reserve).toHaveBeenCalledWith(
      fixtures.user.id,
      fixtures.child.id,
      "annual_work_plan_quota",
    );

    const [systemPrompt, userPrompt, , , redaction, retry] = fixtures.prompts[0];
    expect(`${systemPrompt}\n${userPrompt}`).not.toContain(fixtures.child.name);
    expect(userPrompt).toContain("תחילת שנה");
    expect(userPrompt).toContain("הילד/ה מתרגל מוטוריקה עדינה באמצעות גזירה");
    expect(userPrompt).toContain("זמן תגובה נוסף");
    expect(redaction.patientName).toBe(fixtures.child.name);
    expect(retry.usageContext.taskType).toBe("annual_work_plan");
    expect(userPrompt).not.toContain("approved-goal-database-id");

    const zip = await JSZip.loadAsync(Buffer.from(response.body.docxBase64, "base64"));
    const documentXml = await zip.file("word/document.xml")!.async("string");
    expect(documentXml).not.toContain(fixtures.child.name);
    expect(documentXml).not.toContain(fixtures.child.id);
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
    expect(fixtures.reserve).not.toHaveBeenCalled();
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
    expect(`${JSON.stringify(response.body.annualPlan)} ${response.body.docxBase64}`).not.toContain(fixtures.child.name);

    const docx = Buffer.from(response.body.docxBase64, "base64");
    const zip = await JSZip.loadAsync(docx);
    const documentXml = await zip.file("word/document.xml")!.async("string");
    expect(documentXml).toContain('w:w="11905"');
    expect(documentXml).toContain('w:h="16837"');
    expect(documentXml).toContain("<w:bidi/>");
    expect(documentXml).toContain("<w:rtl/>");
    expect(documentXml).toContain('w:val="he-IL"');
    expect(documentXml).toContain("<w:bidiVisual");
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
    expect(fixtures.release).toHaveBeenCalled();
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
    expect(fixtures.release).toHaveBeenCalled();
  });
});
