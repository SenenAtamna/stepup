import { Router, type IRouter } from "express";
import rateLimit from "express-rate-limit";
import { requireAdmin, getAdminAuthenticatedContext } from "../middleware/auth";
import {
  recordSystemAlert,
  sendSystemAlertTestEmail,
  systemAlertExpectedErrorCodes,
} from "../lib/system-alerts";

const router: IRouter = Router();
const clientCrashLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({ error: "ניתן לדווח שוב בהמשך." });
  },
});

const clientAiTimeoutLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({ error: "ניתן לדווח שוב בהמשך." });
  },
});

router.post("/client-crashes", clientCrashLimiter, async (req, res): Promise<void> => {
  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
    ? req.body as Record<string, unknown>
    : {};
  if (
    Object.keys(body).some((key) => !["route", "boundary"].includes(key)) ||
    (body.boundary !== "app" && body.boundary !== "route")
  ) {
    res.status(400).json({ error: "דיווח התקלה אינו תקין." });
    return;
  }
  const recorded = await recordSystemAlert({
    category: "client",
    route: typeof body.route === "string" ? body.route : "application page",
    errorCode: "react_boundary_error",
  });
  res.status(202).json({ accepted: true, recorded });
});

router.post("/client-ai-timeouts", clientAiTimeoutLimiter, async (req, res): Promise<void> => {
  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body)
    ? req.body as Record<string, unknown>
    : {};
  const allowedRoutes = new Set([
    "/api/generate-smart-content",
    "/api/goal-recommendations",
    "/api/home-practice/children/:childId/suggestions",
  ]);
  if (
    Object.keys(body).some((key) => key !== "route") ||
    typeof body.route !== "string" ||
    !allowedRoutes.has(body.route)
  ) {
    res.status(400).json({ error: "דיווח התקלה אינו תקין." });
    return;
  }
  const recorded = await recordSystemAlert({
    category: "client",
    route: body.route,
    errorCode: "client_ai_request_timeout",
  });
  res.status(202).json({ accepted: true, recorded });
});

function isExpectedJobFailure(errorCode: unknown): boolean {
  return typeof errorCode === "string" &&
    (systemAlertExpectedErrorCodes.has(errorCode) || errorCode.startsWith("session_preparation_"));
}

function summarizeJobs(
  jobs: Array<{ created_at?: string; status?: string; error_code?: string | null }>,
  cutoff: number,
  now: number,
) {
  const summary = { successful: 0, prerequisites: 0, systemFailures: 0, stuck: 0 };
  for (const job of jobs) {
    const createdAt = Date.parse(job.created_at ?? "");
    if (!Number.isFinite(createdAt) || createdAt < cutoff || createdAt > now) continue;
    if (job.status === "done") summary.successful += 1;
    if (job.status === "error" && isExpectedJobFailure(job.error_code)) summary.prerequisites += 1;
    if (
      (job.status === "queued" || job.status === "running") &&
      now - createdAt >= 15 * 60_000
    ) summary.stuck += 1;
  }
  return summary;
}

router.get("/admin/system-health", requireAdmin, async (req, res): Promise<void> => {
  try {
    const { admin } = getAdminAuthenticatedContext(req);
    const now = Date.now();
    const sevenDaysAgo = new Date(now - 7 * 24 * 60 * 60_000).toISOString();
    const [{ data: jobs, error: jobsError }, { data: alerts, error: alertsError }] =
      await Promise.all([
        admin.from("ai_generation_jobs")
          .select("created_at, status, error_code")
          .gte("created_at", sevenDaysAgo)
          .limit(10_000),
        admin.from("audit_log")
          .select("created_at, action")
          .in("action", ["ai_generation_failure", "system_failure", "client_crash"])
          .gte("created_at", sevenDaysAgo)
          .limit(10_000),
      ]);
    if (jobsError || alertsError) throw new Error("system_health_data_unavailable");
    const jobRows = (jobs ?? []) as Array<{ created_at?: string; status?: string; error_code?: string | null }>;
    const alertRows = (alerts ?? []) as Array<{ created_at?: string; action?: string }>;
    const last24Hours = summarizeJobs(jobRows, now - 24 * 60 * 60_000, now);
    const last7Days = summarizeJobs(jobRows, now - 7 * 24 * 60 * 60_000, now);
    for (const alert of alertRows) {
      const createdAt = Date.parse(alert.created_at ?? "");
      if (!Number.isFinite(createdAt) || createdAt > now) continue;
      if (createdAt >= now - 24 * 60 * 60_000) last24Hours.systemFailures += 1;
      if (createdAt >= now - 7 * 24 * 60 * 60_000) last7Days.systemFailures += 1;
    }
    res.set("Cache-Control", "no-store").json({
      updatedAt: new Date(now).toISOString(),
      last24Hours,
      last7Days,
    });
  } catch {
    req.log?.warn("Admin system health summary unavailable");
    res.status(503).json({ error: "לא ניתן לטעון את תמונת בריאות המערכת כרגע." });
  }
});

router.post("/admin/system-alerts/test-email", requireAdmin, async (req, res): Promise<void> => {
  const { user } = getAdminAuthenticatedContext(req);
  const result = await sendSystemAlertTestEmail(user.id);
  if (result === "rate_limited") {
    res.setHeader("Retry-After", "300");
    res.status(429).json({ error: "אפשר לשלוח הודעת בדיקה נוספת בעוד כמה דקות." });
    return;
  }
  if (result !== "sent") {
    res.status(503).json({ error: "לא ניתן לשלוח הודעת בדיקה כרגע. בדקו את הגדרות ההתראות." });
    return;
  }
  res.json({ success: true });
});

export default router;
