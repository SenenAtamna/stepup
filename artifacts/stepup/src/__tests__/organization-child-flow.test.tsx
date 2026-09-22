// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const { invokeApi, refetch, showError, showSuccess } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  refetch: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/hooks/use-therapist", () => ({
  useTherapist: () => ({
    therapist: {
      id: "therapist-1",
      organizationId: "organization-1",
      isAdmin: false,
    },
    refetch,
  }),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showError, showSuccess }));

import Organizations from "@/pages/Organizations";
import OrganizationChildProfile from "@/pages/OrganizationChildProfile";

const organization = {
  id: "organization-1",
  name: "קליניקת אופק",
  type: "clinic",
};

const patient = {
  id: "organization-child-1",
  name: "ילד ארגוני",
  age: 8,
  class_name: "ג׳2",
  status: "פעיל",
};

const existingSession = {
  id: "organization-session-1",
  childId: patient.id,
  therapistId: "therapist-1",
  date: "2026-09-19",
  type: "ריפוי בעיסוק",
  note: "מפגש קודם בתיק הארגוני",
};

const childWorkspace = {
  currentUserId: "therapist-1",
  currentUserRole: "therapist",
  childActions: {
    canRecordSession: true,
    canAddNote: false,
  },
  organization,
  children: [{
    id: patient.id,
    name: patient.name,
    age: patient.age,
    className: "ג׳2",
    status: patient.status,
    assignments: [{
      id: "assignment-1",
      therapistId: "therapist-1",
      role: "מובילה",
      status: "פעילה",
      isPrimary: true,
      therapistName: "מטפלת מובילה",
      organizationRole: "מטפל/ת",
      profession: "ריפוי בעיסוק",
    }],
  }],
  sessions: [existingSession],
};

function organizationContext() {
  return {
    data: {
      organizations: [{ ...organization, organization_role: "therapist" }],
      active_organization_id: organization.id,
      organization_patients: [patient],
    },
    error: null,
  };
}

beforeEach(() => {
  cleanup();
  invokeApi.mockReset();
  refetch.mockReset();
  showError.mockReset();
  showSuccess.mockReset();

  let sessions = [...childWorkspace.sessions];
  invokeApi.mockImplementation(async (name: string, body: Record<string, unknown>, options?: Record<string, unknown>) => {
    if (name === "organization-context") {
      return organizationContext();
    }

    if (name === "school-clinic/workspace") {
      expect(options).toEqual({
        method: "GET",
        query: { organization_id: organization.id, child_id: patient.id },
      });
      return {
        data: {
          ...childWorkspace,
          sessions,
        },
        error: null,
      };
    }

    if (name === `school-clinic/children/${patient.id}/sessions`) {
      expect(body).toEqual({
        type: "ריפוי בעיסוק",
        date: expect.any(String),
        note: "סיכום מפגש חדש בתיק הארגוני",
      });
      expect(options).toEqual({ organizationId: organization.id });
      const session = {
        id: "organization-session-2",
        childId: patient.id,
        therapistId: "therapist-1",
        date: String(body.date),
        type: String(body.type),
        note: String(body.note),
      };
      sessions = [...sessions, session];
      return { data: { session }, error: null };
    }

    throw new Error(`Unexpected API call: ${name}`);
  });
});

describe("assigned organization patient browser flow", () => {
  it("opens the assigned organization file and shows a saved session without using private patient routes", async () => {
    render(
      <MemoryRouter initialEntries={["/organization"]}>
        <Routes>
          <Route path="/organization" element={<Organizations />} />
          <Route path="/organization/child/:id" element={<OrganizationChildProfile />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "כניסה לארגון" })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "כניסה לארגון" }));

    await waitFor(() => {
      expect(screen.getByTestId(`link-open-organization-patient-${patient.id}`)).toBeTruthy();
    });
    expect(screen.getByTestId(`link-open-organization-patient-${patient.id}`).getAttribute("href")).toBe(
      `/organization/child/${patient.id}?organization_id=${organization.id}`,
    );

    fireEvent.click(screen.getByTestId(`link-open-organization-patient-${patient.id}`));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: patient.name })).toBeTruthy();
      expect(screen.getByText(new RegExp(organization.name))).toBeTruthy();
      expect(screen.getByText(existingSession.note)).toBeTruthy();
      expect(screen.getByTestId("organization-care-team")).toBeTruthy();
      expect(screen.getByText("מטפלת מובילה")).toBeTruthy();
      expect(screen.getByText("מטפל/ת")).toBeTruthy();
      expect(screen.getByText("מטפל/ת מוביל/ה")).toBeTruthy();
    });

    fireEvent.change(screen.getByTestId("textarea-organization-session-note"), {
      target: { value: "סיכום מפגש חדש בתיק הארגוני" },
    });
    fireEvent.click(screen.getByTestId("button-save-organization-session"));

    await waitFor(() => {
      expect(screen.getByText("סיכום מפגש חדש בתיק הארגוני")).toBeTruthy();
    });
    expect(showSuccess).toHaveBeenCalledWith("המפגש נשמר בתיק הילד/ה");
    expect(
      invokeApi.mock.calls.some(([name]) => name === `children/${patient.id}/sessions`),
    ).toBe(false);
    expect(
      invokeApi.mock.calls.some(([name]) => name === `school-clinic/children/${patient.id}/sessions`),
    ).toBe(true);
  });

  it("shows an unassigned manager a read-only session form", async () => {
    const managerWorkspace = {
      ...childWorkspace,
      currentUserId: "manager-1",
      currentUserName: "מנהלת הארגון",
      currentUserRole: "manager" as const,
      childActions: {
        canRecordSession: false,
        canAddNote: true,
      },
      children: [{
        ...childWorkspace.children[0],
        assignments: [{
          ...childWorkspace.children[0].assignments[0],
          therapistId: "therapist-2",
        }],
      }],
    };
    let managerNotes = [{
      id: "organization-note-1",
      childId: patient.id,
      authorId: "therapist-2",
      authorName: "מטפלת משויכת",
      body: "עדכון צוות קיים",
      createdAt: "2026-09-18T10:00:00.000Z",
    }];
    invokeApi.mockImplementation(async (name: string, _body: Record<string, unknown>, options?: Record<string, unknown>) => {
      if (name === "school-clinic/workspace") {
        expect(options).toEqual({
          method: "GET",
          query: { organization_id: organization.id, child_id: patient.id },
        });
        return { data: { ...managerWorkspace, notes: managerNotes }, error: null };
      }
      if (name === `school-clinic/children/${patient.id}/notes`) {
        expect(_body).toEqual({ body: "עדכון חדש של מנהלת הארגון" });
        expect(options).toEqual({ organizationId: organization.id });
        const note = {
          id: "organization-note-2",
          childId: patient.id,
          authorId: "manager-1",
          authorName: "מנהלת הארגון",
          body: "עדכון חדש של מנהלת הארגון",
          createdAt: "2026-09-19T10:00:00.000Z",
        };
        managerNotes = [...managerNotes, note];
        return { data: { note }, error: null };
      }
      throw new Error(`Unexpected API call: ${name}`);
    });

    render(
      <MemoryRouter initialEntries={[`/organization/child/${patient.id}?organization_id=${organization.id}`]}>
        <Routes>
          <Route path="/organization/child/:id" element={<OrganizationChildProfile />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("organization-child-actions")).toBeTruthy();
      expect(screen.getByTestId("organization-session-read-only")).toBeTruthy();
    });
    expect(screen.getByText("צפייה של מנהל/ת הארגון בתיק של מטפל/ת אחר/ת.")).toBeTruthy();
    expect(screen.getByTestId("textarea-organization-session-note")).toHaveProperty("disabled", true);
    expect(screen.getByTestId("button-save-organization-session")).toHaveProperty("disabled", true);
    expect(screen.getByText("עדכון צוות קיים")).toBeTruthy();
    expect(screen.getByText("נכתב/ה על ידי: מטפלת משויכת")).toBeTruthy();
    expect(screen.getByTestId("textarea-organization-team-note")).toHaveProperty("disabled", false);

    fireEvent.change(screen.getByTestId("textarea-organization-team-note"), {
      target: { value: "עדכון חדש של מנהלת הארגון" },
    });
    fireEvent.click(screen.getByTestId("button-save-organization-team-note"));

    await waitFor(() => {
      expect(screen.getByText("עדכון חדש של מנהלת הארגון")).toBeTruthy();
      expect(screen.getByText("נכתב/ה על ידי: מנהלת הארגון")).toBeTruthy();
    });
    expect(showSuccess).toHaveBeenCalledWith("הערת הצוות נשמרה בתיק הילד/ה");
    expect(invokeApi).not.toHaveBeenCalledWith(
      `school-clinic/children/${patient.id}/sessions`,
      expect.anything(),
      expect.anything(),
    );
  });
});