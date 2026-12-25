import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import {
  selectClinicalDecisionEngineKnowledge,
} from "../src/routes/smart-content/engine";

const fixtures = vi.hoisted(() => ({
  aiContent: JSON.stringify({ activities: [{ name: "עבודה על כוח גזירה" }] }),
  child: {
    id: "child-1",
    name: "Synthetic child",
    gender: "זכר",
    age: 8,
    sensory_status: "תקין",
    motor_gross_status: "תקין",
    motor_fine_status: "נדרש תרגול",
    motor_fine_notes: "קושי באחיזת מספריים",
    yearly_goals: [{
      id: "goal-1",
      description: "ישפר אחיזת מספריים",
      category: "מוטוריקה עדינה",
      status: "in_progress",
    }],
    schedule: null,
  } as any,
  iepReport: null as any,
  sessions: [] as any[],
  profile: null as { profession?: string } | null,
  insertedRows: [] as any[],
  queryCounts: {} as Record<string, number>,
  queryFilters: [] as Array<{ table: string; column: string; value: unknown }>,
  lastPrompt: "",
  lastSystemPrompt: "",
  aiCallCount: 0,
  openAiRequests: [] as Array<{ request: unknown; options: unknown }>,
  pingOpenAI: vi.fn(async () => ({ ok: true })),
  insertError: null as { message: string } | null,
  sessionEvidenceError: null as { message: string; code?: string } | null,
  sessionEvidenceReject: null as Error | null,
  sessionEvidenceCount: null as number | null,
  providerFailure: false,
  usageEvents: [] as Array<Record<string, unknown>>,
  apiClient: null as any,
  serviceRoleContext: null as string | null,
  serviceSettingsQueryCount: 0,
}));

const originalServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const originalSupabaseUrl = process.env.VITE_SUPABASE_URL;

vi.mock("@workspace/integrations-openai-ai-server", () => ({
  OPENAI_API_KEY_ENV: "AI_INTEGRATIONS_OPENAI_API_KEY",
  getOpenAIFastModel: () => "fast-model",
  getOpenAIQualityModel: () => "quality-model",
  pingOpenAI: fixtures.pingOpenAI,
  openai: {
    chat: {
      completions: {
        create: async (request: any, options: unknown) => {
          fixtures.aiCallCount += 1;
          fixtures.openAiRequests.push({ request, options });
          if (fixtures.providerFailure) throw new Error("simulated provider outage");
          fixtures.lastPrompt = String(request?.messages?.[1]?.content || "");
          fixtures.lastSystemPrompt = String(request?.messages?.[0]?.content || "");
          return {
            choices: [{ message: { content: fixtures.aiContent } }],
            usage: { prompt_tokens: 123, completion_tokens: 45, total_tokens: 168 },
          };
        },
      },
    },
  },
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => fixtures.apiClient ?? {
    from(table: string) {
      const query = {
        select: () => query,
        eq: () => query,
        insert: async (rows: Record<string, unknown> | Record<string, unknown>[]) => {
          fixtures.insertedRows.push(...(Array.isArray(rows) ? rows : [rows]));
          return { error: null };
        },
        maybeSingle: async () => {
          if (table === "system_settings") fixtures.serviceSettingsQueryCount += 1;
          return {
            data: table === "system_settings" && fixtures.serviceRoleContext
              ? { value: fixtures.serviceRoleContext }
              : null,
            error: null,
          };
        },
      };
      return query;
    },
  },
}));
vi.mock("../src/lib/subscription", () => ({
  checkSubscriptionAccess: async () => ({ allowed: true }),
}));
vi.mock("../src/lib/ai-usage", () => ({
  recordAIUsage: async (event: Record<string, unknown>) => {
    fixtures.usageEvents.push(event);
  },
}));
vi.mock("../src/lib/ai-usage-caps", () => ({
  enforceAiUsageCap: async () => true,
}));

function makeSupabaseFixture() {
  return {
    from(table: string) {
      const query: any = { table, action: "select" };
      query.filters = [] as Array<{ column: string; value: unknown }>;
      const count = () => {
        fixtures.queryCounts[table] = (fixtures.queryCounts[table] || 0) + 1;
      };
      query.select = (columns?: string, options?: { count?: string }) => {
        query.selectedColumns = columns;
        query.countExact = options?.count === "exact";
        return query;
      };
      query.eq = (column: string, value: unknown) => {
        query.filters.push({ column, value });
        fixtures.queryFilters.push({ table, column, value });
        return query;
      };
      query.in = () => query;
      query.is = () => query;
      query.order = () => query;
      query.limit = (value: number) => {
        query.limitValue = value;
        return query;
      };
      query.not = () => query;
      query.insert = (rows: any[]) => {
        query.action = "insert";
        fixtures.insertedRows.push(...rows);
        return query;
      };
      query.single = async () => {
        count();
        return { data: table === "children" ? fixtures.child : null, error: null };
      };
      query.maybeSingle = async () => {
        count();
        if (table === "profiles") return { data: fixtures.profile, error: null };
        if (table === "system_settings") return { data: null, error: null };
        if (table === "ai_reports") {
          const report = fixtures.insertedRows.find((row) =>
            query.filters.every((filter: { column: string; value: unknown }) =>
              row[filter.column] === filter.value,
            ),
          );
          return { data: report ? { id: report.id, created_at: report.created_at } : null, error: null };
        }
        if (table === "sessions") {
          const match = fixtures.sessions.find((row) =>
            query.filters.every((filter: any) => row[filter.column] === filter.value),
          );
          return { data: match ? { id: match.id } : null, error: null };
        }
        if (table === "session_preparations") {
          return {
            data: fixtures.insertedRows.at(-1)
              ? { id: fixtures.insertedRows.at(-1).id }
              : null,
            error: null,
          };
        }
        return { data: null, error: null };
      };
      query.then = (resolve: (value: any) => unknown, reject: (error: unknown) => unknown) =>
        Promise.resolve()
          .then(() => {
            count();
            const matchingSessions = fixtures.sessions.filter((row) =>
              query.filters.every((filter: any) => row[filter.column] === filter.value),
            );
            if (table === "sessions" && query.countExact && fixtures.sessionEvidenceReject) {
              throw fixtures.sessionEvidenceReject;
            }
            return resolve({
              data: table === "sessions"
                ? matchingSessions.slice(0, query.limitValue)
                : table === "ai_reports"
                  ? fixtures.iepReport ? [fixtures.iepReport] : []
                  : table === "child_files"
                    ? []
                    : null,
              error: table === "session_preparations" && query.action === "insert"
                ? fixtures.insertError
                : table === "sessions" && query.countExact
                  ? fixtures.sessionEvidenceError
                  : null,
              ...(table === "sessions" && query.countExact
                ? { count: fixtures.sessionEvidenceCount ?? matchingSessions.length }
                : {}),
            });
          })
          .catch(reject);
      return query;
    },
  };
}

import smartContentRouter, { executeSmartContent } from "../src/routes/smart-content";

describe("session preparation generation route", () => {
  beforeEach(() => {
    process.env.VITE_SUPABASE_URL =
      originalSupabaseUrl || "https://synthetic.invalid";
    process.env.SUPABASE_SERVICE_ROLE_KEY =
      originalServiceRoleKey || "test-service-role-key-placeholder";
    fixtures.child = {
      id: "child-1",
      name: "Synthetic child",
      gender: "זכר",
      age: 8,
      sensory_status: "תקין",
      motor_gross_status: "תקין",
      motor_fine_status: "נדרש תרגול",
      motor_fine_notes: "קושי באחיזת מספריים",
      yearly_goals: [{
        id: "goal-1",
        description: "ישפר אחיזת מספריים",
        category: "מוטוריקה עדינה",
        status: "in_progress",
      }],
      schedule: null,
    };
    fixtures.profile = null;
    fixtures.iepReport = null;
    fixtures.sessions = [];
    fixtures.aiContent = JSON.stringify({ activities: [{ name: "עבודה על כוח גזירה" }] });
    fixtures.insertedRows = [];
    fixtures.queryCounts = {};
    fixtures.queryFilters = [];
    fixtures.lastPrompt = "";
    fixtures.lastSystemPrompt = "";
    fixtures.aiCallCount = 0;
    fixtures.openAiRequests = [];
    fixtures.pingOpenAI.mockClear();
    fixtures.insertError = null;
    fixtures.sessionEvidenceError = null;
    fixtures.sessionEvidenceReject = null;
    fixtures.sessionEvidenceCount = null;
    fixtures.providerFailure = false;
    fixtures.usageEvents = [];
    fixtures.apiClient = null;
    fixtures.serviceRoleContext = null;
    fixtures.serviceSettingsQueryCount = 0;
  });

  afterEach(() => {
    if (originalSupabaseUrl === undefined) {
      delete process.env.VITE_SUPABASE_URL;
    } else {
      process.env.VITE_SUPABASE_URL = originalSupabaseUrl;
    }
    if (originalServiceRoleKey === undefined) {
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    } else {
      process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceRoleKey;
    }
  });

  it("saves an approved-goal preparation with blank options and no scheduled session", async () => {
    fixtures.child.age = "8";
    fixtures.serviceRoleContext = "Keep the report concise.";
    const knowledge = selectClinicalDecisionEngineKnowledge(
      fixtures.child as any,
      "occupational_therapy",
      [],
    );
    fixtures.aiContent = JSON.stringify({
      activities: [{ name: knowledge.domains[0].activities[0].name }],
    });

    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "child-1",
        profession: "occupational_therapy",
        sessionDate: "2026-11-26",
        targetGoalId: "goal-1",
        therapistInstruction: "",
        quickThemeInterest: "",
        difficultyScaffoldingLevel: "",
      },
    );

    expect(result.status).toBe(200);
    expect(result.payload.success).toBe(true);
    expect(result.payload.data.goal_links).toEqual([
      { id: "goal-1", description: "ישפר אחיזת מספריים" },
    ]);
    expect(result.payload.data.activities[0].goal_links).toEqual(["ישפר אחיזת מספריים"]);
    expect(fixtures.queryCounts.sessions).toBe(1);
    expect(fixtures.queryFilters).toContainEqual({
      table: "sessions",
      column: "therapist_id",
      value: "therapist-1",
    });
    expect(fixtures.insertedRows).toHaveLength(1);
    expect(fixtures.insertedRows[0]).toMatchObject({
      session_id: null,
      session_date: "2026-11-26",
      therapist_instruction: "",
      generation_metadata: {
        selected_goal_id: "goal-1",
        quick_theme_interest: null,
        difficulty_scaffolding_level: null,
      },
    });
    expect(fixtures.usageEvents.at(-1)).toMatchObject({
      therapistId: "therapist-1",
      childId: "child-1",
      taskType: "session_preparation",
    });
    expect(fixtures.lastSystemPrompt).toContain("ADMIN CONTEXT");
    expect(fixtures.lastSystemPrompt).toContain("Keep the report concise.");
  });

  it("records session-note AI usage with technical IDs and no patient text", async () => {
    fixtures.aiContent = JSON.stringify({ note: "נוסח מקצועי לבדיקה" });
    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_note_improvement",
        childId: "child-1",
        profession: "occupational_therapy",
        sessionDraft: { notes: "הערה סינתטית לבדיקה" },
      },
    );

    expect(result.status, JSON.stringify(result.payload)).toBe(200);
    const usage = fixtures.usageEvents.at(-1);
    expect(usage).toMatchObject({
      therapistId: "therapist-1",
      childId: "child-1",
      taskType: "session_note_improvement",
    });
    expect(Object.keys(usage || {}).sort()).not.toContain("patientName");
    expect(JSON.stringify(usage)).not.toContain("Synthetic child");
    expect(fixtures.pingOpenAI).not.toHaveBeenCalled();
    expect(fixtures.openAiRequests[0]).toMatchObject({
      request: {
        model: "fast-model",
        max_tokens: 8192,
      },
    });
    expect(
      (fixtures.openAiRequests[0].options as { signal?: AbortSignal }).signal,
    ).toBeInstanceOf(AbortSignal);
  });

  it("normalizes a fenced alternate note key into a non-empty note", async () => {
    fixtures.aiContent = '```json\n{"improvedNote":"  ניסוח חלופי ומאומת  "}\n```';
    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_note_improvement",
        childId: "child-1",
        profession: "occupational_therapy",
        sessionDraft: { sessionFields: { "משך המפגש": "30 דקות" } },
      },
    );

    expect(result.status).toBe(200);
    expect(result.payload.data.note).toBe("ניסוח חלופי ומאומת");
    expect(fixtures.pingOpenAI).not.toHaveBeenCalled();
  });

  it("returns 503 and writes a technical admin alert after provider failure", async () => {
    fixtures.providerFailure = true;
    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_note_improvement",
        childId: "child-1",
        profession: "occupational_therapy",
        sessionDraft: { notes: "תוכן קליני סינתטי שאסור לרשום בהתראה" },
      },
    );

    expect(result.status).toBe(503);
    expect(result.payload).toMatchObject({
      code: "provider_unavailable",
      error: "שירות ה-AI אינו זמין כרגע, אנא נסה שוב בעוד מספר שניות.",
    });
    expect(result.payload.data?.note).toBeUndefined();
    expect(fixtures.pingOpenAI).not.toHaveBeenCalled();
    expect(fixtures.insertedRows.some((row) => row.action === "ai_generation_failure")).toBe(false);
  });

  it("returns 502 instead of a success fallback when the model gives no note", async () => {
    fixtures.aiContent = JSON.stringify({ note: "  " });
    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_note_improvement",
        childId: "child-1",
        profession: "occupational_therapy",
        sessionDraft: { notes: "הערה סינתטית" },
      },
    );

    expect(result.status).toBe(502);
    expect(result.payload).toMatchObject({
      code: "invalid_model_output",
      error: "שירות ה-AI אינו זמין כרגע, אנא נסה שוב בעוד מספר שניות.",
    });
    expect(result.payload.data?.note).toBeUndefined();
    expect(fixtures.insertedRows.some((row) => row.action === "ai_generation_failure")).toBe(false);
  });

  it("rejects a private summary with no documented sessions before calling AI", async () => {
    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      { type: "summary", childId: "child-1", profession: "occupational_therapy" },
    );

    expect(result.status).toBe(422);
    expect(result.payload).toMatchObject({
      code: "summary_requires_documented_session",
      documentedSessionCount: 0,
      minimumSessionCount: 1,
    });
    expect(fixtures.aiCallCount).toBe(0);
  });

  it.each(["summary", "parent_snapshot"] as const)(
    "fails closed for a private %s when the session evidence query returns an error",
    async (type) => {
      fixtures.sessions = [{
        id: "session-1",
        child_id: "child-1",
        date: "2026-11-20",
        observations: "תיעוד מפגש",
      }];
      fixtures.sessionEvidenceError = { message: "simulated session evidence query failure", code: "XX000" };

      const result = await executeSmartContent(
        makeSupabaseFixture(),
        { id: "therapist-1" },
        { type, childId: "child-1", profession: "occupational_therapy" },
      );

      expect(result.status).toBe(503);
      expect(result.payload).toMatchObject({ code: "session_count_unavailable" });
      expect(fixtures.aiCallCount).toBe(0);
    },
  );

  it.each(["summary", "parent_snapshot"] as const)(
    "fails closed for a private %s when session evidence lookup throws",
    async (type) => {
      fixtures.sessions = [{
        id: "session-1",
        child_id: "child-1",
        date: "2026-11-20",
        observations: "תיעוד מפגש",
      }];
      fixtures.sessionEvidenceReject = new Error("simulated session evidence rejection");

      const result = await executeSmartContent(
        makeSupabaseFixture(),
        { id: "therapist-1" },
        { type, childId: "child-1", profession: "occupational_therapy" },
      );

      expect(result.status).toBe(503);
      expect(result.payload).toMatchObject({ code: "session_evidence_unavailable" });
      expect(fixtures.aiCallCount).toBe(0);
    },
  );

  it.each(["summary", "parent_snapshot"] as const)(
    "rejects an incomplete private %s evidence page before calling AI",
    async (type) => {
      fixtures.sessions = [{
        id: "session-1",
        child_id: "child-1",
        date: "2026-11-20",
        observations: "תיעוד מפגש",
      }];
      fixtures.sessionEvidenceCount = 1001;

      const result = await executeSmartContent(
        makeSupabaseFixture(),
        { id: "therapist-1" },
        { type, childId: "child-1", profession: "occupational_therapy" },
      );

      expect(result.status).toBe(503);
      expect(result.payload).toMatchObject({ code: "session_evidence_incomplete" });
      expect(fixtures.aiCallCount).toBe(0);
    },
  );

  it.each([1, 2])(
    "allows a private summary with %i documented session(s) without longitudinal claims",
    async (sessionCount) => {
      fixtures.sessions = Array.from({ length: sessionCount }, (_, index) => ({
        id: `session-${index + 1}`,
        child_id: "child-1",
        date: `2026-11-${String(20 - index).padStart(2, "0")}`,
        observations: `תיעוד מפגש ${index + 1}`,
      }));
      fixtures.aiContent = JSON.stringify({
        title: "סיכום מבוסס תיעוד",
        summary: "סיכום קצר",
        alerts: [],
      });

      const result = await executeSmartContent(
        makeSupabaseFixture(),
        { id: "therapist-1" },
        { type: "summary", childId: "child-1", profession: "occupational_therapy" },
      );

      expect(result.status).toBe(200);
      expect(fixtures.aiCallCount).toBeGreaterThan(0);
      expect(fixtures.lastPrompt).toContain("LIMITED SESSION EVIDENCE");
      expect(fixtures.lastPrompt).not.toContain("Identify 2-3 trends");
      expect(fixtures.lastPrompt).toContain("Do not infer a longitudinal trend");
    },
  );

  it.each([0, 1, 2])(
    "rejects private progress analysis with only %i documented session(s) before calling AI",
    async (sessionCount) => {
      fixtures.sessions = Array.from({ length: sessionCount }, (_, index) => ({
        id: `session-${index + 1}`,
        child_id: "child-1",
        date: `2026-11-${String(20 - index).padStart(2, "0")}`,
        observations: `תיעוד מפגש ${index + 1}`,
      }));

      const result = await executeSmartContent(
        makeSupabaseFixture(),
        { id: "therapist-1" },
        { type: "progress_check", childId: "child-1", profession: "occupational_therapy" },
      );

      expect(result.status).toBe(422);
      expect(result.payload).toMatchObject({
        code: "progress_check_requires_three_sessions",
        documentedSessionCount: sessionCount,
        minimumSessionCount: 3,
      });
      expect(fixtures.aiCallCount).toBe(0);
    },
  );

  it("keeps private IEP generation available for a complete legacy profile without selected domains", async () => {
    const approvedGoal = "ישפר אחיזת מספריים";
    fixtures.profile = { profession: "ריפוי בעיסוק" };
    fixtures.aiContent = JSON.stringify({
      title: "תל״א סינתטית",
      summary: "תוכנית על סמך פרופיל ומטרות מאושרות",
      present_level: "נדרש תרגול אחיזת מספריים בתמיכה מותאמת.",
      strengths_and_successes: [],
      goals: [{
        id: "approved-goal-1",
        description: approvedGoal,
        category: "מוטוריקה עדינה",
        indicators: [
          "התלמיד ישתמש במספריים במטלת יצירה.",
          "התלמיד יתאים את אחיזת המספריים לחומר.",
        ],
        strategies: [
          "נציע הדגמה קצרה לפני הפעילות.",
          "נאפשר בחירה בין חומרי יצירה.",
        ],
        timeline: "שנת לימודים",
      }],
      recommendations: [],
      parent_recommendations: [],
    });
    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "iep",
        childId: "child-1",
        profession: "occupational_therapy",
        goalBank: [{
          profession: "occupational_therapy",
          category: "מוטוריקה עדינה",
          base_goal: approvedGoal,
          indicators: [],
          strategies: [],
        }],
        approvedGoals: [approvedGoal],
      },
    );

    expect(result.status).toBe(200);
    expect(fixtures.aiCallCount).toBeGreaterThan(0);
    expect(fixtures.sessions).toEqual([]);
  });

  it("records goal recommendation usage with technical IDs only", async () => {
    const childId = "00000000-0000-4000-8000-000000000001";
    const child = { ...fixtures.child, id: childId };
    const bankRows = [{
      profession: "ריפוי בעיסוק",
      category: "מוטוריקה עדינה",
      base_goal: "ישפר תיאום עדין",
      indicators: ["ישלים תרגול"],
      strategies: ["הדגמה"],
      age_min: 4,
      age_max: 10,
    }];
    fixtures.apiClient = {
      auth: {
        getUser: async () => ({ data: { user: { id: "therapist-1" } }, error: null }),
      },
      from(table: string) {
        const query: any = {
          select: () => query,
          eq: () => query,
          in: () => query,
          maybeSingle: async () => table === "profiles"
            ? { data: { profession: "occupational_therapy" }, error: null }
            : { data: null, error: null },
          single: async () => table === "children"
            ? { data: child, error: null }
            : { data: null, error: null },
          then: (resolve: (value: unknown) => unknown, reject?: (error: unknown) => unknown) =>
            Promise.resolve({ data: table === "goal_bank" ? bankRows : [], error: null }).then(resolve, reject),
        };
        return query;
      },
    };
    fixtures.aiContent = JSON.stringify({ recommendations: [] });
    const app = express();
    app.use(express.json());
    app.use("/api", smartContentRouter);

    const response = await request(app)
      .post("/api/goal-recommendations")
      .set("Authorization", "Bearer unit-test")
      .send({ childId });

    expect(response.status).toBe(200);
    const usage = fixtures.usageEvents.at(-1);
    expect(usage).toMatchObject({
      therapistId: "therapist-1",
      childId,
      taskType: "goal_recommendations",
    });
    expect(Object.keys(usage || {}).sort()).not.toContain("patientName");
    expect(JSON.stringify(usage)).not.toContain("Synthetic child");
    expect(fixtures.openAiRequests.at(-1)?.request).toMatchObject({
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "goal_recommendations",
          strict: true,
          schema: {
            properties: {
              recommendations: {
                items: {
                  properties: {
                    bank_index: { minimum: 1, maximum: 17 },
                  },
                },
              },
            },
          },
        },
      },
    });
  });

  it("returns a clean empty-bank response without calling AI", async () => {
    const child = { ...fixtures.child, id: "00000000-0000-4000-8000-000000000002" };
    fixtures.profile = { profession: "profession_without_a_goal_library" };
    fixtures.apiClient = {
      auth: {
        getUser: async () => ({ data: { user: { id: "therapist-1" } }, error: null }),
      },
      from(table: string) {
        interface Query {
          select(): Query;
          eq(): Query;
          in(): Query;
          single(): Promise<{ data: unknown; error: null }>;
          maybeSingle(): Promise<{ data: unknown; error: null }>;
          then(
            resolve: (value: { data: unknown[]; error: null }) => unknown,
            reject?: (error: unknown) => unknown,
          ): Promise<unknown>;
        }
        const query: Query = {
          select: () => query,
          eq: () => query,
          in: () => query,
          single: async () => table === "children"
            ? { data: child, error: null }
            : { data: null, error: null },
          maybeSingle: async () => table === "profiles"
            ? { data: fixtures.profile, error: null }
            : { data: null, error: null },
          then: (resolve: (value: unknown) => unknown, reject?: (error: unknown) => unknown) =>
            Promise.resolve({ data: [], error: null }).then(resolve, reject),
        };
        return query;
      },
    };
    const app = express();
    app.use(express.json());
    app.use("/api", smartContentRouter);

    const response = await request(app)
      .post("/api/goal-recommendations")
      .set("Authorization", "Bearer unit-test")
      .send({ childId: child.id });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      recommendations: [],
      reason: "insufficient_bank",
    });
    expect(fixtures.aiCallCount).toBe(0);
    expect(fixtures.usageEvents).toEqual([]);
  });

  it("automatically chooses one least-recently-worked approved goal for this therapist", async () => {
    fixtures.child.yearly_goals = [
      {
        id: "goal-1",
        description: "ישפר אחיזת מספריים",
        category: "מוטוריקה עדינה",
        status: "in_progress",
      },
      {
        id: "goal-2",
        description: "יתכנן מסלול חזותי",
        category: "תכנון חזותי",
        status: "in_progress",
      },
    ];
    fixtures.sessions = [{
      id: "recent-session",
      child_id: "child-1",
      therapist_id: "therapist-1",
      date: "2026-11-25",
      observations: "**מטרות שנעבדו:** goal-1",
    }];
    const goalTwoProfile = { ...fixtures.child, yearly_goals: [fixtures.child.yearly_goals[1]] };
    const knowledge = selectClinicalDecisionEngineKnowledge(
      goalTwoProfile as any,
      "occupational_therapy",
      [],
      fixtures.child.yearly_goals[1],
    );
    fixtures.aiContent = JSON.stringify({
      activities: [{ name: knowledge.domains[0].activities[0].name }],
    });

    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "child-1",
        profession: "occupational_therapy",
        sessionDate: "2026-11-26",
        therapistInstruction: "",
      },
    );

    expect(result.status).toBe(200);
    expect(result.payload.data.goal_links).toEqual([
      { id: "goal-2", description: "יתכנן מסלול חזותי" },
    ]);
    expect(result.payload.data.activities).toHaveLength(1);
    expect(fixtures.insertedRows[0].generation_metadata.selected_goal_id).toBe("goal-2");
  });

  it("saves an instructions-only preparation instead of an unrelated activity when no goal match exists", async () => {
    const balanceGoal = {
      id: "balance-goal",
      description: "שיפור שיווי משקל ותנועה במרחב",
      category: "מוטוריקה גסה",
      status: "in_progress",
    };
    fixtures.child.yearly_goals = [balanceGoal];
    fixtures.aiContent = JSON.stringify({
      activities: [{ name: "התאמת ישיבה דינמית" }],
    });

    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "child-1",
        profession: "occupational_therapy",
        sessionDate: "2026-11-26",
        targetGoalId: balanceGoal.id,
      },
    );

    expect(result.status).toBe(200);
    expect(result.payload.data.goal_links).toEqual([
      { id: balanceGoal.id, description: balanceGoal.description },
    ]);
    expect(result.payload.data.activities).toEqual([]);
    expect(result.payload.data.instructions_only).toBe(true);
    expect(fixtures.insertedRows[0].generation_metadata.instructions_only).toBe(true);
    expect(JSON.stringify(fixtures.insertedRows[0])).not.toContain("התאמת ישיבה דינמית");
  });

  it("uses a goal-aligned library activity when a compatible candidate exists", async () => {
    fixtures.child.yearly_goals = [{
      id: "scissors-goal",
      description: "ישפר אחיזת מספריים",
      category: "מוטוריקה עדינה",
      status: "in_progress",
    }];
    fixtures.aiContent = JSON.stringify({ activities: [] });

    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "child-1",
        profession: "occupational_therapy",
        sessionDate: "2026-11-26",
        targetGoalId: "scissors-goal",
      },
    );

    expect(result.status).toBe(200);
    expect(result.payload.data.activities).toHaveLength(1);
    expect(result.payload.data.activities[0].name).toBe("גזירה מדורגת בחומרים עמידים");
    expect(result.payload.data.instructions_only).toBe(false);
  });

  it("uses active private IEP goals when they are not copied into the child profile", async () => {
    fixtures.child.yearly_goals = [];
    fixtures.iepReport = {
      id: "active-private-iep",
      therapist_profession: "occupational_therapy",
      content: {
        goals: [{
          id: "iep-goal-1",
          description: "ישפר תכנון ואחיזת מספריים",
          category: "מוטוריקה עדינה",
          profession: "ריפוי בעיסוק",
          status: "in_progress",
        }],
      },
    };
    const profile = {
      ...fixtures.child,
      yearly_goals: fixtures.iepReport.content.goals,
    };
    const knowledge = selectClinicalDecisionEngineKnowledge(
      profile as any,
      "occupational_therapy",
      [],
      fixtures.iepReport.content.goals[0],
    );
    fixtures.aiContent = JSON.stringify({
      activities: [{ name: knowledge.domains[0].activities[0].name }],
    });

    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "child-1",
        profession: "occupational_therapy",
        sessionDate: "2026-11-26",
        targetGoalId: "iep-goal-1",
      },
    );

    expect(result.status).toBe(200);
    expect(result.payload.data.goal_links).toEqual([
      { id: "iep-goal-1", description: "ישפר תכנון ואחיזת מספריים" },
    ]);
    expect(fixtures.insertedRows[0].generation_metadata.selected_goal_id).toBe("iep-goal-1");
  });

  it("does not use another therapist's session notes as preparation context", async () => {
    fixtures.sessions = [
      {
        id: "own-session",
        child_id: "child-1",
        therapist_id: "therapist-1",
        date: "2026-11-25",
        observations: "הערות נוספות:\nOWN-THERAPIST-SESSION-NOTE",
      },
      {
        id: "other-session",
        child_id: "child-1",
        therapist_id: "therapist-2",
        date: "2026-11-24",
        observations: "הערות נוספות:\nOTHER-THERAPIST-PRIVATE-NOTE",
      },
    ];
    const knowledge = selectClinicalDecisionEngineKnowledge(
      fixtures.child as any,
      "occupational_therapy",
      [],
    );
    fixtures.aiContent = JSON.stringify({
      activities: [{ name: knowledge.domains[0].activities[0].name }],
    });

    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "child-1",
        profession: "occupational_therapy",
        sessionDate: "2026-11-26",
        targetGoalId: "goal-1",
        sessionId: "other-session",
      },
    );

    expect(result.status).toBe(200);
    expect(fixtures.lastPrompt).toContain("OWN-THERAPIST-SESSION-NOTE");
    expect(fixtures.lastPrompt).not.toContain("OTHER-THERAPIST-PRIVATE-NOTE");
    expect(fixtures.insertedRows[0].therapist_id).toBe("therapist-1");
    expect(fixtures.insertedRows[0].session_id).toBeNull();
  });

  it("rejects a selected goal explicitly assigned to a different profession", async () => {
    fixtures.iepReport = {
      id: "speech-iep",
      therapist_profession: "speech_language_pathology",
      content: {
        goals: [{
          id: "speech-goal",
          description: "ירחיב אוצר מילים",
          profession: "speech_language_pathology",
          status: "in_progress",
        }],
      },
    };

    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "child-1",
        profession: "occupational_therapy",
        sessionDate: "2026-11-26",
        targetGoalId: "speech-goal",
      },
    );

    expect(result.status).toBe(422);
    expect(result.payload.code).toBe("session_preparation_goal_invalid");
    expect(fixtures.insertedRows).toEqual([]);
  });

  it("uses authenticated profession and birth-date age for a goalless private-style child", async () => {
    fixtures.profile = { profession: "קלינאות תקשורת" };
    fixtures.child = {
      id: "private-child-1",
      name: "Synthetic child",
      gender: "לא צוין",
      age: null,
      date_of_birth: "2023-11-26",
      sensory_status: "תקין",
      motor_gross_status: "תקין",
      motor_fine_status: "נדרש תרגול",
      yearly_goals: [],
      schedule: null,
    };
    fixtures.aiContent = JSON.stringify({ activities: [], goal_links: [] });

    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "private-child-1",
        // Deliberately conflicting client value: authenticated profile wins.
        profession: "occupational_therapy",
        sessionDate: "2026-11-27",
        noGoalSelected: true,
        therapistInstruction: "",
      },
    );

    expect(result.status).toBe(200);
    expect(result.payload.data.goal_links).toEqual([]);
    expect(result.payload.data.activities).toHaveLength(1);
    expect(result.payload.data.activities[0].goal_links).toEqual([]);
    expect(result.payload.data.activities[0].knowledge_domain_id).toMatch(
      /^speech_language_pathology_slp-/,
    );
    expect(fixtures.insertedRows).toHaveLength(1);
    expect(fixtures.insertedRows[0].goal_links).toEqual([]);
    expect(JSON.stringify(fixtures.insertedRows[0])).not.toContain("2023-11-26");
  });

  it("saves an age-matched kindergarten preparation from kindergarten-only templates", async () => {
    fixtures.child = {
      ...fixtures.child,
      age: "5",
      yearly_goals: [{
        id: "kindergarten-goal",
        description: "ישתתף ברצף פעילות מובנית בגן",
        category: "השתתפות בגן",
        status: "in_progress",
      }],
    };
    const knowledge = selectClinicalDecisionEngineKnowledge(
      fixtures.child as any,
      "kindergarten_teacher",
      [],
    );
    expect(knowledge.professionKey).toBe("kindergarten_teacher");
    expect(knowledge.domains.every((domain) =>
      domain.domain_id.startsWith("kindergarten_"),
    )).toBe(true);
    fixtures.aiContent = JSON.stringify({
      activities: [{ name: knowledge.domains[0].activities[0].name }],
    });

    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "child-1",
        profession: "kindergarten_teacher",
        sessionDate: "2026-11-26",
        targetGoalId: "kindergarten-goal",
        therapistInstruction: "",
      },
    );

    expect(result.status).toBe(200);
    expect(result.payload.success).toBe(true);
    expect(knowledge.domains.some((domain) =>
      domain.activities.some((activity) => activity.name === result.payload.data.activities[0].name),
    )).toBe(true);
    expect(fixtures.insertedRows).toHaveLength(1);
    expect(fixtures.insertedRows[0].activities[0].knowledge_domain_id).toMatch(
      /^kindergarten_/,
    );
  });

  it("replaces an unsupported model activity with a goal-aligned library fallback", async () => {
    fixtures.aiContent = JSON.stringify({ activities: [{ name: "פעילות לא מאושרת" }] });

    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "child-1",
        profession: "ריפוי בעיסוק",
        sessionDate: "2026-11-26",
        targetGoalId: "goal-1",
      },
    );

    expect(result.status).toBe(200);
    expect(result.payload.data.instructions_only).toBe(false);
    expect(result.payload.data.activities.map((activity: any) => activity.name)).toEqual([
      "גזירה מדורגת בחומרים עמידים",
    ]);
    expect(JSON.stringify(fixtures.insertedRows)).not.toContain("פעילות לא מאושרת");
    expect(fixtures.insertedRows).toHaveLength(1);
  });

  it("does not borrow kindergarten activities outside their supported age range", async () => {
    fixtures.aiContent = JSON.stringify({ activities: [] });
    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "child-1",
        profession: "גננת",
        sessionDate: "2026-11-26",
        targetGoalId: "goal-1",
      },
    );

    expect(result.status).toBe(200);
    expect(result.payload.data.instructions_only).toBe(true);
    expect(result.payload.data.activities).toEqual([]);
    expect(fixtures.insertedRows).toHaveLength(1);
  });

  it("saves a selected-goal preparation from a sparse profile without a matching skill or scheduled session", async () => {
    const previousChild = fixtures.child;
    const goal = {
      id: "goal-opaque",
      description: "יתקדם במיומנות שנבחרה בתוכנית",
      category: "מטרה אישית",
      status: "in_progress",
    };
    fixtures.child = {
      id: "child-1",
      name: "דניאל",
      gender: "זכר",
      age: 8,
      sensory_status: "תקין",
      motor_gross_status: "תקין",
      motor_fine_status: "נדרש תרגול",
      yearly_goals: [goal],
      schedule: null,
    };
    try {
      const knowledge = selectClinicalDecisionEngineKnowledge(
        fixtures.child,
        "ריפוי בעיסוק",
        [],
        goal,
      );
      expect(knowledge.domains.length).toBeGreaterThan(0);
      expect(knowledge.domains.every((domain) => domain.matched_triggers.length === 0)).toBe(true);
      fixtures.aiContent = JSON.stringify({ activities: [] });

      const result = await executeSmartContent(
        makeSupabaseFixture(),
        { id: "therapist-1" },
        {
          type: "session_preparation",
          childId: "child-1",
          profession: "ריפוי בעיסוק",
          sessionDate: "2026-11-26",
          targetGoalId: goal.id,
          therapistInstruction: "",
        },
      );

      expect(result.status).toBe(200);
      expect(result.payload.data.goal_links).toEqual([
        { id: goal.id, description: goal.description },
      ]);
      expect(result.payload.data.activities).toEqual([]);
      expect(result.payload.data.instructions_only).toBe(true);
      expect(fixtures.insertedRows).toHaveLength(1);
      expect(fixtures.insertedRows[0]).toMatchObject({
        session_id: null,
        session_date: "2026-11-26",
        therapist_instruction: "",
        generation_metadata: {
          selected_goal_id: goal.id,
          instructions_only: true,
        },
      });
    } finally {
      fixtures.child = previousChild;
    }
  });

  it("accepts omitted optional inputs and reports a save failure separately", async () => {
    const knowledge = selectClinicalDecisionEngineKnowledge(
      fixtures.child as any,
      "ריפוי בעיסוק",
      [],
    );
    fixtures.aiContent = JSON.stringify({
      activities: [{ name: knowledge.domains[0].activities[0].name }],
    });
    fixtures.insertError = { message: "simulated database write failure" };

    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "child-1",
        profession: "ריפוי בעיסוק",
        sessionDate: "2026-11-26",
        targetGoalId: "goal-1",
      },
    );

    expect(result.status).toBe(500);
    expect(result.payload.code).toBe("save_failed");
    expect(result.payload.error).toContain("לא ניתן היה לשמור");
    expect(result.payload.error).not.toContain("תל");
    expect(fixtures.insertedRows).toHaveLength(1);
  });

  it("returns a provider-specific recovery response without saving", async () => {
    fixtures.providerFailure = true;

    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "child-1",
        profession: "ריפוי בעיסוק",
        sessionDate: "2026-11-26",
        targetGoalId: "goal-1",
      },
    );

    expect(result.status).toBe(503);
    expect(result.payload.code).toBe("session_preparation_provider_failure");
    expect(result.payload.error).toContain("אינו זמין כרגע");
    expect(fixtures.insertedRows).toEqual([]);
  });

  it("distinguishes an invalid selected goal before calling the model", async () => {
    const result = await executeSmartContent(
      makeSupabaseFixture(),
      { id: "therapist-1" },
      {
        type: "session_preparation",
        childId: "child-1",
        profession: "ריפוי בעיסוק",
        sessionDate: "2026-11-26",
        targetGoalId: "removed-goal",
      },
    );

    expect(result.status).toBe(422);
    expect(result.payload.code).toBe("session_preparation_goal_invalid");
    expect(fixtures.serviceSettingsQueryCount).toBe(1);
    expect(fixtures.insertedRows).toEqual([]);
  });
});
