import { QueryClient } from "@tanstack/react-query";

/**
 * Detects Supabase/PostgREST errors that mean the required tables have not
 * been created yet. Used both to show the DB-setup screen and to avoid
 * wasting retries on an unrecoverable state.
 */
export function isMissingDatabaseError(error: unknown): boolean {
  if (!error) return false;
  const err = error as { code?: string; message?: string };
  const code = err.code || "";
  if (code === "42P01" || code === "PGRST204" || code === "PGRST205") return true;
  const msg = (err.message || "").toLowerCase();
  return (
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    (msg.includes("relation") && msg.includes("exist"))
  );
}

/**
 * Errors that are pointless to retry: missing tables, PostgREST schema/auth
 * errors, common Postgres client errors (permissions, constraints, casts),
 * and any client-side 4xx.
 */
function isNonRetryableError(error: unknown): boolean {
  if (!error) return false;
  if (isMissingDatabaseError(error)) return true;
  const err = error as { code?: string; status?: number; statusCode?: number };
  const status = err.status ?? err.statusCode;
  if (typeof status === "number" && status >= 400 && status < 500) return true;
  const code = err.code || "";
  if (
    typeof code === "string" &&
    (code.startsWith("PGRST") ||
      code.startsWith("42") ||
      code.startsWith("22") ||
      code.startsWith("23"))
  ) {
    return true;
  }
  return false;
}

/** React Query retry policy: skip unrecoverable errors, otherwise retry up to twice. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (isNonRetryableError(error)) return false;
  return failureCount < 2;
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: true,
      retry: (failureCount, error) => shouldRetry(failureCount, error),
    },
  },
});
