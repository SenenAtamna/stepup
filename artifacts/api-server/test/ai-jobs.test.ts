import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  checkSubscriptionAccess: vi.fn(),
  authenticateOrganization: vi.fn(),
  hasDocumentingChildAssignment: vi.fn(),
  sendGenericAiJobCompletionEmail: vi.fn(),
  recordAiGenerationFailureAlert: vi.fn(),
  recordSystemAlert: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));
vi.mock("../src/lib/subscription", () => ({
  checkSubscriptionAccess: mocks.checkSubscriptionAccess,
}));
vi.mock("../src/routes/school-clinic", () => ({
  authenticate: mocks.authenticateOrganization,
  hasDocumentingChildAssignment: mocks.hasDocumentingChildAssignment,
}));
vi.mock("../src/lib/ai-job-email", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/ai-job-email")>();
  return {
    ...actual,
    sendGenericAiJobCompletionEmail: mocks.sendGenericAiJobCompletionEmail,
  };
});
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

import aiJobsRouter, { buildCompletionEmail, notificationCopy } from "../src/routes/ai-jobs";
import { GenerateAnnualWorkPlanBody } from "@workspace/api-zod";

type Row = Record<string, any>;
const tables: Record<string, Row[]> = {};
const originalFetch = globalThis.fetch;
let releaseRoute: (() => void) | null = null;

function query(table: string) {
  const filters: Array<[string, unknown]> = [];
  const inFilters: Array<[string, unknown[]]> = [];
  let mutation: "insert" | "update" | null = null;
  let mutationValue: any;
  const builder: any = {
    select: () => builder,
    eq: (key: string, value: unknown) => { filters.push([key, value]); return builder; },
    in: (key: string, value: unknown[]) => { inFilters.push([key, value]); return builder; },
    order: () => builder,
    limit: () => builder,
    insert: (value: Row) => { mutation = "insert"; mutationValue = value; return builder; },
    update: (value: Row) => { mutation = "update"; mutationValue = value; return builder; },
    maybeSingle: async () => {
      const rows = resolve();
      return { data: rows[0] ?? null, error: null };
    },
    single: async () => {
      const rows = resolve();
      return { data: rows[0] ?? null, error: null };
    },
    then: (resolvePromise: (result: { data: Row[]; error: null }) => unknown) =>
      Promise.resolve({ data: resolve(), error: null }).then(resolvePromise),
  };
  function resolve(): Row[] {
    const rows = tables[table] ?? (tables[table] = []);
    if (mutation === "insert") {
      rows.push({ ...mutationValue });
      mutation = null;
    } else if (mutation === "update") {
      for (const row of rows) {
        if (filters.every(([key, value]) => row[key] === value)
          && inFilters.every(([key, values]) => values.includes(row[key]))) {
          Object.assign(row, mutationValue);
        }
      }
      mutation = null;
    }
    return rows.filter((row) =>
      filters.every(([key, value]) => row[key] === value)
      && inFilters.every(([key, values]) => values.includes(row[key])),
    );
  }
  return builder;
}

function callerFor(token: string) {
  const userId = token === "token-user-b"
    ? "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
    : "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  return {
    auth: { getUser: async () => ({ data: { user: { id: userId, email: `${token}@example.test` } }, error: null }) },
    from: (table: string) => query(table),
  };
}

function resetTables() {
  for (const key of Object.keys(tables)) delete tables[key];
}

function bearerWithExpiry(exp: number) {
  const payload = Buffer.from(JSON.stringify({ exp }), "utf8").toString("base64url");
  return `Bearer eyJhbGciOiJIUzI1NiJ9.${payload}.test-signature`;
}

beforeEach(() => {
  resetTables();
  releaseRoute = null;
  vi.stubEnv("VITE_SUPABASE_URL", "https://supabase.invalid");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon-test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-test");
  vi.stubEnv("EMAIL_DELIVERY_DISABLED", "1");
  vi.stubEnv("PORT", "8080");
  mocks.checkSubscriptionAccess.mockResolvedValue({ allowed: true });
  mocks.sendGenericAiJobCompletionEmail.mockResolvedValue(true);
  mocks.recordAiGenerationFailureAlert.mockReset().mockResolvedValue(true);
  mocks.recordSystemAlert.mockReset().mockResolvedValue(true);
  mocks.authenticateOrganization.mockResolvedValue({
    organizationId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    user: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
  });
  mocks.hasDocumentingChildAssignment.mockResolvedValue(true);
  mocks.createClient.mockImplementation((_url: string, key: string, options: any = {}) => {
    if (key === "service-test") return { from: (table: string) => query(table) };
    const authorization = options.global?.headers?.Authorization ?? "";
    return callerFor(authorization.replace(/^Bearer\s+/i, ""));
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  globalThis.fetch = originalFetch;
});

describe("shared background AI jobs", () => {
  it("uses Hebrew agreement that matches each document label", () => {
    expect(notificationCopy("annual_work_plan", true).message)
      .toBe("תוכנית העבודה השנתית מוכנה לצפייה.");
    expect(notificationCopy("adaptive_session_preparation", true).message)
      .toBe("הכנת המפגש מוכנה לצפייה.");
    expect(notificationCopy("organization_iep_draft", true).message)
      .toBe("טיוטת התל״א מוכנה לצפייה.");
    expect(notificationCopy("summary", true).message)
      .toBe("סיכום הטיפול מוכן לצפייה.");
    expect(notificationCopy("organization_parent_update", true).message)
      .toBe("עדכון ההורים מוכן לצפייה.");
    expect(notificationCopy("annual_work_plan", false, "profile_profession_mismatch").message)
      .toBe("לא ניתן להפיק תוכנית שנתית כיוון שפרופיל הילד/ה שמור למקצוע שונה מהתפקיד שלך בארגון. יש לעדכן את התפקיד הארגוני או את פרופיל הילד/ה בהתאם.");
  });

  it("returns 202 and reuses a running job during concurrent starts", async () => {
    const app = express();
    app.use(express.json());
    app.use(aiJobsRouter);
    globalThis.fetch = vi.fn(() => new Promise<Response>((resolve) => {
      releaseRoute = () => resolve({ ok: true, status: 200 } as Response);
    })) as any;
    const payload = {
      operation: "smart_content",
      childId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      input: { type: "progress_check", instructions: "clinical text must not persist" },
    };

    const firstPromise = request(app).post("/ai-jobs/start")
      .set("Authorization", "Bearer token-user-a").send(payload).then((response) => response);
    await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(1));
    const secondPromise = request(app).post("/ai-jobs/start")
      .set("Authorization", "Bearer token-user-a").send(payload).then((response) => response);
    const [first, second] = await Promise.all([firstPromise, secondPromise]);
    expect(first.status).toBe(202);
    expect(second.status).toBe(202);
    expect(second.body).toMatchObject({ jobId: first.body.jobId, reused: true });
    expect(tables.ai_generation_jobs).toHaveLength(1);
    expect(JSON.stringify(tables.ai_generation_jobs[0].request)).not.toContain("clinical text must not persist");
    releaseRoute?.();
  });

  it("rejects an authenticated start when its JWT has under 90 seconds left", async () => {
    const app = express();
    app.use(express.json());
    app.use(aiJobsRouter);
    globalThis.fetch = vi.fn() as typeof fetch;

    const response = await request(app)
      .post("/ai-jobs/start")
      .set("Authorization", bearerWithExpiry(Math.floor(Date.now() / 1000) + 89))
      .send({
        operation: "smart_content",
        childId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        input: { type: "progress_check" },
      });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: "token_expiring_soon",
      retryable: true,
      message: "תוקף החיבור עומד לפוג, מרענן חיבור...",
    });
    expect(tables.ai_generation_jobs).toBeUndefined();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("records provider failures from detached workers as technical admin alerts", async () => {
    const app = express();
    app.use(express.json());
    app.use(aiJobsRouter);
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ code: "provider_unavailable" }), {
        status: 502,
        headers: { "Content-Type": "application/json" },
      }),
    ) as typeof fetch;

    const response = await request(app).post("/ai-jobs/start")
      .set("Authorization", "Bearer token-user-a")
      .send({
        operation: "smart_content",
        childId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        input: { type: "progress_check", instructions: "private clinical text" },
      });

    expect(response.status).toBe(202);
    await vi.waitFor(() => expect(mocks.recordAiGenerationFailureAlert).toHaveBeenCalledOnce());
    expect(mocks.recordAiGenerationFailureAlert).toHaveBeenCalledWith({
      taskType: "progress_check",
      route: "/generate-smart-content",
      model: "gpt-6-luna",
      statusCode: 502,
      errorCode: "provider_unavailable",
      usedFallback: false,
    });
    expect(JSON.stringify(mocks.recordAiGenerationFailureAlert.mock.calls)).not.toContain("private clinical text");
  });

  it("starts organization annual-plan jobs only for active documenting assignments", async () => {
    const organizationId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const childId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const app = express();
    app.use(express.json());
    app.use(aiJobsRouter);
    globalThis.fetch = vi.fn(() => new Promise<Response>((resolve) => {
      releaseRoute = () => resolve({ ok: true, status: 200 } as Response);
    })) as any;
    const response = await request(app).post("/ai-jobs/start")
      .set("Authorization", "Bearer token-user-a")
      .set("x-organization-id", organizationId)
      .send({
        operation: "annual_work_plan",
        childId,
        input: { estimatedSessions: 24, replaceBasicDraft: true },
      });

    expect(response.status).toBe(202);
    await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(1));
    const [, init] = (globalThis.fetch as any).mock.calls[0];
    expect(init.headers["x-organization-id"]).toBe(organizationId);
    expect(JSON.parse(init.body)).toMatchObject({
      childId,
      estimatedSessions: 24,
      replaceBasicDraft: true,
    });
    expect(tables.ai_generation_jobs[0]).toMatchObject({
      child_id: null,
      request: {
        scope: "organization",
        organizationId,
        childId,
        replaceBasicDraft: true,
      },
    });
    expect(JSON.stringify(tables.ai_generation_jobs[0].request)).not.toMatch(/שם ילד|אבחנה|clinical text/i);
    releaseRoute?.();
  });

  it("blocks organization annual-plan jobs without a documenting assignment", async () => {
    mocks.hasDocumentingChildAssignment.mockResolvedValue(false);
    const app = express();
    app.use(express.json());
    app.use(aiJobsRouter);
    globalThis.fetch = vi.fn() as any;

    const response = await request(app).post("/ai-jobs/start")
      .set("Authorization", "Bearer token-user-a")
      .set("x-organization-id", "dddddddd-dddd-4ddd-8ddd-dddddddddddd")
      .send({
        operation: "annual_work_plan",
        childId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
        input: {},
      });

    expect(response.status).toBe(403);
    expect(tables.ai_generation_jobs).toBeUndefined();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("persists a safe annual-plan 422 code and creates an actionable notification", async () => {
    const organizationId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const childId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const app = express();
    app.use(express.json());
    app.use(aiJobsRouter);
    globalThis.fetch = vi.fn(async () => ({
      ok: false,
      status: 422,
      json: async () => ({ code: "profile_profession_mismatch" }),
    } as Response)) as any;

    const response = await request(app).post("/ai-jobs/start")
      .set("Authorization", "Bearer token-user-a")
      .set("x-organization-id", organizationId)
      .send({
        operation: "annual_work_plan",
        childId,
        input: {},
      });

    expect(response.status).toBe(202);
    await vi.waitFor(() => expect(tables.ai_generation_jobs[0]).toMatchObject({
      status: "error",
      error_code: "profile_profession_mismatch",
      error_message: null,
    }));
    expect(tables.generation_notifications).toHaveLength(1);
    expect(tables.generation_notifications[0]).toMatchObject({
      kind: "error",
      message: "לא ניתן להפיק תוכנית שנתית כיוון שפרופיל הילד/ה שמור למקצוע שונה מהתפקיד שלך בארגון. יש לעדכן את התפקיד הארגוני או את פרופיל הילד/ה בהתאם.",
    });
    expect(tables.generation_notifications[0].title).not.toContain(childId);
    expect(tables.generation_notifications[0].message).not.toContain(childId);
    expect(tables.ai_generation_jobs[0].error_message).toBeNull();
    expect(tables.ai_generation_jobs[0].result.httpStatusCode).toBe(422);
    expect(mocks.recordAiGenerationFailureAlert).not.toHaveBeenCalled();
    tables.organization_memberships = [{
      user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      organization_id: organizationId,
      status: "approved",
    }];
    tables.school_clinic_child_assignments = [{
      therapist_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      organization_id: organizationId,
      child_id: childId,
      status: "פעילה",
    }];
    const recent = await request(app).get("/ai-jobs/recent")
      .set("Authorization", "Bearer token-user-a");
    expect(recent.status).toBe(200);
    expect(recent.body.notifications[0]).toMatchObject({
      errorCode: "profile_profession_mismatch",
      message: "לא ניתן להפיק תוכנית שנתית כיוון שפרופיל הילד/ה שמור למקצוע שונה מהתפקיד שלך בארגון. יש לעדכן את התפקיד הארגוני או את פרופיל הילד/ה בהתאם.",
    });
  });

  it.each([400, 401, 403, 404, 409, 422, 429])(
    "preserves HTTP %i business errors without creating an AI failure alert",
    async (statusCode) => {
      const app = express();
      app.use(express.json());
      app.use(aiJobsRouter);
      globalThis.fetch = vi.fn(async () => ({
        ok: false,
        status: statusCode,
        json: async () => ({ code: "child_profile_incomplete" }),
      } as Response)) as typeof fetch;

      const response = await request(app).post("/ai-jobs/start")
        .set("Authorization", "Bearer token-user-a")
        .send({
          operation: "annual_work_plan",
          childId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
          input: {},
        });

      expect(response.status).toBe(202);
      await vi.waitFor(() => expect(tables.ai_generation_jobs[0]).toMatchObject({
        status: "error",
        error_code: "child_profile_incomplete",
        result: { httpStatusCode: statusCode },
      }));
      expect(tables.generation_notifications[0]).toMatchObject({
        kind: "error",
        message: "יש להשלים גיל ולפחות שלושה תחומי תפקוד בפרופיל הילד/ה לפני הפקת התוכנית.",
      });
      expect(mocks.recordAiGenerationFailureAlert).not.toHaveBeenCalled();
    },
  );

  it("preserves an original 500 response status in a real background failure alert", async () => {
    const app = express();
    app.use(express.json());
    app.use(aiJobsRouter);
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ code: "provider_unavailable" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }),
    ) as typeof fetch;

    const response = await request(app).post("/ai-jobs/start")
      .set("Authorization", "Bearer token-user-a")
      .send({
        operation: "smart_content",
        childId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        input: { type: "progress_check" },
      });

    expect(response.status).toBe(202);
    await vi.waitFor(() => expect(mocks.recordAiGenerationFailureAlert).toHaveBeenCalledOnce());
    expect(mocks.recordAiGenerationFailureAlert).toHaveBeenCalledWith({
      taskType: "progress_check",
      route: "/generate-smart-content",
      model: "gpt-6-luna",
      statusCode: 500,
      errorCode: "provider_unavailable",
      usedFallback: false,
    });
    expect(tables.ai_generation_jobs[0]?.result?.httpStatusCode).toBe(500);
  });

  it("does not attribute pre-model session evidence failures to a model", async () => {
    const app = express();
    app.use(express.json());
    app.use(aiJobsRouter);
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ code: "session_evidence_unavailable" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      }),
    ) as typeof fetch;

    const response = await request(app).post("/ai-jobs/start")
      .set("Authorization", "Bearer token-user-a")
      .send({
        operation: "smart_content",
        childId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        input: { type: "progress_check" },
      });

    expect(response.status).toBe(202);
    await vi.waitFor(() => expect(mocks.recordAiGenerationFailureAlert).toHaveBeenCalledOnce());
    expect(mocks.recordAiGenerationFailureAlert).toHaveBeenCalledWith({
      taskType: "progress_check",
      route: "/generate-smart-content",
      model: null,
      statusCode: 503,
      errorCode: "session_evidence_unavailable",
      usedFallback: false,
    });
  });

  it("returns recent jobs only to the authenticated owner", async () => {
    const childId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const userA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const userB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    tables.children = [{ id: childId }];
    tables.ai_generation_jobs = [
      { id: "job-a", therapist_id: userA, child_id: childId, type: "progress_check", status: "done",
        request: { childId, scope: "private", targetRoute: `/child/${childId}` }, created_at: "2026-11-29T10:00:00Z" },
      { id: "job-b", therapist_id: userB, child_id: childId, type: "summary", status: "queued",
        request: { childId, scope: "private", targetRoute: `/child/${childId}` }, created_at: "2026-11-29T10:00:00Z" },
    ];
    tables.generation_notifications = [];
    const app = express();
    app.use(aiJobsRouter);

    const response = await request(app).get("/ai-jobs/recent")
      .set("Authorization", "Bearer token-user-a");
    expect(response.status).toBe(200);
    expect(response.body.jobs.map((job: any) => job.jobId)).toEqual(["job-a"]);
  });

  it("keeps completion email content generic and free of clinical details", () => {
    const email = buildCompletionEmail("/child/cccccccc-cccc-4ccc-8ccc-cccccccccccc");
    const serialized = JSON.stringify(email);
    expect(email.subject).toBe("התוכן שביקשת ב-StepUp מוכן לצפייה");
    expect(serialized).toContain("/child/cccccccc-cccc-4ccc-8ccc-cccccccccccc");
    expect(serialized).not.toMatch(/שם הילד|גיל|אבחנ|מטרת טיפול|clinical text/i);
  });

  it("sends only the secure document email when the smart-content route queued delivery", async () => {
    vi.useFakeTimers();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MAIL_FROM", "test@example.invalid");
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ secureDocumentDeliveryQueued: true }),
    } as Response)) as unknown as typeof fetch;
    const app = express();
    app.use(express.json());
    app.use(aiJobsRouter);

    const response = await request(app).post("/ai-jobs/start")
      .set("Authorization", "Bearer token-user-a")
      .send({
        operation: "smart_content",
        childId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        input: { type: "progress_check" },
      });

    expect(response.status).toBe(202);
    await vi.waitFor(() => expect(tables.ai_generation_jobs[0]).toMatchObject({
      status: "done",
      result: { secureDocumentDeliveryQueued: true },
    }));
    await vi.runAllTimersAsync();
    expect(mocks.sendGenericAiJobCompletionEmail).not.toHaveBeenCalled();
  });

  it("keeps the generic completion email when no secure document delivery was queued", async () => {
    vi.useFakeTimers();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MAIL_FROM", "test@example.invalid");
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ secureDocumentDeliveryQueued: false }),
    } as Response)) as unknown as typeof fetch;
    const app = express();
    app.use(express.json());
    app.use(aiJobsRouter);

    const response = await request(app).post("/ai-jobs/start")
      .set("Authorization", "Bearer token-user-a")
      .send({
        operation: "smart_content",
        childId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        input: { type: "progress_check" },
      });

    expect(response.status).toBe(202);
    await vi.waitFor(() => expect(tables.ai_generation_jobs[0]).toMatchObject({
      status: "done",
      result: { secureDocumentDeliveryQueued: false },
    }));
    await vi.runAllTimersAsync();
    expect(mocks.sendGenericAiJobCompletionEmail).toHaveBeenCalledOnce();
  });

  it("retries private and organization annual_work_plan with strict-Zod valid payload only", async () => {
    const childId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const organizationId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const userA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    tables.children = [{ id: childId }];
    tables.organization_memberships = [{ user_id: userA, organization_id: organizationId, status: "approved" }];
    tables.school_clinic_child_assignments = [{ therapist_id: userA, organization_id: organizationId, child_id: childId, status: "פעילה" }];
    tables.ai_generation_jobs = [
      {
        id: "job-annual-private",
        therapist_id: userA,
        child_id: childId,
        type: "annual_work_plan",
        status: "error",
        error_code: "restart_requires_retry",
        result: { httpStatus: 503, retryable: true },
        request: {
          type: "annual_work_plan",
          operation: "annual_work_plan",
          scope: "private",
          targetRoute: `/child/${childId}`,
          childId,
          input: { childId, estimatedSessions: 20, replaceBasicDraft: false },
        },
      },
      {
        id: "job-annual-org",
        therapist_id: userA,
        child_id: null,
        type: "annual_work_plan",
        status: "error",
        error_code: "provider_unavailable",
        result: { httpStatus: 503, retryable: true },
        request: {
          type: "annual_work_plan",
          operation: "annual_work_plan",
          scope: "organization",
          organizationId,
          targetRoute: `/organization/${organizationId}/child/${childId}`,
          childId,
          estimatedSessions: 30,
          replaceBasicDraft: true,
        },
      },
    ];

    const captured: Array<{ headers: Record<string, string>; body: { input: Record<string, unknown> } }> = [];
    globalThis.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      captured.push({
        headers: (init?.headers ?? {}) as Record<string, string>,
        body: JSON.parse(String(init?.body ?? "{}")),
      });
      return new Response(JSON.stringify({ jobId: "new-job", status: "queued", reused: false }), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const app = express();
    app.use(express.json());
    app.use(aiJobsRouter);

    const privateRes = await request(app)
      .post("/ai-jobs/job-annual-private/retry")
      .set("Authorization", "Bearer token-user-a");
    expect(privateRes.status).toBe(202);
    expect(captured[0].headers["x-organization-id"]).toBeUndefined();
    expect(GenerateAnnualWorkPlanBody.strict().safeParse(captured[0].body.input).success).toBe(true);
    expect(captured[0].body.input).toEqual({
      childId,
      estimatedSessions: 20,
      replaceBasicDraft: false,
    });

    const orgRes = await request(app)
      .post("/ai-jobs/job-annual-org/retry")
      .set("Authorization", "Bearer token-user-a");
    expect(orgRes.status).toBe(202);
    expect(captured[1].headers["x-organization-id"]).toBe(organizationId);
    expect(GenerateAnnualWorkPlanBody.strict().safeParse(captured[1].body.input).success).toBe(true);
    expect(captured[1].body.input).toEqual({
      childId,
      estimatedSessions: 30,
      replaceBasicDraft: true,
    });
  });

  it("retries smart_content preserving all nested metadata.input fields without wrapper keys", async () => {
    const childId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const userA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    tables.children = [{ id: childId }];
    tables.ai_generation_jobs = [
      {
        id: "job-smart-1",
        therapist_id: userA,
        child_id: childId,
        type: "progress_check",
        status: "error",
        error_code: "session_count_unavailable",
        result: { httpStatus: 503, retryable: true },
        request: {
          type: "smart_content",
          operation: "smart_content",
          scope: "private",
          targetRoute: `/child/${childId}`,
          childId,
          input: {
            type: "progress_check",
            force: true,
            therapistNotes: "הערות קליניות למפגש",
            approvedGoals: ["goal-1", "goal-2"],
            initialObservation: "תצפית ראשונית",
            customTemplateContent: "תבנית מותאמת",
            therapistInstruction: "דגש על מוטוריקה עדינה",
            automatic: true,
          },
        },
      },
    ];

    let sentBody: { input: Record<string, unknown> } | null = null;
    globalThis.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      sentBody = JSON.parse(String(init?.body ?? "{}"));
      return new Response(JSON.stringify({ jobId: "new-smart-job", status: "queued", reused: false }), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const app = express();
    app.use(express.json());
    app.use(aiJobsRouter);

    const res = await request(app)
      .post("/ai-jobs/job-smart-1/retry")
      .set("Authorization", "Bearer token-user-a");

    expect(res.status).toBe(202);
    expect(sentBody.input).toEqual({
      type: "progress_check",
      childId,
      force: true,
      therapistNotes: "הערות קליניות למפגש",
      approvedGoals: ["goal-1", "goal-2"],
      initialObservation: "תצפית ראשונית",
      customTemplateContent: "תבנית מותאמת",
      therapistInstruction: "דגש על מוטוריקה עדינה",
      automatic: true,
    });
    expect(sentBody.input.operation).toBeUndefined();
    expect(sentBody.input.scope).toBeUndefined();
    expect(sentBody.input.targetRoute).toBeUndefined();
  });

  it("routes organization_iep_draft to /ieps/draft with x-stepup-background-job-id and checks assignment", async () => {
    const organizationId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const childId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const profileId = "ffffffff-ffff-4fff-8fff-ffffffffffff";
    const suggestedGoalId = "abababab-abab-4bab-8bab-abababababab";
    const app = express();
    app.use(express.json());
    app.use(aiJobsRouter);

    mocks.hasDocumentingChildAssignment.mockResolvedValueOnce(false);
    const forbidden = await request(app)
      .post("/ai-jobs/start")
      .set("Authorization", "Bearer token-user-a")
      .set("x-organization-id", organizationId)
      .send({
        operation: "organization_iep_draft",
        childId,
        input: { profileId, schoolYear: "תשפ״ו", period: "תחילת שנה" },
      });
    expect(forbidden.status).toBe(403);

    mocks.hasDocumentingChildAssignment.mockResolvedValueOnce(true);
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ saved: true, isActive: false }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    ) as typeof fetch;

    const started = await request(app)
      .post("/ai-jobs/start")
      .set("Authorization", "Bearer token-user-a")
      .set("x-organization-id", organizationId)
      .send({
        operation: "organization_iep_draft",
        childId,
        input: {
          profileId,
          schoolYear: "תשפ״ו",
          period: "תחילת שנה",
          goalIds: [],
          suggestedGoalIds: [suggestedGoalId],
          suggestedGoalEdits: { [suggestedGoalId]: "נוסח שהמטפלת ערכה" },
        },
      });
    expect(started.status).toBe(202);
    await vi.waitFor(() => expect(tables.ai_generation_jobs[0]?.status).toBe("done"));
    const fetchMock = globalThis.fetch as unknown as { mock: { calls: Array<[unknown, { headers: Record<string, string>; body?: string }]> } };
    const [calledUrl, init] = fetchMock.mock.calls[0];
    expect(String(calledUrl)).toContain(`/school-clinic/children/${childId}/ieps/draft`);
    expect(init.headers["x-stepup-background-job-id"]).toBe(started.body.jobId);
    expect(init.headers["x-organization-id"]).toBe(organizationId);
    expect(JSON.parse(init.body || "{}").suggestedGoalEdits)
      .toEqual({ [suggestedGoalId]: "נוסח שהמטפלת ערכה" });
  });

  it("marks non-retryable 422 failures as retryable: false and blocks /retry", async () => {
    const childId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const userA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    tables.children = [{ id: childId }];
    tables.ai_generation_jobs = [
      {
        id: "job-incomplete-profile",
        therapist_id: userA,
        child_id: childId,
        type: "annual_work_plan",
        status: "error",
        error_code: "child_profile_incomplete",
        result: { httpStatus: 422, retryable: false },
        request: { operation: "annual_work_plan", scope: "private", childId, targetRoute: `/child/${childId}` },
      },
    ];
    const app = express();
    app.use(express.json());
    app.use(aiJobsRouter);

    const retryRes = await request(app)
      .post("/ai-jobs/job-incomplete-profile/retry")
      .set("Authorization", "Bearer token-user-a");
    expect(retryRes.status).toBe(409);
    expect(retryRes.body).toMatchObject({ code: "job_not_retryable", retryable: false });
  });

  it("exposes usedFallback on /ai-jobs/recent and allows retrying completed fallback jobs", async () => {
    const childId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    tables.children = [{ id: childId }];
    const app = express();
    app.use(express.json());
    app.use(aiJobsRouter);

    globalThis.fetch = vi.fn(async (url: string | URL) => {
      if (String(url).includes("/ai-jobs/start")) {
        return new Response(JSON.stringify({ jobId: "retried-job-id", status: "queued" }), {
          status: 202,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ success: true, usedFallback: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const started = await request(app)
      .post("/ai-jobs/start")
      .set("Authorization", "Bearer token-user-a")
      .send({
        operation: "smart_content",
        childId,
        input: { type: "progress_check" },
      });
    expect(started.status).toBe(202);
    await vi.waitFor(() => expect(tables.ai_generation_jobs[0]?.status).toBe("done"));
    expect(tables.ai_generation_jobs[0]?.result).toMatchObject({
      usedFallback: true,
      fallbackReason: "deterministic_fallback",
    });

    const recent = await request(app)
      .get("/ai-jobs/recent")
      .set("Authorization", "Bearer token-user-a");
    expect(recent.status).toBe(200);
    expect(recent.body.jobs[0]).toMatchObject({
      jobId: started.body.jobId,
      usedFallback: true,
    });
    expect(recent.body.notifications[0]).toMatchObject({
      jobId: started.body.jobId,
      usedFallback: true,
    });
    expect(recent.body.notifications[0].message).toContain("טיוטת גיבוי מובנית");

    const retryRes = await request(app)
      .post(`/ai-jobs/${started.body.jobId}/retry`)
      .set("Authorization", "Bearer token-user-a");
    expect(retryRes.status).toBe(202);
    expect(retryRes.body).toMatchObject({ jobId: "retried-job-id" });
  });

  it("records a system alert when /ai-jobs/:jobId/retry fails to start a new job", async () => {
    const childId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const userA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    tables.children = [{ id: childId }];
    tables.ai_generation_jobs = [
      {
        id: "job-retry-start-fail",
        therapist_id: userA,
        child_id: childId,
        type: "progress_check",
        status: "error",
        error_code: "provider_unavailable",
        result: { httpStatus: 503, retryable: true },
        request: { operation: "smart_content", scope: "private", childId, input: { type: "progress_check" } },
      },
    ];
    globalThis.fetch = vi.fn(async () => new Response("", { status: 500 })) as typeof fetch;

    const app = express();
    app.use(express.json());
    app.use(aiJobsRouter);

    const retryRes = await request(app)
      .post("/ai-jobs/job-retry-start-fail/retry")
      .set("Authorization", "Bearer token-user-a");
    expect(retryRes.status).toBe(503);
    expect(retryRes.body).toMatchObject({ code: "retry_start_failed" });
    expect(mocks.recordSystemAlert).toHaveBeenCalledWith({
      category: "api",
      route: "/api/ai-jobs/:jobId/retry",
      statusCode: 503,
      errorCode: "retry_start_failed",
    });
  });
});
