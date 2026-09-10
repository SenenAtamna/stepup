import { SubscriptionCheck } from './subscription';

export interface AuthRedirectInput {
  pathname: string;
  isPublicRoute: boolean;
  loading: boolean;
  hasSession: boolean;
  hasRestoreError: boolean;
  subscriptionCheck: SubscriptionCheck;
  intendedProtectedPath: string | null;
}

/**
 * Pure policy used by the single redirect owner in the root layout.
 * A null result means navigation must remain unchanged.
 */
export function getAuthRedirect(input: AuthRedirectInput): string | null {
  if (input.loading) return null;

  // Privacy is intentionally reachable from both the login screen and the
  // authenticated tabs. A direct link must not bounce through the auth flow.
  if (input.pathname === '/privacy') return null;

  if (!input.hasSession) {
    if (input.hasRestoreError) return input.pathname === '/' ? null : '/';
    return input.pathname === '/login' ? null : '/login';
  }

  if (input.subscriptionCheck === 'pending') return null;

  if (input.subscriptionCheck !== 'allowed') {
    return input.pathname === '/subscription-inactive'
      ? null
      : '/subscription-inactive';
  }

  if (!input.isPublicRoute) return null;
  return input.intendedProtectedPath ?? '/(tabs)';
}