import "@testing-library/jest-dom/vitest";
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => {
  const team = [
    {
      id: "tm-1",
      name: "מטפלת אחת",
      role: "מטפל/ת",
      focus: "ריפוי בעיסוק",
      status: "פעיל",
      email: "one@example.test",
      initials: "מא",
    },
    {
      id: "tm-2",
      name: "מטפלת שתיים",
      role: "מטפל/ת",
      focus: "קלינאות תקשורת",
      status: "פעיל",
      email: "two@example.test",
      initials: "מש",
    },
  ];

  return {
    team,
    classes: [{
      id: "class-fixture",
      name: "ג׳2",
      normalizedName: "ג׳2",
      kind: "class",
      schoolYear: "2026-2027",
      isActive: true,
      childCount: 1,
      createdAt: "2026-12-02T00:00:00.000Z",
      updatedAt: "2026-12-02T00:00:00.000Z",
    }],
    currentUserId: "tm-1",
    currentUserRole: "manager" as string,
    children: [] as Array<Record<string, unknown>>,
    goals: [] as Array<Record<string, unknown>>,
    sessions: [] as Array<Record<string, unknown>>,
    getWorkspace: vi.fn(),
    createChild: vi.fn(),
    updateChild: vi.fn(),
    createClass: vi.fn(),
    updateClass: vi.fn(),
    createGoal: vi.fn(),
    createSession: vi.fn(),
    syncActiveGoals: vi.fn(),
    createNote: vi.fn(),
    deleteChild: vi.fn(),
    removeMember: vi.fn(),
    requestOrganizationJoin: vi.fn(),
    reviewOrganizationJoinRequest: vi.fn(),
    listReports: vi.fn(async (_childId: string) => ({ reports: [] as Array<{ id: string; title?: string }> })),
    listConversations: vi.fn(async (_childId: string) => ({ conversations: [] as Array<{ id: string; notes?: string }> })),
  };
});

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
  createSchoolClinicChild: fixture.createChild,
  updateSchoolClinicChild: fixture.updateChild,
  createSchoolClinicClass: fixture.createClass,
  updateSchoolClinicClass: fixture.updateClass,
  createSchoolClinicGoal: fixture.createGoal,
  createSchoolClinicSession: fixture.createSession,
  syncSchoolClinicActiveGoals: fixture.syncActiveGoals,
  createSchoolClinicNote: fixture.createNote,
  deleteSchoolClinicChild: fixture.deleteChild,
  removeSchoolClinicMember: fixture.removeMember,
  requestOrganizationJoin: fixture.requestOrganizationJoin,
  reviewOrganizationJoinRequest: fixture.reviewOrganizationJoinRequest,
  listSchoolClinicReports: fixture.listReports,
  listSchoolClinicParentConversations: fixture.listConversations,
  setSchoolClinicOrganizationId: vi.fn(),
  SchoolClinicApiError: class SchoolClinicApiError extends Error {},
}));

import App from "./App";

function workspace() {
  return {
    organization: {
      id: "org-fixture",
      name: "מרחב בדיקה",
      type: "בית ספר",
      connection_code: "FIXTURE01",
    },
    children: fixture.children,
    classes: fixture.classes,
    classesSetupRequired: false,
    team: fixture.team,
    goals: fixture.goals,
    sessions: fixture.sessions,
    notes: [],
    audit: [],
    currentUserId: fixture.currentUserId,
    currentUserProfession: "ריפוי בעיסוק",
    currentUserRole: fixture.currentUserRole,
  };
}

function nextChildId() {
  return "child-fixture";
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function makeAssignment(
  therapistId: string,
  role: "מובילה" | "מטפלת נוספת",
  index: number,
) {
  return {
    id: `assignment-${therapistId}`,
    therapistId,
    role,
    status: "פעילה",
    startDate: "היום",
    endDate: undefined,
    index,
  };
}

beforeEach(() => {
  window.history.replaceState({}, "", "/org/org-fixture");
  fixture.currentUserRole = "manager";
  fixture.children = [];
  fixture.goals = [];
  fixture.sessions = [];
  fixture.classes = [{
    id: "class-fixture",
    name: "ג׳2",
    normalizedName: "ג׳2",
    kind: "class",
    schoolYear: "2026-2027",
    isActive: true,
    childCount: 1,
    createdAt: "2026-12-02T00:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
  }];
  fixture.syncActiveGoals.mockReset().mockResolvedValue({ syncedCount: 0 });
  fixture.getWorkspace.mockReset().mockImplementation(async () => workspace());
  fixture.createChild.mockReset().mockImplementation(async (value: Record<string, unknown>) => {
    fixture.children = [{
      ...value,
      id: nextChildId(),
      updated: "עכשיו",
      goals: 0,
      progress: 0,
    }];
    return fixture.children[0];
  });
  fixture.updateChild.mockReset().mockImplementation(async (id: string, value: Record<string, unknown>) => {
    fixture.children = fixture.children.map((child) => child.id === id ? {
      ...child,
      ...value,
      updated: "זה עתה",
    } : child);
    return fixture.children.find((child) => child.id === id);
  });
  fixture.createClass.mockReset().mockResolvedValue(undefined);
  fixture.updateClass.mockReset().mockResolvedValue(undefined);
  fixture.createGoal.mockReset().mockImplementation(async (childId: string, value: Record<string, unknown>) => {
    const goal = { ...value, id: "goal-fixture", childId };
    fixture.goals = [goal];
    return goal;
  });
  fixture.createSession.mockReset().mockImplementation(async (childId: string, value: Record<string, unknown>) => {
    const session = { ...value, id: "session-fixture", childId };
    fixture.sessions = [session];
    return session;
  });
  fixture.createNote.mockReset();
  fixture.listReports.mockReset().mockResolvedValue({ reports: [] });
  fixture.listConversations.mockReset().mockResolvedValue({ conversations: [] });
});

afterEach(() => {
  cleanup();
});

describe("school/clinic child assignment browser flow", () => {
  it("filters the children list by a managed class", async () => {
    const secondClass = {
      id: "class-second",
      name: "גן חובה",
      normalizedName: "גן חובה",
      kind: "class",
      schoolYear: "2026-2027",
      isActive: true,
      childCount: 1,
      createdAt: "2026-12-02T00:00:00.000Z",
      updatedAt: "2026-12-02T00:00:00.000Z",
    };
    fixture.classes = [...fixture.classes, secondClass];
    fixture.children = [
      {
        id: "child-a",
        name: "ילד א",
        age: 6,
        classId: "class-fixture",
        className: "ג׳2",
        status: "פעיל",
        activeTrack: "ecological_tala",
        activeTrackManuallySet: false,
        assignments: [],
        updated: "היום",
        goals: 0,
        progress: 0,
      },
      {
        id: "child-b",
        name: "ילד ב",
        age: 7,
        classId: "class-second",
        className: "גן חובה",
        status: "פעיל",
        activeTrack: "ecological_tala",
        activeTrackManuallySet: false,
        assignments: [],
        updated: "היום",
        goals: 0,
        progress: 0,
      },
    ];
    render(<App />);
    await screen.findByRole("button", { name: "ילד/ה חדש/ה" });
    fireEvent.click(screen.getByTestId("link-nav-ילדים"));
    await screen.findByTestId("row-child-child-a");
    expect(screen.getByTestId("row-child-child-b")).toBeTruthy();

    fireEvent.change(screen.getByTestId("select-child-class-filter"), { target: { value: "class-second" } });
    expect(screen.queryByTestId("row-child-child-a")).toBeNull();
    expect(screen.getByTestId("row-child-child-b")).toBeTruthy();
  });

  it("hides child and assignment editing from organization members", async () => {
    fixture.currentUserRole = "member";
    fixture.children = [{
      id: "child-fixture",
      name: "ילד קיים",
      age: 8,
      classId: "class-fixture",
      className: "ג׳2",
      status: "פעיל",
      activeTrack: "ecological_tala",
      activeTrackManuallySet: false,
      assignments: [],
      updated: "היום",
      goals: 0,
      progress: 0,
    }];
    window.history.replaceState({}, "", "/org/org-fixture/children/child-fixture");
    render(<App />);

    await screen.findByRole("heading", { name: "ילד קיים" });
    expect(screen.queryByTestId("button-edit-child-detail")).toBeNull();
    expect(screen.queryByTestId("button-edit-assignment")).toBeNull();

    fireEvent.click(screen.getByTestId("link-back-to-children"));
    await screen.findByTestId("row-child-child-fixture");
    expect(screen.queryByTestId("button-edit-child-child-fixture")).toBeNull();
    expect(screen.queryByTestId("button-add-child")).toBeNull();
    expect(screen.queryByTestId("organization-classes-panel")).toBeNull();
    expect(screen.getByTestId("select-child-class-filter")).toBeTruthy();
  });

  it("does not show a previous child's clinical data after switching records during a pending load", async () => {
    const firstReports = deferred<{ reports: Array<{ id: string; title: string }> }>();
    const firstConversations = deferred<{ conversations: Array<{ id: string; notes: string }> }>();
    fixture.children = [
      {
        id: "child-a",
        name: "ילד א",
        age: 8,
        className: "ג׳1",
        status: "פעיל",
        assignments: [makeAssignment("tm-1", "מטפלת נוספת", 0)],
        updated: "היום",
        goals: 0,
        progress: 0,
      },
      {
        id: "child-b",
        name: "ילד ב",
        age: 9,
        className: "ג׳2",
        status: "פעיל",
        assignments: [makeAssignment("tm-1", "מטפלת נוספת", 0)],
        updated: "היום",
        goals: 0,
        progress: 0,
      },
    ];
    fixture.listReports.mockImplementation((childId: string) =>
      childId === "child-a"
        ? firstReports.promise
        : Promise.resolve({ reports: [{ id: "report-b", title: "דוח ילד ב" }] }),
    );
    fixture.listConversations.mockImplementation((childId: string) =>
      childId === "child-a"
        ? firstConversations.promise
        : Promise.resolve({ conversations: [{ id: "conversation-b", notes: "שיחה של ילד ב" }] }),
    );

    render(<App />);
    await screen.findByRole("button", { name: "ילד/ה חדש/ה" });
    fireEvent.click(screen.getByTestId("card-progress-child-a"));
    await screen.findByRole("heading", { name: "ילד א" });
    await waitFor(() => {
      expect(fixture.listReports).toHaveBeenCalledWith("child-a");
      expect(fixture.listConversations).toHaveBeenCalledWith("child-a");
    });

    fireEvent.click(screen.getByTestId("link-back-to-children"));
    fireEvent.click(screen.getByTestId("link-nav-סקירה כללית"));
    fireEvent.click(await screen.findByTestId("card-progress-child-b"));
    await screen.findByRole("heading", { name: "ילד ב" });
    expect(await screen.findByText("דוח ילד ב")).toBeTruthy();
    expect(await screen.findByText("שיחה של ילד ב")).toBeTruthy();

    await act(async () => {
      firstReports.resolve({ reports: [{ id: "report-a", title: "דוח ילד א" }] });
      firstConversations.resolve({ conversations: [{ id: "conversation-a", notes: "שיחה של ילד א" }] });
      await Promise.resolve();
    });

    expect(screen.queryByText("דוח ילד א")).toBeNull();
    expect(screen.queryByText("שיחה של ילד א")).toBeNull();
    expect(screen.getByText("דוח ילד ב")).toBeTruthy();
    expect(screen.getByText("שיחה של ילד ב")).toBeTruthy();
  });

  it("assigns one child to two therapists and keeps a separate role for each", async () => {
    render(<App />);

    await screen.findByRole("button", { name: "ילד/ה חדש/ה" });
    fireEvent.click(screen.getByTestId("button-add-child-overview"));

    const dialog = await screen.findByRole("dialog", { name: "הוספת ילד/ה לארגון" });
    fireEvent.change(within(dialog).getByTestId("input-child-name"), { target: { value: "ילד בדיקת שיבוץ" } });
    fireEvent.change(within(dialog).getByTestId("select-child-class"), { target: { value: "class-fixture" } });
    fireEvent.click(within(dialog).getByTestId("option-track-tachi"));
    fireEvent.click(within(dialog).getByTestId("checkbox-child-therapist-tm-1"));
    fireEvent.click(within(dialog).getByTestId("checkbox-child-therapist-tm-2"));
    expect(within(dialog).queryByTestId("select-child-primary-therapist")).toBeNull();
    expect((within(dialog).getByTestId("select-child-therapist-role-tm-1") as HTMLSelectElement).value).toBe("מטפל/ת");
    fireEvent.change(within(dialog).getByTestId("select-child-therapist-role-tm-2"), { target: { value: "יועצת" } });
    fireEvent.click(within(dialog).getByTestId("button-save-child"));

    await waitFor(() => expect(fixture.createChild).toHaveBeenCalledWith(expect.objectContaining({
      name: "ילד בדיקת שיבוץ",
      classId: "class-fixture",
      className: "ג׳2",
      activeTrack: "tachi",
      activeTrackManuallySet: true,
      assignments: [
        expect.objectContaining({ therapistId: "tm-1", role: "מטפלת נוספת" }),
        expect.objectContaining({ therapistId: "tm-2", role: "יועצת" }),
      ],
    })));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "הוספת ילד/ה לארגון" })).toBeNull());
    expect(fixture.getWorkspace).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByTestId("link-nav-ילדים"));
    await screen.findByTestId("row-child-child-fixture");
    fireEvent.click(screen.getByTestId("button-track-filter-ecological_tala"));
    expect(screen.queryByTestId("row-child-child-fixture")).toBeNull();
    fireEvent.click(screen.getByTestId("button-track-filter-tachi"));
    expect(await screen.findByTestId("row-child-child-fixture")).toBeTruthy();

    fireEvent.click(screen.getByTestId("link-nav-סקירה כללית"));
    fireEvent.click(screen.getByTestId("card-progress-child-fixture"));
    await screen.findByRole("heading", { name: "ילד בדיקת שיבוץ" });
    expect(screen.getByTestId("child-active-track").textContent).toContain("תח״י");
    expect(screen.getByTestId("button-add-child-to-calendar")).toBeTruthy();
    expect(screen.getByText("מטפלת אחת")).toBeTruthy();
    expect(screen.getByText("מטפלת שתיים")).toBeTruthy();
    expect(screen.getAllByText("ריפוי בעיסוק").length).toBeGreaterThan(0);
    expect(screen.getAllByText("יועצת").length).toBeGreaterThan(0);
    expect(screen.queryByText("מובילה")).toBeNull();

    fireEvent.click(screen.getByTestId("button-edit-assignment"));
    const editDialog = await screen.findByRole("dialog", { name: "עריכת רשומה ושיבוץ" });
    expect((within(editDialog).getByTestId("checkbox-child-therapist-tm-1") as HTMLInputElement).checked).toBe(true);
    expect((within(editDialog).getByTestId("checkbox-child-therapist-tm-2") as HTMLInputElement).checked).toBe(true);
    expect((within(editDialog).getByTestId("select-child-therapist-role-tm-2") as HTMLSelectElement).value).toBe("יועצת");
    fireEvent.change(within(editDialog).getByTestId("select-child-therapist-role-tm-1"), { target: { value: "צפייה בלבד" } });
    fireEvent.change(within(editDialog).getByTestId("select-child-therapist-role-tm-2"), { target: { value: "מטפל/ת" } });
    fireEvent.click(within(editDialog).getByTestId("button-save-child"));

    await waitFor(() => expect(fixture.updateChild).toHaveBeenCalledWith(
      "child-fixture",
      expect.objectContaining({
        assignments: [
          expect.objectContaining({ therapistId: "tm-1", role: "צפייה בלבד" }),
          expect.objectContaining({ therapistId: "tm-2", role: "מטפלת נוספת" }),
        ],
      }),
    ));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "עריכת רשומה ושיבוץ" })).toBeNull());
    expect(fixture.getWorkspace).toHaveBeenCalledTimes(3);
    expect(screen.getByText("מטפלת אחת")).toBeTruthy();
    expect(screen.getByText("מטפלת שתיים")).toBeTruthy();
    expect(screen.getAllByText("צפייה בלבד").length).toBeGreaterThan(0);
    expect(screen.getAllByText("קלינאות תקשורת").length).toBeGreaterThan(0);
  });

  it("shows a clear calendar permission notice to a team member without update access", async () => {
    fixture.currentUserRole = "member";
    fixture.children = [{
      id: "child-calendar-view-only",
      name: "ילד לצפייה בלבד",
      age: 8,
      className: "ג׳2",
      status: "פעיל",
      assignments: [makeAssignment("tm-2", "מטפלת נוספת", 0)],
      updated: "היום",
      goals: 0,
      progress: 0,
    }];
    window.history.replaceState({}, "", "/org/org-fixture/children/child-calendar-view-only");
    render(<App />);
    await screen.findByRole("heading", { name: "ילד לצפייה בלבד" });

    expect(screen.queryByTestId("button-add-child-to-calendar")).toBeNull();
    expect(screen.getByTestId("calendar-write-permission-notice").textContent)
      .toContain("אין הרשאת עדכון ליומן");
  });

  it("allows an assigned therapist to open the child calendar action", async () => {
    fixture.currentUserRole = "member";
    fixture.children = [{
      id: "child-calendar-assigned",
      name: "ילד משויך",
      age: 8,
      className: "ג׳2",
      status: "פעיל",
      assignments: [makeAssignment("tm-1", "מטפלת נוספת", 0)],
      updated: "היום",
      goals: 0,
      progress: 0,
    }];
    window.history.replaceState({}, "", "/org/org-fixture/children/child-calendar-assigned");
    render(<App />);
    await screen.findByRole("heading", { name: "ילד משויך" });

    expect(screen.getByTestId("button-add-child-to-calendar")).toBeTruthy();
    expect(screen.queryByTestId("calendar-write-permission-notice")).toBeNull();
  });

  it("shows assigned therapists in goal and session dialogs and sends the expected ownership", async () => {
    fixture.children = [{
      id: "child-fixture",
      name: "ילד קיים",
      age: 8,
      className: "ג׳2",
      status: "פעיל",
      assignments: [
        makeAssignment("tm-1", "מטפלת נוספת", 0),
        makeAssignment("tm-2", "מטפלת נוספת", 1),
      ],
      updated: "היום",
      goals: 0,
      progress: 0,
    }];
    render(<App />);

    await screen.findByRole("heading", { name: "בוקר טוב, מנהל/ת הארגון" });
    fireEvent.click(screen.getByTestId("card-progress-child-fixture"));
    await screen.findByRole("heading", { name: "ילד קיים" });

    fireEvent.click(screen.getByTestId("button-add-goal"));
    const goalDialog = await screen.findByRole("dialog", { name: "מטרה חדשה" });
    const owner = within(goalDialog).getByTestId("select-goal-owner") as HTMLSelectElement;
    expect(Array.from(owner.options).map((option) => option.value)).toEqual(["tm-1", "tm-2"]);
    expect(within(goalDialog).getByTestId("checkbox-goal-shared")).toBeTruthy();
    fireEvent.change(within(goalDialog).getByTestId("input-goal-title"), { target: { value: "מטרה משותפת לצוות" } });
    fireEvent.click(within(goalDialog).getByTestId("checkbox-goal-shared"));
    fireEvent.click(within(goalDialog).getByTestId("button-save-goal"));

    await waitFor(() => expect(fixture.createGoal).toHaveBeenCalledWith("child-fixture", {
      title: "מטרה משותפת לצוות",
      category: "מוטוריקה עדינה",
      progress: 0,
      ownerTherapistId: "tm-1",
      shared: true,
    }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "מטרה חדשה" })).toBeNull());

    fireEvent.click(screen.getByTestId("button-add-session"));
    const sessionDialog = await screen.findByRole("dialog", { name: "תיעוד מפגש" });
    expect(within(sessionDialog).getByText("המשתמש/ת המחובר/ת")).toBeTruthy();
    fireEvent.change(within(sessionDialog).getByTestId("textarea-session-note"), { target: { value: "תרגול fixture" } });
    fireEvent.click(within(sessionDialog).getByTestId("button-save-session"));

    await waitFor(() => expect(fixture.createSession).toHaveBeenCalledWith("child-fixture", {
      type: "ריפוי בעיסוק",
      therapistId: "tm-1",
      note: "תרגול fixture",
      date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "תיעוד מפגש" })).toBeNull());
  });

  it("opens a session with the selected active-pool goal prechecked and logs its source", async () => {
    fixture.children = [{
      id: "child-fixture",
      name: "ילד קיים",
      age: 5,
      className: "גן חובה",
      status: "פעיל",
      activeTrack: "ecological_tala",
      assignments: [makeAssignment("tm-1", "מובילה", 0)],
      updated: "היום",
      goals: 1,
      progress: 0,
    }];
    fixture.goals = [{
      id: "pool-goal-1",
      childId: "child-fixture",
      title: "יבקש להצטרף למשחק",
      category: "תקשורת חברתית",
      progress: 0,
      ownerTherapistId: "tm-1",
      shared: true,
      sourceTrack: "ecological_tala",
      sourceMetadata: {
        sourceLabel: "תל״א משותפת",
        profession: "ריפוי בעיסוק",
        parentGoal: "ישתתף במשחק עם עמיתים",
        environment: "משחק חופשי",
        successIndicator: "ב־4 מתוך 5 הזדמנויות",
        timeframe: "עד ינואר",
      },
      isActive: true,
    }];
    render(<App />);
    await screen.findByRole("heading", { name: "בוקר טוב, מנהל/ת הארגון" });
    fireEvent.click(screen.getByTestId("card-progress-child-fixture"));
    await screen.findByRole("heading", { name: "ילד קיים" });
    fireEvent.click(await screen.findByTestId("button-practice-goal-pool-goal-1"));

    const dialog = await screen.findByRole("dialog", { name: "תיעוד מפגש" });
    expect(within(dialog).getByTestId("checkbox-session-goal-pool-goal-1")).toBeChecked();
    expect(within(dialog).getByText("מקור: תל״א משותפת")).toBeTruthy();
    fireEvent.change(within(dialog).getByTestId("textarea-session-note"), { target: { value: "תרגול עצמאי" } });
    fireEvent.click(within(dialog).getByTestId("button-save-session"));

    await waitFor(() => expect(fixture.createSession).toHaveBeenCalledWith("child-fixture", expect.objectContaining({
      formData: {
        worked_goals: [{
          id: "pool-goal-1",
          description: "יבקש להצטרף למשחק",
          status: "in_progress",
          parent_goal: "ישתתף במשחק עם עמיתים",
          source_track: "ecological_tala",
        }],
      },
    })));
  });
});