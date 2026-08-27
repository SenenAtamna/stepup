import "./load-env";
import app from "./app";
import { logger } from "./lib/logger";
import { runSyncAllProfiles } from "./routes/admin-subscription";
import { resumeIncompleteGenerationJobs } from "./routes/smart-content";
import { resumeDocumentDeliveries } from "./lib/document-deliveries";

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

  // On startup, sync auth-ban flags for all profiles so existing blocked
  // users (expired/cancelled) lose Supabase direct access even if they were
  // set before this feature was deployed. Runs asynchronously; does not block
  // request handling.
  runSyncAllProfiles().catch((err) => {
    logger.warn({ err }, "startup sync-blocked-users failed (non-fatal)");
  });
  resumeIncompleteGenerationJobs().catch((err) => {
    logger.warn({ err }, "startup resume generation jobs failed (non-fatal)");
  });
  resumeDocumentDeliveries().catch((err) => {
    logger.warn({ err }, "startup resume document deliveries failed (non-fatal)");
  });
  setInterval(() => {
    resumeDocumentDeliveries().catch((err) => logger.warn({ err }, "resume document deliveries failed"));
  }, 60_000).unref();
  setInterval(() => {
    runSyncAllProfiles().catch((err) => logger.warn({ err }, "subscription sync failed"));
  }, 5 * 60_000).unref();
});
