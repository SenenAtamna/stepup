import express from "express";
import JSZip from "jszip";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/ai-usage-caps", () => ({
  enforceAiUsageCap: async () => true,
}));

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  checkSubscriptionAccess: vi.fn(),
  authenticate: vi.fn(),
  ensureCanDocumentChild: vi.fn(),
  callOpenAIWithRetry: vi.fn(),
  aiPrompts: [] as string[],
  requestedScope: "private" as "private" | "organization",
  stepStatus: "planned" as "planned" | "prepared",
  savedPreparationContent: null as Record<string, unknown> | null,
  linkedPreparationId: null as string | null,
  savedPreparationRow: null as Record<string, unknown> | null,
  schemaFailure: null as null | {
    table: string;
    operation: string;
    code: string;
    message: string;
  },
  sessionSelects: [] as string[],
  sessionFilters: [] as string[],
  sessionUpserts: [] as Record<string, unknown>[],
  preparationInserts: [] as Record<string, unknown>[],
  adaptiveStepUpdates: [] as Record<string, unknown>[],
  adaptiveStepListReads: [] as Array<{ filters: Record<string, unknown>; returned: number }>,
  reserveWorksheet: vi.fn(),
  releaseWorksheet: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));
vi.mock("@workspace/integrations-openai-ai-server", () => ({
  getOpenAIFastModel: () => "test-model",
  getOpenAIQualityModel: () => "test-model",
}));
vi.mock("../src/lib/subscription", () => ({ checkSubscriptionAccess: mocks.checkSubscriptionAccess }));
vi.mock("../src/routes/smart-content/engine", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/routes/smart-content/engine")>();
  return { ...actual, callOpenAIWithRetry: mocks.callOpenAIWithRetry };
});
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
vi.mock("../src/lib/worksheet-usage-quota", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/worksheet-usage-quota")>();
  return {
    ...actual,
    worksheetQuota: {
      reserve: mocks.reserveWorksheet,
      release: mocks.releaseWorksheet,
    },
  };
});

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
  goal_title: "שיפור אחיזת עיפרון לאחיזה פונקציונלית",
  goal_area: "מוטוריקה עדינה",
  planned_activity: "מעקב אחר קו",
  target_support_level: "partial",
  difficulty_level: "standard",
  worksheet_recommended: true,
  status: "planned",
  preparation_content: {
    opening: "פתיחה קצרה",
    core: "תרגול קו",
    closing: "סיכום והכללה",
    materials: ["עיפרון וכרטיס"],
    supportDescription: "תיווך חלקי",
  },
};
const previousStep = {
  id: previousStepId,
  cycle_id: cycleId,
  step_number: 1,
  outcome: "in_progress",
  actual_support_level: "partial",
  therapist_note: `הערה של ${patientName}`,
};
const cycleStepRows = [
  { ...currentStep, id: previousStepId, step_number: 1, status: "completed", outcome: "in_progress" },
  currentStep,
  { ...currentStep, id: "88888888-8888-4888-8888-888888888888", step_number: 3 },
  { ...currentStep, id: "99999999-9999-4999-8999-999999999999", step_number: 4 },
];

const binaryParser = (res: NodeJS.ReadableStream, callback: (error: Error | null, body?: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on("data", (chunk: Buffer | string) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
  res.on("end", () => callback(null, Buffer.concat(chunks)));
  res.on("error", (error) => callback(error as Error));
};

function createDatabase(kind: "private" | "organization") {
  const cycle = {
    id: cycleId,
    scope: kind,
    organization_id: kind === "organization" ? organizationId : null,
    child_id: childId,
    therapist_id: therapistId,
    cycle_number: 1,
    current_step: 2,
    status: "active",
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
        description: "שיפור אחיזת עיפרון לאחיזה פונקציונלית",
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
      let operation = "select";
      const matchingSchemaError = () => {
        const configured = mocks.schemaFailure;
        return configured?.table === table && configured.operation === operation
          ? { code: configured.code, message: configured.message }
          : null;
      };
      const builder: any = {
        select: vi.fn((columns?: string) => {
          if (table === "sessions" && columns) mocks.sessionSelects.push(columns);
          return builder;
        }),
        update: vi.fn((value: Record<string, unknown>) => {
          mutation = value;
          operation = "update";
          if (table === "adaptive_session_steps") mocks.adaptiveStepUpdates.push(value);
          return builder;
        }),
        insert: vi.fn((value?: Record<string, unknown>) => {
          operation = "insert";
          if (table === "session_preparations" && value) mocks.preparationInserts.push(value);
          return builder;
        }),
        upsert: vi.fn((value: Record<string, unknown>) => {
          mutation = value;
          operation = "upsert";
          if (table === "sessions") mocks.sessionUpserts.push(value);
          return builder;
        }),
        eq: vi.fn((key: string, value: unknown) => {
          filters[key] = value;
          if (table === "sessions") mocks.sessionFilters.push(key);
          return builder;
        }),
        is: vi.fn((key: string, value: unknown) => { filters[`${key}:is`] = value; return builder; }),
        lt: vi.fn((key: string, value: unknown) => { filters[`${key}:lt`] = value; return builder; }),
        order: vi.fn(() => builder),
        limit: vi.fn(() => builder),
        maybeSingle: vi.fn(async () => {
          const schemaError = matchingSchemaError();
          if (schemaError) return { data: null, error: schemaError };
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
          if (table === "school_clinic_child_profiles") {
            return {
              data: { profession: "occupational_therapy", content: { age: 6, completed: true } },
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
              data: filters.id === currentStepId
                ? {
                    ...currentStep,
                    status: mocks.stepStatus,
                    preparation_content: mocks.savedPreparationContent ?? currentStep.preparation_content,
                    linked_preparation_id: mocks.linkedPreparationId,
                  }
                : null,
              error: null,
            };
          }
          if (table === "session_preparations") {
            return {
              data: filters.id === mocks.linkedPreparationId ? mocks.savedPreparationRow : null,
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
        single: vi.fn(async () => {
          const schemaError = matchingSchemaError();
          if (schemaError) return { data: null, error: schemaError };
          return table === "adaptive_session_cycles"
            ? { data: { ...cycle, ...(mutation || {}) }, error: null }
            : {
                data: { ...currentStep, ...(mutation || {}), status: mutation?.status || "prepared" },
                error: null,
              };
        }),
        then: (resolve: (value: unknown) => void) => {
          const schemaError = matchingSchemaError();
          const data = table !== "adaptive_session_steps"
            ? []
            : filters["step_number:lt"]
              ? [previousStep]
              : filters.cycle_id
                ? cycleStepRows
                : [];
          if (table === "adaptive_session_steps") {
            mocks.adaptiveStepListReads.push({ filters: { ...filters }, returned: data.length });
          }
          resolve({ data: schemaError ? null : data, error: schemaError });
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
    mocks.stepStatus = "planned";
    mocks.savedPreparationContent = null;
    mocks.linkedPreparationId = null;
    mocks.savedPreparationRow = null;
    mocks.schemaFailure = null;
    mocks.sessionSelects.length = 0;
    mocks.sessionFilters.length = 0;
    mocks.sessionUpserts.length = 0;
    mocks.preparationInserts.length = 0;
    mocks.adaptiveStepUpdates.length = 0;
    mocks.adaptiveStepListReads.length = 0;
    mocks.reserveWorksheet.mockResolvedValue({
      id: "reservation-1",
      used: 1,
      remaining: 4,
      taskType: "visual_worksheet",
    });
    mocks.releaseWorksheet.mockResolvedValue(undefined);
    mocks.authenticate.mockResolvedValue({
      organizationId,
      user: { id: therapistId },
      profile: { profession: "occupational_therapy" },
      caller: privateClient,
      admin: organizationAdmin,
    });
    mocks.callOpenAIWithRetry.mockImplementation(async (system: string, prompt: string) => {
      mocks.aiPrompts.push(`${system}\n${prompt}`);
      return {
        opening: "פתיחה והכנה קצרה",
        core: "1. הדגימי. 2. תרגול צעד אחר צעד עם חרוזים. 3. הפחיתי רמזים לפי הצורך.",
        closing: "סיכום והכללה",
        materials: ["חרוזים גדולים"],
      };
    });
    mocks.callOpenAIWithRetry.mockClear();
    mocks.aiPrompts.length = 0;
    mocks.reserveWorksheet.mockClear();
    mocks.releaseWorksheet.mockClear();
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
    const logError = vi.fn();
    app.use((req, _res, next) => { (req as any).log = { error: logError, warn: vi.fn() }; next(); });
    app.use("/api", adaptiveSessionRouter);

    let call = request(app)
      .post(`/api/adaptive-session-cycles/${cycleId}/prepare-next`)
      .set("Authorization", "Bearer test");
    if (selectedOrganizationId) call = call.set("x-organization-id", selectedOrganizationId);
    const response = await call.send({ stepId: currentStepId, sessionDate: "2026-11-28" });

    expect(response.status, JSON.stringify({ body: response.body, logs: logError.mock.calls, aiCalls: mocks.callOpenAIWithRetry.mock.calls.length })).toBe(200);
    expect(response.body.step.status).toBe("prepared");
    expect(response.body.preparationContent.opening).toBeTruthy();
    expect(mocks.callOpenAIWithRetry.mock.calls[0]?.[3]).toBe("adaptive_session_preparation");
    expect(mocks.callOpenAIWithRetry.mock.calls[0]?.[5]?.usageContext).toEqual({
      therapistId,
      childId,
      taskType: "adaptive_session_preparation",
    });
    if (scope === "private") {
      expect(mocks.preparationInserts).toHaveLength(1);
      expect(mocks.preparationInserts[0]).toMatchObject({
        status: "ready",
        activities: [{ materials: ["חרוזים גדולים"] }],
      });
    } else {
      expect(mocks.preparationInserts).toHaveLength(0);
    }
    const prompt = mocks.aiPrompts.join("\n");
    expect(prompt).toContain('"opening": "מחרוזת פתיחה וחימום"');
    expect(prompt).toContain('"materials": ["שם של פריט ציוד"]');
    expect(prompt).toContain("רמת התמיכה עצמה נקבעת על ידי המערכת");
    expect(prompt).toContain("דף עבודה חזותי");
    expect(prompt).toContain("עוקבים אחרי הגלים");
    expect(prompt).toContain("הדגמה");
    expect(prompt).toContain("להקלה");
    expect(prompt).toContain("1:1");
    expect(prompt).toContain("הערה של [פרט הוסר]");
    expect(prompt).toContain("[פרט הוסר]");
    expect(prompt).not.toContain(patientName);
    expect(response.text).not.toContain(patientName);
    if (scope === "organization") {
      expect(response.body.step.id).toBe(currentStepId);
    } else {
      expect(mocks.sessionSelects).toEqual(["observations"]);
      expect(mocks.sessionFilters).toContain("child_id");
      expect(mocks.sessionFilters).not.toContain("therapist_id");
      expect(mocks.sessionSelects.join(",")).not.toMatch(/goal_areas|therapist_id/);
    }
  });

  it("returns a current saved private preparation without another AI call", async () => {
    mocks.requestedScope = "private";
    mocks.stepStatus = "prepared";
    mocks.linkedPreparationId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    mocks.savedPreparationContent = {
      opening: "פתיחה שמורה",
      core: "פעילות שמורה",
      closing: "סגירה שמורה",
      materials: ["ציוד"],
      sessionDate: "2026-11-28",
    };
    mocks.savedPreparationRow = {
      id: mocks.linkedPreparationId,
      session_date: "2026-11-28",
      status: "ready",
    };
    const app = express();
    app.use(express.json());
    app.use("/api", adaptiveSessionRouter);

    const response = await request(app)
      .post(`/api/adaptive-session-cycles/${cycleId}/prepare-next`)
      .set("Authorization", "Bearer test")
      .send({ stepId: currentStepId, sessionDate: "2026-11-28" });

    expect(response.status).toBe(200);
    expect(response.body.preparationContent).toMatchObject({
      opening: "פתיחה שמורה",
      core: "פעילות שמורה",
      closing: "סגירה שמורה",
    });
    expect(mocks.callOpenAIWithRetry).not.toHaveBeenCalled();
    expect(mocks.preparationInserts).toHaveLength(0);
    expect(mocks.adaptiveStepUpdates).toHaveLength(0);
  });

  it("returns an organization step's saved preparation without another AI call", async () => {
    mocks.requestedScope = "organization";
    mocks.stepStatus = "prepared";
    mocks.savedPreparationContent = {
      opening: "פתיחה שמורה",
      core: "פעילות שמורה",
      closing: "סגירה שמורה",
      materials: ["ציוד"],
      sessionDate: "2026-11-28",
    };
    const app = express();
    app.use(express.json());
    app.use("/api", adaptiveSessionRouter);

    const response = await request(app)
      .post(`/api/adaptive-session-cycles/${cycleId}/prepare-next`)
      .set("Authorization", "Bearer test")
      .set("x-organization-id", organizationId)
      .send({ stepId: currentStepId, sessionDate: "2026-11-28" });

    expect(response.status).toBe(200);
    expect(response.body.preparationContent.opening).toBe("פתיחה שמורה");
    expect(mocks.callOpenAIWithRetry).not.toHaveBeenCalled();
    expect(mocks.adaptiveStepUpdates).toHaveLength(0);
  });

  it("regenerates a saved preparation only when forceRegenerate is true", async () => {
    mocks.requestedScope = "private";
    mocks.stepStatus = "prepared";
    mocks.linkedPreparationId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    mocks.savedPreparationContent = {
      opening: "פתיחה שמורה",
      core: "פעילות שמורה",
      closing: "סגירה שמורה",
      materials: ["ציוד"],
      sessionDate: "2026-11-28",
    };
    mocks.savedPreparationRow = {
      id: mocks.linkedPreparationId,
      session_date: "2026-11-28",
      status: "ready",
    };
    const app = express();
    app.use(express.json());
    app.use("/api", adaptiveSessionRouter);

    const response = await request(app)
      .post(`/api/adaptive-session-cycles/${cycleId}/prepare-next`)
      .set("Authorization", "Bearer test")
      .send({ stepId: currentStepId, sessionDate: "2026-11-28", forceRegenerate: true });

    expect(response.status).toBe(200);
    expect(mocks.callOpenAIWithRetry).toHaveBeenCalledTimes(1);
    expect(mocks.preparationInserts).toHaveLength(1);
    expect(mocks.adaptiveStepUpdates).toHaveLength(1);
  });

  it("normalizes wrapped adaptive AI content before saving the private preparation", async () => {
    mocks.requestedScope = "private";
    mocks.callOpenAIWithRetry.mockResolvedValueOnce({
      session_preparation: {
        opening: { title: "פתיחה", description: "בחירת פעילות" },
        core: { steps: ["הדגמה", "תרגול מדורג"] },
        closing: ["סיכום", "הכללה"],
        materials: "כרטיסים, עפרונות\nדף",
      },
    });
    const app = express();
    app.use(express.json());
    const logWarn = vi.fn();
    app.use((req, _res, next) => { (req as any).log = { error: vi.fn(), warn: logWarn }; next(); });
    app.use("/api", adaptiveSessionRouter);

    const response = await request(app)
      .post(`/api/adaptive-session-cycles/${cycleId}/prepare-next`)
      .set("Authorization", "Bearer test")
      .send({ stepId: currentStepId, sessionDate: "2026-11-28" });

    expect(response.status).toBe(200);
    expect(response.body.preparationContent).toMatchObject({
      opening: "פתיחה\nבחירת פעילות",
      core: "הדגמה\nתרגול מדורג",
      closing: "סיכום\nהכללה",
      materials: ["כרטיסים", "עפרונות", "דף"],
    });
    expect(response.text).not.toContain("[object Object]");
    expect(mocks.preparationInserts[0].activities[0].steps).toEqual([
      "פתיחה\nבחירת פעילות",
      "הדגמה\nתרגול מדורג",
      "סיכום\nהכללה",
    ]);
    expect(logWarn).not.toHaveBeenCalled();
  });

  it("rejects malformed adaptive AI output without saving or logging its clinical text", async () => {
    mocks.requestedScope = "private";
    const rawClinicalText = `מידע קליני רגיש של ${patientName}`;
    mocks.callOpenAIWithRetry.mockResolvedValueOnce({
      opening: "פתיחה",
      core: "",
      closing: "סיכום",
      materials: "ציוד יחיד",
      private_clinical_note: rawClinicalText,
    });
    const app = express();
    app.use(express.json());
    const logWarn = vi.fn();
    const logError = vi.fn();
    app.use((req, _res, next) => {
      (req as any).log = { error: logError, warn: logWarn };
      next();
    });
    app.use("/api", adaptiveSessionRouter);

    const response = await request(app)
      .post(`/api/adaptive-session-cycles/${cycleId}/prepare-next`)
      .set("Authorization", "Bearer test")
      .send({ stepId: currentStepId, sessionDate: "2026-11-28" });

    expect(response.status).toBe(503);
    expect(response.body.error).toContain("לא התקבלה הכנה מלאה ותקינה");
    expect(mocks.preparationInserts).toHaveLength(0);
    expect(mocks.adaptiveStepUpdates).toHaveLength(0);
    expect(logWarn).toHaveBeenCalledWith(
      {
        code: "adaptive_preparation_invalid_output",
        failed_field_paths: ["core"],
        received_top_level_key_types: {
          opening: "string",
          core: "string",
          closing: "string",
          materials: "string",
        },
      },
      "Adaptive preparation output was rejected",
    );
    expect(JSON.stringify(logWarn.mock.calls)).not.toContain(rawClinicalText);
    expect(JSON.stringify(logError.mock.calls)).not.toContain(rawClinicalText);
    expect(response.text).not.toContain(patientName);
  });

  it("records a private adaptive session using only deployed session columns", async () => {
    mocks.requestedScope = "private";
    const app = express();
    app.use(express.json());
    const logError = vi.fn();
    app.use((req, _res, next) => { (req as any).log = { error: logError, warn: vi.fn() }; next(); });
    app.use("/api", adaptiveSessionRouter);

    const response = await request(app)
      .post(`/api/adaptive-session-cycles/${cycleId}/steps/${currentStepId}/record`)
      .set("Authorization", "Bearer test")
      .send({
        sessionDate: "2026-11-28",
        outcome: "achieved",
        actualSupportLevel: "partial",
        therapistNote: "התקדמות טובה",
      });

    expect(response.status, JSON.stringify({
      body: response.body,
      logs: logError.mock.calls,
      upserts: mocks.sessionUpserts,
      stepReads: mocks.adaptiveStepListReads,
    })).toBe(200);
    expect(response.body.recordedStep.status).toBe("completed");
    expect(mocks.sessionUpserts).toHaveLength(1);
    expect(mocks.sessionUpserts[0]).toMatchObject({
      id: currentStepId,
      child_id: childId,
      observations: expect.stringContaining("המטרה הושגה"),
    });
    expect(mocks.sessionUpserts[0]).not.toHaveProperty("therapist_id");
    expect(mocks.sessionUpserts[0]).not.toHaveProperty("goal_areas");
  });

  it.each([
    {
      table: "adaptive_session_steps",
      operation: "select",
      operationStep: "step_lookup",
    },
    {
      table: "session_preparations",
      operation: "insert",
      operationStep: "insert_session_preparation",
    },
    {
      table: "adaptive_session_steps",
      operation: "update",
      operationStep: "update_adaptive_step",
    },
  ])("logs schema 503s safely at $operationStep", async ({ table, operation, operationStep }) => {
    mocks.requestedScope = "private";
    mocks.schemaFailure = {
      table,
      operation,
      code: "PGRST205",
      message: `missing field for ${patientName}`,
    };
    const app = express();
    app.use(express.json());
    const logWarn = vi.fn();
    app.use((req, _res, next) => {
      (req as any).log = { error: vi.fn(), warn: logWarn };
      next();
    });
    app.use("/api", adaptiveSessionRouter);

    const response = await request(app)
      .post(`/api/adaptive-session-cycles/${cycleId}/prepare-next`)
      .set("Authorization", "Bearer test")
      .send({ stepId: currentStepId, sessionDate: "2026-11-28" });

    expect(response.status).toBe(503);
    expect(response.body.code).toBe("adaptive_session_schema_unavailable");
    expect(logWarn).toHaveBeenCalledWith({
      supabase_error_code: "PGRST205",
      operation_step: operationStep,
      target_table: table,
    }, "Adaptive session schema is unavailable");
    expect(JSON.stringify(logWarn.mock.calls)).not.toContain(patientName);
    expect(JSON.stringify(logWarn.mock.calls)).not.toContain("missing field");
  });

  it.each([
    ["private", null],
    ["organization", organizationId],
  ] as const)("includes a matching worksheet in the %s session DOCX bundle", async (scope, selectedOrganizationId) => {
    mocks.requestedScope = scope;
    mocks.stepStatus = "prepared";
    const app = express();
    app.use(express.json());
    app.use("/api", adaptiveSessionRouter);
    let call = request(app)
      .post(`/api/adaptive-session-cycles/${cycleId}/steps/${currentStepId}/docx`)
      .set("Authorization", "Bearer test")
      .buffer(true)
      .parse(binaryParser);
    if (selectedOrganizationId) call = call.set("x-organization-id", selectedOrganizationId);
    const response = await call;

    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(response.headers["content-type"]).toContain("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(response.headers["x-stepup-worksheet-included"]).toBe("true");
    expect(mocks.reserveWorksheet).toHaveBeenCalledWith(therapistId, childId);
    const archive = await JSZip.loadAsync(response.body);
    const documentXml = await archive.file("word/document.xml")?.async("string");
    expect(documentXml).toBeTruthy();
    expect(documentXml).toContain("גוזרים וממיינים צורות");
    expect(documentXml).not.toContain(patientName);
  });
});
