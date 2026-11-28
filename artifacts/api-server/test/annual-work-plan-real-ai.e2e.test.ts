import express from "express";
import request from "supertest";
import JSZip from "jszip";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

const synthetic = vi.hoisted(() => {
  const child = {
    id: "4a448e27-5e77-4dd3-a94a-1b2f28f0b111",
    therapist_id: "therapist-synthetic-e2e",
    name: "ילד סינתטי לבדיקה",
    age: 5,
    sensory_status: "תמיכה חזותית",
    sensory_notes: "רמזים פשוטים",
    motor_fine_status: "תרגול הדרגתי",
    motor_fine_notes: "",
    motor_gross_status: "משחק תנועתי קצר",
    motor_gross_notes: "",
    social_status: "מסגרת קטנה",
    social_notes: "",
    cognitive_status: "זמן תגובה נוסף",
    cognitive_notes: "",
    adl_status: "",
    adl_notes: "",
    strengths: "מתמיד במשחק",
    adaptations: "זמן תגובה נוסף",
  };
  return {
    child,
    user: { id: child.therapist_id },
    profile: { profession: "ריפוי בעיסוק" },
    reserve: vi.fn(),
    release: vi.fn(),
  };
});

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: synthetic.user }, error: null }) },
    from: (table: string) => {
      const query: any = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({
          data: table === "children" ? synthetic.child : synthetic.profile,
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
  loadSessionPreparationGoals: async () => [{
    id: "synthetic-approved-cutting-goal-id",
    description: "גזירת קווים לאורך מסלול מסומן",
    category: "גזירת קווים",
    profession: "ריפוי בעיסוק",
    status: "approved",
  }, {
    id: "synthetic-approved-eye-hand-goal-id",
    description: "העתקת צורות וקווים לפי דגם",
    category: "העתקת צורות",
    profession: "ריפוי בעיסוק",
    status: "approved",
  }],
}));

vi.mock("../src/lib/worksheet-usage-quota", () => ({
  ANNUAL_WORK_PLAN_QUOTA_TASK_TYPE: "annual_work_plan_quota",
  WORKSHEET_DAILY_LIMIT: 5,
  WorksheetQuotaExceededError: class extends Error {},
  worksheetQuota: {
    reserve: synthetic.reserve,
    release: synthetic.release,
  },
}));

vi.mock("../src/lib/ai-usage", () => ({
  recordAIUsage: vi.fn().mockResolvedValue(undefined),
}));

import annualWorkPlansRouter from "../src/routes/annual-work-plans";

const enabled = process.env.RUN_ANNUAL_WORK_PLAN_REAL_AI_E2E === "1";

describe("annual work plan real-AI E2E (synthetic data only)", () => {
  it.skipIf(!enabled)(
    "generates a real-AI 35-session plan for two synthetic OT goals without DB or email side effects",
    async () => {
      vi.stubEnv("VITE_SUPABASE_URL", "https://synthetic.invalid");
      vi.stubEnv("VITE_SUPABASE_ANON_KEY", "synthetic-anon-key");
      synthetic.reserve.mockResolvedValue({
        id: "synthetic-ai-quota-reservation",
        used: 1,
        remaining: 4,
        taskType: "annual_work_plan_quota",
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
        .set("Authorization", "Bearer synthetic-ai-test-token")
        .send({ childId: synthetic.child.id, estimatedSessions: 35 })
        .timeout({ deadline: 300_000 });

      expect(response.status, JSON.stringify({ response: response.body, routeErrors })).toBe(200);
      const plan = response.body.annualPlan;
      expect(plan.profession).toBe("ריפוי בעיסוק");
      expect(plan.principles.length).toBeGreaterThanOrEqual(3);
      expect(plan.principles.length).toBeLessThanOrEqual(4);
      expect(plan.parentRecommendations.length).toBeGreaterThanOrEqual(3);
      expect(plan.parentRecommendations.length).toBeLessThanOrEqual(4);
      expect(plan.parentRecommendations.every((item: string) => item.length >= 55)).toBe(true);
      expect(plan.goals).toHaveLength(2);
      expect(plan.goals.map((goal: any) => goal.periods.map((period: any) => period.label)))
        .toEqual(Array.from({ length: 2 }, () => ["תחילת שנה", "אמצע שנה", "סוף שנה"]));
      expect(plan.sessionBreakdown.map((period: any) => [period.sessionStart, period.sessionEnd]))
        .toEqual([[1, 12], [13, 24], [25, 35]]);
      for (const period of plan.sessionBreakdown) {
        expect(period.blocks).toHaveLength(3);
        expect(period.blocks[0].sessionStart).toBe(period.sessionStart);
        expect(period.blocks.at(-1).sessionEnd).toBe(period.sessionEnd);
        for (let index = 1; index < period.blocks.length; index += 1) {
          expect(period.blocks[index].sessionStart).toBe(period.blocks[index - 1].sessionEnd + 1);
        }
        expect(period.goalAllocations.reduce((sum: number, goal: any) => sum + goal.sessionCount, 0))
          .toBe(period.sessionEstimate);
        for (const block of period.blocks) {
          const allocated = block.goalAllocations.map((goal: any) => goal.sessionCount);
          expect(allocated.reduce((sum: number, count: number) => sum + count, 0)).toBe(block.sessionEstimate);
          expect(Math.max(...allocated) - Math.min(...allocated)).toBeLessThanOrEqual(1);
          expect(block.guidance.length).toBeGreaterThanOrEqual(30);
        }
      }
      const overallGoalTotals = new Map<string, number>();
      for (const period of plan.sessionBreakdown) {
        for (const allocation of period.goalAllocations) {
          overallGoalTotals.set(
            allocation.goalId,
            (overallGoalTotals.get(allocation.goalId) ?? 0) + allocation.sessionCount,
          );
        }
      }
      expect([...overallGoalTotals.values()].sort((a, b) => a - b)).toEqual([17, 18]);
      expect([...overallGoalTotals.values()].reduce((sum, count) => sum + count, 0)).toBe(35);
      expect(plan.classroomActivities.length).toBeGreaterThanOrEqual(2);
      expect(plan.sessionActivities).toHaveLength(35);
      expect(plan.sessionActivities.map((item: any) => item.sessionNumber))
        .toEqual(Array.from({ length: 35 }, (_, index) => index + 1));
      expect(plan.sessionActivities.every((item: any, index: number, list: any[]) =>
        index === 0 || item.activity !== list[index - 1].activity,
      )).toBe(true);
      const periodsByGoal = plan.goals.map((goal: any) => goal.periods);
      for (const [goalIndex, goal] of plan.goals.entries()) {
        expect(goal.practicalGuidance.whatToDo.length).toBeGreaterThanOrEqual(2);
        expect(goal.practicalGuidance.whatToAvoid.length).toBeGreaterThanOrEqual(2);
        expect(goal.practicalGuidance.realTimeMediationExample.length).toBeGreaterThanOrEqual(35);
        expect(goal.practicalGuidance.ifTooHard.length).toBeGreaterThanOrEqual(25);
        expect(goal.practicalGuidance.ifTooEasy.length).toBeGreaterThanOrEqual(25);
        expect(goal.practicalGuidance.recommendedMaterials.length).toBeGreaterThanOrEqual(2);
        const periods = periodsByGoal[goalIndex];
        expect(new Set(periods.map((period: any) => period.objective)).size).toBe(3);
        for (const period of periods) {
          expect(`${period.objective} ${period.strategies.join(" ")} ${period.mediation.join(" ")} ${period.activities.join(" ")}`)
            .not.toMatch(/יעד מדורג לתקופת|placeholder|למילוי|תיאור כללי/iu);
          expect(new Set([...period.strategies, ...period.mediation]).size)
            .toBe(period.strategies.length + period.mediation.length);
          expect(period.successIndicators.join(" ")).toMatch(/\d|%/u);
          expect(period.sessionActivityBank).toHaveLength(3);
          expect(new Set(period.sessionActivityBank.map((item: any) => item.channel)).size).toBe(3);
        }
      }
      expect(plan.goals[0].periods.every((period: any) =>
        period.activities.join(" ").match(/גזיר|מספריים|חיתוך/iu),
      )).toBe(true);
      expect(plan.goals[1].periods.every((period: any) =>
        period.activities.join(" ").match(/קו|צורה|תיאום|עקיבה|דיוק|העתק/iu),
      )).toBe(true);
      expect(plan.goals.flatMap((goal: any) => goal.periods)[0].mediation.join(" "))
        .toMatch(/הדגמה מלאה|תיווך מלא|תמיכה חזותית/u);
      expect(plan.goals.flatMap((goal: any) => goal.periods)[1].mediation.join(" "))
        .toMatch(/רמז|תיווך חלקי|הפחתת סיוע/u);
      expect(plan.goals.flatMap((goal: any) => goal.periods)[2].mediation.join(" "))
        .toMatch(/עצמאי|הכללה|משוב קצר/u);

      const serializedPlan = JSON.stringify(plan);
      expect(serializedPlan).not.toContain(synthetic.child.name);
      expect(serializedPlan).not.toContain(synthetic.child.id);
      expect(serializedPlan).not.toMatch(/קלינאות תקשורת|פיזיותרפיה|טיפול רגשי|ניתוח התנהגות|חינוך מיוחד|גננ/iu);
      const docx = Buffer.from(response.body.docxBase64, "base64");
      const zip = await JSZip.loadAsync(docx);
      const documentXml = await zip.file("word/document.xml")!.async("string");
      const documentText = documentXml.replace(/<[^>]+>/gu, " ").replace(/\s+/gu, " ");
      expect(documentXml).toContain('w:w="11905"');
      expect(documentXml).toContain('w:h="16837"');
      expect(documentXml).toContain("<w:bidi/>");
      expect(documentXml).toContain("<w:rtl/>");
      expect(documentXml).toContain('w:val="he-IL"');
      expect(documentXml).not.toContain("<w:bidiVisual");
      expect(documentText).toContain("פעילות מומלצת לכל מפגש");
      expect(documentText).toContain("פעילויות והתאמות ליישום בכיתה");
      expect(documentText).toContain("דוגמה לתיווך ברגע האמת");
      expect(documentText).not.toContain(synthetic.child.name);
      expect(documentText).not.toContain(synthetic.child.id);
      expect(documentText).not.toMatch(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/iu);
      expect(documentXml).not.toContain("התאמות ותמיכות:");
      expect(documentXml).not.toContain("תמיכה חושית: תמיכה חזותית:");

      const outputDirectory = fileURLToPath(new URL("../../../generated-artifacts/", import.meta.url));
      await mkdir(outputDirectory, { recursive: true });
      await writeFile(`${outputDirectory}annual-work-plan-e2e-real-ai.docx`, docx);
      vi.unstubAllEnvs();
    },
    360_000,
  );
});
