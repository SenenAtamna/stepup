import "@testing-library/jest-dom/vitest";
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  getWorkspace: vi.fn(),
  setSchoolClinicOrganizationId: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
    },
  },
}));

vi.mock("@/lib/schoolClinicApi", () => ({
  getSchoolClinicWorkspace: fixture.getWorkspace,
  createSchoolClinicChild: vi.fn(),
  updateSchoolClinicChild: vi.fn(),
  createSchoolClinicGoal: vi.fn(),
  createSchoolClinicSession: vi.fn(),
  createSchoolClinicNote: vi.fn(),
  deleteSchoolClinicChild: vi.fn(),
  removeSchoolClinicMember: vi.fn(),
  requestOrganizationJoin: vi.fn(),
  reviewOrganizationJoinRequest: vi.fn(),
  listSchoolClinicReports: vi.fn(async () => ({ reports: [] })),
  listSchoolClinicParentConversations: vi.fn(async () => ({ conversations: [] })),
  setSchoolClinicOrganizationId: fixture.setSchoolClinicOrganizationId,
  SchoolClinicApiError: class SchoolClinicApiError extends Error {
    status?: number;
    code?: string;
    details?: { organizations?: Array<{ id: string; name: string; type: string }> };
    constructor(message: string, status?: number, code?: string, details?: { organizations?: Array<{ id: string; name: string; type: string }> }) {
      super(message);
      this.status = status;
      this.code = code;
      this.details = details;
    }
  },
}));

import { SchoolClinicApiError } from "@/lib/schoolClinicApi";
import App from "./App";

function organizationWorkspace(organizationId: string) {
  return {
    organization: {
      id: organizationId,
      name: organizationId === "org-b" ? "ארגון ב" : "ארגון א",
      type: "ארגון",
      join_code: "CODE1234",
    },
    organizations: [
      { id: "org-a", name: "ארגון א", type: "ארגון" },
      { id: "org-b", name: "ארגון ב", type: "ארגון" },
    ],
    children: organizationId === "org-a" ? [{
      id: "child-a",
      name: "ילד של ארגון א",
      age: 8,
      className: "א",
      status: "פעיל",
      assignments: [],
      updated: "היום",
      goals: 0,
      progress: 0,
    }] : [],
    team: [],
    goals: [],
    sessions: [],
    notes: [],
    audit: [],
    currentUserId: "therapist-1",
    currentUserRole: "manager",
  };
}

beforeEach(() => {
  fixture.getWorkspace.mockReset();
  fixture.setSchoolClinicOrganizationId.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("organization path isolation", () => {
  it("ignores a late response from the previous organization", async () => {
    window.history.replaceState({}, "", "/org/org-a");
    let releaseA: (value: ReturnType<typeof organizationWorkspace>) => void = () => undefined;
    fixture.getWorkspace.mockImplementation((id?: string) => id === "org-a"
      ? new Promise((resolve) => { releaseA = resolve; })
      : Promise.resolve(organizationWorkspace(id || "")));
    render(<App />);
    await act(async () => {
      window.history.pushState({}, "", "/org/org-b");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(await screen.findByText("הנה תמונת המצב של ארגון ב.")).toBeTruthy();
    await act(async () => { releaseA(organizationWorkspace("org-a")); });
    expect(screen.queryByText("ילד של ארגון א")).toBeNull();
    expect(screen.getByText("הנה תמונת המצב של ארגון ב.")).toBeTruthy();
  });
  it("shows only the organization in the path, including after reload", async () => {
    window.history.replaceState({}, "", "/org/org-a");
    fixture.getWorkspace.mockImplementation(async (organizationId?: string) => organizationWorkspace(organizationId || ""));
    render(<App />);
    expect(await screen.findByText("ילד של ארגון א")).toBeTruthy();
    expect(screen.getByText("הנה תמונת המצב של ארגון א.")).toBeTruthy();
    expect(screen.getByTestId("link-nav-ילדים")).toHaveAttribute(
      "href",
      "/org/org-a/children",
    );
    expect(fixture.getWorkspace).toHaveBeenCalledWith("org-a");
    cleanup();
    window.history.replaceState({}, "", "/org/org-a");
    render(<App />);
    expect(await screen.findByText("הנה תמונת המצב של ארגון א.")).toBeTruthy();
    expect(screen.queryByText("הנה תמונת המצב של ארגון ב.")).toBeNull();
  });

  it("clears the previous organization before the next path loads", async () => {
    window.history.replaceState({}, "", "/org/org-a");
    let releaseB: (value: ReturnType<typeof organizationWorkspace>) => void = () => undefined;
    fixture.getWorkspace.mockImplementation(async (organizationId?: string) => {
      if (organizationId === "org-b") {
        return new Promise((resolve) => {
          releaseB = resolve;
        });
      }
      return organizationWorkspace(organizationId || "");
    });
    render(<App />);
    expect(await screen.findByText("ילד של ארגון א")).toBeTruthy();
    fireEvent.change(screen.getByTestId("select-organization"), { target: { value: "org-b" } });
    expect(screen.queryByText("ילד של ארגון א")).toBeNull();
    releaseB(organizationWorkspace("org-b"));
    expect(await screen.findByText("הנה תמונת המצב של ארגון ב.")).toBeTruthy();
    expect(screen.queryByText("ילד של ארגון א")).toBeNull();
  });

  it("does not open organization records from the shared address", async () => {
    window.history.replaceState({}, "", "/");
    fixture.getWorkspace.mockRejectedValue(new SchoolClinicApiError(
      "יש לבחור ארגון כדי לפתוח את מרחב הארגון",
      409,
      "organization_selection_required",
      { organizations: [{ id: "org-a", name: "ארגון א", type: "clinic" }, { id: "org-b", name: "ארגון ב", type: "school" }] },
    ));
    render(<App />);
    expect(await screen.findByRole("heading", { name: "בחירת ארגון" })).toBeTruthy();
    expect(screen.queryByText("ילד של ארגון א")).toBeNull();
    expect(fixture.getWorkspace).toHaveBeenCalledWith(undefined);
  });
});
