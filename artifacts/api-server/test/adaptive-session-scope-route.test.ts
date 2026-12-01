import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  checkSubscriptionAccess: vi.fn(),
  authenticate: vi.fn(),
  ensureCanDocumentChild: vi.fn(),
  privateFilters: [] as Array<Record<string, unknown>>,
  organizationFilters: [] as Array<Record<string, unknown>>,
  privateWrites: [] as Array<{ filter: Record<string, unknown>; value: Record<string, unknown> }>,
  organizationWrites: [] as Array<{ filter: Record<string, unknown>; value: Record<string, unknown> }>,
  privatePlanExists: true,
  organizationPlanExists: true,
  annualPlanInsertErrorCode: "",
}));

vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));
vi.mock("../src/lib/subscription", () => ({
  checkSubscriptionAccess: mocks.checkSubscriptionAccess,
}));
vi.mock("../src/routes/school-clinic", () => ({
  authenticate: mocks.authenticate,
  ensureCanDocumentChild: mocks.ensureCanDocumentChild,
  isOrganizationProfileComplete: vi.fn(() => true),
}));

import adaptiveSessionRouter from "../src/routes/adaptive-session-cycles";

function createDatabase(kind: "private" | "organization") {
  const filters = kind === "private" ? mocks.privateFilters : mocks.organizationFilters;
  const writes = kind === "private" ? mocks.privateWrites : mocks.organizationWrites;
  const client = {
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: "22222222-2222-4222-8222-222222222222" } }, error: null })) },
    from: vi.fn((table: string) => {
      const filter: Record<string, unknown> = { table };
      const builder: any = {
        select: vi.fn(() => builder),
        update: vi.fn((value: Record<string, unknown>) => { writes.push({ filter, value }); return builder; }),
        insert: vi.fn((value: Record<string, unknown>) => { writes.push({ filter, value }); return builder; }),
        eq: vi.fn((key: string, value: unknown) => { filter[key] = value; return builder; }),
        is: vi.fn((key: string, value: unknown) => { filter[`${key}:is`] = value; return builder; }),
        order: vi.fn(() => builder),
        limit: vi.fn(() => builder),
        maybeSingle: vi.fn(async () => {
          if (table === "children") {
            return { data: { id: "11111111-1111-4111-8111-111111111111", therapist_id: "22222222-2222-4222-8222-222222222222", age: 6 }, error: null };
          }
          if (table === "profiles") {
            return { data: { profession: "occupational_therapy" }, error: null };
          }
          if (table === "school_clinic_children") {
            return { data: { id: "11111111-1111-4111-8111-111111111111", organization_id: "33333333-3333-4333-8333-333333333333", age: 6 }, error: null };
          }
          if (table === "annual_work_plans") {
            filters.push(filter);
            return {
              data: (kind === "private" ? mocks.privatePlanExists : mocks.organizationPlanExists)
                ? {
                    id: kind === "private" ? "44444444-4444-4444-8444-444444444444" : "55555555-5555-4555-8555-555555555555",
                    scope: kind,
                    organization_id: kind === "private" ? null : "33333333-3333-4333-8333-333333333333",
                    child_id: "11111111-1111-4111-8111-111111111111",
                    therapist_id: "22222222-2222-4222-8222-222222222222",
                    profession: "occupational_therapy",
                    plan_json: { overview: "נתון בדיקה" },
                    updated_at: "2026-11-28T08:00:00.000Z",
                  }
                : null,
              error: null,
            };
          }
          return { data: null, error: null };
        }),
        single: vi.fn(async () => ({
          data: mocks.annualPlanInsertErrorCode ? null : {
            id: "44444444-4444-4444-8444-444444444444",
            scope: kind,
            organization_id: kind === "private" ? null : "33333333-3333-4333-8333-333333333333",
            child_id: "11111111-1111-4111-8111-111111111111",
            therapist_id: "22222222-2222-4222-8222-222222222222",
            profession: "occupational_therapy",
            plan_json: { version: 1 },
            updated_at: "2026-11-28T08:00:00.000Z",
          },
          error: mocks.annualPlanInsertErrorCode
            ? { code: mocks.annualPlanInsertErrorCode }
            : null,
        })),
      };
      return builder;
    }),
  };
  return client;
}

describe("adaptive session API scope separation", () => {
  beforeEach(() => {
    mocks.privateFilters.length = 0;
    mocks.organizationFilters.length = 0;
    mocks.privateWrites.length = 0;
    mocks.organizationWrites.length = 0;
    mocks.privatePlanExists = true;
    mocks.organizationPlanExists = true;
    mocks.annualPlanInsertErrorCode = "";
    const privateClient = createDatabase("private");
    const organizationAdmin = createDatabase("organization");
    mocks.createClient.mockReturnValue(privateClient);
    mocks.checkSubscriptionAccess.mockResolvedValue({ allowed: true });
    mocks.ensureCanDocumentChild.mockResolvedValue(true);
    mocks.authenticate.mockResolvedValue({
      organizationId: "33333333-3333-4333-8333-333333333333",
      user: { id: "22222222-2222-4222-8222-222222222222" },
      profile: { profession: "occupational_therapy" },
      caller: privateClient,
      admin: organizationAdmin,
    });
    process.env.VITE_SUPABASE_URL = "https://example.invalid";
    process.env.VITE_SUPABASE_ANON_KEY = "test-anon";
  });

  it("loads a private annual plan only from the private child scope", async () => {
    const app = express();
    const logError = vi.fn();
    const routeEvents: Array<Record<string, unknown>> = [];
    app.use((req, _res, next) => {
      (req as any).log = {
        error: logError,
        info: (fields: Record<string, unknown>) => routeEvents.push(fields),
      };
      next();
    });
    app.use("/api", adaptiveSessionRouter);
    const response = await request(app)
      .get("/api/annual-work-plans/private/11111111-1111-4111-8111-111111111111")
      .set("Authorization", "Bearer test");

    expect(response.status, JSON.stringify({ body: response.body, logs: logError.mock.calls })).toBe(200);
    expect(response.body.plan.scope).toBe("private");
    expect(routeEvents).toEqual(expect.arrayContaining([
      expect.objectContaining({
        event: "annual_plan.opened",
        route: "/api/annual-work-plans/:scope/:childId",
        stage: "load",
        statusCode: 200,
      }),
    ]));
    expect(JSON.stringify(routeEvents)).not.toContain("11111111-1111-4111-8111-111111111111");
    expect(mocks.privateFilters).toContainEqual(expect.objectContaining({
      table: "annual_work_plans",
      scope: "private",
      child_id: "11111111-1111-4111-8111-111111111111",
      profession: "occupational_therapy",
      "organization_id:is": null,
    }));
  });

  it("requires the selected organization and filters all plan reads to it", async () => {
    const app = express();
    const logError = vi.fn();
    app.use((req, _res, next) => { (req as any).log = { error: logError }; next(); });
    app.use("/api", adaptiveSessionRouter);
    const response = await request(app)
      .get("/api/annual-work-plans/organization/11111111-1111-4111-8111-111111111111")
      .set("Authorization", "Bearer test")
      .set("x-organization-id", "33333333-3333-4333-8333-333333333333");

    expect(response.status, JSON.stringify({ body: response.body, logs: logError.mock.calls })).toBe(200);
    expect(response.body.plan.scope).toBe("organization");
    expect(mocks.organizationFilters).toContainEqual(expect.objectContaining({
      table: "annual_work_plans",
      scope: "organization",
      child_id: "11111111-1111-4111-8111-111111111111",
      organization_id: "33333333-3333-4333-8333-333333333333",
      profession: "occupational_therapy",
    }));
  });

  it.each([
    ["private", null, mocks.privateFilters],
    ["organization", "33333333-3333-4333-8333-333333333333", mocks.organizationFilters],
  ] as const)("exports a stored %s plan only from its authorized scope", async (scope, organizationId, filters) => {
    const app = express();
    const logError = vi.fn();
    app.use((req, _res, next) => { (req as any).log = { error: logError }; next(); });
    app.use("/api", adaptiveSessionRouter);
    let call = request(app).get(`/api/annual-work-plans/${scope}/11111111-1111-4111-8111-111111111111/docx`)
      .set("Authorization", "Bearer test");
    if (organizationId) call = call.set("x-organization-id", organizationId);
    const response = await call;

    expect(response.status, JSON.stringify({ body: response.body, logs: logError.mock.calls })).toBe(200);
    expect(response.headers["content-type"]).toContain("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(filters).toContainEqual(expect.objectContaining({
      table: "annual_work_plans",
      scope,
      child_id: "11111111-1111-4111-8111-111111111111",
      profession: "occupational_therapy",
    }));
    expect(logError).not.toHaveBeenCalled();
  });

  it.each([
    ["private", null, mocks.privateWrites],
    ["organization", "33333333-3333-4333-8333-333333333333", mocks.organizationWrites],
  ] as const)("blocks replacing an active %s annual plan", async (scope, organizationId, writes) => {
    const app = express();
    app.use(express.json());
    app.use("/api", adaptiveSessionRouter);
    let call = request(app)
      .put(`/api/annual-work-plans/${scope}/11111111-1111-4111-8111-111111111111`)
      .set("Authorization", "Bearer test");
    if (organizationId) call = call.set("x-organization-id", organizationId);
    const planJson = { version: 1, goals: [{ id: "goal-1", description: "מטרה סינתטית" }] };
    const response = await call.send({ planJson });

    expect(response.status).toBe(409);
    expect(response.body.error).toContain("התאמות לאמצע שנה מתבצעות דרך רצף המפגשים המסתגל");
    expect(writes).toHaveLength(0);
    const filters = scope === "private" ? mocks.privateFilters : mocks.organizationFilters;
    expect(filters).toContainEqual(expect.objectContaining({
      table: "annual_work_plans",
      scope,
      child_id: "11111111-1111-4111-8111-111111111111",
      profession: "occupational_therapy",
      ...(organizationId
        ? { organization_id: organizationId }
        : { "organization_id:is": null }),
    }));
  });

  it.each([
    ["private", null, mocks.privateWrites, "privatePlanExists"],
    ["organization", "33333333-3333-4333-8333-333333333333", mocks.organizationWrites, "organizationPlanExists"],
  ] as const)("allows the first %s plan save when none is active", async (scope, organizationId, writes, existsKey) => {
    mocks[existsKey] = false;
    const app = express();
    app.use(express.json());
    const routeEvents: Array<Record<string, unknown>> = [];
    app.use((req, _res, next) => {
      (req as any).log = { info: (fields: Record<string, unknown>) => routeEvents.push(fields) };
      next();
    });
    app.use("/api", adaptiveSessionRouter);
    let call = request(app)
      .put(`/api/annual-work-plans/${scope}/11111111-1111-4111-8111-111111111111`)
      .set("Authorization", "Bearer test");
    if (organizationId) call = call.set("x-organization-id", organizationId);
    const planJson = { version: 1, goals: [{ id: "goal-1", description: "מטרה סינתטית" }] };
    const response = await call.send({ planJson });

    expect(response.status).toBe(200);
    expect(routeEvents).toEqual(expect.arrayContaining([
      expect.objectContaining({
        event: "annual_plan.save_succeeded",
        stage: "persistence",
        statusCode: 200,
      }),
    ]));
    expect(writes).toHaveLength(1);
    expect(writes[0].value).toMatchObject({
      scope,
      child_id: "11111111-1111-4111-8111-111111111111",
      organization_id: organizationId,
      profession: "occupational_therapy",
      plan_json: planJson,
    });
  });

  it("returns a conflict when another request wins the organization plan insert race", async () => {
    mocks.organizationPlanExists = false;
    mocks.annualPlanInsertErrorCode = "23505";
    const app = express();
    app.use(express.json());
    app.use("/api", adaptiveSessionRouter);
    const response = await request(app)
      .put("/api/annual-work-plans/organization/11111111-1111-4111-8111-111111111111")
      .set("Authorization", "Bearer test")
      .set("x-organization-id", "33333333-3333-4333-8333-333333333333")
      .send({ planJson: { version: 1 } });

    expect(response.status).toBe(409);
    expect(response.body.error).toContain("התאמות לאמצע שנה מתבצעות דרך רצף המפגשים המסתגל");
    expect(mocks.organizationWrites).toHaveLength(1);
  });

  it("rejects organization reads when the selected organization header does not match", async () => {
    const app = express();
    app.use("/api", adaptiveSessionRouter);
    const response = await request(app)
      .get("/api/annual-work-plans/organization/11111111-1111-4111-8111-111111111111")
      .set("Authorization", "Bearer test")
      .set("x-organization-id", "66666666-6666-4666-8666-666666666666");

    expect(response.status).toBe(403);
    expect(mocks.organizationFilters).toHaveLength(0);
  });
});
