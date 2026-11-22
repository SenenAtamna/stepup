// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { invokeApi, showError, showSuccess, folder, refetch } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
  refetch: vi.fn(),
  folder: {
    therapist: {
      id: "therapist-target",
      full_name: "מטפל לבדיקה",
      id_number: "123",
      birth_date: null,
      profession: "ריפוי בעיסוק",
      license_number: null,
      institution: null,
      email: "therapist@example.com",
      phone: "050-1234567",
      organization_id: null,
      organization: null,
      subscription_status: "free",
      subscription_expires_at: null,
      payment_exempt: false,
      payment_exempt_reason: null,
      payment_exempt_until: null,
      payment_method: null,
      payment_status: "unpaid",
      payment_notes: null,
      is_admin: false,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: null,
    },
    children: [],
    billingHistory: [],
    billingHistoryAvailable: true,
    aiUsage: {
      summary: {
        eventCount: 0,
        generationCount: 0,
        totalCostUsd: 0,
        totalInputTokens: 0,
        totalOutputTokens: 0,
        totalTokens: 0,
        unknownCostCount: 0,
        byModel: {},
        byType: {},
      },
      events: [],
    },
  },
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showError, showSuccess }));
vi.mock("@/lib/audit", () => ({ logAuditAction: vi.fn() }));
vi.mock("@/hooks/use-all-therapists", () => ({
  useAllTherapists: () => ({
    therapists: [{
      id: "therapist-target",
      full_name: "מטפל לבדיקה",
      id_number: "123",
      profession: "ריפוי בעיסוק",
      institution: "",
      email: "therapist@example.com",
      phone: "050-1234567",
      subscription_status: "free",
      payment_exempt: false,
      child_count: 0,
      is_admin: false,
      created_at: "2026-01-01T00:00:00.000Z",
    }],
    loading: false,
    error: null,
    refetch,
  }),
}));
vi.mock("@/hooks/use-organizations", () => ({
  useOrganizations: () => ({ organizations: [] }),
}));
vi.mock("@/hooks/use-therapist-folder", () => ({
  useTherapistFolder: () => ({ folder, loading: false, error: null, refetch }),
}));
vi.mock("@/components/AddUserDialog", () => ({ AddUserDialog: () => null }));
vi.mock("@/components/EditUserSubscriptionDialog", () => ({
  EditUserSubscriptionDialog: () => null,
}));
vi.mock("@/components/AddBillingHistoryDialog", () => ({
  AddBillingHistoryDialog: () => null,
}));
vi.mock("@/components/ConfirmDeleteDialog", () => ({ default: () => null }));

import AdminUsers from "@/pages/admin/AdminUsers";
import AdminTherapistFolder from "@/pages/admin/AdminTherapistFolder";

let whatsappWindow: { location: { href: string }; opener: Window | null; close: ReturnType<typeof vi.fn> };

beforeEach(() => {
  cleanup();
  invokeApi.mockReset().mockResolvedValue({
    data: {
      reset_link: "https://stepupapp.co/auth?type=recovery#token_hash=one-time-test-hash",
      phone: "050-1234567",
      full_name: "מטפל לבדיקה",
    },
    error: null,
  });
  showError.mockReset();
  showSuccess.mockReset();
  refetch.mockReset();
  whatsappWindow = { location: { href: "" }, opener: null, close: vi.fn() };
  vi.spyOn(window, "open").mockReturnValue(whatsappWindow as unknown as Window);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const expectWhatsAppDraft = async () => {
  await waitFor(() => {
    expect(invokeApi).toHaveBeenCalledWith("admin/reset-password-whatsapp", {
      user_id: "therapist-target",
    });
  });
  expect(whatsappWindow.location.href).toContain("https://wa.me/972501234567?text=");
  expect(decodeURIComponent(whatsappWindow.location.href)).toContain(
    "https://stepupapp.co/auth?type=recovery#token_hash=one-time-test-hash",
  );
  expect(decodeURIComponent(whatsappWindow.location.href)).not.toContain(
    "auth.example.test",
  );
  expect(showSuccess).toHaveBeenCalledWith(
    "נפתחה טיוטת WhatsApp. יש ללחוץ על שליחה כדי להעביר את הקישור.",
  );
};

describe("WhatsApp password reset entry points", () => {
  it("uses the authenticated route from the users list and opens a draft", async () => {
    render(
      <MemoryRouter>
        <AdminUsers />
      </MemoryRouter>,
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "פתיחת טיוטת קישור לאיפוס בוואטסאפ; יש ללחוץ על שליחה",
      }),
    );

    await expectWhatsAppDraft();
    expect(screen.getByText(/WhatsApp נפתחת כטיוטה; יש ללחוץ על שליחה/)).toBeTruthy();
  });

  it("uses the authenticated route from the therapist folder and explains the draft", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/therapist/therapist-target"]}>
        <Routes>
          <Route path="/admin/therapist/:therapistId" element={<AdminTherapistFolder />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "איפוס סיסמה בוואטסאפ" }));

    await expectWhatsAppDraft();
    expect(screen.getByText(/פתיחת WhatsApp תציג טיוטה בלבד/)).toBeTruthy();
  });
});
