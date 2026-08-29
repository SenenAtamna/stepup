import { describe, expect, it } from 'vitest';
import {
  canRenderProtectedRoute,
  getSubscriptionScreenMode,
  resolveSubscriptionCheck,
} from './subscription';

describe('resolveSubscriptionCheck (fail-closed mobile gate)', () => {
  it('blocks expired and cancelled users', () => {
    expect(resolveSubscriptionCheck({ data: { subscription_status: 'expired' } })).toBe('blocked');
    expect(resolveSubscriptionCheck({ data: { subscription_status: 'cancelled' } })).toBe('blocked');
    expect(resolveSubscriptionCheck({ data: { subscription_status: 'CANCELED' } })).toBe('blocked');
  });

  it('allows active/trial/free users', () => {
    expect(resolveSubscriptionCheck({ data: { subscription_status: 'active' } })).toBe('allowed');
    expect(resolveSubscriptionCheck({ data: { subscription_status: 'trial' } })).toBe('allowed');
    expect(resolveSubscriptionCheck({ data: { subscription_status: null } })).toBe('allowed');
  });

  it('blocks users after their subscription expiration date', () => {
    expect(
      resolveSubscriptionCheck({
        data: { subscription_status: 'trial', subscription_expires_at: '2020-01-01' },
      }),
    ).toBe('blocked');
    expect(
      resolveSubscriptionCheck({
        data: { subscription_status: 'active', subscription_expires_at: '2999-01-01' },
      }),
    ).toBe('allowed');
  });

  it('never blocks admins or payment-exempt users', () => {
    expect(
      resolveSubscriptionCheck({ data: { subscription_status: 'expired', is_admin: true } }),
    ).toBe('allowed');
    expect(
      resolveSubscriptionCheck({ data: { subscription_status: 'cancelled', payment_exempt: true } }),
    ).toBe('allowed');
  });

  it('fails CLOSED (unverified) on query error or missing profile', () => {
    expect(resolveSubscriptionCheck({ error: { message: 'network request failed' } })).toBe('unverified');
    expect(resolveSubscriptionCheck({ data: null })).toBe('unverified');
    expect(resolveSubscriptionCheck({})).toBe('unverified');
  });
});

describe('canRenderProtectedRoute (synchronous route gate)', () => {
  it('withholds protected routes for a restored blocked session', () => {
    expect(canRenderProtectedRoute(true, 'blocked')).toBe(false);
  });

  it('withholds protected deep links while entitlement is pending or failed', () => {
    expect(canRenderProtectedRoute(true, 'pending')).toBe(false);
    expect(canRenderProtectedRoute(true, 'unverified')).toBe(false);
  });

  it('admits only a verified allowed session', () => {
    expect(canRenderProtectedRoute(true, 'allowed')).toBe(true);
    expect(canRenderProtectedRoute(false, 'allowed')).toBe(false);
  });
});

describe('getSubscriptionScreenMode', () => {
  it('keeps a verified inactive account distinct from a failed check', () => {
    expect(getSubscriptionScreenMode('blocked')).toBe('blocked');
    expect(getSubscriptionScreenMode('unverified')).toBe('unverified');
  });

  it('treats pending checks as unverified until they resolve', () => {
    expect(getSubscriptionScreenMode('pending')).toBe('unverified');
  });
});
