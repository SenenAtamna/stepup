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
    const { pingOpenAI, isOpenAIConfigured, getOpenAIFastModel } = await import(
      "@workspace/integrations-openai-ai-server"
    );
    if (!isOpenAIConfigured()) {
      return res.status(503).json({
        status: "unavailable",
        message: "AI_INTEGRATIONS_OPENAI_API_KEY is not set",
      });
    }
    const ping = await pingOpenAI(true);
    if (!ping.ok) {
      return res.status(503).json({
        status: "unavailable",
        error: ping.error,
        latencyMs: ping.latencyMs,
        model: getOpenAIFastModel(),
      });
    }
    return res.json({
      status: "ok",
      latencyMs: ping.latencyMs,
      model: ping.model,
    });
  } catch (err) {
    return res.status(503).json({
      status: "unavailable",
      error: err instanceof Error ? err.message : String(err),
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
    return { status: "error", error: "Unexpected response" };
  } catch (error) {
    return {
      status: "error",
      latency_ms: Date.now() - start,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

async function checkSupabaseAuth(): Promise<HealthCheck> {
  const start = Date.now();
  try {
    const supabaseUrl = process.env.VITE_SUPABASE_URL;
    const anonKey = process.env.VITE_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !anonKey) {
      return { status: "error", error: "Missing Supabase credentials" };
    }

    const supabase = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { error } = await supabase.auth.getSession();

    return {
      status: error ? "error" : "ok",
      latency_ms: Date.now() - start,
      error: error?.message,
    };
  } catch (error) {
    return {
      status: "error",
      latency_ms: Date.now() - start,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

async function checkSupabaseStorage(): Promise<HealthCheck> {
  const start = Date.now();
  try {
    const supabaseUrl = process.env.VITE_SUPABASE_URL;
    const anonKey = process.env.VITE_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !anonKey) {
      return { status: "error", error: "Missing Supabase credentials" };
    }

    const supabase = createClient(supabaseUrl, anonKey);
    const { error } = await supabase.storage.listBuckets();

    return {
      status: error ? "error" : "ok",
      latency_ms: Date.now() - start,
      error: error?.message,
    };
  } catch (error) {
    return {
      status: "error",
      latency_ms: Date.now() - start,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

async function checkOpenAI(): Promise<HealthCheck> {
  const start = Date.now();
  try {
    const { pingOpenAI, isOpenAIConfigured } = await import(
      "@workspace/integrations-openai-ai-server"
    );
    
    if (!isOpenAIConfigured()) {
      return { status: "ok", latency_ms: 0, error: "Not configured (optional)" };
    }

    const ping = await pingOpenAI(true);
    
    if (!ping.ok) {
      return {
        status: "error",
        latency_ms: ping.latencyMs,
        error: ping.error || "OpenAI ping failed",
      };
    }

    return {
      status: "ok",
      latency_ms: ping.latencyMs,
    };
  } catch (error) {
    return {
      status: "error",
      latency_ms: Date.now() - start,
      error: error instanceof Error ? error.message : "Unknown error",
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
