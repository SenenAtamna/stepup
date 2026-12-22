import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
  record: vi.fn(),
  reset: vi.fn(),
}));

vi.mock("../src/lib/system-alerts", () => ({
  recordSystemAlert: fixtures.record,
  resetSystemAlertsForTests: fixtures.reset,
}));

import {
  classifyAiGenerationFailure,
  recordAiGenerationFailureAlert,
  resetAiFailureAlertRateLimitForTests,
} from "../src/lib/ai-failure-alerts";

describe("AI generation failure alerts", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "development");
    fixtures.record.mockReset().mockResolvedValue(true);
    fixtures.reset.mockReset();
    resetAiFailureAlertRateLimitForTests();
  });

  afterEach(() => {
    resetAiFailureAlertRateLimitForTests();
    vi.unstubAllEnvs();
  });

  it("passes only safe technical metadata to the central reporter", async () => {
    const recorded = await recordAiGenerationFailureAlert({
      taskType: "organization_parent_update",
      model: "gpt-6-luna",
      statusCode: 503,
      errorCode: "provider_unavailable",
      usedFallback: true,
    });

    expect(recorded).toBe(true);
    expect(fixtures.record).toHaveBeenCalledWith({
      category: "ai",
      taskType: "organization_parent_update",
      route: "/api/school-clinic/children/:childId/reports",
      model: "gpt-6-luna",
      statusCode: 503,
      errorCode: "provider_unavailable",
      usedFallback: true,
    });
  });

  it("throttles repeated failures but preserves fallback events", async () => {
    const event = {
      taskType: "initial_iep",
      model: "gpt-6-luna",
      statusCode: 503,
      errorCode: "provider_unavailable",
      usedFallback: false,
    };
    await recordAiGenerationFailureAlert(event);
    await recordAiGenerationFailureAlert(event);
    await recordAiGenerationFailureAlert({ ...event, statusCode: 200, usedFallback: true });
    expect(fixtures.record).toHaveBeenCalledTimes(3);
    expect(fixtures.record.mock.calls[2]?.[0]).toMatchObject({
      statusCode: 200,
      usedFallback: true,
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
      expect(fixtures.record).not.toHaveBeenCalled();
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
    expect(fixtures.record).not.toHaveBeenCalled();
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
    expect(fixtures.record.mock.calls[0]?.[0]).toMatchObject({
      model: null,
      statusCode: 500,
      errorCode: "session_evidence_unavailable",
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
