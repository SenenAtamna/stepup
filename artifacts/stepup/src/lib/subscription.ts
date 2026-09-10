// Shared client-side subscription blocking logic.
// Users with subscription_status "expired" (פג תוקף) or "cancelled" (מבוטל)
// lose access to the app, unless payment_exempt is set.

const BLOCKED_STATUSES = ['expired', 'cancelled', 'canceled'];
const DAY_MS = 86_400_000;

function subscriptionExpiryDate(expiresAt: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(expiresAt)
    ? new Date(`${expiresAt}T23:59:59.999Z`)
    : new Date(expiresAt);
}

export function remainingSubscriptionDays(
  expiresAt?: string | null,
  now: Date = new Date(),
): number | null {
  if (!expiresAt) return null;
  const expiry = subscriptionExpiryDate(expiresAt);
  if (Number.isNaN(expiry.getTime())) return null;
  return Math.max(0, Math.ceil((expiry.getTime() - now.getTime()) / DAY_MS));
}

export function isSubscriptionBlocked(
  status?: string | null,
  paymentExempt?: boolean | null,
  expiresAt?: string | null,
): boolean {
  if (paymentExempt) return false;
  const normalizedStatus = (status || '').toLowerCase();
  if (normalizedStatus === "free") return false;
  if (BLOCKED_STATUSES.includes(normalizedStatus)) return true;
  if (!expiresAt) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(expiresAt)) {
    return new Date().toISOString().slice(0, 10) > expiresAt;
  }
  const expiry = subscriptionExpiryDate(expiresAt);
  return !Number.isNaN(expiry.getTime()) && expiry.getTime() <= Date.now();
}

export const SUBSCRIPTION_INACTIVE_MESSAGE =
  'המנוי שלך אינו פעיל. לחידוש הגישה, אנא פנה למנהל המערכת.';

export const SUBSCRIPTION_UNVERIFIED_MESSAGE =
  'לא ניתן לאמת את סטטוס החשבון כרגע. אנא נסה שוב.';

// FAIL-CLOSED entitlement resolution for the global route gate.
// 'unverified' (error / missing profile) withholds protected content just
// like 'blocked'; only a positively verified profile is 'allowed'.
export type SubscriptionCheck = 'pending' | 'allowed' | 'blocked' | 'unverified';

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
  return isSubscriptionBlocked(
    data.subscription_status,
    data.payment_exempt,
    data.subscription_expires_at,
  ) ? 'blocked' : 'allowed';
}
