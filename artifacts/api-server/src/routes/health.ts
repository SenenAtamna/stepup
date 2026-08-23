import { Router, type IRouter } from "express";
import { HealthCheckResponse } from "@workspace/api-zod";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";

const router: IRouter = Router();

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

export default router;
