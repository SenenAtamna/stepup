// Pure subscription entitlement resolver for the mobile app.
// FAIL CLOSED: when the profile cannot be fetched (error, exception, missing
// row) the result is "unverified" — protected routes must not render until
// the status is positively known to be allowed.

export type SubscriptionCheck = 'pending' | 'allowed' | 'blocked' | 'unverified';

const BLOCKED_STATUSES = ['expired', 'cancelled', 'canceled'];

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
  if (BLOCKED_STATUSES.includes((data.subscription_status || '').toLowerCase())) {
    return 'blocked';
  }
  return 'allowed';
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
