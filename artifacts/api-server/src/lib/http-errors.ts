import type { Request, Response } from "express";
import { captureException } from "./sentry";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "./db-error";
import {
  emitSafeRequestEvent,
  safeErrorCodeFrom,
  safeErrorType,
  safeRequestIdFor,
} from "./safe-structured-logging";
import type { NextFunction } from "express";

export const INTERNAL_SERVER_ERROR_HEBREW =
  "אירעה שגיאה בשרת. נסו שוב.";

type RequestLogger = {
  error?: (fields: Record<string, unknown>, message?: string) => void;
};

export function respondWithInternalError(
  req: Request,
  res: Response,
  error: unknown,
  options: {
    statusCode?: number;
    code?: string;
    captureToSentry?: boolean;
  } = {},
) {
  const requestId = safeRequestIdFor(req);
  const errorCode = safeErrorCodeFrom(error, "http_5xx");
  const errorType = safeErrorType(error);
  const requestLogger = (req as Request & { log?: RequestLogger }).log;

  try {
    requestLogger?.error?.(
      { requestId, errorType, errorCode, err: error },
      "Internal API request failed",
    );
  } catch {
    // Error reporting must not prevent the response from being sent.
  }

  if (options.captureToSentry !== false) {
    captureException(error, "http_route_error", { requestId, errorType, errorCode });
  }

  return res.status(options.statusCode ?? 500).json({
    error: INTERNAL_SERVER_ERROR_HEBREW,
    requestId,
    ...(options.code ? { code: options.code } : {}),
  });
}

export function apiErrorHandler(
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (isDbConnectionError(error)) {
    emitSafeRequestEvent(req, "http.db_unavailable", {
      stage: "http_response",
      statusCode: 503,
      errorCode: "db_connection_error",
    });
    return res.status(503).json({
      error: DB_UNAVAILABLE_HEBREW,
      code: "db_unavailable",
    });
  }

  emitSafeRequestEvent(req, "http.unhandled_error", {
    stage: "http_response",
    statusCode: 500,
    errorCode: safeErrorCodeFrom(error, "http_5xx"),
  });
  return respondWithInternalError(req, res, error, { captureToSentry: false });
}
