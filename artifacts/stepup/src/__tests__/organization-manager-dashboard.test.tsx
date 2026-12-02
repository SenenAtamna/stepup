// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const { invokeApi, refetch, therapistRef } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  refetch: vi.fn(),
  therapistRef: { current: { id: "user-1", organizationId: "org-a", isAdmin: false } as any },
}));

vi.mock("@/hooks/use-therapist", () => ({ useTherapist: () => ({ therapist: therapistRef.current, refetch }) }));
vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showSuccess: vi.fn(), showError: vi.fn() }));

import Organizations from "@/pages/Organizations";

const children = [
  { id: "c1", name: "נועה לוי", age: 6, class_name: "א1", status: "פעיל" },
  { id: "c2", name: "איתי כהן", age: 7, class_name: "ב2", status: "פעיל" },
];

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/organization/:organizationId" element={<Organizations />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  cleanup();
  sessionStorage.clear();
  invokeApi.mockReset();
  therapistRef.current = { id: "user-1", organizationId: "org-a", isAdmin: false };
});

describe("organization manager dashboard", () => {
  it("renders a manager dashboard with scoped links and search", async () => {
    invokeApi.mockResolvedValue({
      data: {
        organizations: [{ id: "org-a", name: "גן השקמה", organization_role: "manager" }],
        active_organization_id: "org-a",
        organization_patients: children,
        manager_summary: { therapist_count: 4, child_count: 9 },
      },
      error: null,
    });
    renderAt("/organization/org-a");
    await screen.findByTestId("manager-organization-dashboard");
    expect(screen.queryByText("מרחב המטפל")).toBeNull();
    expect(screen.queryByText("מטופלים שהוקצו לי בארגון")).toBeNull();
    expect(screen.getByTestId("stat-children").textContent).toBe("2");
    expect(screen.getByTestId("stat-therapists").textContent).toBe("4");
    expect(screen.getByTestId("link-manager-tool-team").getAttribute("href")).toBe("/stepup-school-clinic/org/org-a/team");
    expect(screen.getByTestId("link-manager-tool-children").getAttribute("href")).toBe("/stepup-school-clinic/org/org-a/children");
    expect(screen.getByTestId("link-open-organization-patient-c1").getAttribute("href")).toBe("/organization/org-a/child/c1");
    fireEvent.change(screen.getByTestId("input-search-organization-children"), { target: { value: "איתי" } });
    expect(screen.queryByTestId("link-open-organization-patient-c1")).toBeNull();
    expect(screen.getByTestId("link-open-organization-patient-c2")).toBeTruthy();
    fireEvent.click(screen.getByTestId("button-clear-search"));
    fireEvent.click(screen.getByTestId("filter-class-א1"));
    expect(screen.getByTestId("link-open-organization-patient-c1")).toBeTruthy();
    expect(screen.queryByTestId("link-open-organization-patient-c2")).toBeNull();
    fireEvent.click(screen.getByTestId("filter-class-all"));
    expect(screen.getByTestId("link-open-organization-patient-c2")).toBeTruthy();
  });

  it("shows unknown therapist count honestly when summary is missing", async () => {
    invokeApi.mockResolvedValue({
      data: {
        organizations: [{ id: "org-a", name: "גן השקמה", organization_role: "manager" }],
        active_organization_id: "org-a",
        organization_patients: [],
      },
      error: null,
    });
    renderAt("/organization/org-a");
    await screen.findByTestId("manager-organization-dashboard");
    expect(screen.getByTestId("stat-therapists").textContent).toBe("לא זמין");
    expect(screen.getByText("עדיין אין ילדים בארגון")).toBeTruthy();
  });

  it("includes managed classes with no children in the manager filter", async () => {
    invokeApi.mockImplementation(async (path: string) => {
      if (path === "school-clinic/classes") {
        return {
          data: {
            classes: [
              { id: "class-a1", name: "א1", normalizedName: "א1", childCount: 1, isActive: true },
              { id: "class-empty", name: "כיתה חדשה", normalizedName: "כיתה חדשה", childCount: 0, isActive: true },
            ],
          },
          error: null,
        };
      }
      return {
        data: {
          organizations: [{ id: "org-a", name: "גן השקמה", organization_role: "manager" }],
          active_organization_id: "org-a",
          organization_patients: children,
          manager_summary: { therapist_count: 4, child_count: 2 },
        },
        error: null,
      };
    });
    renderAt("/organization/org-a");
    await screen.findByTestId("manager-organization-dashboard");
    expect(screen.getByTestId("stat-classes").textContent).toBe("2");
    fireEvent.click(await screen.findByTestId("filter-class-class-empty"));
    expect(screen.queryByTestId("link-open-organization-patient-c1")).toBeNull();
    expect(screen.queryByTestId("link-open-organization-patient-c2")).toBeNull();
    expect(screen.getByTestId("text-no-search-results")).toBeTruthy();
  });

  it("keeps the therapist view for therapists", async () => {
    invokeApi.mockResolvedValue({
      data: {
        organizations: [{ id: "org-a", name: "גן השקמה", organization_role: "therapist" }],
        active_organization_id: "org-a",
        organization_patients: [children[0]],
      },
      error: null,
    });
    renderAt("/organization/org-a");
    await waitFor(() => expect(screen.getByText("מטופלים שהוקצו לי בארגון")).toBeTruthy());
    expect(screen.queryByTestId("manager-organization-dashboard")).toBeNull();
    expect(screen.getByText("מרחב המטפל")).toBeTruthy();
    expect(screen.getByTestId("button-leave-opened-organization-org-a")).toBeTruthy();
    expect(screen.getByTestId("link-open-organization-patient-c1").getAttribute("href")).toBe("/organization/org-a/child/c1");
  });
});
