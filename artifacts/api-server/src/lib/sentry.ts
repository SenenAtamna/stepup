import * as Sentry from "@sentry/node";
import { nodeProfilingIntegration } from "@sentry/profiling-node";
import { logger } from "./logger";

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

    // Scrub sensitive data before sending to Sentry
    beforeSend(event, hint) {
      // Redact PHI and sensitive data
      if (event.request) {
        // Remove auth tokens
        if (event.request.headers) {
          delete event.request.headers.authorization;
          delete event.request.headers.cookie;
        }

        // Redact sensitive query params
        if (event.request.query_string && typeof event.request.query_string === "string") {
          event.request.query_string = event.request.query_string
            .replace(/token=[^&]+/g, "token=REDACTED")
            .replace(/key=[^&]+/g, "key=REDACTED");
        }
      }

      // Redact sensitive data from breadcrumbs
      if (event.breadcrumbs) {
        event.breadcrumbs = event.breadcrumbs.map((breadcrumb) => {
          if (breadcrumb.data) {
            const redacted = { ...breadcrumb.data };
            
            // Redact common PHI fields
            const sensitiveFields = [
              "email",
              "phone",
              "id_number",
              "child_name",
              "guardian_name",
              "diagnosis",
              "session_notes",
              "password",
              "token",
              "api_key",
            ];

            sensitiveFields.forEach((field) => {
              if (field in redacted) {
                redacted[field] = "[REDACTED]";
              }
            });

            return { ...breadcrumb, data: redacted };
          }
          return breadcrumb;
        });
      }

      // Redact sensitive context data
      if (event.contexts && event.contexts.user) {
        const user = event.contexts.user;
        if (user.email) {
          user.email = `user-${user.id || "unknown"}@redacted.local`;
        }
        if (user.ip_address) {
          user.ip_address = "[REDACTED]";
        }
      }

      return event;
    },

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
      // Redact sensitive fields from extras
      const sanitized = { ...extras };
      const sensitiveFields = [
        "email",
        "phone",
        "id_number",
        "child_name",
        "session_content",
        "api_key",
        "token",
      ];

      sensitiveFields.forEach((field) => {
        if (field in sanitized) {
          sanitized[field] = "[REDACTED]";
        }
      });

      scope.setExtras(sanitized);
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
