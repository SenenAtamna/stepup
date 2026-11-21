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

const publicPlans = [{
  id: "free-plan",
  name: "החשבון החינמי",
  plan_type: "personal",
  price_incl_vat: 0,
  billing_cycle: "monthly",
  max_seats: 1,
  max_children: 3,
  features: [],
}];

describe("Pricing multi-patient request flow", () => {
  beforeEach(() => {
    cleanup();
    useAuth.mockReturnValue({ user: { id: "therapist-1" }, loading: false });
    invokeApi.mockReset();
    invokeApi.mockImplementation(async (route: string, body: { action?: string; plan?: "monthly" | "annual" }) => {
      if (route === "pricing-plans") {
        return { data: { visible: true, plans: publicPlans }, error: null };
      }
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

  it("renders the pending-request and WhatsApp actions at matching sizes", async () => {
    invokeApi.mockImplementation(async (route: string, body: { action?: string }) => {
      if (route === "pricing-plans") {
        return { data: { visible: true, plans: [] }, error: null };
      }
      if (body.action === "list") {
        return { data: { requests: [request("monthly")] }, error: null };
      }
      return { data: { request: request("monthly") }, error: null };
    });

    render(<MemoryRouter initialEntries={["/pricing"]}><PricingPage /></MemoryRouter>);

    const actions = await screen.findByTestId("pricing-request-actions");
    const pendingButton = await screen.findByRole("button", { name: "בקשה ממתינה לטיפול" });
    const whatsappLink = screen.getByRole("link", { name: "בקשת הרחבה מול מנהל המערכת" });
    expect(actions.className).toContain("sm:grid-cols-2");
    expect(pendingButton.className).toContain("w-full");
    expect(pendingButton.className).toContain("h-11");
    expect(whatsappLink.className).toContain("w-full");
    expect(whatsappLink.className).toContain("h-11");
  });

  it("keeps anonymous visitors on public pricing without reading account requests", async () => {
    useAuth.mockReturnValue({ user: null, loading: false });
    render(<MemoryRouter initialEntries={["/pricing"]}><PricingPage /></MemoryRouter>);
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toContain("מסלולים ומחירים");
    expect(screen.getByRole("heading", { name: "החשבון החינמי" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /כניסה לשליחת בקשת הרחבה/ }).getAttribute("href")).toBe("/auth");
    expect(screen.queryByRole("button", { name: "שליחת בקשת הרחבה" })).toBeNull();
    expect(screen.queryByText("הבקשה האחרונה שלך")).toBeNull();
    expect(invokeApi.mock.calls.some(([route]) => route === "upgrade-requests")).toBe(false);
  });

  it("does not fetch account data while authentication is loading", async () => {
    useAuth.mockReturnValue({ user: { id: "previous-session" }, loading: true });
    render(<MemoryRouter><PricingPage /></MemoryRouter>);
    expect(await screen.findByRole("heading", { level: 1 })).toBeTruthy();
    expect(invokeApi.mock.calls.some(([route]) => route === "upgrade-requests")).toBe(false);
  });

  it("clears account-specific state when the visitor signs out", async () => {
    invokeApi.mockImplementation(async (route: string, body: { action?: string }) => {
      if (route === "pricing-plans") {
        return { data: { visible: true, plans: publicPlans }, error: null };
      }
      if (body.action === "list") {
        return { data: { requests: [request("monthly")] }, error: null };
      }
      return { data: null, error: null };
    });
    const view = render(<MemoryRouter><PricingPage /></MemoryRouter>);
    expect(await screen.findByText("הבקשה האחרונה שלך")).toBeTruthy();
    useAuth.mockReturnValue({ user: null, loading: false });
    view.rerender(<MemoryRouter><PricingPage /></MemoryRouter>);
    expect(screen.queryByText("הבקשה האחרונה שלך")).toBeNull();
    expect(screen.queryByRole("button", { name: "בקשה ממתינה לטיפול" })).toBeNull();
  });
});