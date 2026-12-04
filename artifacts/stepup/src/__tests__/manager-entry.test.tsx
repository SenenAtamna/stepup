// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, useLocation } from "react-router-dom";
import { Therapist } from "@/lib/models";

const state = vi.hoisted(() => ({
  therapist: null as Therapist | null,
  children: [] as Array<{
    id: string;
    name: string;
    schedule?: unknown[];
    yearlyGoals?: Array<{ id?: string; description?: string; status?: string } | string>;
  }>,
  childrenLoading: false,
}));

vi.mock("@/hooks/use-therapist", () => ({
  useTherapist: () => ({ therapist: state.therapist, refetch: vi.fn() }),
}));
vi.mock("@/hooks/use-children", () => ({
  useChildren: () => ({
    data: state.children,
    isLoading: state.childrenLoading,
    isFetching: false,
    error: null,
    refetch: vi.fn(),
  }),
}));
vi.mock("@/hooks/use-sessions", () => ({
  useRecentSessions: () => ({ data: [] }),
  useTherapistSessions: () => ({ data: [] }),
}));
vi.mock("@/hooks/use-ai-reports", () => ({
  useTherapistIeps: () => ({ data: [] }),
}));
vi.mock("@/hooks/use-calendar-events", () => ({
  useCalendarEvents: () => ({ data: [], isLoading: false }),
}));
vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "user-1" }, loading: false }),
}));
vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  };
});
vi.mock("@/hooks/use-system-settings", () => ({
  useSystemSettings: () => ({ getNumeric: () => 5 }),
}));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/lib/analytics", () => ({
  trackEvent: vi.fn(),
  trackActivationStepCompleted: vi.fn(),
  trackActivationTimeToFirstSession: vi.fn(),
}));
vi.mock("@/utils/toast", () => ({ showError: vi.fn(), showSuccess: vi.fn() }));
vi.mock("@/lib/apiClient", () => ({
  invokeApi: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock("@/components/AddChildDialog", () => ({ default: () => null }));
vi.mock("@/components/DashboardQuickActions", () => ({
  default: () => <section data-testid="dashboard-quick-actions">מה תרצו לעשות עכשיו?</section>,
}));
vi.mock("@/components/SessionDialog", () => ({ default: () => null }));
vi.mock("@/components/QuickSessionLog", () => ({
  default: ({ childName, open }: { childName: string; open?: boolean }) =>
    open ? <div data-testid="quick-session-log-child">{childName}</div> : null,
}));
vi.mock("@/components/MorningBriefing", () => ({ default: () => null }));

import Dashboard from "@/pages/Dashboard";

function CurrentPath() {
  const location = useLocation();
  return <span data-testid="current-path">{location.pathname}</span>;
}

afterEach(() => {
  cleanup();
  state.children = [];
  state.childrenLoading = false;
});

describe("manager organization entry", () => {
  it("opens the organization home for a membership-only manager", () => {
    state.therapist = new Therapist({
      id: "manager-1",
      name: "נועה מנהלת",
      organization_role: "manager",
      organization_id: "org-1",
      is_admin: false,
      organization_memberships: [{
        organizationId: "org-1",
        organizationRole: "manager",
        organizationName: "קליניקת אופק",
      }],
    });
    render(<MemoryRouter><Dashboard /><CurrentPath /></MemoryRouter>);
    const button = screen.getByTestId("button-open-organization-workspace");
    expect(button.textContent).toContain("מעבר לרשימת הארגונים");
    expect(screen.queryByRole("button", { name: "חיבור לארגון" })).toBeNull();
    expect(screen.queryByText("לוח העבודה היומי שלך.")).toBeNull();
    fireEvent.click(button);
    expect(screen.getByTestId("current-path").textContent).toBe("/organization");
  });

  it("keeps private children separate from the organization door", () => {
    state.therapist = new Therapist({
      id: "therapist-1",
      name: "מיכל מטפלת",
      profession: "ריפוי בעיסוק",
      organization_role: "therapist",
      organization_id: "org-1",
      is_admin: false,
      organization_memberships: [{
        organizationId: "org-1",
        organizationRole: "therapist",
        organizationName: "קליניקת אופק",
      }],
    });
    state.children = [{ id: "private-child", name: "ילד פרטי", schedule: [] }];
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "לוח העבודה הפרטי" })).toBeTruthy();
    expect(screen.queryByTestId("patient-list-items")).toBeNull();
    expect(screen.getByTestId("button-switch-to-organizations")).toBeTruthy();
    fireEvent.click(screen.getByTestId("private-dashboard-card-patients"));
    expect(screen.getByTestId("private-dashboard-active-panel")).toBeTruthy();
    const patientRows = screen.getByTestId("patient-list-items");
    expect(screen.getByTestId("private-dashboard-card-patients").getAttribute("aria-expanded")).toBe("true");
    expect(patientRows.className).toContain("space-y-2");
    expect(screen.getByRole("button", { name: "פתיחת תיק מטופל: ילד פרטי" })).toBeTruthy();
    expect(screen.queryByText("הטיפול הפרטי")).toBeNull();
    expect(screen.queryByTestId("button-open-organization-org-1")).toBeNull();
    fireEvent.click(screen.getByTestId("private-dashboard-card-tools"));
    expect(screen.getByTestId("private-dashboard-card-patients").getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByTestId("dashboard-quick-actions")).toBeTruthy();
    expect(screen.queryByText("מפגשים השבוע")).toBeNull();
    expect(screen.queryByText('הלו"ז שלי להיום')).toBeNull();
    expect(screen.queryByText('צריך עזרה בבניית תל"א?')).toBeNull();
  });

  it("lets a therapist choose a child before opening the quick session log", () => {
    state.therapist = new Therapist({
      id: "therapist-2",
      name: "מיכל מטפלת",
      profession: "ריפוי בעיסוק",
    });
    state.children = [
      { id: "child-1", name: "נועה" },
      { id: "child-2", name: "אורי" },
    ];

    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    fireEvent.click(screen.getByTestId("button-quick-session-log"));
    fireEvent.click(screen.getByTestId("quick-log-child-child-2"));

    expect(screen.getByTestId("quick-session-log-child").textContent).toBe("אורי");
  });
});
