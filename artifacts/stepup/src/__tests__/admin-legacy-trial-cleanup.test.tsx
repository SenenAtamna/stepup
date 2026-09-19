// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { invokeApi, showError, showSuccess } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showError, showSuccess }));

import AdminLegacyTrialCleanup from "@/pages/admin/AdminLegacyTrialCleanup";

const previewProfiles = [
  {
    id: "profile-a",
    subscription_status: "trial",
    subscription_expires_at: "2026-09-01T00:00:00.000Z",
    payment_method: "bit",
    payment_status: "pending",
    payment_notes: "בדיקה",
  },
  {
    id: "profile-b",
    subscription_status: "trial",
    subscription_expires_at: null,
    payment_method: null,
    payment_status: "unpaid",
    payment_notes: null,
  },
];

beforeEach(() => {
  cleanup();
  invokeApi.mockReset();
  showError.mockReset();
  showSuccess.mockReset();
  invokeApi.mockImplementation(async (_route: string, body: { action: string }) => {
    if (body.action === "preview") {
      return {
        data: { action: "preview", profiles: previewProfiles, profile_ids: ["profile-a", "profile-b"], count: 2 },
        error: null,
      };
    }
    return {
      data: {
        action: "execute",
        profile_ids: ["profile-a"],
        changed_profile_ids: ["profile-a"],
        changed_count: 1,
      },
      error: null,
    };
  });
});

describe("AdminLegacyTrialCleanup", () => {
  it("confirms and executes only the selected profile IDs, then shows the API result", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/legacy-trial-cleanup"]}>
        <AdminLegacyTrialCleanup />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("profile-a")).toBeTruthy();
      expect(screen.getByText("profile-b")).toBeTruthy();
    });
    expect(
      (screen.getByRole("button", { name: "המשך לניקוי (0)" }) as HTMLButtonElement).disabled,
    ).toBe(true);

    fireEvent.click(screen.getByRole("checkbox", { name: "בחר פרופיל profile-a" }));
    fireEvent.click(screen.getByRole("button", { name: "המשך לניקוי (1)" }));

    expect(screen.getByRole("heading", { name: "אישור ניקוי חשבונות ניסיון" })).toBeTruthy();
    expect(screen.getByText("profile-a", { selector: "code" })).toBeTruthy();
    expect(screen.queryByText("profile-b", { selector: "code" })).toBeNull();
    expect(invokeApi).toHaveBeenCalledWith("admin/legacy-trial-migration", { action: "preview" });

    fireEvent.click(screen.getByRole("button", { name: "אשר ובצע ניקוי" }));

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith("admin/legacy-trial-migration", {
        action: "execute",
        profile_ids: ["profile-a"],
      });
    });
    expect(showSuccess).toHaveBeenCalledWith("הניקוי הושלם עבור 1 חשבונות");
    expect(screen.getByRole("heading", { name: "תוצאת הניקוי" })).toBeTruthy();
    expect(document.body.textContent).toContain("1 פרופילים ששונו מתוך 1 מזהים שנשלחו לביצוע.");
    expect(document.body.textContent).toContain("profile-a");
    expect(showError).not.toHaveBeenCalled();
  });
});