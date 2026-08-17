/**
 * Utilities for detecting Supabase / database connection errors vs. normal data
 * errors.  When the Supabase project is paused or temporarily unreachable, the
 * network layer raises one of the patterns below rather than a proper API
 * response.
 */

/** Patterns in error messages that indicate a transport-level DB failure. */
const CONNECTION_ERROR_PATTERNS = [
  "econnrefused",
  "etimedout",
  "econnreset",
  "ehostunreach",
  "failed to fetch",
  "fetch failed",
  "network error",
  "networkerror",
  "socket hang up",
  "connection refused",
  "getaddrinfo", // DNS lookup failure
  "service unavailable",
  "503",
];

/** Returns true when the error looks like a DB / network connection failure. */
export function isDbConnectionError(err: unknown): boolean {
  if (!err) return false;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return CONNECTION_ERROR_PATTERNS.some((p) => msg.includes(p));
}

/**
 * Hebrew message shown to users when the DB is temporarily unreachable.
 * The wording intentionally avoids technical jargon and tells the user what
 * to do next.
 */
export const DB_UNAVAILABLE_HEBREW =
  "השירות אינו זמין כרגע. ייתכן שמסד הנתונים מתעורר – אנא נסה שוב בעוד מספר דקות.";
