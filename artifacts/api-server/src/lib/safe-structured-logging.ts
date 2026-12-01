import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";

export type SafeTelemetryEvent =
  | "http.request_completed"
  | "http.request_error"
  | "annual_plan.opened"
  | "annual_plan.generate_started"
  | "annual_plan.generate_succeeded"
  | "annual_plan.generate_failed"
  | "annual_plan.save_succeeded"
  | "annual_plan.save_failed";

export type SafeTelemetryStage =
  | "http_response"
  | "request_received"
  | "request_validation"
  | "authentication"
  | "subscription_access"
  | "child_profile"
  | "profession"
  | "active_plan_lookup"
  | "approved_goals"
  | "ai_core"
  | "ai_activities"
  | "normalization"
  | "persistence"
  | "document_export"
  | "response_validation"
  | "completed"
  | "load";

const SAFE_STAGES = new Set<SafeTelemetryStage>([
  "http_response",
  "request_received",
  "request_validation",
  "authentication",
  "subscription_access",
  "child_profile",
  "profession",
  "active_plan_lookup",
  "approved_goals",
  "ai_core",
  "ai_activities",
  "normalization",
  "persistence",
  "document_export",
  "response_validation",
  "completed",
  "load",
]);

const SAFE_ERROR_CODES = new Set([
  "unclassified",
  "db_connection_error",
  "http_4xx",
  "http_5xx",
  "annual_plan_validation_failed",
  "annual_work_plan_session_outline_invalid",
  "annual_work_plan_core_output_invalid",
  "annual_work_plan_activity_output_invalid",
  "annual_work_plan_output_invalid",
  "annual_work_plan_response_invalid",
  "annual_work_plan_schema_unavailable",
  "annual_work_plan_persistence_failed",
  "annual_work_plan_generation_failed",
  "adaptive_annual_plan_save_failed",
]);

const SAFE_NODE_ERROR_CODES = new Set([
  "ECONNABORTED",
  "ECONNREFUSED",
  "ECONNRESET",
  "EAI_AGAIN",
  "ENETUNREACH",
  "ENOTFOUND",
  "ETIMEDOUT",
]);

const requestStartedAt = new WeakMap<object, number>();
const fallbackRequestIds = new WeakMap<object, string>();

export function markSafeRequestStarted(req: Request): void {
  requestStartedAt.set(req, Date.now());
}

function requestIdFor(req: Request): string {
  const id = (req as Request & { id?: unknown }).id;
  if (typeof id === "string" && /^[0-9a-f-]{36}$/iu.test(id)) return id;
  const existing = fallbackRequestIds.get(req);
  if (existing) return existing;
  const idValue = randomUUID();
  fallbackRequestIds.set(req, idValue);
  return idValue;
}

/**
 * Uses Express's matched route template, never the raw URL. Unknown routes are
 * intentionally collapsed so a user-controlled path segment cannot enter logs.
 */
export function normalizedRouteFor(req: Request): string {
  const routePath = req.route?.path;
  const localPath = typeof routePath === "string" && routePath.startsWith("/")
    ? routePath
    : undefined;
  if (!localPath) return "/api/:unmatched";
  const staticPrefix = req.baseUrl === "/api" || req.baseUrl.startsWith("/api/")
    ? "/api"
    : "/api";
  return `${staticPrefix}${localPath
    .split("/")
    .map((segment) => segment.startsWith(":")
      ? `:${segment.slice(1).replace(/[^A-Za-z0-9_].*$/u, "") || "param"}`
      : segment)
    .join("/")}`;
}

function safeDurationMs(req: Request, supplied?: number): number | undefined {
  const elapsed = supplied ?? (
    requestStartedAt.has(req) ? Date.now() - (requestStartedAt.get(req) as number) : undefined
  );
  return typeof elapsed === "number" && Number.isFinite(elapsed)
    ? Math.max(0, Math.min(Math.round(elapsed), 86_400_000))
    : undefined;
}

function safeStatusCode(statusCode: unknown): number | undefined {
  return typeof statusCode === "number" && Number.isInteger(statusCode) && statusCode >= 100 && statusCode <= 599
    ? statusCode
    : undefined;
}

export function safeErrorCode(value: unknown, fallback = "unclassified"): string {
  if (typeof value !== "string") return fallback;
  const code = value.trim();
  if (/^[0-9A-Z]{5}$/u.test(code) || SAFE_NODE_ERROR_CODES.has(code) || SAFE_ERROR_CODES.has(code)) {
    return code;
  }
  return fallback;
}

export function safeErrorCodeFrom(error: unknown, fallback: string): string {
  if (!error || typeof error !== "object") return safeErrorCode(fallback, "unclassified");
  const code = (error as { code?: unknown }).code;
  if (typeof code === "string") {
    const normalizedCode = safeErrorCode(code, "");
    if (normalizedCode) return normalizedCode;
  }
  const message = (error as { message?: unknown }).message;
  if (typeof message === "string") {
    const normalizedMessage = safeErrorCode(message, "");
    if (normalizedMessage) return normalizedMessage;
  }
  return safeErrorCode(fallback, "unclassified");
}

export function safeErrorType(error: unknown): string {
  if (!error || typeof error !== "object") return "Error";
  const name = (error as { name?: unknown }).name;
  return typeof name === "string" && ["Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError"].includes(name)
    ? name
    : "Error";
}

export function safeErrorSerializer(error: unknown): Record<string, string> {
  return {
    type: safeErrorType(error),
    code: safeErrorCodeFrom(error, "unclassified"),
  };
}

export function safeRequestLogFields(
  req: Request,
  options: {
    event: SafeTelemetryEvent;
    stage?: SafeTelemetryStage;
    statusCode?: number;
    errorCode?: string;
    durationMs?: number;
  },
): Record<string, string | number> {
  const fields: Record<string, string | number> = {
    requestId: requestIdFor(req),
    event: options.event,
    method: /^[A-Z]{3,10}$/u.test(req.method) ? req.method : "OTHER",
    route: normalizedRouteFor(req),
  };
  if (options.stage && SAFE_STAGES.has(options.stage)) fields.stage = options.stage;
  const statusCode = safeStatusCode(options.statusCode);
  if (statusCode !== undefined) fields.statusCode = statusCode;
  if (options.errorCode) fields.errorCode = safeErrorCode(options.errorCode);
  const durationMs = safeDurationMs(req, options.durationMs);
  if (durationMs !== undefined) fields.durationMs = durationMs;
  return fields;
}

export function emitSafeRequestEvent(
  req: Request,
  event: SafeTelemetryEvent,
  options: {
    stage?: SafeTelemetryStage;
    statusCode?: number;
    errorCode?: string;
    durationMs?: number;
  } = {},
): void {
  try {
    const log = (req as Request & { log?: { info?: (fields: Record<string, unknown>, message?: string) => void } }).log;
    if (typeof log?.info !== "function") return;
    log.info(safeRequestLogFields(req, { event, ...options }), event);
  } catch {
    // Telemetry must never affect a request or a save.
  }
}

export function safeHttpLogRecord(
  req: Request,
  res: Response,
  event: "http.request_completed" | "http.request_error",
  durationMs: number,
): Record<string, string | number> {
  const statusCode = safeStatusCode(res.statusCode) ?? 500;
  return safeRequestLogFields(req, {
    event,
    stage: "http_response",
    statusCode,
    ...(event === "http.request_error"
      ? { errorCode: statusCode >= 500 ? "http_5xx" : "http_4xx" }
      : {}),
    durationMs,
  });
}
