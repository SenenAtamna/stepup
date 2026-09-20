// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

const { invokeApi, refetch, showSuccess, showError } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  refetch: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

vi.mock("@/hooks/use-therapist", () => ({
  useTherapist: () => ({
    therapist: {
      organizationId: "deleted-organization",
      isAdmin: true,
    },
    refetch,
  }),
}));
vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showSuccess, showError }));

import Organizations from "@/pages/Organizations";

beforeEach(() => {
  cleanup();
  invokeApi.mockReset();
  refetch.mockReset();
  showSuccess.mockReset();
  showError.mockReset();
});

describe("organization selection after a forced deletion", () => {
  it("marks the remaining organization active even when the old profile pointer is stale", async () => {
    invokeApi.mockResolvedValue({
      data: {
        organizations: [
          { id: "remaining-organization", name: "הארגון שנותר", organization_role: "therapist" },
        ],
        active_organization_id: null,
        organization: null,
        organization_patients: [],
      },
      error: null,
    });

    render(
      <MemoryRouter>
        <Organizations />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "כניסה לארגון" })).toBeTruthy();
    });
    expect(screen.getByText("הארגון שנותר")).toBeTruthy();
    expect(screen.queryByTestId("button-leave-organization-remaining-organization")).toBeNull();
  });

  it("switches between multiple approved organizations through the API", async () => {
    invokeApi
      .mockResolvedValueOnce({
        data: {
          organizations: [
            { id: "organization-one", name: "ארגון ראשון", organization_role: "therapist" },
            { id: "organization-two", name: "ארגון שני", organization_role: "therapist" },
          ],
          active_organization_id: "organization-one",
          organization_patients: [],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          active_organization_id: "organization-two",
          organization: { id: "organization-two", name: "ארגון שני" },
          organization_patients: [
            { id: "organization-child", name: "ילד בארגון", age: 8, class_name: "ב׳", status: "פעיל" },
          ],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { success: true },
        error: null,
      });

    render(
      <MemoryRouter>
        <Organizations />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: "כניסה לארגון" })).toHaveLength(2);
    });
    fireEvent.click(screen.getAllByRole("button", { name: "כניסה לארגון" })[1]);

    await waitFor(() => {
      expect(invokeApi).toHaveBeenLastCalledWith("organization-context", {
        organization_id: "organization-two",
      });
    });
    expect(screen.getByText("תיקיית הארגון")).toBeTruthy();
    expect(screen.getByTestId("link-open-organization-patient-organization-child").getAttribute("href")).toBe(
      "/stepup-school-clinic/children/organization-child?organization_id=organization-two",
    );
    const leaveButton = screen.getByRole("button", { name: "התנתקות מהארגון" });
    expect(leaveButton).toBeTruthy();
    fireEvent.click(leaveButton);
    expect(screen.getByText("השיוכים הפעילים שלך לארגון יוסרו. החשבון והמטופלים הפרטיים שלך יישארו ללא שינוי.")).toBeTruthy();
    fireEvent.click(screen.getByTestId("confirm-leave-organization"));
    await waitFor(() => {
      expect(invokeApi).toHaveBeenLastCalledWith("organization-leave", {
        organization_id: "organization-two",
      });
    });
  });
});