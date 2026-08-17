/**
 * Helpers for detecting Supabase / DB connection errors in the browser and
 * mapping them to a friendly Hebrew "service is waking up" message.
 *
 * When the Supabase project is paused or the API server cannot reach the DB,
 * errors look like network failures rather than structured Supabase responses.
 * This module unifies that detection so every call-site can show the same
 * consistent message.
 */

const CONNECTION_ERROR_PATTERNS = [
  "failed to fetch", // Chrome / Firefox fetch failure
  "load failed", // Safari fetch failure
  "networkerror", // Firefox XMLHttpRequest errors
  "network error",
  "fetch failed", // Node-style (API server forwarded)
  "econnrefused",
  "etimedout",
  "econnreset",
  "connection refused",
  "the internet connection appears to be offline",
  "503", // Service Unavailable forwarded as error string
  "service unavailable",
];

/**
 * Returns true when the supplied error looks like a transport-level failure
 * (DB unreachable / project paused) rather than a business-logic error.
 */
export function isConnectionError(err: unknown): boolean {
  if (!err) return false;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return CONNECTION_ERROR_PATTERNS.some((p) => msg.includes(p));
}

/**
 * Hebrew user-facing message for DB / service unavailability.
 * Use this wherever you call `showError` for connection failures.
 */
export const DB_WAKING_UP_MSG =
  "השירות אינו זמין כרגע. ייתכן שמסד הנתונים מתעורר – אנא נסה שוב בעוד מספר דקות.";

/**
 * If the error is a connection / DB failure, returns the Hebrew waking-up
 * message; otherwise returns null so the caller can fall back to its own
 * message.
 */
export function getConnectionErrMsg(err: unknown): string | null {
  return isConnectionError(err) ? DB_WAKING_UP_MSG : null;
}
