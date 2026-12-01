import express, { type Express, type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "./lib/db-error";
import { sentryRequestHandler, sentryTracingHandler, sentryErrorHandler } from "./lib/sentry";
import { metricsMiddleware } from "./lib/metrics";
import { sanitizeRequestUrl } from "./lib/request-log-sanitization";
import {
  emitSafeRequestEvent,
  markSafeRequestStarted,
  safeHttpLogRecord,
  safeErrorCodeFrom,
} from "./lib/safe-structured-logging";
import { randomUUID } from "node:crypto";

const app: Express = express();

// Sentry request handler must be the first middleware
app.use(sentryRequestHandler());

// Sentry tracing handler for performance monitoring
app.use(sentryTracingHandler());

// Prometheus metrics middleware
app.use(metricsMiddleware());
app.use((req, _res, next) => {
  markSafeRequestStarted(req);
  next();
});

app.use(
  pinoHttp({
    logger,
    genReqId: () => randomUUID(),
    quietReqLogger: true,
    quietResLogger: true,
    serializers: {
      req(req) {
        return {
          requestId: req.id,
          method: req.method,
          route: sanitizeRequestUrl(req.route?.path?.toString()),
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
    customAttributeKeys: {
      responseTime: "durationMs",
    },
    customSuccessObject(req, res, value) {
      return safeHttpLogRecord(req as Request, res as Response, "http.request_completed", value.durationMs);
    },
    customErrorObject(req, res, _error, value) {
      return safeHttpLogRecord(req as Request, res as Response, "http.request_error", value.durationMs);
    },
    customSuccessMessage: () => "HTTP request completed",
    customErrorMessage: () => "HTTP request failed",
    customLogLevel: (_req, res, error) => error || res.statusCode >= 500
      ? "error"
      : res.statusCode >= 400
        ? "warn"
        : "info",
  }),
);
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get("/", (_req, res) => {
  res.json({ status: "ok", service: "StepUp API" });
});

app.use("/api", router);

// Sentry error handler must be before other error handlers
app.use(sentryErrorHandler());

/**
 * Global Express error handler.
 *
 * Catches any unhandled errors thrown inside route handlers (or passed to
 * `next(err)`).  DB / network connection failures are mapped to a 503 with a
 * friendly Hebrew message so the frontend can surface a "service is waking up"
 * banner instead of a blank screen.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const req = _req;
  if (isDbConnectionError(err)) {
    emitSafeRequestEvent(req, "http.request_error", {
      stage: "http_response",
      statusCode: 503,
      errorCode: "db_connection_error",
    });
    return res.status(503).json({
      error: DB_UNAVAILABLE_HEBREW,
      code: "db_unavailable",
    });
  }

  emitSafeRequestEvent(req, "http.request_error", {
    stage: "http_response",
    statusCode: 500,
    errorCode: safeErrorCodeFrom(err, "http_5xx"),
  });
  const message =
    err instanceof Error ? err.message : "שגיאה פנימית בשרת";
  return res.status(500).json({ error: message });
});

export default app;
