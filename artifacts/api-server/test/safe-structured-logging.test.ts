import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import {
  emitSafeRequestEvent,
  normalizedRouteFor,
  safeErrorSerializer,
  safeHttpLogRecord,
  safeRequestLogFields,
} from "../src/lib/safe-structured-logging";

function makeRequest(overrides: Record<string, unknown> = {}): Request {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    method: "POST",
    baseUrl: "/api",
    route: { path: "/children/:childId/annual-plan" },
    originalUrl: "/api/children/private-child-id/annual-plan?email=private@example.test",
    headers: { authorization: "Bearer private-token" },
    body: { childName: "private child name" },
    query: { email: "private@example.test" },
    ...overrides,
  } as unknown as Request;
}

describe("safe structured logging", () => {
  it("logs only a normalized matched route and approved request fields", () => {
    const req = makeRequest();
    const fields = safeRequestLogFields(req, {
      event: "annual_plan.generate_failed",
      stage: "ai_core",
      statusCode: 503,
      errorCode: "annual_work_plan_generation_failed",
      durationMs: 21.6,
    });
    const serialized = JSON.stringify(fields);

    expect(normalizedRouteFor(req)).toBe("/api/children/:childId/annual-plan");
    expect(fields).toMatchObject({
      requestId: req.id,
      event: "annual_plan.generate_failed",
      method: "POST",
      route: "/api/children/:childId/annual-plan",
      stage: "ai_core",
      statusCode: 503,
      errorCode: "annual_work_plan_generation_failed",
      durationMs: 22,
    });
    expect(serialized).not.toContain("private-child-id");
    expect(serialized).not.toContain("private@example.test");
    expect(serialized).not.toContain("private-token");
    expect(serialized).not.toContain("private child name");
  });

  it("collapses unmatched paths and removes raw error text from serialized errors", () => {
    const req = makeRequest({ route: undefined });
    expect(normalizedRouteFor(req)).toBe("/api/:unmatched");

    const error = new Error("private@example.test private child name Bearer private-token");
    Object.assign(error, { code: "23505" });
    const serialized = JSON.stringify(safeErrorSerializer(error));
    expect(serialized).toBe('{"type":"Error","code":"23505"}');
    expect(serialized).not.toContain("private@example.test");
    expect(serialized).not.toContain("private child name");
    expect(serialized).not.toContain("private-token");
  });

  it("records safe HTTP failure fields and never lets a logging failure escape", () => {
    const req = makeRequest();
    const record = safeHttpLogRecord(req, { statusCode: 500 } as Response, "http.request_error", 4);
    expect(record).toMatchObject({
      event: "http.request_error",
      route: "/api/children/:childId/annual-plan",
      statusCode: 500,
      errorCode: "http_5xx",
      durationMs: 4,
    });

    const info = vi.fn(() => {
      throw new Error("logging backend unavailable");
    });
    const requestWithFailingLogger = makeRequest({ log: { info } });
    expect(() => emitSafeRequestEvent(requestWithFailingLogger, "annual_plan.save_failed", {
      stage: "persistence",
      statusCode: 503,
      errorCode: "23503",
    })).not.toThrow();
    expect(info).toHaveBeenCalledOnce();
  });
});
