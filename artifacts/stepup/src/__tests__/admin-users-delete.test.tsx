// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { testState, invokeApi, showSuccess, showError } = vi.hoisted(() => ({
  testState: {
    therapists: [
      {
        id: "therapist-target",
        full_name: "מטפל למחיקה",
        id_number: "123",
        profession: "ריפוי בעיסוק",
        institution: "",
        email: "target@example.com",
        phone: "0501234567",
        subscription_status: "free",
        payment_exempt: false,
        child_count: 0,
        is_admin: false,
        created_at: "2026-01-01T00:00:00.000Z",
        email_verified: false,
        has_whatsapp_consent: false,
      },
    ],
    refetch: vi.fn(async () => undefined),
  },
  invokeApi: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

vi.mock("@/hooks/use-all-therapists", () => ({
  useAllTherapists: () => ({
    therapists: testState.therapists,
    loading: false,
    error: null,
    refetch: testState.refetch,
  }),
}));

vi.mock("@/hooks/use-organizations", () => ({
  useOrganizations: () => ({
    organizations: [],
    loading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showSuccess, showError }));
vi.mock("@/lib/audit", () => ({ logAuditAction: vi.fn() }));
vi.mock("@/components/AddUserDialog", () => ({
  AddUserDialog: () => null,
}));
vi.mock("@/components/EditUserSubscriptionDialog", () => ({
  EditUserSubscriptionDialog: () => null,
}));

import AdminUsers from "@/pages/admin/AdminUsers";

beforeEach(() => {
  cleanup();
  testState.refetch.mockClear();
  invokeApi.mockReset();
  showSuccess.mockReset();
  showError.mockReset();
  invokeApi.mockImplementation(async (route: string) => {
    if (route.includes("/verification-link")) {
      return {
        data: {
          verificationUrl:
            "https://stepupapp.co/auth?type=signup&verify_token=signed.payload",
          expiresAt: "2027-01-01T10:00:00.000Z",
          phone: "972501234567",
          hasWhatsappConsent: false,
        },
        error: null,
      };
    }
    return { data: { success: true, email_verified: true }, error: null };
  });
});

describe("AdminUsers delete confirmation", () => {
  it("opens the Hebrew in-app confirmation and cancels without calling the API", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/users"]}>
        <AdminUsers />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "מחיקת משתמש" }));

    expect(screen.getByRole("heading", { name: "מחיקת משתמש" })).toBeTruthy();
    expect(
      screen.getByText(/האם אתה בטוח שברצונך למחוק את המשתמש "מטפל למחיקה"\?/),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "ביטול" }));

    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: "מחיקת משתמש" })).toBeNull();
    });
    expect(invokeApi).not.toHaveBeenCalled();
    expect(testState.refetch).not.toHaveBeenCalled();
  });

  it("confirms deletion through the real admin API contract and refreshes the list", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/users"]}>
        <AdminUsers />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "מחיקת משתמש" }));
    fireEvent.click(screen.getByRole("button", { name: "מחק" }));

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith("admin/delete-user", {
        user_id: "therapist-target",
      });
    });
    expect(showSuccess).toHaveBeenCalledWith("המשתמש נמחק בהצלחה");
    expect(testState.refetch).toHaveBeenCalledTimes(1);
    expect(showError).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: "מחיקת משתמש" })).toBeNull();
    });
  });
});

describe("AdminUsers email verification actions", () => {
  it("shows pending status and offers WhatsApp verification without the consent checkbox", async () => {
    const whatsappWindow = {
      location: { href: "" },
      opener: window,
      close: vi.fn(),
    };
    const openSpy = vi.spyOn(window, "open").mockReturnValue(whatsappWindow as unknown as Window);

    render(
      <MemoryRouter initialEntries={["/admin/users"]}>
        <AdminUsers />
      </MemoryRouter>,
    );

    expect(screen.getByText("ממתין לאימות")).toBeTruthy();
    expect(screen.getByTestId("verification-consent-note-therapist-target")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "קישור אימות בוואטסאפ למטפל למחיקה" }),
    );

    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledWith("about:blank", "_blank");
      expect(whatsappWindow.location.href).toContain("https://wa.me/972501234567?text=");
      expect(decodeURIComponent(whatsappWindow.location.href)).toContain(
        "https://stepupapp.co/auth?type=signup&verify_token=signed.payload",
      );
      expect(decodeURIComponent(whatsappWindow.location.href)).not.toContain("מבצע");
      expect(decodeURIComponent(whatsappWindow.location.href)).not.toContain("דיוור");
    });
    expect(invokeApi).toHaveBeenCalledWith(
      "admin/users/therapist-target/verification-link",
      {},
      { method: "POST" },
    );
  });

  it("copies the signed link when a phone is unavailable and manually verifies after confirmation", async () => {
    testState.therapists[0].phone = "";
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);

    render(
      <MemoryRouter initialEntries={["/admin/users"]}>
        <AdminUsers />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("button", { name: "העתק קישור אימות למטפל למחיקה" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "קישור אימות בוואטסאפ למטפל למחיקה" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "העתק קישור אימות למטפל למחיקה" }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        "https://stepupapp.co/auth?type=signup&verify_token=signed.payload",
      );
    });

    fireEvent.click(
      screen.getByRole("button", { name: "אמת ידנית את האימייל של מטפל למחיקה" }),
    );
    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith(
        "admin/users/therapist-target/verify-email-manually",
        {},
        { method: "POST" },
      );
    });
    expect(window.confirm).toHaveBeenCalledWith(
      "לאמת ידנית את כתובת האימייל של מטפל למחיקה?",
    );
    expect(showSuccess).toHaveBeenCalledWith("כתובת האימייל אומתה ידנית");
    expect(testState.refetch).toHaveBeenCalled();
  });
});