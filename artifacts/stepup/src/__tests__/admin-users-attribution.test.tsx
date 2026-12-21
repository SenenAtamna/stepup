// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminUsers from "@/pages/admin/AdminUsers";

const mocks = vi.hoisted(() => ({
  useAllTherapists: vi.fn(),
  useOrganizations: vi.fn(),
  invokeApi: vi.fn(),
}));

vi.mock("@/hooks/use-all-therapists", () => ({
  useAllTherapists: mocks.useAllTherapists,
}));
vi.mock("@/hooks/use-organizations", () => ({
  useOrganizations: mocks.useOrganizations,
}));
vi.mock("@/lib/apiClient", () => ({ invokeApi: mocks.invokeApi }));
vi.mock("@/lib/audit", () => ({ logAuditAction: vi.fn() }));
vi.mock("@/lib/admin-help", () => ({ sendPasswordResetViaWhatsApp: vi.fn() }));
vi.mock("@/utils/toast", () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));
vi.mock("@/components/AdminDataError", () => ({
  AdminDataError: () => null,
}));
vi.mock("@/components/AddUserDialog", () => ({
  AddUserDialog: () => null,
}));
vi.mock("@/components/EditUserSubscriptionDialog", () => ({
  EditUserSubscriptionDialog: () => null,
}));
vi.mock("@/components/ConfirmDeleteDialog", () => ({
  default: () => null,
}));

afterEach(cleanup);

describe("admin user signup attribution", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.useAllTherapists.mockReturnValue({
      therapists: [
        {
          id: "user-with-attribution",
          full_name: "מטפל לדוגמה",
          id_number: "",
          profession: "קלינאות תקשורת",
          institution: "",
          email: "therapist@example.com",
          phone: "",
          subscription_status: "free",
          payment_exempt: false,
          child_count: 0,
          is_admin: false,
          created_at: "2026-12-12T09:00:00.000Z",
          pwaInstalledAt: "2026-12-20T10:00:00.000Z",
          pwaPlatform: "ios",
          pwaLastStandaloneAt: "2026-12-21T10:00:00.000Z",
          signupAttribution: {
            utm_source: "Meta",
            utm_campaign: "StepUp-Signups",
            utm_content: "Hebrew",
            landing_path: "/join",
            captured_at: "2026-12-12T09:00:00.000Z",
          },
        },
        {
          id: "user-without-attribution",
          full_name: "מטפלת ללא מקור",
          id_number: "",
          profession: "קלינאות תקשורת",
          institution: "",
          email: "other@example.com",
          phone: "",
          subscription_status: "free",
          payment_exempt: false,
          child_count: 0,
          is_admin: false,
          created_at: "2026-12-12T09:00:00.000Z",
        },
      ],
      loading: false,
      error: null,
      attributionError: null,
      pwaTelemetryAvailable: true,
      pwaSummary: {
        totalPwaInstalledUsers: 1,
        verifiedTherapists: 2,
        iosCount: 1,
        androidCount: 0,
        desktopCount: 0,
        installationRatePercent: 50,
      },
      refetch: vi.fn(),
    });
    mocks.useOrganizations.mockReturnValue({ organizations: [] });
  });

  it("shows a compact attribution badge only for users with safe UTM data", () => {
    render(
      <MemoryRouter>
        <AdminUsers />
      </MemoryRouter>,
    );

    expect(
      screen.getByTestId("signup-attribution-badge-user-with-attribution")
        .textContent,
    ).toBe("Meta • StepUp-Signups • Hebrew");
    expect(
      screen.queryByTestId("signup-attribution-badge-user-without-attribution"),
    ).toBeNull();
  });

  it("shows PWA status and filters installed versus browser-only users", () => {
    render(
      <MemoryRouter>
        <AdminUsers />
      </MemoryRouter>,
    );

    expect(screen.getAllByTestId("pwa-status-user-with-attribution")[0].textContent).toContain("PWA · iPhone");
    expect(screen.getAllByTestId("pwa-status-user-without-attribution")[0].textContent).toContain("דפדפן בלבד");

    fireEvent.click(screen.getAllByTestId("pwa-filter-installed")[0]);
    expect(screen.getAllByText("מטפל לדוגמה").length).toBeGreaterThan(0);
    expect(screen.queryByText("מטפלת ללא מקור")).toBeNull();

    fireEvent.click(screen.getAllByTestId("pwa-filter-browser")[0]);
    expect(screen.getAllByText("מטפלת ללא מקור").length).toBeGreaterThan(0);
    expect(screen.queryByText("מטפל לדוגמה")).toBeNull();
  });
});
