import { describe, expect, it } from 'vitest';
import { getAuthRedirect } from './auth-routing';

const base = {
  pathname: '/',
  isPublicRoute: true,
  loading: false,
  hasSession: false,
  hasRestoreError: false,
  subscriptionCheck: 'pending' as const,
  intendedProtectedPath: null,
};

describe('getAuthRedirect', () => {
  it('waits while session restoration or entitlement verification is pending', () => {
    expect(getAuthRedirect({ ...base, loading: true })).toBeNull();
    expect(getAuthRedirect({ ...base, hasSession: true })).toBeNull();
  });

  it('fails closed when entitlement is blocked or unverified', () => {
    for (const subscriptionCheck of ['blocked', 'unverified'] as const) {
      expect(
        getAuthRedirect({
          ...base,
          pathname: '/patient/123',
          isPublicRoute: false,
          hasSession: true,
          subscriptionCheck,
        }),
      ).toBe('/subscription-inactive');
    }
  });

  it('restores a protected deep link only after entitlement is allowed', () => {
    expect(
      getAuthRedirect({
        ...base,
        pathname: '/login',
        hasSession: true,
        subscriptionCheck: 'allowed',
        intendedProtectedPath: '/patient/123',
      }),
    ).toBe('/patient/123');
  });

  it('keeps terminal session restore errors on the recovery route', () => {
    expect(getAuthRedirect({ ...base, hasRestoreError: true })).toBeNull();
  });
});