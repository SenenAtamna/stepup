import { isSubscriptionBlocked } from "./subscription";
import { DEFAULT_FREE_CHILD_LIMIT } from "@workspace/stepup-catalog";

export const FREE_CHILD_LIMIT = DEFAULT_FREE_CHILD_LIMIT;
export const CHILD_LIMIT_ERROR = "child_limit_reached";
export const CHILD_SUBSCRIPTION_ERROR = "subscription_inactive";

type SubscriptionProfile = {
  subscription_status?: string | null;
  payment_exempt?: boolean | null;
  is_admin?: boolean | null;
  subscription_expires_at?: string | null;
};

/**
 * Keep the legacy paid plan limits that the client already exposes, while
 * making the permanent free limit a server-side entitlement rather than a UI hint.
 */
export function childLimitForProfile(
  profile: SubscriptionProfile | null | undefined,
): number {
  if (!profile || profile.is_admin || profile.payment_exempt) return 1000;

  switch ((profile.subscription_status || "").toLowerCase()) {
    case "small":
      return 10;
    case "pro":
      return 25;
    case "clinic":
    case "active":
      return 1000;
    case "free":
    default:
      return FREE_CHILD_LIMIT;
  }
}

export function canCreateChild(
  profile: SubscriptionProfile | null | undefined,
  currentChildCount: number,
): { allowed: true; limit: number } | {
  allowed: false;
  reason: typeof CHILD_LIMIT_ERROR | typeof CHILD_SUBSCRIPTION_ERROR;
  limit: number;
} {
  if (!profile || isSubscriptionBlocked(profile)) {
    return {
      allowed: false,
      reason: CHILD_SUBSCRIPTION_ERROR,
      limit: childLimitForProfile(profile),
    };
  }

  const limit = childLimitForProfile(profile);
  if (currentChildCount >= limit) {
    return { allowed: false, reason: CHILD_LIMIT_ERROR, limit };
  }

  return { allowed: true, limit };
}