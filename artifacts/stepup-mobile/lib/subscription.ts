// Pure subscription entitlement resolver for the mobile app.
// FAIL CLOSED: when the profile cannot be fetched (error, exception, missing
// row) the result is "unverified" — protected routes must not render until
// the status is positively known to be allowed.

export type SubscriptionCheck = 'pending' | 'allowed' | 'blocked' | 'unverified';
export type SubscriptionScreenMode = 'blocked' | 'unverified';

const BLOCKED_STATUSES = ['expired', 'cancelled', 'canceled'];

export function resolveSubscriptionCheck(result: {
  data?: {
    subscription_status?: string | null;
    payment_exempt?: boolean | null;
    is_admin?: boolean | null;
    subscription_expires_at?: string | null;
  } | null;
  error?: { message?: string } | null;
}): SubscriptionCheck {
  if (result.error) return 'unverified';
  const data = result.data;
  if (!data) return 'unverified';
  if (data.is_admin || data.payment_exempt) return 'allowed';
  const normalizedStatus = (data.subscription_status || '').toLowerCase();
  if (normalizedStatus === "free") return "allowed";
  if (BLOCKED_STATUSES.includes(normalizedStatus)) {
    return 'blocked';
  }
  if (isSubscriptionExpired(data.subscription_expires_at)) return 'blocked';
  return 'allowed';
}

/**
 * Date-only values from the admin date picker remain valid through that
 * calendar day. ISO timestamps are compared exactly.
 */
export function isSubscriptionExpired(value?: string | null, now = new Date()): boolean {
  if (!value) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return now.toISOString().slice(0, 10) > value;
  }
  const expiresAt = new Date(value);
  return !Number.isNaN(expiresAt.getTime()) && expiresAt.getTime() <= now.getTime();
}

/**
 * Single decision point for whether protected routes (tabs, patient/[id])
 * may render. FAIL CLOSED: 'pending' and 'unverified' withhold content just
 * like 'blocked' — only a positively verified entitlement is admitted.
 */
export function canRenderProtectedRoute(
  hasSession: boolean,
  check: SubscriptionCheck,
): boolean {
  return hasSession && check === 'allowed';
}

export function getSubscriptionScreenMode(
  check: SubscriptionCheck,
): SubscriptionScreenMode {
  return check === 'blocked' ? 'blocked' : 'unverified';
}
