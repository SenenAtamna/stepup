// Shared client-side subscription blocking logic.
// Users with subscription_status "expired" (פג תוקף) or "cancelled" (מבוטל)
// lose access to the app, unless payment_exempt is set.

const BLOCKED_STATUSES = ['expired', 'cancelled', 'canceled'];

export function isSubscriptionBlocked(
  status?: string | null,
  paymentExempt?: boolean | null,
): boolean {
  if (paymentExempt) return false;
  return BLOCKED_STATUSES.includes((status || '').toLowerCase());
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
  } | null;
  error?: { message?: string } | null;
}): SubscriptionCheck {
  if (result.error) return 'unverified';
  const data = result.data;
  if (!data) return 'unverified';
  if (data.is_admin || data.payment_exempt) return 'allowed';
  return isSubscriptionBlocked(data.subscription_status) ? 'blocked' : 'allowed';
}
