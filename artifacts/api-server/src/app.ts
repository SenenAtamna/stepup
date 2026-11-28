import express, { type Express, type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "./lib/db-error";
import { sentryRequestHandler, sentryTracingHandler, sentryErrorHandler } from "./lib/sentry";
import { metricsMiddleware } from "./lib/metrics";

const app: Express = express();

// Sentry request handler must be the first middleware
app.use(sentryRequestHandler());

// Sentry tracing handler for performance monitoring
app.use(sentryTracingHandler());

// Prometheus metrics middleware
app.use(metricsMiddleware());

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          // Record route shape but never a child, cycle, session, or document UUID.
          url: req.url?.split("?")[0].replace(
            /[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/giu,
            ":id",
          ),
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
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
  if (isDbConnectionError(err)) {
    logger.warn({ err }, "[app] DB connection error — returning 503");
    return res.status(503).json({
      error: DB_UNAVAILABLE_HEBREW,
      code: "db_unavailable",
    });
  }

  logger.error({ err }, "[app] Unhandled error");
  const message =
    err instanceof Error ? err.message : "שגיאה פנימית בשרת";
  return res.status(500).json({ error: message });
});

export default app;
