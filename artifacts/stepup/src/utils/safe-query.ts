import { showError } from "./toast";
import { isConnectionError, DB_WAKING_UP_MSG } from "./db-error";

/**
 * Safely executes a Supabase query promise.
 * Automatically catches and displays errors via toast notification.
 * Returns the data if successful, or null on failure.
 *
 * Connection failures (DB paused / network down) are surfaced as the standard
 * Hebrew "service is waking up" message rather than a raw network error.
 */
export async function safeQuery<T>(
  queryPromise: Promise<{ data: T | null; error: unknown }>
): Promise<T | null> {
  try {
    const { data, error } = await queryPromise;
    if (error) {
      console.error("[safeQuery] Database error:", error);
      // Connection-level failures look like structured Supabase errors but with
      // network messages — detect them first.
      if (isConnectionError(error)) {
        showError(DB_WAKING_UP_MSG);
        return null;
      }
      const errMsg = typeof error === 'object' && error !== null && 'message' in error
        ? (error as { message: string }).message
        : "שגיאה בגישה לנתוני המערכת";
      showError(
        /no rows returned|pgrst116|cannot coerce the result/i.test(errMsg)
          ? "השמירה בוצעה אך לא אושרה במסד הנתונים. רעננו את העמוד — אם השינוי לא מופיע, נסו שוב."
          : errMsg,
      );
      return null;
    }
    return data;
  } catch (err: unknown) {
    console.error("[safeQuery] Network/unexpected error:", err);
    if (isConnectionError(err)) {
      showError(DB_WAKING_UP_MSG);
      return null;
    }
    const errMsg = err instanceof Error ? err.message : "שגיאת תקשורת עם שרת המערכת";
    showError(errMsg);
    return null;
  }
}
