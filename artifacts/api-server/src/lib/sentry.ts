import * as Sentry from "@sentry/node";
import { nodeProfilingIntegration } from "@sentry/profiling-node";
import { logger } from "./logger";

const SENSITIVE_FIELD_PATTERN =
  /authorization|cookie|password|secret|token|api.?key|email|phone|mobile|id.?number|child|patient|guardian|diagnosis|clinical|session|goal|note|prompt|content|transcript|address|birth|dob|school|(?:first|last|full|display|guardian|child|patient|therapist|staff|caregiver).?name|organization.?id|user.?id/i;
const SAFE_CONTEXT_NAMES = new Set(["app", "device", "os", "runtime"]);
const SAFE_TAG_NAMES = new Set([
  "environment",
  "http.method",
  "http.status_code",
  "release",
  "segment",
]);

function redactIdentifiers(value: string): string {
  return value
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[REDACTED]")
    .replace(/\b(?:\+?\d[\d\s().-]{7,}\d)\b/g, "[REDACTED]")
    .replace(/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, "[REDACTED]");
}

function sanitizeSensitiveData(
  value: any,
  key = "",
  seen = new WeakSet<object>(),
): any {
  if (SENSITIVE_FIELD_PATTERN.test(key)) return "[REDACTED]";
  if (typeof value === "string") return redactIdentifiers(value);
  if (Array.isArray(value)) {
    if (seen.has(value)) return "[CIRCULAR]";
    seen.add(value);
    return value.map((item) => sanitizeSensitiveData(item, "", seen));
  }
  if (value && typeof value === "object") {
    if (seen.has(value)) return "[CIRCULAR]";
    seen.add(value);
    return Object.fromEntries(
      Object.entries(value).map(([childKey, childValue]) => [
        childKey,
        sanitizeSensitiveData(childValue, childKey, seen),
      ]),
    );
  }
  return value;
}

/**
 * Keep useful technical error metadata while removing user- and child-provided
 * content before an event or transaction is sent to Sentry.
 */
export function sanitizeSentryEvent(event: any): any {
  if (event.message) event.message = "[REDACTED]";

  if (event.logentry) {
    event.logentry = {
      ...(typeof event.logentry.level === "string"
        ? { level: event.logentry.level }
        : {}),
      message: "[REDACTED]",
      ...(event.logentry.formatted ? { formatted: "[REDACTED]" } : {}),
    };
  }

  if (event.exception?.values) {
    event.exception.values = event.exception.values.map((exception: any) => {
      const sanitizedException = { ...exception, value: "[REDACTED]" };
      if (exception.stacktrace?.frames) {
        sanitizedException.stacktrace = {
          ...exception.stacktrace,
          frames: exception.stacktrace.frames.map((frame: any) => {
            const sanitizedFrame = sanitizeSensitiveData(frame);
            delete sanitizedFrame.vars;
            delete sanitizedFrame.pre_context;
            delete sanitizedFrame.context_line;
            delete sanitizedFrame.post_context;
            return sanitizedFrame;
          }),
        };
      }
      return sanitizedException;
    });
  }

  if (event.request) {
    const method =
      typeof event.request.method === "string"
        ? event.request.method.replace(/[^A-Z]/gi, "").slice(0, 10)
        : undefined;
    event.request = method ? { method } : {};
  }

  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs.map((breadcrumb: any) => ({
      ...(typeof breadcrumb.timestamp === "number"
        ? { timestamp: breadcrumb.timestamp }
        : {}),
      ...(typeof breadcrumb.type === "string" ? { type: breadcrumb.type } : {}),
      ...(typeof breadcrumb.level === "string" ? { level: breadcrumb.level } : {}),
      ...(typeof breadcrumb.category === "string" &&
      /^[a-z0-9_.:-]{1,64}$/i.test(breadcrumb.category)
        ? { category: breadcrumb.category }
        : {}),
    }));
  }

  if (event.spans) {
    event.spans = event.spans.map((span: any) => {
      const {
        trace_id,
        span_id,
        parent_span_id,
        start_timestamp,
        timestamp,
        op,
        status,
        origin,
      } = span;
      return {
        ...(trace_id ? { trace_id } : {}),
        ...(span_id ? { span_id } : {}),
        ...(parent_span_id ? { parent_span_id } : {}),
        ...(typeof start_timestamp === "number" ? { start_timestamp } : {}),
        ...(typeof timestamp === "number" ? { timestamp } : {}),
        ...(typeof op === "string" ? { op } : {}),
        ...(typeof status === "string" ? { status } : {}),
        ...(typeof origin === "string" ? { origin } : {}),
      };
    });
  }

  if (event.user) {
    const segment = ["admin", "therapist"].includes(event.user.segment)
      ? event.user.segment
      : undefined;
    event.user = segment ? { segment } : undefined;
  }

  if (event.contexts) {
    event.contexts = Object.fromEntries(
      Object.entries(event.contexts)
        .filter(([name]) => SAFE_CONTEXT_NAMES.has(name))
        .map(([name, context]) => [name, sanitizeSensitiveData(context, name)]),
    );
  }

  if (event.tags) {
    event.tags = Object.fromEntries(
      Object.entries(event.tags)
        .filter(([name]) => SAFE_TAG_NAMES.has(name))
        .map(([name, tagValue]) => [name, sanitizeSensitiveData(tagValue, name)]),
    );
  }

  if (typeof event.transaction === "string") {
    const method = /^(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\b/i.exec(
      event.transaction,
    )?.[1];
    event.transaction = method ? `${method.toUpperCase()} [route]` : "[route]";
  }

  delete event.extra;
  delete event.fingerprint;
  return event;
}

/**
 * Initialize Sentry error tracking and performance monitoring.
 * 
 * Configuration via environment variables:
 * - SENTRY_DSN: Required for Sentry to be enabled
 * - NODE_ENV: Determines environment tag (production/staging/development)
 * - npm_package_version: Automatically set by Node, used for release tracking
 */
export function initSentry() {
  const dsn = process.env.SENTRY_DSN;

  if (!dsn) {
    logger.info("Sentry DSN not configured, error tracking disabled");
    return;
  }

  const environment = process.env.NODE_ENV || "development";
  const release = process.env.npm_package_version || "0.0.0";

  Sentry.init({
    dsn,
    environment,
    release: `stepup-api@${release}`,

    // Performance Monitoring
    tracesSampleRate: environment === "production" ? 0.1 : 1.0, // 10% in production, 100% in dev

    // Profiling
    profileSessionSampleRate: environment === "production" ? 0.1 : 1.0,
    integrations: [
      nodeProfilingIntegration(),
    ],

    beforeSend: (event) => sanitizeSentryEvent(event),
    beforeSendTransaction: (event) => sanitizeSentryEvent(event),

    // Ignore common non-error exceptions
    ignoreErrors: [
      // Browser/network errors that aren't actionable
      "NetworkError",
      "Network request failed",
      "Failed to fetch",
      
      // Expected validation errors (handled by application)
      "ValidationError",
      "ZodError",
    ],
  });

  logger.info({
    environment,
    release,
    tracesSampleRate: Sentry.getClient()?.getOptions().tracesSampleRate,
  }, "Sentry initialized");
}

/**
 * Set user context for error tracking.
 * Call this after authentication to associate errors with users.
 * 
 * @param userId - Therapist ID from database
 * @param isAdmin - Whether user has admin privileges
 * @param organizationId - Optional organization context
 */
export function setSentryUser(
  userId: string,
  isAdmin: boolean,
  organizationId?: string,
) {
  Sentry.setUser({
    id: userId,
    // Don't send email/name to respect privacy
    segment: isAdmin ? "admin" : "therapist",
  });

  if (organizationId) {
    Sentry.setTag("organization_id", organizationId);
  }
}

/**
 * Clear user context (e.g., on logout or error).
 */
export function clearSentryUser() {
  Sentry.setUser(null);
}

/**
 * Capture an exception with additional context.
 * 
 * @param error - The error to capture
 * @param context - Additional context (e.g., "ai_generation", "pdf_export")
 * @param extras - Extra data to attach to the error
 */
export function captureException(
  error: Error | unknown,
  context?: string,
  extras?: Record<string, unknown>,
) {
  Sentry.withScope((scope) => {
    if (context) {
      scope.setTag("context", context);
    }

    if (extras) {
      scope.setExtras(sanitizeSensitiveData(extras));
    }

    Sentry.captureException(error);
  });
}

/**
 * Manually capture a message (for non-error important events).
 * 
 * @param message - The message to capture
 * @param level - Severity level
 */
export function captureMessage(
  message: string,
  level: "info" | "warning" | "error" = "info",
) {
  Sentry.captureMessage(message, level);
}

/**
 * Create a Sentry span for performance tracking.
 * Useful for tracking AI generation, document creation, etc.
 * 
 * @param name - Span name (e.g., "ai.generate_iep")
 * @param op - Operation type (e.g., "http.server", "ai.generation")
 * @param callback - Function to execute within the span
 */
export async function withSpan<T>(
  name: string,
  op: string,
  callback: () => Promise<T>,
): Promise<T> {
  return await Sentry.startSpan({ name, op }, callback);
}

/**
 * Express error handler middleware.
 * Must be registered BEFORE other error handlers.
 */
export function sentryErrorHandler() {
  return (err: any, req: any, res: any, next: any) => {
    Sentry.captureException(err);
    next(err);
  };
}

/**
 * Express request handler middleware.
 * Must be registered as FIRST middleware.
 */
export function sentryRequestHandler() {
  return (req: any, res: any, next: any) => {
    // Start a span for this request
    Sentry.startSpan(
      {
        name: `${req.method} ${req.path}`,
        op: "http.server",
      },
      () => {
        next();
      },
    );
  };
}

/**
 * Express tracing middleware for performance monitoring.
 * Register after requestHandler but before routes.
 */
export function sentryTracingHandler() {
  // In Sentry v8+, tracing is handled automatically by startSpan
  return (req: any, res: any, next: any) => next();
}
