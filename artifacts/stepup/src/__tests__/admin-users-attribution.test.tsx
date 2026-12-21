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
        {
          id: "installed-admin",
          full_name: "מנהל מותקן",
          id_number: "",
          profession: "",
          institution: "",
          email: "admin@example.com",
          phone: "",
          subscription_status: "free",
          payment_exempt: false,
          child_count: 0,
          is_admin: true,
          created_at: "2026-12-12T09:00:00.000Z",
          pwaInstalledAt: "2026-12-20T10:00:00.000Z",
          pwaPlatform: "ios",
        },
        {
          id: "installed-no-profession",
          full_name: "משתמש ללא מקצוע",
          id_number: "",
          profession: "",
          institution: "",
          email: "no-profession@example.com",
          phone: "",
          subscription_status: "free",
          payment_exempt: false,
          child_count: 0,
          is_admin: false,
          created_at: "2026-12-12T09:00:00.000Z",
          pwaInstalledAt: "2026-12-20T10:00:00.000Z",
          pwaPlatform: "android",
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
        adminInstalledCount: 1,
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

  it("uses the shared table skeleton while users are loading", () => {
    mocks.useAllTherapists.mockReturnValue({
      therapists: [],
      loading: true,
      error: null,
      attributionError: null,
      pwaTelemetryAvailable: true,
      pwaSummary: null,
      refetch: vi.fn(),
    });

    render(
      <MemoryRouter>
        <AdminUsers />
      </MemoryRouter>,
    );

    const loadingRows = screen.getByTestId("table-rows-skeleton");
    expect(loadingRows.getAttribute("aria-busy")).toBe("true");
    expect(loadingRows.querySelectorAll("tr")).toHaveLength(4);
    expect(loadingRows.querySelectorAll("td")).toHaveLength(48);
  });

  it("shows installed PWA status and includes admins and users without a profession in the filter", () => {
    render(
      <MemoryRouter>
        <AdminUsers />
      </MemoryRouter>,
    );

    expect(screen.getAllByTestId("pwa-status-user-with-attribution")[0].textContent).toContain("PWA · iPhone");
    expect(screen.getByTestId("pwa-status-installed-admin").textContent).toContain("PWA · iPhone");
    expect(screen.getByTestId("pwa-status-installed-no-profession").textContent).toContain("PWA · Android");
    expect(screen.getAllByTestId("pwa-status-user-without-attribution")[0].textContent).toContain("דפדפן בלבד");

    fireEvent.click(screen.getAllByTestId("pwa-filter-installed")[0]);
    expect(screen.getAllByText("מטפל לדוגמה").length).toBeGreaterThan(0);
    expect(screen.getAllByText("מנהל מותקן").length).toBeGreaterThan(0);
    expect(screen.getAllByText("משתמש ללא מקצוע").length).toBeGreaterThan(0);
    expect(screen.queryByText("מטפלת ללא מקור")).toBeNull();

    fireEvent.click(screen.getAllByTestId("pwa-filter-browser")[0]);
    expect(screen.getAllByText("מטפלת ללא מקור").length).toBeGreaterThan(0);
    expect(screen.queryByText("מטפל לדוגמה")).toBeNull();
  });

  it("renders the mobile empty state outside the horizontally scrolling table", () => {
    render(
      <MemoryRouter>
        <AdminUsers />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText("חיפוש לפי שם, טלפון, אימייל, תז, מקצוע..."), {
      target: { value: "no matching user" },
    });

    const emptyState = screen.getByTestId("admin-users-empty-state");
    expect(emptyState.className).toContain("w-full");
    expect(emptyState.className).toContain("text-center");
    expect(emptyState.closest(".overflow-x-auto")).toBeNull();
  });
});
