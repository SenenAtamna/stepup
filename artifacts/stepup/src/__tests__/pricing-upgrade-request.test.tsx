// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { invokeApi, getUser, navigate, showError, showSuccess } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  getUser: vi.fn(),
  navigate: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));
const therapist = { id: "therapist-1", name: "מטפל לבדיקה" };
const refetchTherapist = vi.fn();

vi.mock("react-router-dom", () => ({
  useNavigate: () => navigate,
}));

vi.mock("@/components/DashboardLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/AdminWhatsAppHelp", () => ({
  AdminWhatsAppHelp: () => null,
}));

vi.mock("@/hooks/use-therapist", () => ({
  useTherapist: () => ({
    therapist,
    refetch: refetchTherapist,
  }),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: { auth: { getUser } },
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showError, showSuccess }));

import PricingPage from "@/pages/Pricing";

const request = (plan: "monthly" | "annual") => ({
  id: `request-${plan}`,
  therapist_id: "therapist-1",
  plan,
  status: "pending" as const,
  current_subscription_status: "free",
  current_subscription_expires_at: null,
  current_payment_exempt: false,
  current_is_admin: false,
  current_payment_status: "unpaid",
  admin_notes: null,
  reviewed_at: null,
  reviewed_by: null,
  created_at: "2026-09-12T09:00:00.000Z",
  updated_at: "2026-09-12T09:00:00.000Z",
});

describe("Pricing multi-patient request flow", () => {
  beforeEach(() => {
    cleanup();
    getUser.mockResolvedValue({ data: { user: { id: "therapist-1" } } });
    invokeApi.mockImplementation(async (_route: string, body: { action: string; plan?: "monthly" | "annual" }) => {
      if (body.action === "list") return { data: { requests: [] }, error: null };
      return { data: { request: request(body.plan ?? "monthly") }, error: null };
    });
    navigate.mockReset();
    showError.mockReset();
    showSuccess.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it.each(["monthly", "annual"] as const)("submits the %s expansion request and shows pending status", async (plan) => {
    render(<PricingPage />);

    expect(screen.queryByText(/₪49|₪490/)).toBeNull();

    const option = plan === "annual" ? /יותר מ.*3 מטופלים פעילים.*שנתי/ : /יותר מ.*3 מטופלים פעילים.*חודשי/;
    fireEvent.click(await screen.findByRole("button", { name: option }));
    fireEvent.click(await screen.findByRole("button", { name: "שליחת בקשת הרחבה" }));

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith("upgrade-requests", {
        action: "create",
        plan,
      });
    });
    expect(await screen.findByText("בקשה ממתינה לטיפול")).toBeTruthy();
    expect(showSuccess).toHaveBeenCalledWith("הבקשה נשלחה למנהל המערכת");
  });
});