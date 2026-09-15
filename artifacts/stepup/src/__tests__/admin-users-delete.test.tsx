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
        phone: "",
        subscription_status: "free",
        payment_exempt: false,
        child_count: 0,
        is_admin: false,
        created_at: "2026-01-01T00:00:00.000Z",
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
  invokeApi.mockResolvedValue({ data: { success: true }, error: null });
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