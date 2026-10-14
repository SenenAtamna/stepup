// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { organizations, refetch, showSuccess, showError, invokeApi } = vi.hoisted(() => ({
  organizations: [{
    id: "org-with-users",
    name: "ארגון עם משתמשים",
    type: "clinic",
    max_therapists: 10,
    max_children: 20,
    created_at: "2026-01-01T00:00:00.000Z",
    therapist_count: 2,
  }],
  refetch: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn(),
  invokeApi: vi.fn(),
}));

vi.mock("@/hooks/use-organizations", () => ({
  useOrganizations: () => ({
    organizations,
    loading: false,
    error: null,
    refetch,
  }),
}));
vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showSuccess, showError }));
vi.mock("@/components/AddOrganizationDialog", () => ({
  AddOrganizationDialog: () => null,
}));
vi.mock("@/components/EditOrganizationDialog", () => ({
  EditOrganizationDialog: () => null,
}));

import AdminOrganizations from "@/pages/admin/AdminOrganizations";

beforeEach(() => {
  cleanup();
  invokeApi.mockReset();
  refetch.mockReset();
  showSuccess.mockReset();
  showError.mockReset();
});

describe("AdminOrganizations deletion", () => {
  it("copies a direct organization entry URL for an admin to send", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    render(
      <MemoryRouter initialEntries={["/admin/organizations"]}>
        <AdminOrganizations />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByTestId("button-copy-organization-link-org-with-users"));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        `${window.location.origin}/organization/org-with-users`,
      );
      expect(showSuccess).toHaveBeenCalledWith("קישור הכניסה לארגון הועתק");
    });
  });

  it("requires the admin password and force deletes an organization with users", async () => {
    invokeApi.mockResolvedValue({ data: { success: true }, error: null });

    render(
      <MemoryRouter initialEntries={["/admin/organizations"]}>
        <AdminOrganizations />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "מחיקה כפויה של ארגון" }));
    fireEvent.change(screen.getByLabelText("הזינו את סיסמת המנהל/ת כדי לאשר"), {
      target: { value: "correct-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "מחק לצמיתות" }));

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith("admin/force-delete-organization", {
        organization_id: "org-with-users",
        password: "correct-password",
      });
    });
    expect(showError).not.toHaveBeenCalled();
    expect(showSuccess).toHaveBeenCalledWith("הארגון נמחק בהצלחה");
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("keeps the dialog open when the password is rejected", async () => {
    invokeApi.mockResolvedValue({
      data: null,
      error: new Error("סיסמת המנהל/ת שגויה"),
    });

    render(
      <MemoryRouter initialEntries={["/admin/organizations"]}>
        <AdminOrganizations />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "מחיקה כפויה של ארגון" }));
    fireEvent.change(screen.getByLabelText("הזינו את סיסמת המנהל/ת כדי לאשר"), {
      target: { value: "wrong-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "מחק לצמיתות" }));

    await waitFor(() => {
      expect(showError).toHaveBeenCalledWith("סיסמת המנהל/ת שגויה");
    });
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(refetch).not.toHaveBeenCalled();
  });
});