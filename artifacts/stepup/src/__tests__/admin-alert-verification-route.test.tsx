// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const { fixture, apiCall } = vi.hoisted(() => ({
  fixture: {
    isAdmin: true,
    verificationStatus: "awaiting_verification" as
      | "verified"
      | "awaiting_verification",
  },
  apiCall: vi.fn(),
}));

vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({
    user: { id: "verification-route-user", email: "signed-in@example.test" },
    loading: false,
  }),
}));

vi.mock("@/hooks/use-therapist", () => ({
  useTherapist: () => ({
    therapist: { isAdmin: fixture.isAdmin },
    loading: false,
    refreshing: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock("@/hooks/use-join-requests", () => ({
  useJoinRequests: () => ({ pending: [] }),
}));

vi.mock("@/components/RouteErrorBoundary", () => ({
  RouteErrorBoundary: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("@/lib/apiClient", () => ({
  invokeApi: apiCall,
}));

vi.mock("@/lib/supabase", () => {
  const makeQuery = () => {
    const query = {
      select: vi.fn(() => query),
      not: vi.fn(() => query),
      lte: vi.fn(() => query),
      lt: vi.fn(() => query),
      then: (
        resolve: (value: { data: unknown[]; error: null }) => unknown,
        reject?: (reason: unknown) => unknown,
      ) => Promise.resolve({ data: [], error: null }).then(resolve, reject),
    };
    return query;
  };

  return {
    supabase: {
      auth: { signOut: vi.fn(async () => ({ error: null })) },
      from: vi.fn(() => makeQuery()),
    },
  };
});

import { AdminRouteGuard } from "@/components/AdminRouteGuard";
import AdminLayout from "@/components/AdminLayout";
import AdminAlerts from "@/pages/admin/AdminAlerts";

function renderAdminAlerts() {
  return render(
    <MemoryRouter initialEntries={["/admin/alerts"]}>
      <Routes>
        <Route
          path="/admin/alerts"
          element={
            <AdminRouteGuard>
              <AdminLayout>
                <AdminAlerts />
              </AdminLayout>
            </AdminRouteGuard>
          }
        />
        <Route path="/dashboard" element={<p>לוח המטפל/ת</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("authenticated admin signup verification alert route", () => {
  beforeEach(() => {
    fixture.isAdmin = true;
    fixture.verificationStatus = "awaiting_verification";
    apiCall.mockImplementation(async (name: string) => {
      if (name === "admin/signup-alerts") {
        return {
          data: {
            requests: [
              {
                id: "new-signup",
                user_id: "new-user",
                full_name: "מטפלת חדשה",
                profession: "ריפוי בעיסוק",
                status: "approved",
                created_at: new Date().toISOString(),
                verification_status: fixture.verificationStatus,
              },
            ],
            summary: {
              total: 24,
              last30Days: 8,
              last24Hours: 2,
            },
          },
          error: null,
        };
      }
      return { data: {}, error: null };
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows awaiting verification, then the verified status after refreshed data", async () => {
    renderAdminAlerts();

    expect(await screen.findByText("ממתין/ה לאימות")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "התראות מערכת" })).toBeTruthy();
    expect(screen.getByText("24")).toBeTruthy();
    expect(screen.getByText("8")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();

    fixture.verificationStatus = "verified";
    fireEvent.click(screen.getByRole("button", { name: "רענן" }));

    await waitFor(() => {
      expect(screen.getAllByText("האימייל אומת").length).toBeGreaterThan(0);
    });
    expect(screen.queryByText("ממתין/ה לאימות")).toBeNull();
  });

  it("redirects a signed-in non-admin before verification status is requested or displayed", async () => {
    fixture.isAdmin = false;

    renderAdminAlerts();

    expect(await screen.findByText("לוח המטפל/ת")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "התראות מערכת" })).toBeNull();
    expect(screen.queryByText("ממתין/ה לאימות")).toBeNull();
    expect(screen.queryByText("האימייל אומת")).toBeNull();
    expect(
      apiCall.mock.calls.some(([name]) => name === "admin/signup-alerts"),
    ).toBe(false);
  });
});
