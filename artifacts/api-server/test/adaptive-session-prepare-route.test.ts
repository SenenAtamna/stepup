import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  checkSubscriptionAccess: vi.fn(),
  authenticate: vi.fn(),
  ensureCanDocumentChild: vi.fn(),
  callOpenAIWithRetry: vi.fn(),
  aiPrompts: [] as string[],
  requestedScope: "private" as "private" | "organization",
}));

vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));
vi.mock("@workspace/integrations-openai-ai-server", () => ({ getOpenAIFastModel: () => "test-model" }));
vi.mock("../src/lib/subscription", () => ({ checkSubscriptionAccess: mocks.checkSubscriptionAccess }));
vi.mock("../src/lib/smart-content/engine", () => ({
  callOpenAIWithRetry: mocks.callOpenAIWithRetry,
}));
vi.mock("../src/routes/annual-work-plans", () => ({
  sanitizeAnnualPlanText: (value: unknown, childName: string, identifiers: string[], limit = 250) => {
    let result = typeof value === "string" ? value : "";
    for (const identifier of [childName, ...identifiers].filter(Boolean)) {
      result = result.replaceAll(identifier, "[פרט הוסר]");
    }
    return result.slice(0, limit);
  },
}));
vi.mock("../src/routes/school-clinic", () => ({
  authenticate: mocks.authenticate,
  ensureCanDocumentChild: mocks.ensureCanDocumentChild,
  isOrganizationProfileComplete: vi.fn(() => true),
}));

import adaptiveSessionRouter from "../src/routes/adaptive-session-cycles";

const childId = "11111111-1111-4111-8111-111111111111";
const therapistId = "22222222-2222-4222-8222-222222222222";
const organizationId = "33333333-3333-4333-8333-333333333333";
const cycleId = "44444444-4444-4444-8444-444444444444";
const currentStepId = "55555555-5555-4555-8555-555555555555";
const previousStepId = "66666666-6666-4666-8666-666666666666";
const planId = "77777777-7777-4777-8777-777777777777";
const patientName = "שם מטופל חסוי";

const currentStep = {
  id: currentStepId,
  cycle_id: cycleId,
  step_number: 2,
  goal_id: "goal-1",
  goal_title: "תרגול מוטוריקה עדינה",
  goal_area: "מוטוריקה עדינה",
  planned_activity: "השחלת חרוזים",
  target_support_level: "partial",
  difficulty_level: "standard",
  worksheet_recommended: true,
  status: "planned",
  preparation_content: {},
};
const previousStep = {
  id: previousStepId,
  cycle_id: cycleId,
  step_number: 1,
  outcome: "in_progress",
  actual_support_level: "partial",
  therapist_note: `הערה של ${patientName}`,
};

function createDatabase(kind: "private" | "organization") {
  const cycle = {
    id: cycleId,
    scope: kind,
    organization_id: kind === "organization" ? organizationId : null,
    child_id: childId,
    current_step: 2,
    profession: "occupational_therapy",
    annual_work_plan_id: planId,
  };
  const plan = {
    id: planId,
    scope: kind,
    organization_id: kind === "organization" ? organizationId : null,
    child_id: childId,
    profession: "occupational_therapy",
    plan_json: {
      overview: `תוכנית עבור ${patientName}`,
      goals: [{
        id: "goal-1",
        description: "תרגול מוטוריקה עדינה",
        periods: [
          { label: "שלב ראשון", objective: `יעד עבור ${patientName}`, strategies: ["רמז חזותי"], activities: ["השחלה"] },
          { label: "שלב שני", objective: "דיוק בתנועה", strategies: ["הדגמה"], activities: ["מיון חרוזים"] },
          { label: "שלב שלישי", objective: "הפחתת תיווך", strategies: ["השהיה"], activities: ["רצף עצמאי"] },
          { label: "שלב רביעי", objective: "הכללה", strategies: ["תרגול בהקשר חדש"], activities: ["מיון מגוון"] },
        ],
        practicalGuidance: {
          realTimeMediationExample: "הדגמה קצרה",
          whatToDo: ["הניחי שתי אפשרויות"],
          ifTooHard: "צמצמי אפשרויות",
          ifTooEasy: "הוסיפי רצף",
          recommendedMaterials: ["חרוזים גדולים"],
        },
      }],
    },
  };

  const client = {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: { id: therapistId } },
        error: null,
      })),
    },
    from: vi.fn((table: string) => {
      const filters: Record<string, unknown> = {};
      let mutation: Record<string, unknown> | null = null;
      const builder: any = {
        select: vi.fn(() => builder),
        update: vi.fn((value: Record<string, unknown>) => { mutation = value; return builder; }),
        insert: vi.fn(() => builder),
        eq: vi.fn((key: string, value: unknown) => { filters[key] = value; return builder; }),
        is: vi.fn((key: string, value: unknown) => { filters[`${key}:is`] = value; return builder; }),
        lt: vi.fn((key: string, value: unknown) => { filters[`${key}:lt`] = value; return builder; }),
        order: vi.fn(() => builder),
        limit: vi.fn(() => builder),
        maybeSingle: vi.fn(async () => {
          if (table === "children") {
            return {
              data: {
                id: childId,
                therapist_id: therapistId,
                name: patientName,
                age: 6,
                yearly_goals: [],
                sensory_status: "typical",
                motor_gross_status: "typical",
                motor_fine_status: "typical",
                social_status: "typical",
                cognitive_status: "typical",
                adl_status: "typical",
              },
              error: null,
            };
          }
          if (table === "profiles") return { data: { profession: "occupational_therapy" }, error: null };
          if (table === "school_clinic_children") {
            return {
              data: { id: childId, organization_id: organizationId, name: patientName, age: 6, active_track: "early_childhood" },
              error: null,
            };
          }
          if (table === "adaptive_session_cycles") {
            if (filters.scope === "organization" && kind === "organization") return { data: cycle, error: null };
            if (!filters.scope && kind === "private" && mocks.requestedScope === "private") return { data: cycle, error: null };
            return { data: null, error: null };
          }
          if (table === "adaptive_session_steps") {
            return {
              data: filters.id === currentStepId ? currentStep : null,
              error: null,
            };
          }
          if (table === "annual_work_plans") {
            return {
              data: filters.id === planId && filters.scope === kind ? plan : null,
              error: null,
            };
          }
          return { data: null, error: null };
        }),
        single: vi.fn(async () => ({
          data: { ...currentStep, ...(mutation || {}), status: "prepared" },
          error: null,
        })),
        then: (resolve: (value: unknown) => void) => {
          const data = table === "adaptive_session_steps" && filters["step_number:lt"]
            ? [previousStep]
            : [];
          resolve({ data, error: null });
        },
      };
      return builder;
    }),
  };
  return client;
}

describe("adaptive session step preparation route", () => {
  beforeEach(() => {
    const privateClient = createDatabase("private");
    const organizationAdmin = createDatabase("organization");
    mocks.createClient.mockReturnValue(privateClient);
    mocks.checkSubscriptionAccess.mockResolvedValue({ allowed: true });
    mocks.ensureCanDocumentChild.mockResolvedValue(true);
    mocks.authenticate.mockResolvedValue({
      organizationId,
      user: { id: therapistId },
      profile: { profession: "occupational_therapy" },
      caller: privateClient,
      admin: organizationAdmin,
    });
    mocks.callOpenAIWithRetry.mockImplementation(async (_system: string, prompt: string) => {
      mocks.aiPrompts.push(prompt);
      return {
        opening: "פתיחה והכנה קצרה",
        core: "1. הדגימי. 2. תרגול צעד אחר צעד עם חרוזים. 3. הפחיתי רמזים לפי הצורך.",
        closing: "סיכום והכללה",
        materials: ["חרוזים גדולים"],
      };
    });
    mocks.aiPrompts.length = 0;
    process.env.VITE_SUPABASE_URL = "https://example.invalid";
    process.env.VITE_SUPABASE_ANON_KEY = "test-anon";
  });

  it.each([
    ["private", null],
    ["organization", organizationId],
  ] as const)("routes valid ISO-date preparation to the specific handler for %s scope", async (scope, selectedOrganizationId) => {
    mocks.requestedScope = scope;
    const app = express();
    app.use(express.json());
    app.use("/api", adaptiveSessionRouter);

    let call = request(app)
      .post(`/api/adaptive-session-cycles/${cycleId}/prepare-next`)
      .set("Authorization", "Bearer test");
    if (selectedOrganizationId) call = call.set("x-organization-id", selectedOrganizationId);
    const response = await call.send({ stepId: currentStepId, sessionDate: "2026-11-28" });

    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(response.body.step.status).toBe("prepared");
    expect(response.body.preparationContent.opening).toBeTruthy();
    const prompt = mocks.aiPrompts.join("\n");
    expect(prompt).toContain("דיוק בתנועה");
    expect(prompt).toContain("הדגמה קצרה");
    expect(prompt).toContain("[פרט הוסר]");
    expect(prompt).not.toContain(patientName);
    expect(response.text).not.toContain(patientName);
    if (scope === "organization") {
      expect(response.body.step.id).toBe(currentStepId);
    }
  });
});
