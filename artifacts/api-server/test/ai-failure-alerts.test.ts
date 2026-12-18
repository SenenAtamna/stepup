import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
  insert: vi.fn(),
  from: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    from: (table: string) => {
      fixtures.from(table);
      return { insert: fixtures.insert };
    },
  })),
}));

import {
  classifyAiGenerationFailure,
  recordAiGenerationFailureAlert,
  resetAiFailureAlertRateLimitForTests,
} from "../src/lib/ai-failure-alerts";

describe("AI generation failure alerts", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VITE_SUPABASE_URL", "https://fixture.invalid");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-service-role");
    fixtures.insert.mockReset().mockResolvedValue({ error: null });
    fixtures.from.mockReset();
    resetAiFailureAlertRateLimitForTests();
  });

  afterEach(() => {
    resetAiFailureAlertRateLimitForTests();
    vi.unstubAllEnvs();
  });

  it("stores only allowlisted technical metadata and no target identity", async () => {
    const recorded = await recordAiGenerationFailureAlert({
      taskType: "organization_parent_update",
      model: "gpt-6-luna",
      statusCode: 503,
      errorCode: "provider_unavailable",
      usedFallback: true,
    });

    expect(recorded).toBe(true);
    expect(fixtures.from).toHaveBeenCalledWith("audit_log");
    const row = fixtures.insert.mock.calls[0]?.[0];
    expect(row).toMatchObject({
      admin_id: null,
      action: "ai_generation_failure",
      target_type: "ai_generation",
      target_id: null,
      details: {
        task_type: "organization_parent_update",
        route: "/api/school-clinic/children/:childId/reports",
        model: "gpt-6-luna",
        status_code: 503,
        error_code: "provider_unavailable",
        used_fallback: true,
      },
    });
    expect(Object.keys(row.details).sort()).toEqual([
      "error_code",
      "model",
      "route",
      "status_code",
      "task_type",
      "used_fallback",
    ]);
    expect(JSON.stringify(row)).not.toMatch(/prompt|clinical|child name|user text/i);
  });

  it("throttles repeated failures but preserves fallback events", async () => {
    const event = {
      taskType: "initial_iep",
      model: "gpt-6-luna",
      statusCode: 503,
      errorCode: "provider_unavailable",
      usedFallback: false,
    };
    expect(await recordAiGenerationFailureAlert(event)).toBe(true);
    expect(await recordAiGenerationFailureAlert(event)).toBe(false);
    expect(await recordAiGenerationFailureAlert({ ...event, statusCode: 200, usedFallback: true })).toBe(true);
    expect(fixtures.insert).toHaveBeenCalledTimes(2);
    expect(fixtures.insert.mock.calls[1]?.[0]).toMatchObject({
      details: { status_code: 200, used_fallback: true },
    });
  });

  it.each([400, 401, 403, 404, 409, 422, 429])(
    "does not record an AI failure alert for HTTP %i",
    async (statusCode) => {
      const recorded = await recordAiGenerationFailureAlert({
        taskType: "annual_work_plan",
        model: "gpt-6-luna",
        statusCode,
        errorCode: "child_profile_incomplete",
        usedFallback: false,
      });

      expect(recorded).toBe(false);
      expect(fixtures.insert).not.toHaveBeenCalled();
    },
  );

  it.each([
    "child_profile_incomplete",
    "approved_goal_required",
    "session_preparation_profile_incomplete",
    "child_access_denied",
  ])("does not record a business prerequisite code: %s", async (errorCode) => {
    const recorded = await recordAiGenerationFailureAlert({
      taskType: "annual_work_plan",
      model: "gpt-6-luna",
      statusCode: 503,
      errorCode,
      usedFallback: false,
    });

    expect(recorded).toBe(false);
    expect(fixtures.insert).not.toHaveBeenCalled();
  });

  it("preserves a nullable model and the original server status in alert metadata", async () => {
    const recorded = await recordAiGenerationFailureAlert({
      taskType: "session_preparation",
      model: null,
      statusCode: 500,
      errorCode: "session_evidence_unavailable",
      usedFallback: false,
    });

    expect(recorded).toBe(true);
    expect(fixtures.insert.mock.calls[0]?.[0]).toMatchObject({
      details: {
        model: null,
        status_code: 500,
        error_code: "session_evidence_unavailable",
      },
    });
  });

  it("maps provider timeouts, invalid output, and upstream 4xx to safe API statuses", () => {
    expect(classifyAiGenerationFailure({ name: "AbortError" })).toEqual({
      statusCode: 503,
      errorCode: "ai_timeout",
    });
    expect(classifyAiGenerationFailure(new Error("JSON validation failed"))).toEqual({
      statusCode: 502,
      errorCode: "invalid_model_output",
    });
    expect(classifyAiGenerationFailure({ status: 400, code: "UNSUPPORTED_MODEL" })).toEqual({
      statusCode: 502,
      errorCode: "unsupported_model",
    });
  });
});
