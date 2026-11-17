import { Registry, Counter, Histogram, Gauge, collectDefaultMetrics } from "prom-client";
import { pool } from "@workspace/db";
import { logger } from "./logger";

/**
 * Prometheus metrics registry for StepUp API server.
 * 
 * Exposes metrics at GET /api/metrics endpoint.
 * Compatible with Prometheus, Grafana, and other monitoring tools.
 */

// Create a custom registry
export const register = new Registry();

// Add default metrics (CPU, memory, event loop, etc.)
collectDefaultMetrics({
  register,
  prefix: "stepup_",
  labels: { app: "api-server" },
});

// ============================================================================
// HTTP Metrics
// ============================================================================

export const httpRequestsTotal = new Counter({
  name: "stepup_http_requests_total",
  help: "Total number of HTTP requests",
  labelNames: ["method", "route", "status_code"],
  registers: [register],
});

export const httpRequestDuration = new Histogram({
  name: "stepup_http_request_duration_seconds",
  help: "HTTP request duration in seconds",
  labelNames: ["method", "route"],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [register],
});

// ============================================================================
// AI Generation Metrics
// ============================================================================

export const aiGenerationRequestsTotal = new Counter({
  name: "stepup_ai_generation_requests_total",
  help: "Total number of AI generation requests",
  labelNames: ["model", "status", "content_type"],
  registers: [register],
});

export const aiGenerationDuration = new Histogram({
  name: "stepup_ai_generation_duration_seconds",
  help: "AI generation duration in seconds",
  labelNames: ["model", "content_type"],
  buckets: [1, 5, 10, 15, 30, 45, 60, 90, 120],
  registers: [register],
});

export const aiGenerationTokensTotal = new Counter({
  name: "stepup_ai_generation_tokens_total",
  help: "Total number of tokens consumed",
  labelNames: ["model", "type"], // type = prompt | completion
  registers: [register],
});

// ============================================================================
// Document Generation Metrics
// ============================================================================

export const documentGenerationTotal = new Counter({
  name: "stepup_document_generation_total",
  help: "Total number of documents generated",
  labelNames: ["format", "status"], // format = pdf | docx, status = success | error
  registers: [register],
});

export const documentGenerationDuration = new Histogram({
  name: "stepup_document_generation_duration_seconds",
  help: "Document generation duration in seconds",
  labelNames: ["format"],
  buckets: [0.1, 0.5, 1, 2, 5, 10, 15, 30],
  registers: [register],
});

// ============================================================================
// Database Metrics
// ============================================================================

export const databaseConnectionPoolSize = new Gauge({
  name: "stepup_database_connection_pool_size",
  help: "Database connection pool size",
  labelNames: ["state"], // state = total | idle | waiting
  registers: [register],
  async collect() {
    // Update pool metrics
    this.set({ state: "total" }, pool.totalCount);
    this.set({ state: "idle" }, pool.idleCount);
    this.set({ state: "waiting" }, pool.waitingCount);
  },
});

export const databaseQueryDuration = new Histogram({
  name: "stepup_database_query_duration_seconds",
  help: "Database query duration in seconds",
  labelNames: ["operation"], // operation = select | insert | update | delete
  buckets: [0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1],
  registers: [register],
});

// ============================================================================
// Business Metrics
// ============================================================================

export const activeUsersGauge = new Gauge({
  name: "stepup_active_users",
  help: "Number of active users (DAU/MAU)",
  labelNames: ["period"], // period = daily | weekly | monthly
  registers: [register],
});

export const childrenCreatedTotal = new Counter({
  name: "stepup_children_created_total",
  help: "Total number of children profiles created",
  registers: [register],
});

export const sessionsLoggedTotal = new Counter({
  name: "stepup_sessions_logged_total",
  help: "Total number of therapy sessions logged",
  registers: [register],
});

export const subscriptionsGauge = new Gauge({
  name: "stepup_subscriptions",
  help: "Number of active subscriptions by tier",
  labelNames: ["tier"], // tier = free | paid | admin
  registers: [register],
});

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Record an HTTP request.
 */
export function recordHttpRequest(
  method: string,
  route: string,
  statusCode: number,
  durationSeconds: number,
) {
  httpRequestsTotal.inc({ method, route, status_code: statusCode });
  httpRequestDuration.observe({ method, route }, durationSeconds);
}

/**
 * Record an AI generation request.
 */
export function recordAiGeneration(
  model: string,
  contentType: string,
  status: "success" | "error",
  durationSeconds: number,
  promptTokens?: number,
  completionTokens?: number,
) {
  aiGenerationRequestsTotal.inc({ model, status, content_type: contentType });
  aiGenerationDuration.observe({ model, content_type: contentType }, durationSeconds);

  if (promptTokens !== undefined) {
    aiGenerationTokensTotal.inc({ model, type: "prompt" }, promptTokens);
  }
  if (completionTokens !== undefined) {
    aiGenerationTokensTotal.inc({ model, type: "completion" }, completionTokens);
  }
}

/**
 * Record a document generation.
 */
export function recordDocumentGeneration(
  format: "pdf" | "docx",
  status: "success" | "error",
  durationSeconds: number,
) {
  documentGenerationTotal.inc({ format, status });
  documentGenerationDuration.observe({ format }, durationSeconds);
}

/**
 * Record a database query.
 */
export function recordDatabaseQuery(
  operation: "select" | "insert" | "update" | "delete",
  durationSeconds: number,
) {
  databaseQueryDuration.observe({ operation }, durationSeconds);
}

/**
 * Update business metrics (called periodically).
 */
export async function updateBusinessMetrics() {
  try {
    // This is a placeholder - in production, you'd query actual metrics
    // from the database. For now, we just log that it ran.
    logger.debug("Business metrics updated");
  } catch (error) {
    logger.error({ error }, "Failed to update business metrics");
  }
}

/**
 * Express middleware to record HTTP metrics.
 */
export function metricsMiddleware() {
  return (req: any, res: any, next: any) => {
    const start = Date.now();

    // Record response metrics when response finishes
    res.on("finish", () => {
      const duration = (Date.now() - start) / 1000;
      const route = req.route?.path || req.path || "unknown";
      recordHttpRequest(req.method, route, res.statusCode, duration);
    });

    next();
  };
}
