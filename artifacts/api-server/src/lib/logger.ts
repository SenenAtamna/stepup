import pino from "pino";
import { safeErrorSerializer } from "./safe-structured-logging";

const isProduction = process.env.NODE_ENV === "production";
const useStructuredLogs = process.env.QA_AGENT_SAFE_STRUCTURED_LOGS === "true";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  redact: [
    "req.headers",
    "req.body",
    "req.query",
    "res.headers['set-cookie']",
    "err.message",
    "err.stack",
    "err.cause",
    "error.message",
    "error.stack",
    "error.cause",
  ],
  serializers: {
    err: safeErrorSerializer,
    error: safeErrorSerializer,
  },
  ...(isProduction || useStructuredLogs
    ? {}
    : {
        transport: {
          target: "pino-pretty",
          options: { colorize: true },
        },
      }),
});
