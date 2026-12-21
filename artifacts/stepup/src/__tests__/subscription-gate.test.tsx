// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { act, render, screen, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

/**
 * Route-level regression test: a signed-in session whose profile lookup
 * fails, is missing, or is blocked must NOT be able to render /dashboard
 * content via direct navigation — the global SubscriptionGate withholds it.
 */

const { testState } = vi.hoisted(() => ({
  testState: {
    profileResult: { data: null as any, error: null as any },
    session: null as any,
    authCallback: null as ((event: string, nextSession: unknown) => void) | null,
  },
}));
const { reportPwaTelemetryForUser } = vi.hoisted(() => ({
  reportPwaTelemetryForUser: vi.fn(),
}));

vi.mock("@/lib/pwa-telemetry", () => ({ reportPwaTelemetryForUser }));

vi.mock("@/lib/supabase", () => {
  // user_metadata.is_admin is CLIENT-EDITABLE and must never grant access.
  return {
    supabase: {
      auth: {
        getSession: async () => ({ data: { session: testState.session } }),
        onAuthStateChange: (cb: (event: string, nextSession: unknown) => void) => {
          testState.authCallback = cb;
          return { data: { subscription: { unsubscribe() {} } } };
        },
        signOut: async () => ({}),
      },
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => testState.profileResult,
          }),
        }),
      }),
    },
  };
});

vi.mock('@/hooks/use-therapist', () => ({
  // Profile-backed admin flag is FALSE — only profiles.is_admin may exempt.
  useTherapist: () => ({ therapist: { isAdmin: false }, loading: false }),
}));

import { AuthProvider } from '@/components/AuthProvider';
import { queryClient } from "@/lib/query";
import SubscriptionGate from '@/components/SubscriptionGate';
import { AdminRouteGuard } from '@/components/AdminRouteGuard';

function renderDashboard() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route
            path="/dashboard"
            element={
              <SubscriptionGate>
                <div>PROTECTED_DASHBOARD_CONTENT</div>
              </SubscriptionGate>
            }
          />
          <Route path="/auth" element={<div>AUTH_PAGE</div>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

function AuthLocationProbe() {
  const location = useLocation();
  return <div data-testid="auth-location" data-search={location.search}>AUTH_PAGE</div>;
}

beforeEach(() => {
  testState.session = { user: { id: "user-1", user_metadata: { is_admin: true } } };
  testState.authCallback = null;
  cleanup();
});

describe('SubscriptionGate route-level fail-closed behavior', () => {
  it("starts best-effort PWA telemetry after a user session is restored", async () => {
    testState.profileResult = {
      data: {
        subscription_status: "active",
        payment_exempt: false,
        is_admin: false,
      },
      error: null,
    };
    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText("PROTECTED_DASHBOARD_CONTENT")).toBeTruthy();
      expect(reportPwaTelemetryForUser).toHaveBeenCalledWith("user-1");
    });
  });

  it('withholds /dashboard when the profile lookup fails (unverified)', async () => {
    testState.profileResult = { data: null, error: { message: 'network error' } };
    renderDashboard();
    await waitFor(() =>
      expect(screen.getByText('לא ניתן לאמת את החשבון')).toBeTruthy(),
    );
    expect(screen.queryByText('PROTECTED_DASHBOARD_CONTENT')).toBeNull();
  });

  it('withholds /dashboard when the profile row is missing (unverified)', async () => {
    testState.profileResult = { data: null, error: null };
    renderDashboard();
    await waitFor(() =>
      expect(screen.getByText('לא ניתן לאמת את החשבון')).toBeTruthy(),
    );
    expect(screen.queryByText('PROTECTED_DASHBOARD_CONTENT')).toBeNull();
  });

  it('shows the inactive screen for an expired user instead of the dashboard', async () => {
    testState.profileResult = { data: { subscription_status: 'expired', payment_exempt: false, is_admin: false }, error: null };
    renderDashboard();
    await waitFor(() => expect(screen.getByText('המנוי אינו פעיל')).toBeTruthy());
    expect(screen.queryByText('PROTECTED_DASHBOARD_CONTENT')).toBeNull();
  });

  it('expired user with client-set user_metadata.is_admin still cannot render protected or admin content', async () => {
    testState.profileResult = { data: { subscription_status: 'expired', payment_exempt: false, is_admin: false }, error: null };
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route
              path="/admin"
              element={
                <SubscriptionGate>
                  <AdminRouteGuard>
                    <div>ADMIN_CONTENT</div>
                  </AdminRouteGuard>
                </SubscriptionGate>
              }
            />
            <Route path="/dashboard" element={<div>DASHBOARD_PAGE</div>} />
            <Route path="/auth" element={<div>AUTH_PAGE</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByText('המנוי אינו פעיל')).toBeTruthy());
    expect(screen.queryByText('ADMIN_CONTENT')).toBeNull();
  });

  it('renders the dashboard for a verified active user', async () => {
    testState.profileResult = { data: { subscription_status: 'active', payment_exempt: false, is_admin: false }, error: null };
    renderDashboard();
    await waitFor(() =>
      expect(screen.getByText('PROTECTED_DASHBOARD_CONTENT')).toBeTruthy(),
    );
  });

  it('preserves the requested organization child URL when sign-in is required', async () => {
    testState.session = null;
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={["/organization/org-1/child/iep-child#iep"]}>
          <Routes>
            <Route
              path="/organization/:organizationId/child/:childId"
              element={
                <SubscriptionGate>
                  <div>PROTECTED_ORGANIZATION_CONTENT</div>
                </SubscriptionGate>
              }
            />
            <Route path="/auth" element={<AuthLocationProbe />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    const authPage = await screen.findByTestId("auth-location");
    expect(authPage.getAttribute("data-search")).toBe(
      "?returnTo=%2Forganization%2Forg-1%2Fchild%2Fiep-child%23iep",
    );
    expect(screen.queryByText("PROTECTED_ORGANIZATION_CONTENT")).toBeNull();
  });

  it('does not unmount the app on a same-user token refresh (tab focus)', async () => {
    testState.profileResult = { data: { subscription_status: 'active', payment_exempt: false, is_admin: false }, error: null };
    renderDashboard();
    await waitFor(() =>
      expect(screen.getByText('PROTECTED_DASHBOARD_CONTENT')).toBeTruthy(),
    );
    testState.authCallback?.("TOKEN_REFRESHED", testState.session);
    expect(screen.getByText('PROTECTED_DASHBOARD_CONTENT')).toBeTruthy();
    expect(screen.queryByText('מכין את מרחב הטיפול שלך...')).toBeNull();
  });

  it("clears the signed-in user's calendar cache on sign-out", () => {
    const key = ["calendar_events", "user-1", "org-1", "2026-10-01:2026-12-29"];
    queryClient.setQueryData(key, [{ id: "private-calendar-event" }]);
    renderDashboard();

    act(() => {
      testState.authCallback?.("SIGNED_OUT", null);
    });

    expect(queryClient.getQueryData(key)).toBeUndefined();
  });
});
