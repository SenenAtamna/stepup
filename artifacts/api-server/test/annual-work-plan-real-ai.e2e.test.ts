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
    id: "synthetic-approved-goal-id",
    description: "ילד סינתטי לבדיקה מתרגל מוטוריקה עדינה באמצעות גזירה",
    category: "מוטוריקה עדינה",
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
    "generates a validated DOCX through the real OpenAI integration without DB or email side effects",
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
      app.use("/api", annualWorkPlansRouter);
      const response = await request(app)
        .post("/api/annual-work-plans/generate")
        .set("Authorization", "Bearer synthetic-ai-test-token")
        .send({ childId: synthetic.child.id, estimatedSessions: 36 })
        .timeout({ deadline: 300_000 });

      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const plan = response.body.annualPlan;
      expect(plan.profession).toBe("ריפוי בעיסוק");
      expect(plan.principles.length).toBeGreaterThanOrEqual(3);
      expect(plan.principles.length).toBeLessThanOrEqual(4);
      expect(plan.parentRecommendations.length).toBeGreaterThanOrEqual(3);
      expect(plan.parentRecommendations.length).toBeLessThanOrEqual(4);
      expect(plan.goals).toHaveLength(1);
      const periods = plan.goals[0].periods;
      expect(periods.map((period: any) => period.label)).toEqual(["תחילת שנה", "אמצע שנה", "סוף שנה"]);
      expect(plan.sessionBreakdown.map((period: any) => [period.sessionStart, period.sessionEnd]))
        .toEqual([[1, 12], [13, 24], [25, 36]]);
      expect(plan.sessionBreakdown.every((period: any) =>
        period.blocks.length === 3 &&
        period.goalAllocations[0].sessionCount === period.sessionEstimate,
      )).toBe(true);
      expect(new Set(periods.map((period: any) => period.objective)).size).toBe(3);
      for (const period of periods) {
        expect(`${period.objective} ${period.strategies.join(" ")} ${period.mediation.join(" ")} ${period.activities.join(" ")}`)
          .not.toMatch(/יעד מדורג לתקופת|placeholder|למילוי|תיאור כללי/iu);
        expect(period.activities.join(" ")).toMatch(/גזיר|מספריים|חיתוך/iu);
        expect(period.successIndicators.join(" ")).toMatch(/\d|%/u);
      }
      expect(periods[0].mediation.join(" ")).toMatch(/הדגמה מלאה|תיווך מלא|תמיכה חזותית/u);
      expect(periods[1].mediation.join(" ")).toMatch(/רמז|תיווך חלקי|הפחתת סיוע/u);
      expect(periods[2].mediation.join(" ")).toMatch(/עצמאי|הכללה|משוב קצר/u);
      expect(plan.sessionBreakdown.flatMap((period: any) => period.blocks).every((block: any) =>
        block.guidance.length >= 30 &&
        block.sessionStart !== undefined &&
        block.sessionEnd !== undefined,
      )).toBe(true);

      const serializedPlan = JSON.stringify(plan);
      expect(serializedPlan).not.toContain(synthetic.child.name);
      expect(serializedPlan).not.toContain(synthetic.child.id);
      const docx = Buffer.from(response.body.docxBase64, "base64");
      const zip = await JSZip.loadAsync(docx);
      const documentXml = await zip.file("word/document.xml")!.async("string");
      const documentText = documentXml.replace(/<[^>]+>/gu, " ").replace(/\s+/gu, " ");
      expect(documentXml).toContain('w:w="11905"');
      expect(documentXml).toContain('w:h="16837"');
      expect(documentXml).toContain("<w:bidi/>");
      expect(documentXml).toContain("<w:rtl/>");
      expect(documentXml).toContain('w:val="he-IL"');
      expect(documentXml).toContain("<w:bidiVisual");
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
