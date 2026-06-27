import { showError } from "./toast";

/**
 * Safely executes a Supabase query promise.
 * Automatically catches and displays errors via toast notification.
 * Returns the data if successful, or null on failure.
 */
export async function safeQuery<T>(
  queryPromise: Promise<{ data: T | null; error: unknown }>
): Promise<T | null> {
  try {
    const { data, error } = await queryPromise;
    if (error) {
      console.error("[safeQuery] Database error:", error);
      const errMsg = typeof error === 'object' && error !== null && 'message' in error
        ? (error as { message: string }).message
        : "שגיאה בגישה לנתוני המערכת";
      showError(errMsg);
      return null;
    }
    return data;
  } catch (err: unknown) {
    console.error("[safeQuery] Network/unexpected error:", err);
    const errMsg = err instanceof Error ? err.message : "שגיאת תקשורת עם שרת המערכת";
    showError(errMsg);
    return null;
  }
}
