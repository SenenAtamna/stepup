// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const { invokeApi, showError, showSuccess } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showError, showSuccess }));

import AdminPricingLicenses from "@/pages/admin/AdminPricingLicenses";

const blankState = {
  public_pricing_visible: false,
  plans: [],
  licenses: [],
  organizations: [],
  users: [],
};

beforeEach(() => {
  cleanup();
  invokeApi.mockReset();
  showError.mockReset();
  showSuccess.mockReset();
  invokeApi.mockImplementation(async (route: string, body?: Record<string, unknown>) => {
    if (route === "admin/cancellation-requests" && !body) {
      return { data: { requests: [] }, error: null };
    }
    if (route !== "admin/pricing-license-console") return { data: null, error: new Error("unexpected route") };
    if (!body) return { data: { state: blankState }, error: null };
    return {
      data: {
        state: { ...blankState, public_pricing_visible: body.action === "set_visibility" && body.visible === true },
      },
      error: null,
    };
  });
});

afterEach(cleanup);

describe("admin pricing and licenses console", () => {
  it("loads with public price display hidden and lets the admin change the visibility flag", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/pricing-licenses"]}>
        <AdminPricingLicenses />
      </MemoryRouter>,
    );

    const visibilitySwitch = await screen.findByRole("switch", { name: "הצגה או הסתרה של המחירים באתר" });
    expect(visibilitySwitch.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(visibilitySwitch);

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith(
        "admin/pricing-license-console",
        { action: "set_visibility", visible: true },
      );
    });
    expect(showSuccess).toHaveBeenCalledWith("המחירים פורסמו");
  });
});
