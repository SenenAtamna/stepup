// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { invokeApi, useAuth, showError, showSuccess } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  useAuth: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));
import { MemoryRouter } from "react-router-dom";

vi.mock("@/components/AdminWhatsAppHelp", () => ({
  AdminWhatsAppHelp: () => null,
}));

vi.mock("@/components/AuthProvider", () => ({ useAuth }));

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
    useAuth.mockReturnValue({ user: { id: "therapist-1" }, loading: false });
    invokeApi.mockReset();
    invokeApi.mockImplementation(async (_route: string, body: { action: string; plan?: "monthly" | "annual" }) => {
      if (body.action === "list") return { data: { requests: [] }, error: null };
      return { data: { request: request(body.plan ?? "monthly") }, error: null };
    });
    showError.mockReset();
    showSuccess.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it.each(["monthly", "annual"] as const)("submits the %s expansion request and shows pending status", async (plan) => {
    render(<MemoryRouter initialEntries={["/pricing"]}><PricingPage /></MemoryRouter>);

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

  it("keeps anonymous visitors on public pricing without reading account requests", () => {
    useAuth.mockReturnValue({ user: null, loading: false });
    render(<MemoryRouter initialEntries={["/pricing"]}><PricingPage /></MemoryRouter>);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("מסלולים ומחירים");
    expect(screen.getByRole("heading", { name: "החשבון החינמי — ₪0" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /כניסה לשליחת בקשת הרחבה/ }).getAttribute("href")).toBe("/auth");
    expect(screen.queryByRole("button", { name: "שליחת בקשת הרחבה" })).toBeNull();
    expect(screen.queryByText("הבקשה האחרונה שלך")).toBeNull();
    expect(invokeApi).not.toHaveBeenCalled();
  });

  it("does not fetch account data while authentication is loading", () => {
    useAuth.mockReturnValue({ user: { id: "previous-session" }, loading: true });
    render(<MemoryRouter><PricingPage /></MemoryRouter>);
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    expect(invokeApi).not.toHaveBeenCalled();
  });

  it("clears account-specific state when the visitor signs out", async () => {
    invokeApi.mockResolvedValue({ data: { requests: [request("monthly")] }, error: null });
    const view = render(<MemoryRouter><PricingPage /></MemoryRouter>);
    expect(await screen.findByText("הבקשה האחרונה שלך")).toBeTruthy();
    useAuth.mockReturnValue({ user: null, loading: false });
    view.rerender(<MemoryRouter><PricingPage /></MemoryRouter>);
    expect(screen.queryByText("הבקשה האחרונה שלך")).toBeNull();
    expect(screen.queryByRole("button", { name: "בקשה ממתינה לטיפול" })).toBeNull();
  });
});