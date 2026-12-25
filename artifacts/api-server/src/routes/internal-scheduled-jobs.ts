import { createHash, timingSafeEqual } from "node:crypto";
import { Router, type IRouter } from "express";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isSaturdayInIsrael, runDailyTherapistBriefings } from "../lib/daily-briefing";
import { runDueAdminEmailCampaigns } from "./admin-email-messages";

const SCHEDULER_PATH = "/internal/run-scheduled-jobs";
const UNAUTHORIZED_MESSAGE = "הבקשה אינה מורשית.";
const UNAVAILABLE_MESSAGE = "שירות התזמון אינו זמין כרגע.";
const RUN_FAILED_MESSAGE = "חלק מהמשימות לא הושלמו. אפשר לנסות שוב.";

type Environment = Record<string, string | undefined>;
type DailyBriefingResult = {
  considered: number;
  processed: number;
  skipped?: true;
  reason?: "saturday_disabled";
};

type ScheduledJobDependencies = {
  env?: Environment;
  createAdminClient?: (env: Environment) => SupabaseClient | null;
  runDailyBriefings?: (admin: SupabaseClient) => Promise<DailyBriefingResult>;
  runEmailCampaigns?: (admin: SupabaseClient) => Promise<number>;
  now?: () => Date;
};

function matchesSchedulerSecret(expected: string, supplied: string): boolean {
  const expectedDigest = createHash("sha256").update(expected, "utf8").digest();
  const suppliedDigest = createHash("sha256").update(supplied, "utf8").digest();
  return timingSafeEqual(expectedDigest, suppliedDigest);
}

function createServiceClient(env: Environment): SupabaseClient | null {
  const url = env.VITE_SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) return null;

  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function safeCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.floor(value))
    : 0;
}

export function createInternalScheduledJobsRouter(
  dependencies: ScheduledJobDependencies = {},
): IRouter {
  const router: IRouter = Router();
  const env = dependencies.env ?? process.env;
  const adminClientFactory = dependencies.createAdminClient ?? createServiceClient;
  const runDailyBriefings: (admin: SupabaseClient) => Promise<DailyBriefingResult> =
    dependencies.runDailyBriefings ?? runDailyTherapistBriefings;
  const runEmailCampaigns =
    dependencies.runEmailCampaigns ?? runDueAdminEmailCampaigns;
  const now = dependencies.now ?? (() => new Date());

  router.post(SCHEDULER_PATH, async (req, res): Promise<void> => {
    const configuredSecret = env.SCHEDULER_CRON_SECRET;
    if (!configuredSecret?.trim()) {
      res.status(503).json({ error: UNAVAILABLE_MESSAGE });
      return;
    }

    const suppliedSecret = req.get("x-scheduler-secret");
    if (
      !suppliedSecret ||
      !matchesSchedulerSecret(configuredSecret, suppliedSecret)
    ) {
      res.status(401).json({ error: UNAUTHORIZED_MESSAGE });
      return;
    }

    let admin: SupabaseClient | null;
    try {
      admin = adminClientFactory(env);
    } catch {
      admin = null;
    }
    if (!admin) {
      res.status(503).json({ error: UNAVAILABLE_MESSAGE });
      return;
    }

    const dailyBriefingRun = isSaturdayInIsrael(now())
      ? Promise.resolve({
          considered: 0,
          processed: 0,
          skipped: true as const,
          reason: "saturday_disabled" as const,
        })
      : runDailyBriefings(admin);
    const [dailyBriefing, emailCampaigns] = await Promise.allSettled([
      dailyBriefingRun,
      runEmailCampaigns(admin),
    ]);

    const jobs = {
      daily_briefing: dailyBriefing.status === "fulfilled"
        ? dailyBriefing.value.skipped
          ? {
              status: "skipped",
              reason: dailyBriefing.value.reason,
              considered: safeCount(dailyBriefing.value.considered),
              processed: safeCount(dailyBriefing.value.processed),
            }
          : {
            status: "completed",
            considered: safeCount(dailyBriefing.value.considered),
            processed: safeCount(dailyBriefing.value.processed),
          }
        : {
            status: "failed",
            error: RUN_FAILED_MESSAGE,
          },
      scheduled_email_campaigns: emailCampaigns.status === "fulfilled"
        ? {
            status: "completed",
            campaigns_processed: safeCount(emailCampaigns.value),
          }
        : {
            status: "failed",
            error: RUN_FAILED_MESSAGE,
          },
    };

    if (
      dailyBriefing.status === "rejected" ||
      emailCampaigns.status === "rejected"
    ) {
      const requestLogger = (req as typeof req & {
        log?: { error?: (fields: Record<string, unknown>, message?: string) => void };
      }).log;
      try {
        if (dailyBriefing.status === "rejected") {
          requestLogger?.error?.(
            { job: "daily_briefing", errorCode: "scheduled_job_failed" },
            "[scheduler] scheduled job failed",
          );
        }
        if (emailCampaigns.status === "rejected") {
          requestLogger?.error?.(
            { job: "scheduled_email_campaigns", errorCode: "scheduled_job_failed" },
            "[scheduler] scheduled job failed",
          );
        }
      } catch {
        // Logging must not affect the scheduler response.
      }
      res.status(503).json({ status: "partial", jobs });
      return;
    }

    res.status(200).json({ status: "completed", jobs });
  });

  return router;
}

const router = createInternalScheduledJobsRouter();
export default router;
