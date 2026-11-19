import "./load-env";
import { initSentry } from "./lib/sentry";

// Initialize Sentry first, before any other imports
initSentry();

import { createClient } from "@supabase/supabase-js";
import app from "./app";
import { logger } from "./lib/logger";
import { runSyncAllProfiles } from "./routes/admin-subscription";
import { resumeIncompleteGenerationJobs } from "./routes/smart-content";
import { resumeDocumentDeliveries } from "./lib/document-deliveries";
import { resumeOrganizationDocumentDeliveries } from "./lib/organization-document-deliveries";
import { resumeOrganizationEcologicalDeliveries } from "./lib/organization-ecological-deliveries";
import { enforcePermanentFreePolicy, runStartupLegacyTrialMigration } from "./lib/invite-user";
import { runDailyTherapistBriefings } from "./lib/daily-briefing";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");

  const supabaseUrl = process.env.VITE_SUPABASE_URL ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (supabaseUrl && serviceRoleKey) {
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    Promise.all([
      runStartupLegacyTrialMigration(admin),
      enforcePermanentFreePolicy(admin),
    ])
      .then(([migration]) => logger.info({
        normalizedLegacyTrials: migration.changedCount,
        legacyTrialScopeCount: migration.profileIds.length,
      }, "enforced permanent free policy"))
      .catch((err) => {
        logger.warn({ err }, "startup permanent free policy enforcement failed (non-fatal)");
      });
    if (process.env.NODE_ENV === "production") {
      const runDailyBriefingTick = () => {
        runDailyTherapistBriefings(admin)
          .then((result) => {
            if (result.processed > 0) {
              logger.info(result, "[daily-briefing] scheduler run completed");
            }
          })
          .catch((err) => logger.error({ err }, "[daily-briefing] scheduler run failed"));
      };
      runDailyBriefingTick();
      setInterval(runDailyBriefingTick, 60_000).unref();
    }
  }

  // On startup, sync auth-ban flags for all profiles so existing blocked
  // users (expired/cancelled) lose Supabase direct access even if they were
  // set before this feature was deployed. Runs asynchronously; does not block
  // request handling. Disposable browser-smoke servers share the isolated test
  // project with integration tests, so their sync must not mutate those tests'
  // users.
  const disableAuthBanSync =
    process.env.NODE_ENV !== "production" &&
    process.env.DISABLE_AUTH_BAN_SYNC === "1";
  if (disableAuthBanSync) {
    logger.info("Skipping auth-ban sync for the isolated browser-smoke server");
  } else {
    runSyncAllProfiles().catch((err) => {
      logger.warn({ err }, "startup sync-blocked-users failed (non-fatal)");
    });
    setInterval(() => {
      runSyncAllProfiles().catch((err) => logger.warn({ err }, "subscription sync failed"));
    }, 5 * 60_000).unref();
  }
  resumeIncompleteGenerationJobs().catch((err) => {
    logger.warn({ err }, "startup resume generation jobs failed (non-fatal)");
  });
  const disableDeliveryRecoveryForBrowserSmoke =
    process.env.NODE_ENV !== "production" &&
    process.env.EMAIL_DELIVERY_TEST_MODE === "1" &&
    process.env.DISABLE_DOCUMENT_DELIVERY_RECOVERY === "1";
  if (!disableDeliveryRecoveryForBrowserSmoke) {
    resumeDocumentDeliveries().catch((err) => {
      logger.warn({ err }, "startup resume document deliveries failed (non-fatal)");
    });
    resumeOrganizationDocumentDeliveries().catch((err) => {
      logger.warn({ err }, "startup resume organization document deliveries failed (non-fatal)");
    });
    resumeOrganizationEcologicalDeliveries().catch((err) => {
      logger.warn({ err }, "startup resume ecological document deliveries failed (non-fatal)");
    });
    setInterval(() => {
      resumeOrganizationDocumentDeliveries().catch((err) => logger.warn({ err }, "resume organization document deliveries failed"));
    }, 60_000).unref();
    setInterval(() => {
      resumeOrganizationEcologicalDeliveries().catch((err) => logger.warn({ err }, "resume ecological document deliveries failed"));
    }, 60_000).unref();
    setInterval(() => {
      resumeDocumentDeliveries().catch((err) => logger.warn({ err }, "resume document deliveries failed"));
    }, 60_000).unref();
  }
});
