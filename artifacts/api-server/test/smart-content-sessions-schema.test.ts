import { beforeEach, describe, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
  aiContent: "",
  sessionsSelects: [] as string[],
}));

vi.mock("@workspace/integrations-openai-ai-server", () => ({
  OPENAI_API_KEY_ENV: "AI_INTEGRATIONS_OPENAI_API_KEY",
  getOpenAIFastModel: () => "fast-model",
  getOpenAIQualityModel: () => "quality-model",
  pingOpenAI: vi.fn(async () => ({ ok: true })),
  openai: {
    chat: {
      completions: {
        create: async () => ({
          choices: [{ message: { content: fixtures.aiContent } }],
          usage: { prompt_tokens: 100, completion_tokens: 80, total_tokens: 180 },
        }),
      },
    },
  },
}));

vi.mock("../src/lib/ai-usage-caps", () => ({
  checkAiUsageCap: vi.fn(async () => ({ allowed: true })),
  recordAiTokenUsage: vi.fn(async () => undefined),
}));

vi.mock("../src/lib/ai-failure-alerts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/ai-failure-alerts")>();
  return {
    ...actual,
    recordAiGenerationFailureAlert: vi.fn(async () => true),
  };
});

import { executeSmartContent } from "../src/routes/smart-content/index";

const PRODUCTION_PUBLIC_SESSIONS_COLUMNS = new Set([
  "id",
  "child_id",
  "observations",
  "date",
  "created_at",
  "worksheet_name",
  "is_locked",
  "calendar_occurrence_id",
  "calendar_event_id",
]);

function createStrictProductionSessionsClient() {
  const child = {
    id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    therapist_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    name: "נועה",
    age: 7,
    gender: "נקבה",
    sensory_status: "תקין",
    motor_gross_status: "תקין",
    motor_fine_status: "נדרש תרגול",
    yearly_goals: [
      {
        id: "goal-1",
        description: "שיפור אחיזת עיפרון וגזירה",
        category: "מוטוריקה עדינה",
        status: "in_progress",
      },
    ],
  };

  const productionSessions = [
    {
      id: "sess-1",
      child_id: child.id,
      date: "2026-12-01T10:00:00Z",
      observations: "שיתוף פעולה: גבוה\nמיקוד וריכוז: טוב\nהתקדמות במפגש: שיפור בגזירה לאורך קו ישר",
      worksheet_name: "גזירה 1",
      created_at: "2026-12-01T10:30:00Z",
      is_locked: false,
      calendar_occurrence_id: null,
      calendar_event_id: null,
    },
    {
      id: "sess-2",
      child_id: child.id,
      date: "2026-12-08T10:00:00Z",
      observations: "שיתוף פעולה: גבוה\nהתקדמות במפגש: שיפור ביציבות האחיזה",
      worksheet_name: "אחיזה 2",
      created_at: "2026-12-08T10:30:00Z",
      is_locked: false,
      calendar_occurrence_id: null,
      calendar_event_id: null,
    },
    {
      id: "sess-3",
      child_id: child.id,
      date: "2026-12-15T10:00:00Z",
      observations: "שיתוף פעולה: גבוה\nהתקדמות במפגש: גזירה מדויקת בעצמאות חלקית",
      worksheet_name: "גזירה 3",
      created_at: "2026-12-15T10:30:00Z",
      is_locked: false,
      calendar_occurrence_id: null,
      calendar_event_id: null,
    },
  ];

  const savedReports: Array<Record<string, unknown>> = [];

  return {
    from(table: string) {
      let selectedColumns = "*";
      let wantsCount = false;
      let isInsert = false;
      let insertedRow: Record<string, unknown> | null = null;
      const builder: Record<string, unknown> = {
        select(columns = "*", opts?: { count?: string }) {
          selectedColumns = columns;
          wantsCount = opts?.count === "exact";
          if (table === "sessions") {
            fixtures.sessionsSelects.push(columns);
          }
          return builder;
        },
        insert(value: Record<string, unknown> | Array<Record<string, unknown>>) {
          isInsert = true;
          const row = Array.isArray(value) ? value[0] : value;
          if (table === "ai_reports") {
            insertedRow = {
              id: typeof row?.id === "string" ? row.id : "report-1",
              created_at: "2026-12-22T00:00:00Z",
              ...row,
            };
            savedReports.push(insertedRow);
          }
          return builder;
        },
        update() {
          return builder;
        },
        eq() {
          return builder;
        },
        is() {
          return builder;
        },
        not() {
          return builder;
        },
        in() {
          return builder;
        },
        gte() {
          return builder;
        },
        order() {
          return builder;
        },
        limit() {
          return builder;
        },
        maybeSingle: async () => {
          if (table === "children") return { data: child, error: null };
          if (table === "profiles") {
            return { data: { profession: "ריפוי בעיסוק", full_name: "מטפלת בדיקה" }, error: null };
          }
          if (table === "ai_reports") {
            return { data: insertedRow ?? savedReports[savedReports.length - 1] ?? null, error: null };
          }
          if (table === "ai_system_context") return { data: null, error: null };
          if (table === "ai_report_templates") return { data: null, error: null };
          return { data: null, error: null };
        },
        single: async () => {
          if (table === "children") return { data: child, error: null };
          if (table === "ai_reports") {
            return { data: insertedRow ?? savedReports[savedReports.length - 1] ?? { id: "report-1", created_at: "2026-12-22T00:00:00Z" }, error: null };
          }
          return { data: { id: "row-1" }, error: null };
        },
        then: (resolve: (value: unknown) => unknown) => {
          if (table === "sessions") {
            const requested = selectedColumns
              .split(",")
              .map((col) => col.trim())
              .filter((col) => col && col !== "*");
            const invalid = requested.find((col) => !PRODUCTION_PUBLIC_SESSIONS_COLUMNS.has(col));
            if (invalid) {
              return Promise.resolve({
                data: null,
                count: null,
                error: {
                  code: "42703",
                  message: `column sessions.${invalid} does not exist`,
                },
              }).then(resolve);
            }
            return Promise.resolve({
              data: productionSessions,
              count: wantsCount ? productionSessions.length : null,
              error: null,
            }).then(resolve);
          }
          if (table === "adaptive_session_cycles") return Promise.resolve({ data: [], error: null }).then(resolve);
          if (table === "child_files") return Promise.resolve({ data: [], error: null }).then(resolve);
          if (table === "intake_chat_messages") return Promise.resolve({ data: [], error: null }).then(resolve);
          if (table === "ai_reports") {
            return Promise.resolve({
              data: isInsert ? [insertedRow] : savedReports,
              error: null,
            }).then(resolve);
          }
          if (table === "ai_insights") return Promise.resolve({ data: [], error: null }).then(resolve);
          return Promise.resolve({ data: [], error: null }).then(resolve);
        },
      };
      return builder;
    },
  };
}

describe("public.sessions production-column alignment in smart-content", () => {
  const user = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "therapist@example.test" };

  beforeEach(() => {
    fixtures.sessionsSelects = [];
  });

  it("completes progress_check and summary without requesting note or form_data from public.sessions", async () => {
    fixtures.aiContent = JSON.stringify({
      title: "סיכום טיפול",
      overall_status: "good",
      summary: "נצפתה התקדמות עקבית במוטוריקה עדינה.",
      strengths_and_successes: ["שיתוף פעולה גבוה"],
      goal_analysis: [
        {
          goal_id: "goal-1",
          goal_description: "שיפור אחיזת עיפרון וגזירה",
          status: "in_progress",
          evidence: "שיפור בגזירה לאורך קו ישר בשלושה מפגשים",
          recommendation: "להמשיך בתרגול הדרגתי",
        },
      ],
      recommendations: ["להמשיך בתרגול הדרגתי"],
      alerts: [],
    });

    for (const type of ["progress_check", "summary"] as const) {
      fixtures.sessionsSelects = [];
      const result = await executeSmartContent(
        createStrictProductionSessionsClient(),
        user,
        {
          type,
          childId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
          profession: "ריפוי בעיסוק",
          force: true,
        },
      );
      expect(result.status).toBe(200);
      expect(result.payload?.code).not.toBe("session_count_unavailable");
      expect(fixtures.sessionsSelects.length).toBeGreaterThan(0);
      for (const selectExpr of fixtures.sessionsSelects) {
        expect(selectExpr).not.toContain("note");
        expect(selectExpr).not.toContain("form_data");
      }
    }
  });

  it("completes parent_snapshot without requesting note or form_data from public.sessions", async () => {
    fixtures.aiContent = JSON.stringify({
      title: "עדכון להורים",
      summary: "במפגשים האחרונים נצפתה התקדמות יפה בגזירה ובשיתוף הפעולה.",
      strengths_and_successes: ["שיתוף פעולה גבוה והתקדמות בגזירה"],
      home_activities: ["תרגול גזירה של קווים ישרים בבית"],
      next_focus: "חיזוק דיוק באחיזת עיפרון",
    });

    const result = await executeSmartContent(
      createStrictProductionSessionsClient(),
      user,
      {
        type: "parent_snapshot",
        childId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        profession: "ריפוי בעיסוק",
        force: true,
      },
    );

    expect(result.status).toBe(200);
    expect(result.payload?.code).not.toBe("session_count_unavailable");
    expect(fixtures.sessionsSelects.length).toBeGreaterThan(0);
    for (const selectExpr of fixtures.sessionsSelects) {
      expect(selectExpr).not.toContain("note");
      expect(selectExpr).not.toContain("form_data");
    }
  });
});
