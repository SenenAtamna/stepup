// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const { invokeApi, downloadApiBlob, refetch, showError, showSuccess, startAIGenerationJob, adaptiveCycleQuery, annualPlanQuery } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  downloadApiBlob: vi.fn(),
  refetch: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
  startAIGenerationJob: vi.fn(),
  adaptiveCycleQuery: { data: { cycle: null, annualPlan: null }, isLoading: false, isError: false, isSuccess: true, refetch: vi.fn() },
  annualPlanQuery: { data: { plan: null }, isLoading: false, isError: false, isSuccess: true, refetch: vi.fn() },
}));

vi.mock("@workspace/api-client-react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@workspace/api-client-react")>();
  return {
    ...actual,
    useGetAdaptiveSessionCycle: () => adaptiveCycleQuery,
    useGetStoredAnnualWorkPlan: () => annualPlanQuery,
    useCreateAdaptiveSessionCycle: () => ({ mutate: vi.fn(), isPending: false }),
    usePrepareNextAdaptiveSessionStep: () => ({ mutate: vi.fn(), isPending: false }),
    useResolveAdaptiveSessionStepAdaptation: () => ({ mutate: vi.fn(), isPending: false }),
    useRecordAdaptiveSessionStep: () => ({ mutate: vi.fn(), isPending: false }),
    useSaveStoredAnnualWorkPlan: () => ({ mutate: vi.fn(), isPending: false }),
    useUpdateAdaptiveSessionPreparation: () => ({ mutate: vi.fn(), isPending: false }),
    useDownloadAdaptiveSessionPreparationDocx: () => ({ mutateAsync: vi.fn(), isPending: false }),
  };
});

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

vi.mock("@/components/AdaptiveSessionLogWorkspace", async () => {
  const ReactModule = await import("react");
  return {
    default: ({ scope }: { scope: "private" | "organization" }) =>
      ReactModule.createElement(
        "section",
        { "data-testid": `adaptive-session-log-workspace-${scope}`, "data-scope": scope },
        "רצף מפגשים מסתגל",
      ),
  };
});

vi.mock("@/lib/apiClient", () => ({ invokeApi, downloadApiBlob }));
vi.mock("@/utils/toast", () => ({ showError, showSuccess }));
vi.mock("@/lib/smartContent", () => ({ startAIGenerationJob }));

import Organizations from "@/pages/Organizations";
import OrganizationChildProfile from "@/pages/OrganizationChildProfile";
import { OrganizationReportsPanel } from "@/components/OrganizationReportsPanel";
import { getOrganizationProfessionFormConfig, getProfessionFormConfig } from "@/utils/profession-form-config";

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
  formData: {
    worked_goals: [{ id: "agreed-ot-1", description: "ישלים רצף של שלבי יצירה", status: "in_progress" }],
  },
};

const childWorkspace = {
  currentUserId: "therapist-1",
  currentUserName: "מטפלת מובילה",
  currentUserProfession: "ריפוי בעיסוק",
  currentUserRole: "therapist",
  childActions: {
    canRecordSession: true,
    canAddNote: false,
    canEditOwnProfile: true,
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
  clinicalProfiles: [{
    id: "00000000-0000-4000-8000-000000000099",
    childId: patient.id,
    therapistId: "therapist-1",
    therapistName: "מטפלת מובילה",
    profession: "ריפוי בעיסוק",
    content: {
      diagnosis: "",
      background: "רקע מקצועי ראשוני",
      answers: { ot_transitions: ["מתקשה במעבר בין פעילויות"] },
      notes: {},
      strengths: "יוזמה בפעילות מובנית",
      adaptations: "",
    },
    updatedAt: "2026-09-20T10:00:00.000Z",
    isComplete: true,
  }],
  sessions: [existingSession],
  agreedGoals: [{
    id: "agreed-ot-1",
    description: "ישלים רצף של שלבי יצירה",
    profession: "ריפוי בעיסוק",
    environment: "סדנה ויצירה",
    successIndicator: "ב־3 מתוך 4 פעילויות",
    sourceLabel: "תל״א אישית",
  }],
  notes: [{
    id: "own-note-1",
    childId: patient.id,
    authorId: "therapist-1",
    authorName: "מטפלת מובילה",
    body: "הערת צוות שלי",
    createdAt: "2026-09-20",
  }],
};
const defaultClinicalProfiles = [...childWorkspace.clinicalProfiles];
const defaultAssignments = [...childWorkspace.children[0].assignments];
const defaultAgreedGoals = [...childWorkspace.agreedGoals];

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
  startAIGenerationJob.mockReset().mockResolvedValue({ ok: true, jobId: "organization-iep-job-1" });
  childWorkspace.currentUserProfession = "ריפוי בעיסוק";
  childWorkspace.currentUserRole = "therapist";
  childWorkspace.childActions.canRecordSession = true;
  childWorkspace.children[0].name = patient.name;
  childWorkspace.children[0].age = patient.age;
  childWorkspace.children[0].className = "ג׳2";
  childWorkspace.children[0].status = patient.status;
  childWorkspace.children[0].assignments = [...defaultAssignments];
  childWorkspace.agreedGoals = [...defaultAgreedGoals];
  childWorkspace.children[0].assignments[0].profession = "ריפוי בעיסוק";
  childWorkspace.clinicalProfiles = defaultClinicalProfiles;
  annualPlanQuery.data = { plan: null };

  let sessions = [...childWorkspace.sessions];
  invokeApi.mockImplementation(async (name: string, body: Record<string, unknown>, options?: Record<string, unknown>) => {
    if (name === "organization-context") {
      return organizationContext();
    }

    if (name === "school-clinic/classes") {
      expect(options).toEqual({
        method: "GET",
        query: { organization_id: organization.id },
      });
      return {
        data: {
          setupRequired: false,
          classes: [
            { id: "class-kindergarten-a", name: "ג׳2", normalizedName: "ג׳2", kind: "class", schoolYear: null, isActive: true, childCount: 1 },
            { id: "class-kindergarten-b", name: "גן ב׳", normalizedName: "גן ב׳", kind: "class", schoolYear: "2026-2027", isActive: true, childCount: 0 },
          ],
        },
        error: null,
      };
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

    if (name === `school-clinic/children/${patient.id}`) {
      Object.assign(childWorkspace.children[0], body);
      return { data: { child: childWorkspace.children[0] }, error: null };
    }

    if (name === `school-clinic/children/${patient.id}/reports`) {
      expect(options).toEqual({ method: "GET", organizationId: organization.id });
      return { data: { reports: [] }, error: null };
    }

    if (name === `school-clinic/children/${patient.id}/iep-ai-drafts`) {
      expect(options).toEqual({ method: "GET", organizationId: organization.id });
      return { data: { drafts: [] }, error: null };
    }

    if (name === `school-clinic/children/${patient.id}/sessions`) {
      expect(body).toMatchObject({
        type: "ריפוי בעיסוק",
        date: expect.any(String),
        note: "סיכום מפגש חדש בתיק הארגוני",
        formData: {
          worked_goals: [{
            id: "agreed-ot-1",
            description: "ישלים רצף של שלבי יצירה",
            status: "in_progress",
          }],
        },
      });
      expect(options).toEqual({ organizationId: organization.id });
      const session = {
        id: "organization-session-2",
        childId: patient.id,
        therapistId: "therapist-1",
        date: String(body.date),
        type: String(body.type),
        note: String(body.note),
        formData: (body.formData || { worked_goals: [] }) as typeof existingSession.formData,
      };
      sessions = [...sessions, session];
      return { data: { session }, error: null };
    }

    if (name === `school-clinic/children/${patient.id}/professional-profile`) {
      expect(body).toMatchObject({
        content: {
          background: "רקע מקצועי מעודכן",
          strengths: "יוזמה בפעילות מובנית",
        },
      });
      expect(options).toEqual({ method: "PUT", organizationId: organization.id });
      return {
        data: {
          profile: {
            id: "organization-profile-1",
            isComplete: true,
          },
        },
        error: null,
      };
    }

    if (name === `school-clinic/children/${patient.id}/ieps/recommend-goals`) {
      expect(body).toEqual({ profileId: "organization-profile-1" });
      expect(options).toEqual({ organizationId: organization.id });
      return {
        data: {
          recommendations: [{
            id: "goal-ot-1",
            description: "ישתתף במעבר בין פעילויות באמצעות תמיכה חזותית",
            category: "מעברים",
          }],
        },
        error: null,
      };
    }

    throw new Error(`Unexpected API call: ${name}`);
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("assigned organization patient browser flow", () => {
  it("shows the session prerequisite and blocks organization report generation without a documented session", async () => {
    render(
      <OrganizationReportsPanel
        childId={patient.id}
        childName={patient.name}
        organizationId={organization.id}
        canGenerate
        documentedSessionCount={0}
      />,
    );

    const prerequisite = await screen.findByTestId("organization-report-session-count-empty");
    expect(prerequisite.textContent).toContain("יש לתעד קודם לפחות מפגש אחד");
    const summary = screen.getByTestId("button-generate-organization-summary") as HTMLButtonElement;
    const parentUpdate = screen.getByTestId("button-generate-organization-parent-update") as HTMLButtonElement;
    expect(summary.disabled).toBe(true);
    expect(parentUpdate.disabled).toBe(true);

    fireEvent.click(summary);
    fireEvent.click(parentUpdate);
    expect(startAIGenerationJob).not.toHaveBeenCalled();
  });

  it.each([1, 2])(
    "warns when an organization report uses only %s documented session while keeping generation available",
    async (sessionCount) => {
      render(
        <OrganizationReportsPanel
          childId={patient.id}
          childName={patient.name}
          organizationId={organization.id}
          canGenerate
          documentedSessionCount={sessionCount}
        />,
      );

      const warning = await screen.findByTestId("organization-report-session-count-limited");
      expect(warning.textContent).toContain(
        `${sessionCount} ${sessionCount === 1 ? "מפגש מתועד" : "מפגשים מתועדים"}`,
      );
      expect(warning.textContent).toContain("מסקנות על מגמה לאורך זמן");

      const summary = screen.getByTestId("button-generate-organization-summary") as HTMLButtonElement;
      const parentUpdate = screen.getByTestId("button-generate-organization-parent-update") as HTMLButtonElement;
      expect(summary.disabled).toBe(false);
      expect(parentUpdate.disabled).toBe(false);

      fireEvent.click(summary);
      await waitFor(() => expect(startAIGenerationJob).toHaveBeenCalledWith({
        operation: "organization_report",
        childId: patient.id,
        organizationId: organization.id,
        input: { type: "summary" },
      }));
    },
  );

  it("keeps organization report generation blocked until the documented-session count finishes loading", async () => {
    const view = render(
      <OrganizationReportsPanel
        childId={patient.id}
        childName={patient.name}
        organizationId={organization.id}
        canGenerate
        documentedSessionCount={1}
        sessionCountLoading
      />,
    );

    const loadingStatus = await screen.findByTestId("organization-report-session-count-loading");
    expect(loadingStatus.textContent).toContain("המפגשים המתועדים עדיין נטענים");
    const summary = screen.getByTestId("button-generate-organization-summary") as HTMLButtonElement;
    const parentUpdate = screen.getByTestId("button-generate-organization-parent-update") as HTMLButtonElement;
    expect(summary.disabled).toBe(true);
    expect(parentUpdate.disabled).toBe(true);

    fireEvent.click(summary);
    fireEvent.click(parentUpdate);
    expect(startAIGenerationJob).not.toHaveBeenCalled();

    view.rerender(
      <OrganizationReportsPanel
        childId={patient.id}
        childName={patient.name}
        organizationId={organization.id}
        canGenerate
        documentedSessionCount={1}
        sessionCountLoading={false}
      />,
    );

    await waitFor(() => {
      expect(screen.queryByTestId("organization-report-session-count-loading")).toBeNull();
      expect(screen.getByTestId("organization-report-session-count-limited").textContent).toContain("1 מפגש מתועד");
      expect(summary.disabled).toBe(false);
      expect(parentUpdate.disabled).toBe(false);
    });
  });

  it("lets organization managers edit child details without sending team assignments", async () => {
    childWorkspace.currentUserRole = "manager";
    render(
      <MemoryRouter initialEntries={[`/organization/${organization.id}/child/${patient.id}`]}>
        <Routes>
          <Route path="/organization/:organizationId/child/:childId" element={<OrganizationChildProfile />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByTestId("organization-child-profile-header");
    expect(screen.getByRole("button", { name: "פעולות" })).toBeTruthy();
    fireEvent.pointerDown(screen.getByTestId("button-organization-profile-menu"), { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByTestId("menu-edit-organization-child"));
    const dialog = await screen.findByRole("dialog", { name: "עריכת פרטי הילד/ה" });
    fireEvent.change(within(dialog).getByTestId("input-organization-child-edit-name"), {
      target: { value: "פרטים מעודכנים" },
    });
    fireEvent.change(within(dialog).getByTestId("input-organization-child-edit-age"), {
      target: { value: "9" },
    });
    await waitFor(() => expect((within(dialog).getByTestId("select-organization-child-edit-class") as HTMLSelectElement).disabled).toBe(false));
    fireEvent.change(within(dialog).getByTestId("select-organization-child-edit-class"), {
      target: { value: "class-kindergarten-b" },
    });
    fireEvent.click(within(dialog).getByTestId("button-save-organization-child-details"));

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith(
        `school-clinic/children/${patient.id}`,
        { name: "פרטים מעודכנים", age: 9, classId: "class-kindergarten-b", className: "גן ב׳", status: "פעיל" },
        { method: "PATCH", organizationId: organization.id },
      );
    });
    expect(screen.queryByRole("dialog", { name: "עריכת פרטי הילד/ה" })).toBeNull();
    expect(screen.getByTestId("organization-child-profile-header-name").textContent).toBe("פרטים מעודכנים");
    expect(childWorkspace.children[0].assignments).toEqual(defaultAssignments);
  });

  it("shows non-manager guidance instead of the child-edit action", async () => {
    const therapistView = render(
      <MemoryRouter initialEntries={[`/organization/${organization.id}/child/${patient.id}`]}>
        <Routes>
          <Route path="/organization/:organizationId/child/:childId" element={<OrganizationChildProfile />} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByTestId("organization-child-profile-header");
    fireEvent.click(screen.getByRole("tab", { name: "צוות ומידע" }));
    expect(screen.getByTestId("organization-child-identity-note").textContent)
      .toBe("עדכון פרטי זיהוי וגיל מתבצע דרך מנהל/ת הארגון");
    expect(screen.queryByTestId("menu-edit-organization-child")).toBeNull();

    therapistView.unmount();
    childWorkspace.currentUserRole = "therapist";
    childWorkspace.childActions.canRecordSession = false;
    childWorkspace.children[0].assignments = childWorkspace.children[0].assignments.map((assignment, index) =>
      index === 0 ? { ...assignment, role: "צפייה בלבד" } : assignment,
    );
    render(
      <MemoryRouter initialEntries={[`/organization/${organization.id}/child/${patient.id}`]}>
        <Routes>
          <Route path="/organization/:organizationId/child/:childId" element={<OrganizationChildProfile />} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByTestId("organization-child-profile-header");
    fireEvent.click(screen.getByRole("tab", { name: "צוות ומידע" }));
    expect(screen.getByTestId("organization-child-identity-note").textContent)
      .toBe("עדכון פרטי זיהוי וגיל מתבצע דרך מנהל/ת הארגון");
    expect(screen.queryByTestId("menu-edit-organization-child")).toBeNull();
  });

  it("detects a saved profession mismatch and opens the current user's profile editor directly", async () => {
    childWorkspace.clinicalProfiles = defaultClinicalProfiles.map((profile) => ({
      ...profile,
      profession: "קלינאות תקשורת",
    }));
    render(
      <MemoryRouter initialEntries={[`/organization/${organization.id}/child/${patient.id}`]}>
        <Routes>
          <Route path="/organization/:organizationId/child/:childId" element={<OrganizationChildProfile />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByTestId("organization-child-profile-header");
    fireEvent.click(screen.getByRole("tab", { name: "תוכניות" }));
    fireEvent.click(screen.getByTestId("organization-program-tab-annual"));
    const mismatchNotice = await screen.findByTestId("annual-plan-profile-profession-mismatch");
    expect(mismatchNotice.textContent)
      .toContain("הפרופיל המקצועי שלך נשמר בעבר תחת מקצוע אחר");
    const profileScroll = vi.fn();
    const originalScrollDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: profileScroll });
    fireEvent.click(screen.getByTestId("button-open-org-clinical-profile-for-mismatch"));

    await waitFor(() => {
      expect(profileScroll).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });
      expect(screen.getByRole("tab", { name: "צוות ומידע" }).getAttribute("aria-selected")).toBe("true");
      expect(screen.getByTestId("organization-more-profile-trigger").getAttribute("data-state")).toBe("open");
    });
    if (originalScrollDescriptor) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", originalScrollDescriptor);
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  });

  it("explains missing organization database setup and lets the user retry after it is applied", async () => {
    invokeApi.mockImplementation(async () => ({
      data: null,
      error: Object.assign(new Error("נדרשת השלמת הגדרת הנתונים עבור תיקי הארגון"), {
        status: 503,
        code: "organization_schema_setup_required",
      }),
    }));

    render(
      <MemoryRouter initialEntries={[`/organization/${organization.id}/child/${patient.id}`]}>
        <Routes>
          <Route path="/organization/:organizationId/child/:childId" element={<OrganizationChildProfile />} />
        </Routes>
      </MemoryRouter>,
    );

    const setupNotice = await screen.findByTestId("organization-child-setup-required");
    expect(setupNotice.textContent).toContain("נדרשת השלמת הגדרת נתוני הארגון");
    expect(setupNotice.textContent).toContain("יש לפנות למנהל/ת המערכת כדי להשלים את עדכון מסד הנתונים");
    expect(screen.getByTestId("button-retry-organization-child-setup")).toBeTruthy();
    expect(setupNotice.textContent).not.toContain("השירות אינו זמין כרגע");
  });

  it("keeps temporary database errors distinct from missing setup", async () => {
    invokeApi.mockImplementation(async () => ({
      data: null,
      error: Object.assign(new Error("השירות אינו זמין כרגע. אנא נסה שוב בעוד מספר דקות."), {
        status: 503,
        code: "db_unavailable",
      }),
    }));

    render(
      <MemoryRouter initialEntries={[`/organization/${organization.id}/child/${patient.id}`]}>
        <Routes>
          <Route path="/organization/:organizationId/child/:childId" element={<OrganizationChildProfile />} />
        </Routes>
      </MemoryRouter>,
    );

    const temporaryError = await screen.findByTestId("organization-child-error");
    expect(temporaryError.textContent).toContain("השירות אינו זמין כרגע");
    expect(screen.queryByTestId("organization-child-setup-required")).toBeNull();
  });

  it("prefills the session form from a linked meeting without saving automatically", async () => {
    vi.stubEnv("TZ", "America/Los_Angeles");
    render(
      <MemoryRouter initialEntries={[
        `/organization/${organization.id}/child/${patient.id}?sessionAction=add&sessionDate=2026-03-07&sessionTime=23%3A59`,
      ]}>
        <Routes>
          <Route path="/organization/:organizationId/child/:childId" element={<OrganizationChildProfile />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByRole("dialog", { name: "תיעוד מפגש חדש" });
    expect((screen.getByTestId("input-organization-session-date") as HTMLInputElement).value).toBe("2026-03-07");
    expect((screen.getByTestId("input-organization-session-time") as HTMLInputElement).value).toBe("23:59");
    expect(
      invokeApi.mock.calls.some(([name]) => name === `school-clinic/children/${patient.id}/sessions`),
    ).toBe(false);
  });

  it("defaults a fresh organization session to the browser's local date", async () => {
    vi.stubEnv("TZ", "America/Los_Angeles");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T00:30:00.000Z"));

    render(
      <MemoryRouter initialEntries={[`/organization/${organization.id}/child/${patient.id}`]}>
        <Routes>
          <Route path="/organization/:organizationId/child/:childId" element={<OrganizationChildProfile />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByTestId("organization-child-profile-header");
    fireEvent.click(screen.getByRole("tab", { name: "מפגשים" }));
    fireEvent.click(screen.getByTestId("button-organization-quick-session"));
    await screen.findByRole("dialog", { name: "תיעוד מפגש חדש" });

    expect((screen.getByTestId("input-organization-session-date") as HTMLInputElement).value).toBe("2025-12-31");
    expect(
      invokeApi.mock.calls.some(([name]) => name === `school-clinic/children/${patient.id}/sessions`),
    ).toBe(false);
  });

  it("does not open a linked meeting's form for a user without documentation permission", async () => {
    childWorkspace.childActions.canRecordSession = false;
    render(
      <MemoryRouter initialEntries={[
        `/organization/${organization.id}/child/${patient.id}?sessionAction=add&sessionDate=2026-12-10&sessionTime=09%3A45`,
      ]}>
        <Routes>
          <Route path="/organization/:organizationId/child/:childId" element={<OrganizationChildProfile />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByTestId("organization-child-profile-header");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(showError).toHaveBeenCalledWith("אין לך הרשאה לתעד מפגש עבור הילד/ה הזה/ו.");
    expect(
      invokeApi.mock.calls.some(([name]) => name === `school-clinic/children/${patient.id}/sessions`),
    ).toBe(false);
  });

  it("opens the exact organization session linked from a meeting", async () => {
    render(
      <MemoryRouter initialEntries={[
        `/organization/${organization.id}/child/${patient.id}?section=sessions&sessionId=${existingSession.id}`,
      ]}>
        <Routes>
          <Route path="/organization/:organizationId/child/:childId" element={<OrganizationChildProfile />} />
        </Routes>
      </MemoryRouter>,
    );

    const linkedSession = await screen.findByTestId(`organization-session-${existingSession.id}`);
    expect(linkedSession.textContent).toContain(existingSession.note);
    expect(linkedSession.className).toContain("ring-2");
    await waitFor(() => expect(document.activeElement).toBe(linkedSession));
  });

  it("does not select an organization session that is absent from the authorized workspace", async () => {
    render(
      <MemoryRouter initialEntries={[
        `/organization/${organization.id}/child/${patient.id}?section=sessions&sessionId=hidden-session`,
      ]}>
        <Routes>
          <Route path="/organization/:organizationId/child/:childId" element={<OrganizationChildProfile />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByTestId(`organization-session-${existingSession.id}`);
    await waitFor(() => {
      expect(showError).toHaveBeenCalledWith("התיעוד המקושר אינו זמין בתיק הזה או בהרשאות הנוכחיות.");
    });
    expect(screen.queryByTestId("organization-session-hidden-session")).toBeNull();
  });

  it("opens the assigned organization file and shows a saved session without using private patient routes", async () => {
    render(
      <MemoryRouter initialEntries={["/organization"]}>
        <Routes>
          <Route path="/organization" element={<Organizations />} />
          <Route path="/organization/:organizationId" element={<Organizations />} />
          <Route path="/organization/:organizationId/child/:childId" element={<OrganizationChildProfile />} />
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
      `/organization/${organization.id}/child/${patient.id}`,
    );

    fireEvent.click(screen.getByTestId(`link-open-organization-patient-${patient.id}`));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: patient.name })).toBeTruthy();
      expect(screen.getByText(new RegExp(organization.name))).toBeTruthy();
      expect(screen.getByTestId("organization-child-profile-header")).toBeTruthy();
      expect(screen.getByTestId("button-organization-quick-session")).toBeTruthy();
      expect(screen.queryByTestId("organization-mobile-sticky-session-bar")).toBeNull();
      expect(screen.getByTestId("organization-child-summary").closest("[hidden]")).toBeTruthy();
      expect(screen.getByRole("tab", { name: "מפגשים" }).getAttribute("aria-selected")).toBe("true");
      const tabSwitcher = screen.getByTestId("organization-child-section-picker");
      expect(tabSwitcher.className).toContain("grid-cols-[repeat(var(--tab-count),minmax(0,1fr))]");
      expect(within(tabSwitcher).getAllByRole("tab")).toHaveLength(4);
      expect(within(tabSwitcher).getByRole("tab", { name: "תוכניות" })).toBeTruthy();
      expect(within(tabSwitcher).getByRole("tab", { name: "מסמכים" })).toBeTruthy();
      expect(within(tabSwitcher).getByRole("tab", { name: "צוות ומידע" })).toBeTruthy();
      expect(tabSwitcher.className).not.toMatch(/overflow-x-(auto|scroll)/);
      expect(within(screen.getByTestId("organization-sessions-tab")).getByTestId("adaptive-session-log-workspace-organization")).toBeTruthy();
      expect(screen.queryByTestId("organization-tab-smart-area")).toBeNull();
      expect(screen.getByTestId("organization-annual-plan-tab").closest("[hidden]")).toBeTruthy();
      expect(screen.queryByTestId("organization-care-team-member-therapist-1")).toBeNull();
    });
    fireEvent.click(screen.getByRole("tab", { name: "צוות ומידע" }));
    expect(screen.getByTestId("organization-child-summary")).toBeTruthy();
    expect(screen.getByText("המטרות המוסכמות לתקופה הנוכחית")).toBeTruthy();
    expect(screen.getByTestId("agreed-goal-agreed-ot-1")).toBeTruthy();
    expect(screen.getByTestId("organization-agreed-goals-count").textContent).toBe("1");
    expect(screen.getByTestId("organization-care-team-trigger").getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(screen.getByTestId("organization-care-team-trigger"));
    await waitFor(() => {
      expect(screen.getByTestId("organization-care-team-member-therapist-1")).toBeTruthy();
      expect(screen.getByText("מטפלת מובילה")).toBeTruthy();
      expect(screen.getByText("מטפל/ת")).toBeTruthy();
      expect(screen.queryByText("מטפל/ת מוביל/ה")).toBeNull();
      expect(screen.getByTestId("organization-lead-therapist-explanation")).toBeTruthy();
      expect(screen.getByText("הערת צוות שלי")).toBeTruthy();
      expect(screen.getByTestId("organization-team-note-own-note-1").textContent).toContain("נכתב/ה על ידי: מטפלת מובילה");
      expect(screen.getByTestId("organization-note-visibility-note").textContent).toContain("הערות של מטפלים אחרים אינן מוצגות");
      expect(screen.getByTestId("organization-session-visibility-note").textContent).toContain("רק המפגשים שתיעדת");
      expect(screen.getByText("ההערה תישמר בתיק ותהיה גלויה לך ולמנהלי הארגון בלבד.")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("tab", { name: "תוכניות" }));
    expect(screen.getAllByTestId("organization-program-tab-organization_iep")).toHaveLength(1);
    expect(screen.getByTestId("organization-iep-panel")).toBeTruthy();
    fireEvent.click(screen.getByTestId("organization-program-tab-annual"));
    await waitFor(() => {
      expect(screen.getByTestId("organization-annual-work-plan-workspace").getAttribute("data-scope")).toBe("organization");
    });
    expect(screen.getByTestId("organization-annual-plan-tab")).toBeTruthy();
    expect(within(screen.getByTestId("organization-sessions-tab")).getByTestId("adaptive-session-log-workspace-organization")).toBeTruthy();
    expect(screen.getByTestId("annual-plan-empty")).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "מסמכים" }));
    expect(screen.getByTestId("organization-reports-panel")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "מפגשים" }));
    await waitFor(() => expect(screen.getByText(existingSession.note)).toBeTruthy());
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByTestId("button-organization-quick-session"));
    await waitFor(() => expect(screen.getByRole("dialog", { name: "תיעוד מפגש חדש" })).toBeTruthy());
    expect(screen.getByTestId("organization-session-form")).toBeTruthy();
    expect(screen.getByTestId("last-session-context-hint").textContent).toContain("ישלים רצף של שלבי יצירה");
    fireEvent.click(screen.getByTestId("button-close-organization-session-form"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByTestId("button-quick-record-goal-agreed-ot-1"));
    await waitFor(() => expect(screen.getByRole("dialog", { name: "תיעוד מפגש חדש" })).toBeTruthy());
    expect(screen.getByRole("button", { name: /הסר סימון: ישלים רצף של שלבי יצירה/ }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByTestId("button-close-organization-session-form"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByTestId("button-organization-quick-session"));
    await waitFor(() => expect(screen.getByRole("dialog", { name: "תיעוד מפגש חדש" })).toBeTruthy());
    fireEvent.click(await screen.findByRole("button", { name: /סמן: ישלים רצף של שלבי יצירה/ }));
    fireEvent.change(screen.getByTestId("textarea-organization-session-note"), {
      target: { value: "סיכום מפגש חדש בתיק הארגוני" },
    });
    fireEvent.click(screen.getByTestId("button-save-organization-session"));

    await waitFor(() => {
      expect(screen.getByText("סיכום מפגש חדש בתיק הארגוני")).toBeTruthy();
      expect(screen.getByRole("dialog")).toBeTruthy();
    });
    expect(screen.getByTestId("organization-session-summary")).toBeTruthy();
    expect(screen.getByTestId("textarea-organization-parent-summary")).toBeTruthy();
    expect(screen.getByTestId("textarea-organization-team-summary")).toBeTruthy();
    expect(showSuccess).toHaveBeenCalledWith("המפגש נשמר בתיק הילד/ה");
    expect(
      invokeApi.mock.calls.some(([name]) => name === `children/${patient.id}/sessions`),
    ).toBe(false);
    expect(
      invokeApi.mock.calls.some(([name]) => name === `school-clinic/children/${patient.id}/sessions`),
    ).toBe(true);
    fireEvent.click(screen.getByTestId("button-close-organization-session-form"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  }, 15000);

  it("keeps the organization goal count synchronized with the active goal filter", async () => {
    childWorkspace.children[0].assignments = [
      ...defaultAssignments,
      {
        id: "assignment-2",
        therapistId: "therapist-2",
        role: "מטפלת",
        status: "פעילה",
        isPrimary: false,
        therapistName: "קלינאית נוספת",
        organizationRole: "מטפל/ת",
        profession: "קלינאות תקשורת",
      },
    ];
    childWorkspace.agreedGoals = [
      ...defaultAgreedGoals,
      {
        id: "agreed-speech-2",
        description: "יבקש עזרה בזמן פעילות",
        profession: "קלינאות תקשורת",
        environment: "משחק קבוצתי",
        successIndicator: "ב־4 מתוך 5 הזדמנויות",
        sourceLabel: "תל״א אישית",
      },
    ];
    render(
      <MemoryRouter initialEntries={[`/organization/${organization.id}/child/${patient.id}`]}>
        <Routes>
          <Route path="/organization/:organizationId/child/:childId" element={<OrganizationChildProfile />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByTestId("button-filter-my-agreed-goals")).toBeTruthy());
    expect(screen.getByTestId("organization-agreed-goals-count").textContent).toBe("1");
    expect(screen.getByTestId("agreed-goal-agreed-ot-1")).toBeTruthy();
    expect(screen.queryByTestId("agreed-goal-agreed-speech-2")).toBeNull();

    fireEvent.click(screen.getByTestId("button-filter-all-team-goals"));
    expect(screen.getByTestId("organization-agreed-goals-count").textContent).toBe("2");
    expect(screen.getByTestId("agreed-goal-agreed-speech-2")).toBeTruthy();

    fireEvent.click(screen.getByTestId("button-filter-my-agreed-goals"));
    expect(screen.getByTestId("organization-agreed-goals-count").textContent).toBe("1");
    expect(screen.queryByTestId("agreed-goal-agreed-speech-2")).toBeNull();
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
      if (name === `school-clinic/children/${patient.id}/reports`) {
        expect(options).toEqual({ method: "GET", organizationId: organization.id });
        return { data: { reports: [] }, error: null };
      }
      if (name === `school-clinic/children/${patient.id}/iep-ai-drafts`) {
        expect(options).toEqual({ method: "GET", organizationId: organization.id });
        return { data: { drafts: [] }, error: null };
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
      <MemoryRouter initialEntries={[`/organization/${organization.id}/child/${patient.id}`]}>
        <Routes>
          <Route path="/organization/:organizationId/child/:childId" element={<OrganizationChildProfile />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByTestId("organization-child-profile-header");
    fireEvent.click(screen.getByRole("tab", { name: "צוות ומידע" }));
    expect(screen.getByText("צפייה של מנהל/ת בתיק של מטפל/ת אחר/ת.")).toBeTruthy();
    const tabSwitcher = screen.getByTestId("organization-child-section-picker");
    expect(within(tabSwitcher).getAllByRole("tab")).toHaveLength(4);
    expect(screen.queryByTestId("organization-tab-smart-area")).toBeNull();
    expect((screen.getByTestId("organization-program-tab-annual") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("tab", { name: "מפגשים" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.pointerDown(screen.getByTestId("button-organization-profile-menu"), { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByTestId("menu-organization-view-session"));
    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: "צפייה בטופס מפגש" })).toBeTruthy();
      expect(screen.getByTestId("organization-session-read-only")).toBeTruthy();
    });
    expect(screen.getByTestId("textarea-organization-session-note")).toHaveProperty("disabled", true);
    expect(screen.getByTestId("button-save-organization-session")).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByTestId("button-close-organization-session-form"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("tab", { name: "צוות ומידע" }));
    fireEvent.click(screen.getByTestId("organization-care-team-trigger"));
    await waitFor(() => expect(screen.getByText("עדכון צוות קיים")).toBeTruthy());
    expect(screen.getByText("עדכון צוות קיים")).toBeTruthy();
    expect(screen.getByText("נכתב/ה על ידי: מטפלת משויכת")).toBeTruthy();
    expect(screen.getByTestId("organization-note-visibility-note").textContent).toContain("הערות כל המטפלים המשויכים");
    expect(screen.getByTestId("organization-session-visibility-note").textContent).toContain("מפגשי הצוות בתיק");
    expect(screen.getByText("הערה זו תתווסף להיסטוריית הערות הצוות של הארגון.")).toBeTruthy();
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

  it("saves the current therapist's organization-scoped professional profile", async () => {
    render(
      <MemoryRouter initialEntries={[`/organization/${organization.id}/child/${patient.id}`]}>
        <Routes>
          <Route path="/organization/:organizationId/child/:childId" element={<OrganizationChildProfile />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByTestId("organization-child-actions")).toBeTruthy());
    fireEvent.click(screen.getByRole("tab", { name: "צוות ומידע" }));
    fireEvent.click(screen.getByTestId("organization-more-profile-trigger"));
    fireEvent.change(screen.getByTestId("textarea-organization-profile-background"), {
      target: { value: "רקע מקצועי מעודכן" },
    });
    const question = getProfessionFormConfig("ריפוי בעיסוק").domains[0].questions[0];
    fireEvent.click(screen.getByTestId("organization-profile-next-domains"));
    const domain = getProfessionFormConfig("ריפוי בעיסוק").domains.find((item) =>
      item.questions.some((candidate) => candidate.id === question.id),
    )!;
    const domainToggle = screen.getByTestId(`organization-profile-domain-${domain.id}`);
    if (domainToggle.getAttribute("data-state") !== "checked") fireEvent.click(domainToggle);
    fireEvent.click(screen.getByTestId("organization-profile-next-questionnaire"));
    fireEvent.click(screen.getByTestId(`guided-question-note-toggle-${question.id}`));
    fireEvent.change(screen.getByTestId(`guided-question-note-${question.id}`), {
      target: { value: "תצפית קונקרטית מהמפגש" },
    });
    fireEvent.click(screen.getByTestId("button-save-organization-clinical-profile"));

    await waitFor(() => {
      expect(showSuccess).toHaveBeenCalledWith("הפרופיל המקצועי נשמר בתיק הארגוני");
    });
    expect(invokeApi).toHaveBeenCalledWith(
      `school-clinic/children/${patient.id}/professional-profile`,
      expect.objectContaining({
        content: expect.objectContaining({
          background: "רקע מקצועי מעודכן",
          notes: expect.any(Object),
        }),
      }),
      { method: "PUT", organizationId: organization.id },
    );
    const savedProfileCall = invokeApi.mock.calls.find(
      ([name]) => name === `school-clinic/children/${patient.id}/professional-profile`,
    );
    const savedNotes = (savedProfileCall?.[1] as { content?: { notes?: Record<string, string> } })
      ?.content?.notes;
    expect(Object.values(savedNotes || {}).join("\n")).toContain("תצפית קונקרטית מהמפגש");
    expect(await screen.findByText("ישתתף במעבר בין פעילויות באמצעות תמיכה חזותית")).toBeTruthy();
    expect(invokeApi).toHaveBeenCalledWith(
      `school-clinic/children/${patient.id}/ieps/recommend-goals`,
      { profileId: "organization-profile-1" },
      { organizationId: organization.id },
    );
  });

  it("opens and saves the kindergarten teacher's own professional profile separately", async () => {
    childWorkspace.currentUserProfession = "גננת";
    childWorkspace.children[0].assignments[0].profession = "גננת";
    childWorkspace.clinicalProfiles = [{
      ...childWorkspace.clinicalProfiles[0],
      profession: "גננת",
      content: {
        diagnosis: "",
        background: "רקע מקצועי מעודכן",
        answers: { ot_transitions: ["מתקשה במעבר בין פעילויות"] },
        notes: {},
        strengths: "יוזמה בפעילות מובנית",
        adaptations: "",
      },
      isComplete: false,
    }];
    render(
      <MemoryRouter initialEntries={[`/organization/${organization.id}/child/${patient.id}`]}>
        <Routes>
          <Route path="/organization/:organizationId/child/:childId" element={<OrganizationChildProfile />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByTestId("organization-child-actions")).toBeTruthy());
    const profileScroll = vi.fn();
    const originalScrollDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: profileScroll });
    fireEvent.pointerDown(screen.getByTestId("button-organization-profile-menu"), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByTestId("menu-item-organization-professional-profile"));
    await waitFor(() => expect(profileScroll).toHaveBeenCalledWith({ behavior: "smooth", block: "start" }));
    if (originalScrollDescriptor) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", originalScrollDescriptor);
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
    expect(await screen.findByTestId("organization-clinical-profile")).toBeTruthy();
    fireEvent.click(screen.getByTestId("organization-profile-next-domains"));
    const kindergartenDomain = getOrganizationProfessionFormConfig("גננת").domains[0];
    fireEvent.click(screen.getByTestId(`organization-profile-domain-${kindergartenDomain.id}`));
    fireEvent.click(screen.getByTestId("organization-profile-next-questionnaire"));
    expect(screen.getByText("שאלון תפקוד — גננת")).toBeTruthy();
    expect(screen.queryByTestId("organization-teacher-profile-redirect")).toBeNull();

    const question = kindergartenDomain.questions[0];
    fireEvent.click(screen.getByTestId(`guided-question-option-${question.id}-0`));
    fireEvent.click(screen.getByTestId("button-save-organization-clinical-profile"));

    await waitFor(() => {
      expect(showSuccess).toHaveBeenCalledWith("הפרופיל המקצועי נשמר בתיק הארגוני");
    });
    expect(invokeApi).toHaveBeenCalledWith(
      `school-clinic/children/${patient.id}/professional-profile`,
      expect.objectContaining({ content: expect.objectContaining({ background: "רקע מקצועי מעודכן" }) }),
      { method: "PUT", organizationId: organization.id },
    );
    await waitFor(() => expect(invokeApi).toHaveBeenCalledWith(
      `school-clinic/children/${patient.id}/ieps/recommend-goals`,
      { profileId: "organization-profile-1" },
      { organizationId: organization.id },
    ));
  });

  it("scrolls directly to organization IEP content from the profile menu", async () => {
    render(
      <MemoryRouter initialEntries={[`/organization/${organization.id}/child/${patient.id}`]}>
        <Routes>
          <Route path="/organization/:organizationId/child/:childId" element={<OrganizationChildProfile />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByTestId("organization-child-actions")).toBeTruthy());
    const iepScroll = vi.fn();
    const originalScrollDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: iepScroll });

    fireEvent.pointerDown(screen.getByTestId("button-organization-profile-menu"), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByTestId("menu-item-organization-personal-iep"));

    await waitFor(() => expect(iepScroll).toHaveBeenCalledWith({ behavior: "smooth", block: "start" }));
    const iepTarget = document.getElementById("organization-iep-tab");
    expect(iepTarget).toBeTruthy();
    expect(iepTarget?.closest("[hidden]")).toBeNull();
    if (originalScrollDescriptor) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", originalScrollDescriptor);
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  });

  it("renders organization observations, profession questionnaires, and IEP history controls", async () => {
    invokeApi.mockImplementation(async (name: string, body: Record<string, unknown> = {}, options?: Record<string, unknown>) => {
      if (name === "school-clinic/workspace") {
        return {
          data: {
            ...childWorkspace,
            currentUserProfession: "קלינאות תקשורת",
            childActions: {
              canRecordSession: true,
              canAddNote: false,
              canAddObservation: true,
              canManageIep: true,
            },
            sessions: [{
              ...existingSession,
              id: "organization-session-questionnaire",
              type: "קלינאות תקשורת",
              note: "סיכום מפגש שפתי",
              formData: {
                formTitle: "תיעוד מפגש יומי - קלינאות תקשורת",
                fieldLabels: { communication_focus: "תשובה שכבר נשמרה" },
                answers: { communication_focus: "יוזם בקשת עזרה" },
                worked_goals: [{
                  id: "goal-communication",
                  description: "בקשת עזרה במילים",
                  status: "in_progress",
                }],
              },
            }],
            observations: [{
              id: "observation-1",
              childId: patient.id,
              authorId: "therapist-1",
              authorName: "מטפלת מובילה",
              location: "כיתה",
              date: "2026-09-18",
              time: "09:30",
              description: "בחר בפעילות מוכרת והגיב להדגמה.",
              createdAt: "2026-09-18T10:00:00.000Z",
            }],
            goals: [{
              id: "organization-goal-1",
              childId: patient.id,
              title: "השתתפות עצמאית במעבר בין פעילויות",
              category: "עצמאות",
            }],
            ieps: [{
              id: "iep-current",
              childId: patient.id,
              schoolYear: "2026–2027",
              period: "תחילת שנה",
              isActive: true,
              content: {
                summary: "תוכנית פתיחה",
                strengths_and_successes: "יוזמה במשחק",
                present_level: "נדרש תיווך במעברים",
                goals: [{ description: "השתתפות במעבר בין פעילויות", category: "חברתי", indicators: "שלוש פעמים ביום", strategies: "לוח חזותי", timeline: "עד אמצע שנה" }],
                recommendations: "תיווך חזותי",
                parent_recommendations: "תרגול קצר בבית",
              },
              createdAt: "2026-09-01",
            }, {
              id: "iep-history",
              childId: patient.id,
              schoolYear: "2025–2026",
              period: "סוף שנה",
              isActive: false,
              content: { summary: "תוכנית קודמת", goals: [] },
              createdAt: "2026-06-20",
            }],
          },
          error: null,
        };
      }
      if (name === `school-clinic/children/${patient.id}/reports`) {
        expect(options).toEqual({ method: "GET", organizationId: organization.id });
        return { data: { reports: [] }, error: null };
      }
      if (name === `school-clinic/children/${patient.id}/iep-ai-drafts`) {
        expect(options).toEqual({ method: "GET", organizationId: organization.id });
        return { data: { drafts: [] }, error: null };
      }
      if (name === `school-clinic/children/${patient.id}/ieps/recommend-goals`) {
        return {
          data: {
            recommendations: [{
              id: "abababab-abab-4bab-8bab-abababababab",
              description: "מטרה מאושרת מהבנק",
              category: "חברתי",
            }],
          },
          error: null,
        };
      }
      if (name === `school-clinic/children/${patient.id}/ieps/draft`) {
        expect(body).toEqual({
          profileId: "00000000-0000-4000-8000-000000000099",
          schoolYear: "2026–2027",
          period: "beginning",
          goalIds: ["organization-goal-1"],
          suggestedGoalIds: ["abababab-abab-4bab-8bab-abababababab"],
          suggestedGoalEdits: {
            "abababab-abab-4bab-8bab-abababababab": "נוסח ערוך למטרה",
          },
        });
        expect(options).toEqual({ organizationId: organization.id });
        return { data: { jobId: "organization-iep-job-1", stage: "collecting" }, error: null };
      }
      if (name === "school-clinic/iep-draft-jobs/organization-iep-job-1") {
        expect(options).toEqual({ method: "GET", organizationId: organization.id });
        return {
          data: {
            jobId: "organization-iep-job-1",
            stage: "done",
            draft: {
              summary: "טיוטה שנוצרה מתוך התיק הארגוני",
              strengths_and_successes: "",
              present_level: "תיאור תפקודי מבוסס תיעוד",
              goals: [{
                description: "השתתפות עצמאית במעבר בין פעילויות",
                category: "עצמאות",
                indicators: "הפגנת גמישות במעבר",
                strategies: "תיווך מותאם",
                timeline: "עד אמצע השנה",
              }],
              recommendations: "המלצה לצוות",
              parent_recommendations: "",
            },
          },
          error: null,
        };
      }
      if (name === `school-clinic/children/${patient.id}/ieps/iep-current`) {
        expect(body).toMatchObject({
          schoolYear: "2027–2028",
          period: "mid",
          content: { summary: "טיוטה שנערכה ידנית" },
        });
        expect(options).toEqual({ method: "PATCH", organizationId: organization.id });
        return { data: { iep: {} }, error: null };
      }
      throw new Error(`Unexpected API call: ${name}`);
    });

    render(
      <MemoryRouter initialEntries={[`/organization/${organization.id}/child/${patient.id}`]}>
        <Routes>
          <Route path="/organization/:organizationId/child/:childId" element={<OrganizationChildProfile />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByRole("tabpanel").length).toBe(1);
      expect(screen.getByRole("tabpanel").getAttribute("data-state")).toBe("active");
    });

    fireEvent.click(screen.getByRole("tab", { name: "מפגשים" }));
    await waitFor(() => expect(screen.getByTestId("organization-session-questionnaire-organization-session-questionnaire")).toBeTruthy());
    expect(screen.getByText(/תשובה שכבר נשמרה/)).toBeTruthy();
    expect(screen.getByText("יוזם בקשת עזרה")).toBeTruthy();
    expect(screen.getByText("בקשת עזרה במילים")).toBeTruthy();
    fireEvent.click(screen.getByTestId("button-organization-quick-session"));
    await waitFor(() => expect(screen.getByRole("dialog", { name: "תיעוד מפגש חדש" })).toBeTruthy());
    await waitFor(() => {
      const sessionType = screen.getByTestId("select-organization-session-type") as HTMLSelectElement;
      expect(sessionType.value).toBe("profession");
      expect(sessionType.selectedOptions[0]?.textContent).toContain("קלינאות תקשורת");
      expect(screen.getAllByText("תיעוד מפגש יומי - קלינאות תקשורת").length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText("מוקד שפתי-תקשורתי במפגש")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("button-close-organization-session-form"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("tab", { name: "תוכניות" }));
    await waitFor(() => expect(screen.getByTestId("organization-iep-panel")).toBeTruthy());
    expect(screen.getByTestId("button-edit-organization-iep")).toBeTruthy();
    fireEvent.click(screen.getByTestId("button-toggle-organization-iep-history"));
    expect(screen.getByTestId("organization-iep-history")).toBeTruthy();
    fireEvent.click(screen.getByTestId("button-edit-organization-iep"));
    fireEvent.click(screen.getByTestId("button-open-organization-iep-ai"));
    fireEvent.click(screen.getByTestId("checkbox-organization-iep-approved-goal-organization-goal-1"));
    const suggestedGoalId = "abababab-abab-4bab-8bab-abababababab";
    const suggestionCheckbox = await screen.findByTestId(`checkbox-organization-iep-suggested-goal-${suggestedGoalId}`);
    expect(suggestionCheckbox).toHaveProperty("checked", false);
    fireEvent.click(suggestionCheckbox);
    fireEvent.change(screen.getByTestId(`organization-iep-suggested-goal-edit-${suggestedGoalId}`), {
      target: { value: "נוסח ערוך למטרה" },
    });
    fireEvent.click(screen.getByTestId("button-generate-organization-iep-ai"));
    await waitFor(() => {
      expect(startAIGenerationJob).toHaveBeenCalledWith({
        operation: "organization_iep_draft",
        childId: patient.id,
        organizationId: organization.id,
        input: {
          profileId: "00000000-0000-4000-8000-000000000099",
          schoolYear: expect.any(String),
          period: "beginning",
          goalIds: ["organization-goal-1"],
          suggestedGoalIds: ["abababab-abab-4bab-8bab-abababababab"],
          suggestedGoalEdits: {
            "abababab-abab-4bab-8bab-abababababab": "נוסח ערוך למטרה",
          },
        },
      });
    });
    expect((screen.getByTestId("textarea-organization-iep-summary") as HTMLTextAreaElement).value).toBe("תוכנית פתיחה");
    expect(showSuccess).toHaveBeenCalledWith(
      "הבקשה התקבלה. הטיוטה תישמר בנפרד ברקע, בלי לשנות את התוכנית הפעילה.",
    );
    fireEvent.change(screen.getByTestId("input-organization-iep-school-year"), {
      target: { value: "2027–2028" },
    });
    fireEvent.change(screen.getByTestId("select-organization-iep-period"), {
      target: { value: "אמצע שנה" },
    });
    fireEvent.change(screen.getByTestId("textarea-organization-iep-summary"), {
      target: { value: "טיוטה שנערכה ידנית" },
    });
    fireEvent.click(screen.getByTestId("button-save-organization-iep"));
    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith(
        `school-clinic/children/${patient.id}/ieps/iep-current`,
        expect.anything(),
        expect.objectContaining({ method: "PATCH", organizationId: organization.id }),
      );
    });

    fireEvent.click(screen.getByRole("tab", { name: "צוות ומידע" }));
    fireEvent.click(screen.getByTestId("organization-more-observations-trigger"));
    await waitFor(() => {
      expect(screen.getAllByRole("tabpanel").length).toBe(1);
      expect(screen.getByTestId("organization-observations")).toBeTruthy();
      expect(screen.getByTestId("organization-observation-observation-1")).toBeTruthy();
    });
    expect(screen.getByTestId("button-open-organization-observations")).toHaveProperty("disabled", false);
    fireEvent.click(screen.getByTestId("button-open-organization-observations"));
    expect(screen.getByTestId("input-organization-observation-location-0")).toBeTruthy();
    expect(screen.getByTestId("input-organization-observation-date-0")).toBeTruthy();
    expect(screen.getByTestId("input-organization-observation-time-0")).toBeTruthy();
    expect(screen.getByTestId("textarea-organization-observation-description-0")).toBeTruthy();
  });
});
