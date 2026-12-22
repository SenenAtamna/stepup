import { Router, type IRouter } from "express";
import { HealthCheckResponse } from "@workspace/api-zod";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";
import { createClient } from "@supabase/supabase-js";
import { pool } from "@workspace/db";

const router: IRouter = Router();

router.get("/", (_req, res) => {
  res.json({ status: "ok", service: "StepUp API" });
});

interface HealthCheck {
  status: "ok" | "error";
  latency_ms?: number;
  error?: string;
}

interface ComprehensiveHealthResponse {
  status: "healthy" | "degraded" | "unhealthy";
  timestamp: string;
  version: string;
  uptime_seconds: number;
  checks: {
    database: HealthCheck;
    supabase_auth: HealthCheck;
    supabase_storage: HealthCheck;
    openai: HealthCheck;
  };
}

router.get("/healthz", (_req, res) => {
  const data = HealthCheckResponse.parse({ status: "ok" });
  res.json(data);
});

router.get("/healthz/deep", async (_req, res): Promise<void> => {
  const supabaseUrl = process.env.VITE_SUPABASE_URL?.trim();
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!supabaseUrl || !anonKey) {
    res.status(503).json({
      status: "unavailable",
      message: DB_UNAVAILABLE_HEBREW,
    });
    return;
  }
  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/`, {
      method: "HEAD",
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      signal: AbortSignal.timeout(5_000),
    });
    if (response.ok || response.status === 400 || response.status === 401) {
      res.set("Cache-Control", "no-store").json({ status: "ok", checks: { supabase: "ok" } });
      return;
    }
  } catch {
    // The response intentionally contains no provider or connection details.
  }
  res.status(503).set("Cache-Control", "no-store").json({
    status: "unavailable",
    message: DB_UNAVAILABLE_HEBREW,
    checks: { supabase: "error" },
  });
});

/**
 * Deep health check: pings the Supabase REST API to verify the DB is reachable.
 * Returns 200 { status: "ok" } when healthy, or 503 { status: "unavailable",
 * message: <Hebrew> } when the project is paused / unreachable.
 *
 * The frontend polls this endpoint on the Auth page so it can surface a
 * "service is waking up" banner instead of a raw error.
 */
router.get("/healthz/db", async (_req, res) => {
  const supabaseUrl = process.env.VITE_SUPABASE_URL ?? "";
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? "";

  if (!supabaseUrl || !anonKey) {
    return res.status(503).json({
      status: "unavailable",
      message: DB_UNAVAILABLE_HEBREW,
    });
  }

  try {
    // A HEAD request to the PostgREST root is the lightest possible DB ping:
    // it exercises DNS + TLS + the Supabase proxy without returning rows.
    const response = await fetch(`${supabaseUrl}/rest/v1/`, {
      method: "HEAD",
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
      },
      signal: AbortSignal.timeout(5000), // 5 s timeout
    });

    if (response.ok || response.status === 400 || response.status === 401) {
      // 400/401 mean PostgREST is up but the bare root isn't a valid/authorized
      // query — that's fine, the DB is reachable.
      return res.json({ status: "ok" });
    }

    return res.status(503).json({
      status: "unavailable",
      message: DB_UNAVAILABLE_HEBREW,
    });
  } catch (err) {
    if (isDbConnectionError(err)) {
      return res.status(503).json({
        status: "unavailable",
        message: DB_UNAVAILABLE_HEBREW,
      });
    }
    // Unexpected non-connection error — still report unavailable to the client.
    return res.status(503).json({
      status: "unavailable",
      message: DB_UNAVAILABLE_HEBREW,
    });
  }
});

router.get("/healthz/openai", async (_req, res) => {
  try {
    const {
      pingOpenAI,
      isOpenAIConfigured,
      getOpenAIFastModel,
      getOpenAIQualityModel,
    } = await import(
      "@workspace/integrations-openai-ai-server"
    );
    if (!isOpenAIConfigured()) {
      return res.status(503).json({
        status: "unavailable",
        message: "שירות יצירת התוכן אינו זמין כרגע.",
      });
    }
    const models = [...new Set([getOpenAIFastModel(), getOpenAIQualityModel()])];
    const started = Date.now();
    const checks = await Promise.all(models.map((model) => pingOpenAI(model, true)));
    const failed = checks.find((check) => !check.ok);
    if (failed) {
      return res.status(503).json({
        status: "unavailable",
        error: "שירות יצירת התוכן אינו זמין כרגע.",
        latencyMs: Date.now() - started,
        model: failed.model,
        models: checks.map((check) => ({
          model: check.model,
          ok: check.ok,
          errorCode: check.error,
        })),
      });
    }
    return res.json({
      status: "ok",
      latencyMs: Date.now() - started,
      model: getOpenAIFastModel(),
      models: checks.map((check) => ({ model: check.model, ok: check.ok })),
    });
  } catch {
    return res.status(503).json({
      status: "unavailable",
      error: "שירות יצירת התוכן אינו זמין כרגע.",
    });
  }
});

/**
 * Comprehensive health check helper functions
 */
async function checkDatabase(): Promise<HealthCheck> {
  const start = Date.now();
  try {
    const result = await pool.query("SELECT 1 as health");
    if (result.rows[0]?.health === 1) {
      return { status: "ok", latency_ms: Date.now() - start };
    }
    return { status: "error", error: "בדיקת מסד הנתונים החזירה תשובה לא צפויה." };
  } catch {
    return {
      status: "error",
      latency_ms: Date.now() - start,
      error: "בדיקת מסד הנתונים נכשלה.",
    };
  }
}

async function checkSupabaseAuth(): Promise<HealthCheck> {
  const start = Date.now();
  try {
    const supabaseUrl = process.env.VITE_SUPABASE_URL;
    const anonKey = process.env.VITE_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !anonKey) {
      return { status: "error", error: "החיבור לשירות ההתחברות אינו זמין." };
    }

    const supabase = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { error } = await supabase.auth.getSession();

    return {
      status: error ? "error" : "ok",
      latency_ms: Date.now() - start,
      error: error ? "בדיקת שירות ההתחברות נכשלה." : undefined,
    };
  } catch {
    return {
      status: "error",
      latency_ms: Date.now() - start,
      error: "בדיקת שירות ההתחברות נכשלה.",
    };
  }
}

async function checkSupabaseStorage(): Promise<HealthCheck> {
  const start = Date.now();
  try {
    const supabaseUrl = process.env.VITE_SUPABASE_URL;
    const anonKey = process.env.VITE_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !anonKey) {
      return { status: "error", error: "החיבור לאחסון הקבצים אינו זמין." };
    }

    const supabase = createClient(supabaseUrl, anonKey);
    const { error } = await supabase.storage.listBuckets();

    return {
      status: error ? "error" : "ok",
      latency_ms: Date.now() - start,
      error: error ? "בדיקת אחסון הקבצים נכשלה." : undefined,
    };
  } catch {
    return {
      status: "error",
      latency_ms: Date.now() - start,
      error: "בדיקת אחסון הקבצים נכשלה.",
    };
  }
}

async function checkOpenAI(): Promise<HealthCheck> {
  const start = Date.now();
  try {
    const {
      pingOpenAI,
      isOpenAIConfigured,
      getOpenAIFastModel,
      getOpenAIQualityModel,
    } = await import(
      "@workspace/integrations-openai-ai-server"
    );
    
    if (!isOpenAIConfigured()) {
      return { status: "ok", latency_ms: 0, error: "Not configured (optional)" };
    }

    const models = [...new Set([getOpenAIFastModel(), getOpenAIQualityModel()])];
    const checks = await Promise.all(models.map((model) => pingOpenAI(model, true)));
    const failed = checks.find((check) => !check.ok);
    if (failed) {
      return {
        status: "error",
        latency_ms: Date.now() - start,
        error: "שירות יצירת התוכן אינו זמין כרגע.",
      };
    }

    return {
      status: "ok",
      latency_ms: Date.now() - start,
    };
  } catch {
    return {
      status: "error",
      latency_ms: Date.now() - start,
      error: "בדיקת שירות יצירת התוכן נכשלה.",
    };
  }
}

/**
 * Comprehensive health check endpoint that combines all dependency checks.
 * Returns 200 when healthy, 503 when unhealthy (critical services down).
 * Includes latency metrics, version, and uptime information.
 */
router.get("/health", async (_req, res) => {
  const [database, supabaseAuth, supabaseStorage, openai] = await Promise.all([
    checkDatabase(),
    checkSupabaseAuth(),
    checkSupabaseStorage(),
    checkOpenAI(),
  ]);

  const checks = {
    database,
    supabase_auth: supabaseAuth,
    supabase_storage: supabaseStorage,
    openai,
  };

  // Critical checks: database and Supabase services
  const criticalChecks = [database, supabaseAuth, supabaseStorage];
  const hasError = criticalChecks.some((check) => check.status === "error");
  const hasWarning = openai.status === "error";

  const status = hasError ? "unhealthy" : hasWarning ? "degraded" : "healthy";

  const response: ComprehensiveHealthResponse = {
    status,
    timestamp: new Date().toISOString(),
    version: process.env.npm_package_version || "0.0.0",
    uptime_seconds: Math.floor(process.uptime()),
    checks,
  };

  const httpStatus = status === "unhealthy" ? 503 : 200;

  res.status(httpStatus).json(response);
});

export default router;
