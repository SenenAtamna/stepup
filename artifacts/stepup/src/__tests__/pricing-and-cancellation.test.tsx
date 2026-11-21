// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";

const { invokeApi, showError, showSuccess } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showError, showSuccess }));

import PlanInformation from "@/components/public/PlanInformation";
import { LicenseAndCancellationCard } from "@/components/LicenseAndCancellationCard";

function CurrentPath() {
  const location = useLocation();
  return <output data-testid="current-path">{location.pathname}</output>;
}

const statusPayload = {
  personal: {
    status: "free",
    expires_at: null,
    payment_exempt: false,
    payment_status: "unpaid",
  },
  institutional: [],
  pending_cancellation: null,
};

beforeEach(() => {
  cleanup();
  invokeApi.mockReset();
  showError.mockReset();
  showSuccess.mockReset();
});

afterEach(cleanup);

describe("public pricing visibility", () => {
  it("does not expose plan prices when the server-side visibility flag is false", async () => {
    invokeApi.mockResolvedValue({
      data: { visible: false, plans: [] },
      error: null,
    });

    render(<MemoryRouter><PlanInformation /></MemoryRouter>);

    expect(await screen.findByText("פרטי המחירון אינם מוצגים כרגע")).toBeTruthy();
    expect(screen.queryByText(/₪/)).toBeNull();
    expect(invokeApi).toHaveBeenCalledWith(
      "pricing-plans",
      {},
      { method: "GET", allowAnon: true },
    );
  });

  it("renders accessible top navigation buttons and follows each destination", async () => {
    invokeApi.mockResolvedValue({
      data: { visible: false, plans: [] },
      error: null,
    });
    render(
      <MemoryRouter initialEntries={["/pricing"]}>
        <PlanInformation />
        <CurrentPath />
      </MemoryRouter>,
    );

    expect(await screen.findByText("פרטי המחירון אינם מוצגים כרגע")).toBeTruthy();
    const nav = screen.getByRole("navigation", { name: "קישורים ראשיים" });
    expect(nav.className).toContain("grid-cols-2");
    expect(nav.className).toContain("sm:flex");

    const destinations = [
      ["StepUp — דף הבית", "/"],
      ["פתיחת חשבון חינמי", "/join"],
      ["כניסה למערכת", "/auth"],
      ["מרכז הפרטיות", "/privacy"],
    ] as const;
    for (const [label, path] of destinations) {
      const link = screen.getByRole("link", { name: label });
      expect(link.getAttribute("href")).toBe(path);
      expect(link.className).toContain("min-h-11");
      fireEvent.click(link);
      expect(screen.getByTestId("current-path").textContent).toBe(path);
    }
  });

  it("shows only the published plans when public pricing is enabled", async () => {
    invokeApi.mockResolvedValue({
      data: {
        visible: true,
        plans: [{
          id: "plan-1",
          name: "מסלול צוות",
          plan_type: "team",
          price_incl_vat: 250,
          billing_cycle: "monthly",
          max_seats: 10,
          max_children: 20,
          features: ["ניהול צוות"],
        }],
      },
      error: null,
    });

    render(<MemoryRouter><PlanInformation /></MemoryRouter>);

    expect(await screen.findByRole("heading", { name: "מסלול צוות" })).toBeTruthy();
    expect(screen.getByText(/250/)).toBeTruthy();
    expect(screen.getByText("ניהול צוות")).toBeTruthy();
  });

  it("balances an odd number of public plans across desktop and tablet layouts", async () => {
    invokeApi.mockResolvedValue({
      data: {
        visible: true,
        plans: ["אישי", "צוותי", "מוסדי"].map((name, index) => ({
          id: `plan-${index}`,
          name,
          plan_type: index === 0 ? "personal" : index === 1 ? "team" : "institutional",
          price_incl_vat: 100 + index,
          billing_cycle: "monthly",
          max_seats: null,
          max_children: 10,
          features: [],
        })),
      },
      error: null,
    });

    render(<MemoryRouter><PlanInformation /></MemoryRouter>);

    const cards = await screen.findAllByRole("article");
    const grid = cards[0].parentElement;
    expect(cards).toHaveLength(3);
    expect(grid?.className).toContain("md:grid-cols-2");
    expect(grid?.className).toContain("lg:grid-cols-3");
    expect(grid?.className).toContain("items-start");
    expect(cards[2].className).toContain("md:col-span-2");
    expect(cards[2].className).toContain("lg:col-span-1");
  });
});

describe("account license and cancellation", () => {
  it("shows license status and submits a timestamped cancellation request", async () => {
    invokeApi.mockImplementation(async (route: string) => {
      if (route === "account/license-status") {
        return { data: statusPayload, error: null };
      }
      if (route === "account/cancellation-requests") {
        return {
          data: {
            request: {
              id: "request-1",
              request_type: "subscription",
              requested_at: "2026-11-21T12:00:00.000Z",
              status: "pending",
            },
            already_pending: false,
          },
          error: null,
        };
      }
      return { data: null, error: new Error("unexpected route") };
    });

    render(<LicenseAndCancellationCard />);

    expect(await screen.findByText("מסלול אישי")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "תיעוד בקשת ביטול" }));
    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith("account/cancellation-requests", {
        request_type: "subscription",
      });
    });
    expect(showSuccess).toHaveBeenCalledWith("בקשת הביטול תועדה ותטופל על ידי STEPUP");
  });

  it("does not offer a duplicate request when one is already pending", async () => {
    invokeApi.mockResolvedValue({
      data: {
        ...statusPayload,
        pending_cancellation: {
          id: "request-1",
          request_type: "transaction",
          requested_at: "2026-11-21T12:00:00.000Z",
          status: "pending",
        },
      },
      error: null,
    });

    render(<LicenseAndCancellationCard />);

    expect(await screen.findByText(/קיימת בקשת ביטול עסקה פתוחה/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "תיעוד בקשת ביטול" })).toBeNull();
  });
});
