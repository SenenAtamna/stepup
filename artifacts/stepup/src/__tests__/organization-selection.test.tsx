// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const { invokeApi, refetch, showSuccess, showError } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  refetch: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

vi.mock("@/hooks/use-therapist", () => ({
  useTherapist: () => ({
    therapist: {
      id: "administrator-1",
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
  sessionStorage.clear();
  invokeApi.mockReset();
  refetch.mockReset();
  showSuccess.mockReset();
  showError.mockReset();
});

describe("organization selection after a forced deletion", () => {
  it("opens the requested organization from its direct path", async () => {
    invokeApi.mockResolvedValue({
      data: {
        organizations: [
          { id: "organization-one", name: "ארגון ראשון", organization_role: "therapist" },
          { id: "organization-two", name: "ארגון שני", organization_role: "therapist" },
        ],
        active_organization_id: "organization-two",
        organization: { id: "organization-two", name: "ארגון שני" },
        organization_patients: [],
      },
      error: null,
    });

    render(
      <MemoryRouter initialEntries={["/organization/organization-two"]}>
        <Routes>
          <Route path="/organization/:organizationId" element={<Organizations />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith("organization-context", {
        organization_id: "organization-two",
      });
      expect(screen.getByRole("heading", { name: "ארגון שני" })).toBeTruthy();
    });
    expect(screen.queryByRole("heading", { name: "ארגון ראשון" })).toBeNull();
  });

  it("shows an access error instead of organization content when a direct path is not authorized", async () => {
    invokeApi.mockResolvedValue({
      data: null,
      error: { status: 403, message: "אין לך הרשאה לארגון שנבחר" },
    });

    render(
      <MemoryRouter initialEntries={["/organization/restricted-organization"]}>
        <Routes>
          <Route path="/organization/:organizationId" element={<Organizations />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("אין לך הרשאה לארגון שנבחר")).toBeTruthy();
    expect(screen.getByRole("button", { name: "חזרה לארגונים" })).toBeTruthy();
    expect(screen.queryByText("תיקיית הארגון")).toBeNull();
  });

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
      "/organization/organization-two/child/organization-child",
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

  it("restores the selected organization and its children after a page reload", async () => {
    sessionStorage.setItem("stepup:selected-organization:administrator-1", "organization-two");
    invokeApi.mockResolvedValue({
      data: {
        organizations: [
          { id: "organization-one", name: "ארגון ראשון", organization_role: null },
          { id: "organization-two", name: "ארגון שני", organization_role: null },
        ],
        active_organization_id: "organization-two",
        organization_patients: [
          { id: "organization-two-child", name: "ילד בארגון שני", age: 8, class_name: "ב׳", status: "פעיל" },
        ],
      },
      error: null,
    });

    render(
      <MemoryRouter>
        <Organizations />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("manager-organization-dashboard")).toBeTruthy();
      expect(screen.getByTestId("link-open-organization-patient-organization-two-child")).toBeTruthy();
    });
    expect(screen.getByRole("heading", { name: "ארגון שני" })).toBeTruthy();
    expect(screen.queryByText("ארגון ראשון")).toBeNull();
    expect(
      screen.getByTestId("link-open-organization-patient-organization-two-child").getAttribute("href"),
    ).toBe("/organization/organization-two/child/organization-two-child");
  });

  it("keeps the selected organization and offers an in-place retry after a temporary leave failure", async () => {
    invokeApi
      .mockResolvedValueOnce({
        data: {
          organizations: [
            { id: "organization-one", name: "ארגון ראשון", organization_role: "therapist" },
          ],
          active_organization_id: "organization-one",
          organization_patients: [],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          organization: { id: "organization-one", name: "ארגון ראשון" },
          organization_patients: [],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: {
          status: 503,
          code: "organization_leave_failed",
          message: "השירות אינו זמין כרגע",
        },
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
      expect(screen.getByRole("button", { name: "כניסה לארגון" })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: "כניסה לארגון" }));
    await waitFor(() => expect(screen.getByText("תיקיית הארגון")).toBeTruthy());

    fireEvent.click(screen.getByTestId("button-leave-opened-organization-organization-one"));
    fireEvent.click(screen.getByTestId("confirm-leave-organization"));

    await waitFor(() => {
      expect(screen.getByText("ההתנתקות לא הושלמה")).toBeTruthy();
      expect(screen.getByRole("button", { name: "נסה שוב" })).toBeTruthy();
      expect(screen.getByText("תיקיית הארגון")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "נסה שוב" }));
    await waitFor(() => {
      expect(screen.getByText("הארגונים שאליהם אני מחובר/ת")).toBeTruthy();
      expect(screen.queryByText("תיקיית הארגון")).toBeNull();
    });
  });

  it("explains a denied leave without offering a retry", async () => {
    invokeApi
      .mockResolvedValueOnce({
        data: {
          organizations: [
            { id: "organization-one", name: "ארגון ראשון", organization_role: "therapist" },
          ],
          active_organization_id: "organization-one",
          organization_patients: [],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          organization: { id: "organization-one", name: "ארגון ראשון" },
          organization_patients: [],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: {
          status: 403,
          code: "organization_leave_denied",
          message: "מנהל/ת ארגון לא יכול/ה להתנתק ללא העברת הניהול",
        },
      });

    render(
      <MemoryRouter>
        <Organizations />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "כניסה לארגון" })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: "כניסה לארגון" }));
    await waitFor(() => expect(screen.getByText("תיקיית הארגון")).toBeTruthy());
    fireEvent.click(screen.getByTestId("button-leave-opened-organization-organization-one"));
    fireEvent.click(screen.getByTestId("confirm-leave-organization"));

    await waitFor(() => {
      expect(screen.getByText("לא ניתן להתנתק מהארגון")).toBeTruthy();
      expect(screen.getByText("מנהל/ת ארגון לא יכול/ה להתנתק ללא העברת הניהול")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "נסה שוב" })).toBeNull();
    });
  });

  it("treats a retry after an already-completed leave as successful", async () => {
    invokeApi
      .mockResolvedValueOnce({
        data: {
          organizations: [
            { id: "organization-one", name: "ארגון ראשון", organization_role: "therapist" },
          ],
          active_organization_id: "organization-one",
          organization_patients: [],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          organization: { id: "organization-one", name: "ארגון ראשון" },
          organization_patients: [],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: {
          status: 403,
          code: "organization_membership_not_found",
          message: "המשתמש אינו משויך לארגון הזה",
        },
      });

    render(
      <MemoryRouter>
        <Organizations />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "כניסה לארגון" })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: "כניסה לארגון" }));
    await waitFor(() => expect(screen.getByText("תיקיית הארגון")).toBeTruthy());
    fireEvent.click(screen.getByTestId("button-leave-opened-organization-organization-one"));
    fireEvent.click(screen.getByTestId("confirm-leave-organization"));

    await waitFor(() => {
      expect(screen.getByText("הארגונים שאליהם אני מחובר/ת")).toBeTruthy();
      expect(screen.queryByText("תיקיית הארגון")).toBeNull();
    });
  });
});