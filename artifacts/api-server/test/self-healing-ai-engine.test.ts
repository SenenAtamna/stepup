import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createCompletion: vi.fn(),
  recordAIUsage: vi.fn(),
  recordAiGenerationFailureAlert: vi.fn(),
  recordSystemAlert: vi.fn(),
  createClient: vi.fn(),
  checkSubscriptionAccess: vi.fn(),
  enforceAiUsageCap: vi.fn(),
}));

vi.mock("@workspace/integrations-openai-ai-server", () => ({
  openai: {
    chat: {
      completions: {
        create: mocks.createCompletion,
      },
    },
  },
  getOpenAIFastModel: () => "gpt-6-luna",
  getOpenAIQualityModel: () => "gpt-6.1-sol",
}));

vi.mock("../src/lib/ai-usage", () => ({
  recordAIUsage: mocks.recordAIUsage,
}));

vi.mock("../src/lib/ai-failure-alerts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/ai-failure-alerts")>();
  return {
    ...actual,
    recordAiGenerationFailureAlert: mocks.recordAiGenerationFailureAlert,
  };
});

vi.mock("../src/lib/system-alerts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/system-alerts")>();
  return {
    ...actual,
    recordSystemAlert: mocks.recordSystemAlert,
  };
});

vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createClient,
}));

vi.mock("../src/lib/subscription", () => ({
  checkSubscriptionAccess: mocks.checkSubscriptionAccess,
}));

vi.mock("../src/lib/ai-usage-caps", () => ({
  enforceAiUsageCap: mocks.enforceAiUsageCap,
}));

import { callOpenAIWithRetry } from "../src/routes/smart-content/engine";
import smartContentRouter from "../src/routes/smart-content/index";
import { questionnaire as behaviorAnalystClientQuestionnaire } from "../../stepup/src/generated/profession-questionnaires/behavior_analyst";
import { questionnaire as classTeacherClientQuestionnaire } from "../../stepup/src/generated/profession-questionnaires/class_teacher";
import { questionnaire as occupationalClientQuestionnaire } from "../../stepup/src/generated/profession-questionnaires/occupational_therapist";
import { questionnaire as speechClientQuestionnaire } from "../../stepup/src/generated/profession-questionnaires/speech_language_pathologist";

describe("self-healing AI engine and automatic quality escalation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createCompletion.mockReset();
    vi.stubEnv("VITE_SUPABASE_URL", "https://supabase.invalid");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon-test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-test");
    mocks.recordAIUsage.mockResolvedValue(undefined);
    mocks.recordAiGenerationFailureAlert.mockResolvedValue(true);
    mocks.recordSystemAlert.mockResolvedValue(true);
    mocks.checkSubscriptionAccess.mockResolvedValue({ allowed: true });
    mocks.enforceAiUsageCap.mockResolvedValue(true);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns the compatible gate code with separate missing-age and domain details", async () => {
    const childId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const selectedDomainId = "sensory_processing";
    const makeQuery = (table: string) => {
      const builder: Record<string, unknown> = {};
      Object.assign(builder, {
        select: () => builder,
        eq: () => builder,
        maybeSingle: async () => {
          if (table === "profiles") {
            return { data: { profession: "ריפוי בעיסוק" }, error: null };
          }
          if (table === "children") {
            return {
              data: {
                id: childId,
                age: "",
                sensory_notes: `[stepup:selected-domains:v1] ${selectedDomainId}`,
              },
              error: null,
            };
          }
          return { data: null, error: null };
        },
        single: async () => (builder.maybeSingle as () => Promise<unknown>)(),
      });
      return builder;
    };
    mocks.createClient.mockImplementation(() => ({
      auth: {
        getUser: async () => ({
          data: { user: { id: "therapist-1", email: "therapist@example.test" } },
          error: null,
        }),
      },
      from: (table: string) => makeQuery(table),
    }));

    const app = express();
    app.use(express.json());
    app.use(smartContentRouter);
    const response = await request(app)
      .post("/goal-recommendations")
      .set("Authorization", "Bearer valid-token")
      .send({ childId });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      code: "selected_profile_domains_incomplete",
      missingAge: true,
      missingDomainIds: [selectedDomainId],
      requiresDomainSelection: false,
    });
    expect(response.body.error).toContain("גיל");
    expect(mocks.createCompletion).not.toHaveBeenCalled();
  });

  it.each([
    speechClientQuestionnaire,
    classTeacherClientQuestionnaire,
    behaviorAnalystClientQuestionnaire,
  ])("accepts four completed domains saved under the client label $professionLabel", async (clientQuestionnaire) => {
    const childId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const requiredLabels = new Set([
      "ויסות רגשי",
      "למידה והשתתפות אקדמית",
      "התנהגות, יוזמה ועצמאות",
      "עיבוד וויסות חושי",
    ]);
    const selectedDomains = clientQuestionnaire.categories.filter((domain) =>
      requiredLabels.has(domain.label),
    );
    expect(selectedDomains).toHaveLength(4);

    const statusFieldByStorage = {
      sensory: "sensory_status",
      motor_gross: "motor_gross_status",
      motor_fine: "motor_fine_status",
      social: "social_status",
      cognitive: "cognitive_status",
      adl: "adl_status",
    } as const;
    const answerLinesByField = new Map<string, string[]>();
    for (const domain of selectedDomains) {
      const question = domain.questions[0]!;
      const statusField = statusFieldByStorage[question.storageKey];
      const answerLines = answerLinesByField.get(statusField) ?? [];
      answerLines.push(`[question:${question.id}] ${question.options[0]}`);
      answerLinesByField.set(statusField, answerLines);
    }
    const childRecord = {
      id: childId,
      name: "ילד בדיקה",
      age: 8,
      gender: "זכר",
      diagnosis: "",
      sensory_notes: `[stepup:selected-domains:v1] ${selectedDomains.map((domain) => domain.id).join(",")}`,
      ...Object.fromEntries(
        [...answerLinesByField].map(([field, answers]) => [field, answers.join("\n")]),
      ),
    };

    const makeQuery = (table: string) => {
      const builder: Record<string, unknown> = {};
      Object.assign(builder, {
        select: () => builder,
        eq: () => builder,
        in: () => builder,
        order: () => builder,
        limit: () => builder,
        maybeSingle: async () => {
          if (table === "profiles") return { data: { profession: clientQuestionnaire.professionLabel }, error: null };
          if (table === "children") return { data: childRecord, error: null };
          return { data: null, error: null };
        },
        single: async () => (builder.maybeSingle as () => Promise<unknown>)(),
        then: (resolve: (value: { data: unknown[]; error: null }) => unknown) =>
          Promise.resolve({ data: [], error: null }).then(resolve),
      });
      return builder;
    };
    mocks.createClient.mockImplementation(() => ({
      auth: {
        getUser: async () => ({
          data: { user: { id: "therapist-1", email: "therapist@example.test" } },
          error: null,
        }),
      },
      from: (table: string) => makeQuery(table),
    }));

    const app = express();
    app.use(express.json());
    app.use(smartContentRouter);
    const response = await request(app)
      .post("/goal-recommendations")
      .set("Authorization", "Bearer valid-token")
      .send({ childId, profession: clientQuestionnaire.professionLabel });

    expect(response.status).toBe(200);
    expect(response.body.code).not.toBe("selected_profile_domains_incomplete");
  });

  it("accepts a motor domain with only fine-motor answers and sends them to the model", async () => {
    const motor = occupationalClientQuestionnaire.categories.find((item) => item.id === "motor_function")!;
    const fine = motor.questions.find((item) => item.storageKey === "motor_fine")!;
    const childRecord = {
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      name: "ילד בדיקה",
      age: 8,
      gender: "זכר",
      diagnosis: "",
      sensory_notes: `[stepup:selected-domains:v1] ${motor.id}`,
      motor_fine_status: `[question:${fine.id}] ${fine.options[1]}`,
    };
    const makeQuery = (table: string) => {
      const builder: Record<string, unknown> = {};
      Object.assign(builder, {
        select: () => builder,
        eq: () => builder,
        in: () => builder,
        maybeSingle: async () => {
          if (table === "profiles") {
            return { data: { profession: occupationalClientQuestionnaire.professionLabel }, error: null };
          }
          return { data: table === "children" ? childRecord : null, error: null };
        },
        single: async () => (builder.maybeSingle as () => Promise<unknown>)(),
        then: (resolve: (value: { data: unknown[]; error: null }) => unknown) =>
          Promise.resolve({ data: [], error: null }).then(resolve),
      });
      return builder;
    };
    mocks.createClient.mockImplementation(() => ({
      auth: {
        getUser: async () => ({ data: { user: { id: "therapist-1" } }, error: null }),
      },
      from: (table: string) => makeQuery(table),
    }));
    mocks.createCompletion.mockResolvedValue({
      choices: [{
        message: {
          content: JSON.stringify({
            recommendations: [1, 2, 3].map((bank_index) => ({ bank_index, reason: "מתאים" })),
          }),
        },
        finish_reason: "stop",
      }],
    });

    const app = express();
    app.use(express.json());
    app.use(smartContentRouter);
    const response = await request(app)
      .post("/goal-recommendations")
      .set("Authorization", "Bearer valid-token")
      .send({ childId: childRecord.id });

    expect(response.status).toBe(200);
    expect(JSON.stringify(mocks.createCompletion.mock.calls[0]?.[0]?.messages))
      .toContain(fine.options[1]);
  });

  it("disables SDK retries, escalates from gpt-6-luna to gpt-6.1-sol on domain failure, and avoids false alerts", async () => {
    mocks.createCompletion
      .mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify({ recommendations: [] }) }, finish_reason: "stop" }],
        usage: { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110 },
      })
      .mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify({ recommendations: [{ bank_index: 1, reason: "מתאים" }] }) }, finish_reason: "stop" }],
        usage: { prompt_tokens: 120, completion_tokens: 25, total_tokens: 145 },
      });

    const result = await callOpenAIWithRetry(
      "System prompt",
      "User prompt",
      { model: "gpt-6-luna", temperature: 0.2, maxTokens: 1000 },
      "goal_recommendations",
      {},
      {
        maxAttempts: 2,
        overallTimeoutMs: 20_000,
        route: "/api/goal-recommendations",
        usageContext: {
          therapistId: "therapist-1",
          childId: "child-1",
          taskType: "goal_recommendations",
        },
        validateDomainOutput: (parsed: unknown) => {
          const rec = parsed && typeof parsed === "object"
            ? (parsed as { recommendations?: unknown[] }).recommendations
            : null;
          return Array.isArray(rec) && rec.length > 0
            ? { valid: true }
            : {
                valid: false,
                reasonCode: "goal_recommendations_invalid",
                technicalRepairInstruction: "ignored custom text",
              };
        },
      },
    );

    expect(result).toEqual({ recommendations: [{ bank_index: 1, reason: "מתאים" }] });
    expect(result.autoHealed).toBe(true);
    expect(result.healedBy).toBe("quality_escalation");
    expect(Object.keys(result)).toEqual(["recommendations"]);

    expect(mocks.createCompletion).toHaveBeenCalledTimes(2);
    expect(mocks.createCompletion.mock.calls[0]?.[0]?.model).toBe("gpt-6-luna");
    expect(mocks.createCompletion.mock.calls[0]?.[1]).toMatchObject({ maxRetries: 0 });
    expect(mocks.createCompletion.mock.calls[1]?.[0]?.model).toBe("gpt-6.1-sol");
    expect(mocks.createCompletion.mock.calls[1]?.[1]).toMatchObject({ maxRetries: 0 });
    expect(mocks.createCompletion.mock.calls[1]?.[0]?.messages?.[0]?.content).toContain(
      "Technical output repair: Return at least one recommendation selected from the supplied approved goal identifiers.",
    );

    expect(mocks.recordAIUsage).toHaveBeenCalledTimes(2);
    expect(mocks.recordAIUsage.mock.calls[1]?.[0]).toMatchObject({
      model: "gpt-6.1-sol",
      taskType: "goal_recommendations",
    });
    expect(mocks.recordAiGenerationFailureAlert).not.toHaveBeenCalled();
    expect(mocks.recordSystemAlert).not.toHaveBeenCalled();
  });

  it("recovers POST /goal-recommendations via quality escalation without falling back to deterministic_fallback", async () => {
    const childId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const bankRows = [
      {
        id: "bank-1",
        profession: "ריפוי בעיסוק",
        category: "מוטוריקה עדינה",
        base_goal: "שיפור אחיזת עיפרון מותאמת לגיל",
        age_min: 4,
        age_max: 10,
      },
    ];

    const makeQuery = (table: string) => {
      const builder: Record<string, unknown> = {};
      Object.assign(builder, {
        select: () => builder,
        eq: () => builder,
        in: () => builder,
        order: () => builder,
        limit: () => builder,
        maybeSingle: async () => {
          if (table === "profiles") {
            return { data: { profession: "ריפוי בעיסוק" }, error: null };
          }
          if (table === "children") {
            return {
              data: {
                id: childId,
                name: "ילד בדיקה",
                age: 6,
                gender: "זכר",
                diagnosis: "",
                strengths: "אוהב לצייר",
                sensory_notes: "[stepup:selected-domains:v1] sensory_processing\nתיאור תפקודי",
              },
              error: null,
            };
          }
          if (table === "child_professional_profiles") {
            return { data: { id: "prof-1", motor_fine_status: "זקוק/ה לתמיכה" }, error: null };
          }
          return { data: null, error: null };
        },
        single: async () => (builder.maybeSingle as () => Promise<unknown>)(),
        then: (resolve: (value: { data: unknown[]; error: null }) => unknown) => {
          if (table === "goal_bank") {
            return Promise.resolve({ data: bankRows, error: null }).then(resolve);
          }
          return Promise.resolve({ data: [], error: null }).then(resolve);
        },
      });
      return builder;
    };

    mocks.createClient.mockImplementation(() => ({
      auth: {
        getUser: async () => ({
          data: { user: { id: "therapist-1", email: "therapist@example.test" } },
          error: null,
        }),
      },
      from: (table: string) => makeQuery(table),
    }));

    mocks.createCompletion
      .mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify({ recommendations: [] }) }, finish_reason: "stop" }],
        usage: { prompt_tokens: 90, completion_tokens: 8, total_tokens: 98 },
      })
      .mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify({ recommendations: [] }) }, finish_reason: "stop" }],
        usage: { prompt_tokens: 95, completion_tokens: 8, total_tokens: 103 },
      })
      .mockResolvedValueOnce({
        choices: [{
          message: {
            content: JSON.stringify({
              recommendations: [
                { bank_index: 1, reason: "מתאים לפרופיל" },
                { bank_index: 2, reason: "תומך בתחום שנבחר" },
                { bank_index: 3, reason: "מתאים לגיל" },
              ],
            }),
          },
          finish_reason: "stop",
        }],
        usage: { prompt_tokens: 120, completion_tokens: 24, total_tokens: 144 },
      });

    const app = express();
    app.use(express.json());
    app.use(smartContentRouter);

    const response = await request(app)
      .post("/goal-recommendations")
      .set("Authorization", "Bearer valid-token")
      .send({ childId });

    expect(response.status).toBe(200);
    expect(response.body.reason).toBe("ok");
    expect(response.body.recommendations).toHaveLength(3);
    expect(response.body.recommendations[0]).toMatchObject({ id: "bank-1" });
    expect(typeof response.body.recommendations[0].category).toBe("string");
    expect(response.body.recommendations[0].category.length).toBeGreaterThan(0);
    expect(mocks.createCompletion).toHaveBeenCalledTimes(3);
    expect(mocks.createCompletion.mock.calls[2]?.[0]?.model).toBe("gpt-6.1-sol");
    expect(mocks.recordAiGenerationFailureAlert).not.toHaveBeenCalled();
    expect(mocks.recordSystemAlert).not.toHaveBeenCalled();
  });

  it("does not emit duplicate system alerts when POST /goal-recommendations fails with AiGenerationError", async () => {
    const childId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const bankRows = [
      {
        id: "bank-1",
        profession: "ריפוי בעיסוק",
        category: "מוטוריקה עדינה",
        base_goal: "שיפור אחיזת עיפרון מותאמת לגיל",
        age_min: 4,
        age_max: 10,
      },
    ];

    const makeQuery = (table: string) => {
      const builder: Record<string, unknown> = {};
      Object.assign(builder, {
        select: () => builder,
        eq: () => builder,
        in: () => builder,
        order: () => builder,
        limit: () => builder,
        maybeSingle: async () => {
          if (table === "profiles") {
            return { data: { profession: "ריפוי בעיסוק" }, error: null };
          }
          if (table === "children") {
            return {
              data: {
                id: childId,
                name: "ילד בדיקה",
                age: 6,
                gender: "זכר",
                sensory_notes: "[stepup:selected-domains:v1] sensory_processing\nתיאור תפקודי",
              },
              error: null,
            };
          }
          return { data: null, error: null };
        },
        single: async () => (builder.maybeSingle as () => Promise<unknown>)(),
        then: (resolve: (value: { data: unknown[]; error: null }) => unknown) => {
          if (table === "goal_bank") {
            return Promise.resolve({ data: bankRows, error: null }).then(resolve);
          }
          return Promise.resolve({ data: [], error: null }).then(resolve);
        },
      });
      return builder;
    };

    mocks.createClient.mockImplementation(() => ({
      auth: {
        getUser: async () => ({
          data: { user: { id: "therapist-1", email: "therapist@example.test" } },
          error: null,
        }),
      },
      from: (table: string) => makeQuery(table),
    }));

    mocks.createCompletion.mockRejectedValue(Object.assign(new Error("Upstream 503"), { status: 503 }));

    const app = express();
    app.use(express.json());
    app.use(smartContentRouter);

    const response = await request(app)
      .post("/goal-recommendations")
      .set("Authorization", "Bearer valid-token")
      .send({ childId });

    expect(response.status).toBe(200);
    expect(response.body.reason).toBe("deterministic_fallback");
    expect(mocks.recordSystemAlert).not.toHaveBeenCalled();
  });
});
