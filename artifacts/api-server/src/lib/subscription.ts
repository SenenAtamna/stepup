// Server-side subscription enforcement.
// A user whose subscription_status is "expired" or "cancelled" is blocked
// from using paid features (AI generation). Admins and payment_exempt users
// are never blocked.
//
// SECURITY: this check fails CLOSED. When the entitlement cannot be verified
// (profile fetch error, missing profile), the request is denied with 503
// instead of allowing generation — an authorization gate must not silently
// pass on lookup failure.

const BLOCKED_STATUSES = new Set(["expired", "cancelled", "canceled"]);

export function isSubscriptionBlocked(profile: {
  subscription_status?: string | null;
  payment_exempt?: boolean | null;
  is_admin?: boolean | null;
  subscription_expires_at?: string | null;
} | null | undefined): boolean {
  if (!profile) return false;
  if (profile.is_admin) return false;
  if (profile.payment_exempt) return false;
  const status = (profile.subscription_status || "").toLowerCase();
  if (status === "free") return false;
  return BLOCKED_STATUSES.has(status) || isSubscriptionExpired(profile.subscription_expires_at);
}

/**
 * Date-only values from the admin date picker remain valid through that
 * calendar day. ISO timestamps (used by new trials) are compared exactly.
 */
export function isSubscriptionExpired(value?: string | null, now = new Date()): boolean {
  if (!value) return false;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (dateOnly) {
    return now.toISOString().slice(0, 10) > value;
  }
  const expiresAt = new Date(value);
  return !Number.isNaN(expiresAt.getTime()) && expiresAt.getTime() <= now.getTime();
}

export const SUBSCRIPTION_INACTIVE_PAYLOAD = {
  error: "subscription_inactive",
  message: "המנוי אינו פעיל. יש לפנות למנהל המערכת.",
} as const;

export const SUBSCRIPTION_UNVERIFIED_PAYLOAD = {
  error: "subscription_unverified",
  message: "לא ניתן לאמת את סטטוס המנוי כרגע. אנא נסה שוב בעוד מספר דקות.",
} as const;

export type SubscriptionCheck =
  | { allowed: true }
  | { allowed: false; status: 403 | 503; payload: typeof SUBSCRIPTION_INACTIVE_PAYLOAD | typeof SUBSCRIPTION_UNVERIFIED_PAYLOAD };

/**
 * Fetches the caller's profile (via their RLS-scoped client) and decides
 * whether paid features are allowed:
 * - active/trial, admin, or payment_exempt  → allowed
 * - expired/cancelled                        → 403 subscription_inactive
 * - fetch error / missing profile (fail closed) → 503 subscription_unverified
 */
export async function checkSubscriptionAccess(
  supabaseClient: any,
  userId: string,
): Promise<SubscriptionCheck> {
  try {
    const { data, error } = await supabaseClient
      .from("profiles")
      .select("subscription_status, payment_exempt, is_admin, subscription_expires_at")
      .eq("id", userId)
      .maybeSingle();
    if (error) {
      console.error(`[subscription] profile fetch failed for ${userId}: ${error.message}`);
      return { allowed: false, status: 503, payload: SUBSCRIPTION_UNVERIFIED_PAYLOAD };
    }
    if (!data) {
      console.error(`[subscription] no profile row for ${userId} — denying (fail closed)`);
      return { allowed: false, status: 503, payload: SUBSCRIPTION_UNVERIFIED_PAYLOAD };
    }
    if (isSubscriptionBlocked(data)) {
      return { allowed: false, status: 403, payload: SUBSCRIPTION_INACTIVE_PAYLOAD };
    }
    return { allowed: true };
  } catch (e: any) {
    console.error(`[subscription] profile check crashed for ${userId}: ${e?.message}`);
    return { allowed: false, status: 503, payload: SUBSCRIPTION_UNVERIFIED_PAYLOAD };
  }
}
