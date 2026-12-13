/**
 * Privacy-safe authentication error telemetry.
 *
 * Only a closed flow name, a closed error code, and an optional HTTP status
 * are ever sent. Emails, identity numbers, passwords, token hashes, user IDs,
 * and provider messages are never included.
 */
export type AuthClientEventFlow = "email_login" | "signup_verify" | "recovery_verify";

export const AUTH_CLIENT_ERROR_CODES = [
  "invalid_credentials",
  "email_not_confirmed",
  "otp_expired",
  "token_expired_or_used",
  "otp_disabled",
  "over_request_rate_limit",
  "over_email_send_rate_limit",
  "user_banned",
  "user_not_found",
  "validation_failed",
  "session_not_found",
  "flow_state_expired",
  "flow_state_not_found",
  "bad_jwt",
  "request_timeout",
  "network_error",
  "unexpected_failure",
  "unknown",
] as const;

export type AuthClientErrorCode = (typeof AUTH_CLIENT_ERROR_CODES)[number];

const allowedCodes = new Set<string>(AUTH_CLIENT_ERROR_CODES);

function readField(error: unknown, key: string): unknown {
  if (!error || typeof error !== "object") return undefined;
  return (error as Record<string, unknown>)[key];
}

export function classifyAuthError(error: unknown): {
  errorCode: AuthClientErrorCode;
  httpStatus?: number;
} {
  const code = readField(error, "code");
  const status = readField(error, "status");
  const httpStatus =
    typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599
      ? status
      : undefined;
  if (typeof code === "string" && allowedCodes.has(code)) {
    return { errorCode: code as AuthClientErrorCode, httpStatus };
  }
  const name = readField(error, "name");
  if (name === "AuthRetryableFetchError" || name === "TypeError") {
    return { errorCode: "network_error", httpStatus };
  }
  if (name === "TimeoutError" || name === "AbortError") {
    return { errorCode: "request_timeout", httpStatus };
  }
  return { errorCode: "unknown", httpStatus };
}

/** Fire-and-forget; telemetry failures never affect the sign-in flow. */
export function reportAuthClientError(flow: AuthClientEventFlow, error: unknown): void {
  try {
    const { errorCode, httpStatus } = classifyAuthError(error);
    const body: {
      flow: AuthClientEventFlow;
      outcome: "error";
      error_code: AuthClientErrorCode;
      http_status?: number;
    } = { flow, outcome: "error", error_code: errorCode };
    if (httpStatus !== undefined) body.http_status = httpStatus;
    void Promise.resolve(
      fetch(`${import.meta.env.BASE_URL}api/auth/client-event`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        keepalive: true,
      }),
    ).catch(() => undefined);
  } catch {
    // Telemetry must never interrupt authentication.
  }
}
