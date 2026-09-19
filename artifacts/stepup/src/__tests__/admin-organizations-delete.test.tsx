// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { supabase, organizations, refetch, showSuccess, showError, logAuditAction } = vi.hoisted(() => {
  const state = {
    memberships: [] as Array<{ user_id: string | null }>,
    deleteError: null as Error | null,
  };

  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    order: vi.fn(() => query),
    then: (resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: state.memberships, error: null }).then(resolve),
  };

  const supabase = {
    from: vi.fn((table: string) => {
      if (table === "organization_memberships") return query;
      return {
        delete: vi.fn(() => ({
          eq: vi.fn(() => Promise.resolve({ error: state.deleteError })),
        })),
      };
    }),
  };

  return {
    supabase,
    organizations: [{
      id: "org-empty",
      name: "ארגון ריק",
      type: "clinic",
      max_therapists: 10,
      max_children: 20,
      created_at: "2026-01-01T00:00:00.000Z",
      therapist_count: 0,
    }],
    refetch: vi.fn(),
    showSuccess: vi.fn(),
    showError: vi.fn(),
    logAuditAction: vi.fn(),
    state,
  };
});

vi.mock("@/hooks/use-organizations", () => ({
  useOrganizations: () => ({
    organizations,
    loading: false,
    error: null,
    refetch,
  }),
}));
vi.mock("@/lib/supabase", () => ({ supabase }));
vi.mock("@/utils/toast", () => ({ showSuccess, showError }));
vi.mock("@/lib/audit", () => ({ logAuditAction }));
vi.mock("@/components/AddOrganizationDialog", () => ({
  AddOrganizationDialog: () => null,
}));
vi.mock("@/components/EditOrganizationDialog", () => ({
  EditOrganizationDialog: () => null,
}));

import AdminOrganizations from "@/pages/admin/AdminOrganizations";

beforeEach(() => {
  cleanup();
  supabase.from.mockClear();
  showSuccess.mockReset();
  showError.mockReset();
  refetch.mockReset();
  logAuditAction.mockReset();
});

describe("AdminOrganizations deletion", () => {
  it("allows deleting an organization when only stale profile links exist", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/organizations"]}>
        <AdminOrganizations />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "מחיקת ארגון" }));
    fireEvent.click(screen.getByRole("button", { name: "מחק" }));

    await waitFor(() => {
      expect(supabase.from).toHaveBeenCalledWith("organization_memberships");
      expect(supabase.from).toHaveBeenCalledWith("organizations");
    });
    expect(showError).not.toHaveBeenCalled();
    expect(showSuccess).toHaveBeenCalledWith("הארגון נמחק בהצלחה");
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});