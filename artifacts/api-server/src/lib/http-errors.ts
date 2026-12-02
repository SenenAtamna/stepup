import * as Sentry from "@sentry/node";
import type { Request, Response } from "express";
import {
  emitSafeRequestEvent,
  requestIdFor,
  safeErrorCodeFrom,
} from "./safe-structured-logging";

export const GENERIC_INTERNAL_ERROR_HEBREW = "אירעה שגיאה בשרת. נסו שוב בעוד רגע.";

/**
 * Responds with a 500 that never contains the underlying error text.
 *
 * Internal errors can carry table names, provider messages or user content, so
 * the client only receives a Hebrew message and a request id for support. The
 * error itself goes to Sentry (which redacts it) and a PII-free log event.
 */
export function respondInternalError(
  req: Request,
  res: Response,
  error: unknown,
  publicMessage: string = GENERIC_INTERNAL_ERROR_HEBREW,
): Response | undefined {
  try {
    Sentry.captureException(error);
  } catch {
    // Reporting must never change the response.
  }
  emitSafeRequestEvent(req, "http.unhandled_error", {
    stage: "http_response",
    statusCode: 500,
    errorCode: safeErrorCodeFrom(error, "http_5xx"),
  });
  if (res.headersSent) return undefined;
  return res.status(500).json({
    error: publicMessage,
    requestId: requestIdFor(req),
  });
}
