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
  const client = {
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: "therapist-1" } }, error: null })) },
    from: vi.fn((table: string) => {
      const filter: Record<string, unknown> = { table };
      const builder: any = {
        select: vi.fn(() => builder),
        eq: vi.fn((key: string, value: unknown) => { filter[key] = value; return builder; }),
        is: vi.fn((key: string, value: unknown) => { filter[`${key}:is`] = value; return builder; }),
        order: vi.fn(() => builder),
        limit: vi.fn(() => builder),
        maybeSingle: vi.fn(async () => {
          if (table === "children") {
            return { data: { id: "child-1", therapist_id: "therapist-1", age: 6 }, error: null };
          }
          if (table === "profiles") {
            return { data: { profession: "occupational_therapy" }, error: null };
          }
          if (table === "school_clinic_children") {
            return { data: { id: "child-1", organization_id: "org-1", age: 6 }, error: null };
          }
          if (table === "annual_work_plans") {
            filters.push(filter);
            return {
              data: {
                id: kind === "private" ? "plan-private" : "plan-org",
                scope: kind,
                organization_id: kind === "private" ? null : "org-1",
                child_id: "child-1",
                therapist_id: "therapist-1",
                profession: "occupational_therapy",
                plan_json: { overview: "נתון בדיקה" },
                updated_at: "2026-11-28T08:00:00.000Z",
              },
              error: null,
            };
          }
          return { data: null, error: null };
        }),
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
    const privateClient = createDatabase("private");
    const organizationAdmin = createDatabase("organization");
    mocks.createClient.mockReturnValue(privateClient);
    mocks.checkSubscriptionAccess.mockResolvedValue({ allowed: true });
    mocks.ensureCanDocumentChild.mockResolvedValue(true);
    mocks.authenticate.mockResolvedValue({
      organizationId: "org-1",
      user: { id: "therapist-1" },
      profile: { profession: "occupational_therapy" },
      caller: privateClient,
      admin: organizationAdmin,
    });
    process.env.VITE_SUPABASE_URL = "https://example.invalid";
    process.env.VITE_SUPABASE_ANON_KEY = "test-anon";
  });

  it("loads a private annual plan only from the private child scope", async () => {
    const app = express();
    app.use("/api", adaptiveSessionRouter);
    const response = await request(app)
      .get("/api/annual-work-plans/private/11111111-1111-4111-8111-111111111111")
      .set("Authorization", "Bearer test");

    expect(response.status).toBe(200);
    expect(response.body.plan.scope).toBe("private");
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
    app.use("/api", adaptiveSessionRouter);
    const response = await request(app)
      .get("/api/annual-work-plans/organization/11111111-1111-4111-8111-111111111111")
      .set("Authorization", "Bearer test")
      .set("x-organization-id", "org-1");

    expect(response.status).toBe(200);
    expect(response.body.plan.scope).toBe("organization");
    expect(mocks.organizationFilters).toContainEqual(expect.objectContaining({
      table: "annual_work_plans",
      scope: "organization",
      child_id: "11111111-1111-4111-8111-111111111111",
      organization_id: "org-1",
      profession: "occupational_therapy",
    }));
  });
});
