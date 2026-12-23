/**
 * Routes deliberately callable without a signed-in user.
 *
 * Token-based unsubscribe and public forms validate their own single-use or
 * rate-limited credentials. Health, pricing, and sanitized client telemetry
 * are operationally public. Do not add a route here merely to make the
 * route-auth audit pass.
 */
export const PUBLIC_ROUTE_ALLOWLIST = [
  "GET /",
  "GET /healthz",
  "GET /healthz/deep",
  "GET /healthz/db",
  "GET /healthz/openai",
  "GET /health",
  "GET /openapi.json",
  "POST /meta/page-view",
  "POST /client-crashes",
  "POST /client-ai-timeouts",
  "POST /meta/complete-registration",
  "POST /auth/id-login",
  "POST /auth/password-reset",
  "POST /auth/verify-signup",
  "POST /auth/client-event",
  "POST /join-request",
  "POST /resend-confirmation",
  "POST /email-marketing-unsubscribe",
  "GET /daily-briefing-unsubscribe",
  "POST /daily-briefing-unsubscribe",
  "GET /public/document-examples/:kind",
  "GET /home-practice/:token",
  "POST /home-practice/:token/exercises/:position/complete",
  "GET /pricing-plans",
] as const;

/**
 * Swagger UI is served by middleware rather than an Express route object.
 * Keep its public mount explicit and test it separately from route scanning.
 */
export const PUBLIC_MOUNT_ALLOWLIST = ["GET /docs/**"] as const;

/**
 * Internal endpoints protected by a service secret, not user authentication.
 * They stay outside the public allowlist and are checked separately.
 */
export const SECRET_PROTECTED_ROUTE_ALLOWLIST = [
  "GET /metrics",
  "POST /internal/run-scheduled-jobs",
] as const;
