// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const { fixture, apiCall } = vi.hoisted(() => ({
  fixture: {
    isAdmin: true,
    verificationStatus: "awaiting_verification" as
      | "verified"
      | "awaiting_verification"
      | "unavailable",
    whatsappAllowed: false,
    whatsappPhoneAvailable: false,
    hasWhatsappConsent: false,
    alertRequests: [] as Array<Record<string, unknown>>,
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
      in: vi.fn(() => query),
      not: vi.fn(() => query),
      lte: vi.fn(() => query),
      lt: vi.fn(() => query),
      order: vi.fn(() => query),
      limit: vi.fn(() => query),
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

function setVisibilityState(state: "hidden" | "visible") {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: state,
  });
}

describe("authenticated admin signup verification alert route", () => {
  beforeEach(() => {
    fixture.isAdmin = true;
    fixture.verificationStatus = "awaiting_verification";
    fixture.whatsappAllowed = false;
    fixture.whatsappPhoneAvailable = false;
    fixture.hasWhatsappConsent = false;
    fixture.alertRequests = [];
    apiCall.mockImplementation(async (name: string) => {
      if (name.includes("/verification-link")) {
        return {
          data: {
            verificationUrl: "https://stepupapp.co/auth?type=signup&verify_token=signed.payload",
            expiresAt: "2027-01-01T10:00:00.000Z",
            phone: "0501234567",
            hasWhatsappConsent: fixture.hasWhatsappConsent,
          },
          error: null,
        };
      }
      if (name.includes("/verify-email-manually")) {
        fixture.verificationStatus = "verified";
        return { data: { success: true, email_verified: true }, error: null };
      }
      if (name === "admin/signup-alerts") {
        return {
          data: {
            requests: fixture.alertRequests.length
              ? fixture.alertRequests
              : [
                  {
                    id: "new-signup",
                    user_id: "new-user",
                    full_name: "מטפלת חדשה",
                    profession: "ריפוי בעיסוק",
                    status: "approved",
                    created_at: new Date().toISOString(),
                    verification_status: fixture.verificationStatus,
                    whatsapp_allowed: fixture.whatsappAllowed,
                    whatsapp_phone_available: fixture.whatsappPhoneAvailable,
                    has_whatsapp_consent: fixture.hasWhatsappConsent,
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
    setVisibilityState("visible");
    cleanup();
    vi.clearAllMocks();
  });

  it("shows awaiting verification, then the verified status after refreshed data", async () => {
    renderAdminAlerts();

    expect(await screen.findAllByText("ממתין/ה לאימות")).toHaveLength(2);
    expect(screen.getByRole("heading", { name: "התראות מערכת" })).toBeTruthy();
    expect(screen.getByText("24")).toBeTruthy();
    expect(screen.getByText("8")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();

    fixture.verificationStatus = "verified";
    fireEvent.click(screen.getByRole("button", { name: "רענן" }));

    await waitFor(() => {
      expect(screen.getAllByText("האימייל אומת").length).toBeGreaterThan(0);
    });
    expect(screen.queryAllByText("ממתין/ה לאימות")).toHaveLength(0);
  });

  it("shows unavailable verification status without presenting it as pending or verified", async () => {
    fixture.verificationStatus = "unavailable";

    renderAdminAlerts();

    expect(await screen.findAllByText("מצב האימות לא זמין")).toHaveLength(2);
    expect(screen.queryAllByText("ממתין/ה לאימות")).toHaveLength(0);
    expect(screen.queryAllByText("האימייל אומת")).toHaveLength(0);
  });

  it("filters alerts by status and paginates in groups of twelve", async () => {
    const now = new Date().toISOString();
    fixture.alertRequests = Array.from({ length: 15 }, (_, index) => ({
      id: `signup-${index + 1}`,
      user_id: `user-${index + 1}`,
      full_name: `מטפל ${index + 1}`,
      profession: "ריפוי בעיסוק",
      status: "approved",
      created_at: now,
      ...(index === 0 ? { alert_state: "reviewed" } : {}),
      verification_status: "verified",
      whatsapp_allowed: false,
    }));

    renderAdminAlerts();
    expect(await screen.findByText("עמוד 1 מתוך 2")).toBeTruthy();
    expect(screen.getAllByTestId(/^system-alert-new_user-/)).toHaveLength(12);

    fireEvent.click(screen.getByRole("button", { name: "לעמוד הבא" }));
    expect(screen.getByText("עמוד 2 מתוך 2")).toBeTruthy();
    expect(screen.getAllByTestId(/^system-alert-new_user-/)).toHaveLength(3);

    fireEvent.change(screen.getByLabelText("סינון לפי סטטוס"), {
      target: { value: "reviewed" },
    });
    expect(screen.queryByText(/עמוד \d+ מתוך 2/)).toBeNull();
    expect(screen.getByTestId("system-alert-new_user-new-user-signup-1")).toBeTruthy();
    expect(screen.getAllByTestId(/^system-alert-new_user-/)).toHaveLength(1);
  });

  it("opens a direct transactional WhatsApp verification draft without consent", async () => {
    fixture.whatsappPhoneAvailable = true;
    fixture.hasWhatsappConsent = false;
    const whatsappWindow = {
      location: { href: "" },
      opener: window,
      close: vi.fn(),
    };
    const openSpy = vi.spyOn(window, "open").mockReturnValue(whatsappWindow as unknown as Window);

    renderAdminAlerts();
    const mobileCard = await screen.findByTestId("mobile-system-alert-new-user-new-signup");
    const button = within(mobileCard).getByRole("button", {
      name: "קישור אימות בוואטסאפ למטפלת חדשה",
    });
    expect(within(mobileCard).getByText("ללא סימון דיוור — אימות חשבון בלבד")).toBeTruthy();
    fireEvent.click(button);

    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledWith("about:blank", "_blank");
      expect(whatsappWindow.location.href).toContain("https://wa.me/972501234567?text=");
      expect(decodeURIComponent(whatsappWindow.location.href)).toContain(
        "כאן תמיכת StepUp. להשלמת אימות החשבון",
      );
      expect(decodeURIComponent(whatsappWindow.location.href)).toContain(
        "https://stepupapp.co/auth?type=signup&verify_token=signed.payload",
      );
      expect(decodeURIComponent(whatsappWindow.location.href)).not.toContain("שלחנו עכשיו קישור");
    });
    expect(apiCall).toHaveBeenCalledWith(
      "admin/users/new-user/verification-link",
      {},
      { method: "POST" },
    );
  });

  it("copies a real verification link without requiring a phone number", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    fixture.whatsappPhoneAvailable = false;

    renderAdminAlerts();
    fireEvent.click(
      within(await screen.findByTestId("mobile-system-alert-new-user-new-signup"))
        .getByRole("button", { name: "העתק קישור אימות למטפלת חדשה" }),
    );

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        "https://stepupapp.co/auth?type=signup&verify_token=signed.payload",
      );
    });
    expect(apiCall).toHaveBeenCalledWith(
      "admin/users/new-user/verification-link",
      {},
      { method: "POST" },
    );
  });

  it("manually verifies a pending email after confirmation and refreshes the alert", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);

    renderAdminAlerts();
    fireEvent.click(
      within(await screen.findByTestId("mobile-system-alert-new-user-new-signup"))
        .getByRole("button", { name: "אמת ידנית את האימייל של מטפלת חדשה" }),
    );

    await waitFor(() => {
      expect(apiCall).toHaveBeenCalledWith(
        "admin/users/new-user/verify-email-manually",
        {},
        { method: "POST" },
      );
      expect(screen.getAllByText("האימייל אומת").length).toBeGreaterThan(0);
    });
    expect(window.confirm).toHaveBeenCalledWith(
      "לאמת ידנית את כתובת האימייל של מטפלת חדשה?",
    );
  });

  it.each([
    ["window focus", () => fireEvent(window, new Event("focus"))],
    ["document visibility", () => fireEvent(document, new Event("visibilitychange"))],
  ])("refreshes verification status when an admin returns via %s", async (_eventName, returnToPage) => {
    renderAdminAlerts();

    expect(await screen.findAllByText("ממתין/ה לאימות")).toHaveLength(2);
    const initialSignupAlertCalls = apiCall.mock.calls.filter(
      ([name]) => name === "admin/signup-alerts",
    ).length;

    setVisibilityState("hidden");
    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() => {
      expect(
        apiCall.mock.calls.filter(([name]) => name === "admin/signup-alerts"),
      ).toHaveLength(initialSignupAlertCalls);
    });

    fixture.verificationStatus = "verified";
    setVisibilityState("visible");
    returnToPage();

    await waitFor(() => {
      expect(
        apiCall.mock.calls.filter(([name]) => name === "admin/signup-alerts").length,
      ).toBeGreaterThan(initialSignupAlertCalls);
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
