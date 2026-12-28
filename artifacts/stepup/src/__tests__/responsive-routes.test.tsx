// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Child, Therapist } from "@/lib/models";
import { startOneClickReport } from "@/lib/smartContent";

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal("ResizeObserver", ResizeObserverMock);

/**
 * This fixture deliberately lives in the test module instead of Supabase.
 * Responsive checks must be repeatable and must never depend on production
 * accounts, RLS policies, or live clinical data.
 */
const { fixture, organizationContext, profileReports, wizardProps, calendarFixture, unreadInsights } = vi.hoisted(() => ({
  fixture: {
    role: "therapist" as "therapist" | "admin",
    organizationState: "unconnected" as "unconnected" | "pending" | "connected" | "manager",
    childName: null as string | null,
    hasPrivateChildren: true,
    user: {
      id: "responsive-fixture-user",
      email: "responsive-fixture@example.test",
    },
    joinRequests: [] as any[],
    apiCalls: [] as string[],
  },
  organizationContext: {
    organization: null as { id: string; name: string; join_code: string } | null,
    pending_request: null as { institution: string } | null,
    organization_role: null as string | null,
    error: null as string | null,
  },
  profileReports: { current: [] as any[] },
  unreadInsights: [] as { id: string }[],
  wizardProps: { current: null as any },
  calendarFixture: {
    privateChildren: [] as any[],
    organizationChildren: [] as any[],
    linkedCalendarEventIds: [] as string[],
    events: [] as any[],
    sessions: [] as any[],
    childSessions: [] as any[],
    childSessionsLoading: false,
  },
}));

vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({
    user: fixture.user,
    loading: false,
    authError: null,
    session: {
      access_token: "test-access-token",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: 4_000_000_000,
      refresh_token: "test-refresh-token",
      user: fixture.user,
    },
    subscriptionCheck: "allowed",
    refreshSubscription: vi.fn(),
    retryAuth: vi.fn(),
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

const therapist = new Therapist({
  id: fixture.user.id,
  name: "מטפלת בדיקת מובייל",
  email: fixture.user.email,
  id_number: "123456789",
  birth_date: "1990-01-01",
  license_number: "LIC-123456",
  profession: "ריפוי בעיסוק",
  institution: "קליניקת בדיקה",
  subscription_status: "active",
  is_admin: false,
});

const adminTherapist = new Therapist({
  ...therapist,
  id: "responsive-fixture-admin",
  name: "מנהלת בדיקת מובייל",
  is_admin: true,
});

const connectedTherapist = new Therapist({
  ...therapist,
  organization_id: "responsive-fixture-organization",
  organization_role: "therapist",
});

const managerTherapist = new Therapist({
  ...therapist,
  organization_id: "responsive-fixture-organization",
  organization_role: "manager",
  organization_memberships: [{
    organizationId: "responsive-fixture-organization",
    organizationRole: "manager",
    organizationName: "קליניקת בדיקה",
  }],
});

const child = new Child({
  id: "responsive-fixture-child",
  name: "ילד בדיקת מובייל",
  gender: "זכר",
  age: 7,
  diagnosis: "עיכוב התפתחותי",
  therapist_id: therapist.id,
  created_at: "2026-01-01T00:00:00.000Z",
  schedule: [{ day: "ראשון", startTime: "09:00", endTime: "10:00" }],
  yearly_goals: [],
  sensory_status: "תקין",
  motor_gross_status: "תקין",
  motor_fine_status: "תקין",
});

vi.mock("@/hooks/use-therapist", () => ({
  useTherapist: () => ({
    therapist:
      fixture.role === "admin"
        ? adminTherapist
        : fixture.organizationState === "connected"
          ? connectedTherapist
          : fixture.organizationState === "manager"
            ? managerTherapist
            : therapist,
    loading: false,
    error: null,
    refreshing: false,
    refetch: vi.fn(),
  }),
}));

vi.mock("@/lib/apiClient", () => ({
  invokeApi: vi.fn(async (name: string) => {
    fixture.apiCalls.push(name);
    if (name === "organization-context") {
      if (organizationContext.error) {
        return { data: null, error: new Error(organizationContext.error) };
      }
      return { data: organizationContext, error: null };
    }
    return { data: {}, error: null };
  }),
}));

vi.mock("@/hooks/use-children", () => ({
  useChildren: () => ({
    data: fixture.hasPrivateChildren
      ? [fixture.childName ? { ...child, name: fixture.childName } : child]
      : [],
    isFetched: true,
    isLoading: false,
    error: null,
  }),
  useChild: () => ({
    data: child,
    isLoading: false,
    error: null,
  }),
}));

vi.mock("@/hooks/use-calendar-children", () => ({
  useCalendarChildren: () => ({
    children: [child, ...calendarFixture.privateChildren, ...calendarFixture.organizationChildren],
    linkedCalendarEventIds: calendarFixture.linkedCalendarEventIds,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock("@/hooks/use-sessions", () => ({
  useRecentSessions: () => ({ data: [] }),
  useTherapistSessions: () => ({ data: calendarFixture.sessions }),
  useCalendarSessions: () => ({
    data: calendarFixture.sessions,
    isLoading: false,
    isFetching: false,
    isPlaceholderData: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useChildSessions: () => ({
    data: calendarFixture.childSessions,
    isLoading: calendarFixture.childSessionsLoading,
  }),
}));

vi.mock("@/hooks/use-ai-reports", () => ({
  useTherapistIeps: () => ({ data: [] }),
  useAIReports: () => ({
    reports: profileReports.current,
    insights: [],
    unreadInsights,
    loading: false,
    refetchReports: vi.fn(),
    refetchInsights: vi.fn(),
    markReportAsRead: vi.fn(),
    markInsightAsRead: vi.fn(),
  }),
}));

vi.mock("@/hooks/use-system-settings", () => ({
  useSystemSettings: () => ({
    settings: [],
    loading: false,
    getNumeric: (_key: string, fallback = 0) => fallback,
    getValue: (_key: string, fallback = "") => fallback,
    refetch: vi.fn(),
  }),
}));

vi.mock("@/hooks/use-calendar-events", () => ({
  useCalendarEvents: () => ({ data: calendarFixture.events, isError: false, refetch: vi.fn() }),
  useCalendarTreatmentOccurrences: () => ({
    data: [],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));

const therapistRows = [
  {
    id: "responsive-fixture-therapist",
    full_name: "מטפל בדיקת מובייל",
    id_number: "987654321",
    profession: "קלינאות תקשורת",
    institution: "קליניקת בדיקה",
    email: "therapist@example.test",
    phone: "0501234567",
    subscription_status: "active",
    payment_exempt: false,
    child_count: 1,
    is_admin: false,
    created_at: "2026-01-01T00:00:00.000Z",
  },
];

vi.mock("@/hooks/use-all-therapists", () => ({
  useAllTherapists: () => ({
    therapists: therapistRows,
    loading: false,
    error: null,
    pwaTelemetryAvailable: true,
    pwaSummary: {
      totalPwaInstalledUsers: 0,
      verifiedTherapists: 1,
      iosCount: 0,
      androidCount: 0,
      desktopCount: 0,
      installationRatePercent: 0,
      adminInstalledCount: 1,
    },
    refetch: vi.fn(),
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

vi.mock("@/hooks/use-billing-history", () => ({
  useBillingHistory: () => ({
    records: [],
    loading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock("@/hooks/use-admin-stats", () => ({
  useAdminStats: () => ({
    stats: {
      totalTherapists: 1,
      totalChildren: 1,
      totalOrganizations: 0,
      monthlyRevenue: 0,
      therapistsByTier: { active: 1 },
      revenueByMonth: [],
      recentTherapists: therapistRows,
    },
    loading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock("@/hooks/use-join-requests", () => ({
  useJoinRequests: () => ({
    requests: fixture.joinRequests,
    pending: fixture.joinRequests.filter((request: any) => request.status === "pending"),
    loading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock("@/components/TrialWelcomeDialog", () => ({
  default: () => null,
}));

vi.mock("@/components/ClinicalInsights", () => ({
  default: () => null,
}));

vi.mock("@/components/SessionProgressChart", () => ({
  default: () => null,
}));

vi.mock("@/components/ui/skeleton", () => ({
  Skeleton: (props: React.HTMLAttributes<HTMLDivElement>) =>
    React.createElement("div", props),
}));

vi.mock("@/components/PreparationWorkspace", () => ({
  default: () => null,
}));

vi.mock("@/components/AIReportCard", () => ({
  default: ({ report, compact }: { report: { id: string; title: string }; compact?: boolean }) => (
    <article data-testid={compact ? `report-row-${report.id}` : `report-card-${report.id}`}>
      {report.title}
    </article>
  ),
}));

vi.mock("@/components/AIAgentPanel", () => ({
  default: () => null,
}));

vi.mock("@/components/OnboardingWizard", () => ({
  default: (props: any) => {
    wizardProps.current = props;
    return null;
  },
}));

vi.mock("@/components/EditChildDialog", () => ({
  default: () => <button type="button">עריכת פרטי מטופל</button>,
}));

vi.mock("@/components/CollaboratorsDialog", () => ({
  default: () => <button type="button">שיתוף מטופל</button>,
}));

vi.mock("@/components/InitialObservationDialog", () => ({
  default: () => <button type="button">תצפיות</button>,
}));

vi.mock("@/components/ParentConversationDialog", () => ({
  default: () => <button type="button">שיחת הורים</button>,
}));

vi.mock("@/components/EditUserSubscriptionDialog", () => ({
  EditUserSubscriptionDialog: ({
    children,
  }: {
    children?: React.ReactNode;
  }) => children ?? <button type="button">עריכת מנוי</button>,
}));

vi.mock("@/components/ApproveJoinRequestDialog", () => ({
  ApproveJoinRequestDialog: () => <button type="button">אישור בקשה</button>,
}));

vi.mock("@/components/AdminDataError", () => ({
  AdminDataError: () => null,
}));

vi.mock("@/components/GenerationNotifier", () => ({
  GenerationNotifier: () => null,
}));

vi.mock("@/components/SystemAlerts", () => ({
  default: () => null,
}));

vi.mock("@/components/ProfileSettingsDialog", () => ({
  default: () => null,
}));

vi.mock("@/components/SubscriptionStatusCard", () => ({
  default: () => null,
}));

vi.mock("@/components/RouteErrorBoundary", () => ({
  RouteErrorBoundary: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("@/hooks/use-system-alerts", () => ({
  useSystemAlerts: () => ({
    alerts: [],
    loading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock("@/utils/toast", () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/smartContent", () => ({
  getPendingJob: vi.fn(() => null),
  fetchAIGenerationJobStatus: vi.fn(async () => null),
  listDocumentDeliveries: vi.fn(async () => []),
  resumePendingJob: vi.fn(async () => ({ data: null, error: null })),
  retryDocumentDelivery: vi.fn(),
  startOneClickReport: vi.fn(),
}));

vi.mock("@/utils/iepDocx", () => ({
  openReportDocx: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: (() => {
    const makeQuery = () => {
      const result = { data: null as unknown, error: null, count: 0 as number | null };
      const query = {
        select: vi.fn(),
        eq: vi.fn(),
        order: vi.fn(),
        limit: vi.fn(),
        single: vi.fn(async () => result),
        maybeSingle: vi.fn(async () => result),
        then: (
          onfulfilled: (value: typeof result) => unknown,
          onrejected?: (reason: unknown) => unknown,
        ) => Promise.resolve(result).then(onfulfilled, onrejected),
      };
      query.select.mockImplementation(() => query);
      query.eq.mockImplementation(() => query);
      query.order.mockImplementation(() => query);
      query.limit.mockImplementation(() => query);
      return query;
    };

    return {
      auth: {
        signOut: vi.fn(async () => ({ error: null })),
      },
      from: vi.fn(() => ({
        ...makeQuery(),
        update: vi.fn(() => makeQuery()),
        insert: vi.fn(async () => ({ error: null })),
      })),
    };
  })(),
}));

import Dashboard from "@/pages/Dashboard";
import ChildProfile from "@/pages/ChildProfile";
import CalendarPage from "@/pages/Calendar";
import AdminOverview from "@/pages/admin/AdminOverview";
import AdminUsers from "@/pages/admin/AdminUsers";
import AdminBilling from "@/pages/admin/AdminBilling";
import AdminOrganizations from "@/pages/admin/AdminOrganizations";
import AdminPricingCalculator from "@/pages/admin/AdminPricingCalculator";
import AdminSettings from "@/pages/admin/AdminSettings";
import DashboardLayout from "@/components/DashboardLayout";
import PrivateWorkspaceHeader from "@/components/PrivateWorkspaceHeader";
import AdminLayout from "@/components/AdminLayout";
import SessionDialog from "@/components/SessionDialog";
import GuidedQuestionnaire from "@/components/GuidedQuestionnaire";
import { getProfessionFormConfig } from "@/utils/profession-form-config";
import { encodeCalendarEventMetadata } from "@/lib/calendar-event-metadata";
import { localDateInput } from "@/lib/therapist-work";
import { showError } from "@/utils/toast";

const VIEWPORTS = [
  { name: "small phone", width: 360 },
  { name: "375px phone", width: 375 },
  { name: "common phone", width: 390 },
  { name: "large phone", width: 430 },
  { name: "tablet", width: 768 },
  { name: "desktop", width: 1440 },
] as const;

function setViewport(width: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: width,
  });
  Object.defineProperty(document.documentElement, "clientWidth", {
    configurable: true,
    value: width,
  });
  window.dispatchEvent(new Event("resize"));
}

function renderRoute(
  path: string,
  route: string,
  element: React.ReactElement,
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={route} element={element} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="current-location">{`${location.pathname}${location.search}`}</div>;
}

/**
 * jsdom does not calculate CSS layout: scrollWidth is zero even when a
 * component would overflow in a browser. Keep the browser-shaped assertion
 * for a browser runner, but make the jsdom fallback explicit so this test
 * does not claim to verify rendered overflow here.
 */
function expectNoDocumentOverflow(width: number) {
  const documentWidth = Math.max(
    document.documentElement.scrollWidth,
    document.body.scrollWidth,
  );
  if (documentWidth === 0) {
    expect(
      document.documentElement.clientWidth,
      "jsdom viewport fixture should expose the requested width",
    ).toBe(width);
    return;
  }
  expect(
    documentWidth,
    `document is wider than the ${width}px viewport`,
  ).toBeLessThanOrEqual(width);
}

function expectUsableControl(name: string | RegExp) {
  const control = screen.getByRole("button", { name });
  expect((control as HTMLButtonElement).disabled).toBe(false);
  expect(control.getAttribute("hidden")).toBeNull();
  expect(control.getAttribute("aria-hidden")).not.toBe("true");
  return control;
}

function expectUsableControlWithin(container: HTMLElement, name: string | RegExp) {
  const control = within(container).getByRole("button", { name });
  expect((control as HTMLButtonElement).disabled).toBe(false);
  expect(control.getAttribute("hidden")).toBeNull();
  expect(control.getAttribute("aria-hidden")).not.toBe("true");
  return control;
}

/**
 * Overlay overflow is checked against the viewport-sized fallback because
 * jsdom does not calculate CSS layout. In a browser runner, clientWidth and
 * scrollWidth are the real rendered dimensions. The overflow class assertion
 * also protects the intentional vertical-scroll contract for tall forms.
 */
function expectNoOverlayOverflow(overlay: HTMLElement, width: number) {
  const renderedWidth = overlay.clientWidth || width;
  expect(
    overlay.scrollWidth,
    `overlay is wider than the ${width}px viewport`,
  ).toBeLessThanOrEqual(renderedWidth);
  expect(overlay.className).toMatch(/overflow-y-auto/);
}

function expectOverlayCloseControl(overlay: HTMLElement) {
  return expectUsableControlWithin(overlay, "סגירה");
}

beforeEach(() => {
  fixture.role = "therapist";
  fixture.organizationState = "unconnected";
  fixture.childName = null;
  fixture.hasPrivateChildren = true;
  fixture.user = {
    id: therapist.id,
    email: therapist.email,
  };
  organizationContext.organization = null;
  organizationContext.pending_request = null;
  organizationContext.organization_role = null;
  organizationContext.error = null;
  profileReports.current = [
    {
      id: "current-iep",
      type: "iep",
      title: "תוכנית נוכחית",
      therapist_id: "responsive-fixture-user",
      created_at: "2026-09-01T00:00:00.000Z",
      content: {},
      is_read: true,
    },
    {
      id: "older-summary",
      type: "summary",
      title: "סיכום קודם",
      therapist_id: "responsive-fixture-user",
      created_at: "2026-06-01T00:00:00.000Z",
      content: {},
      is_read: true,
    },
  ];
  wizardProps.current = null;
  unreadInsights.length = 0;
  calendarFixture.privateChildren = [];
  calendarFixture.organizationChildren = [];
  calendarFixture.linkedCalendarEventIds = [];
  calendarFixture.events = [];
  calendarFixture.sessions = [];
  calendarFixture.childSessions = [];
  calendarFixture.childSessionsLoading = false;
  child.therapistId = therapist.id;
  child.yearlyGoals = [];
  setViewport(390);
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("authenticated therapist routes at responsive viewports", () => {
  it("focuses a new account on opening its first child and keeps the dialog scrollable at 390px", () => {
    setViewport(390);
    fixture.hasPrivateChildren = false;
    const { container } = renderRoute("/dashboard", "/dashboard", <Dashboard />);

    expect(screen.getByTestId("private-dashboard")).toBeTruthy();
    expect(screen.getByTestId("new-therapist-empty-dashboard")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "פותחים תיק, ומתחילים לעבוד" })).toBeTruthy();
    expectUsableControl("פתיחת תיק מטופל ראשון");
    expectUsableControl("הצצה לתיק לדוגמה");
    expect(screen.getByTestId("text-first-child-privacy-hint").textContent)
      .toContain("מספיק שם בדוי או ראשי תיבות וגיל כדי להתחיל");
    expect(screen.queryByTestId("private-dashboard-quick-summary")).toBeNull();
    expect(screen.queryByTestId("button-quick-session-log")).toBeNull();
    expect(screen.queryByTestId("private-dashboard-card-attention")).toBeNull();
    expect(screen.queryByTestId("therapist-contact-reminder")).toBeNull();
    expect(container.textContent).not.toContain("הכול מעודכן");

    fireEvent.click(screen.getByTestId("button-open-first-child"));
    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toContain("max-h-[85dvh]");
    expect(dialog.className).toContain("overflow-y-auto");
    expect(screen.getByRole("heading", { name: "פתיחת תיק מטופל" }).className).toContain("pe-12");
    expectUsableControlWithin(dialog, "סגירה");
    expect(screen.getByText(/מספיק שם בדוי או ראשי תיבות וגיל כדי להתחיל/)).toBeTruthy();
    expect(screen.getByText(/מסגרת חינוכית לשנת הלימודים .* \(רשות\)/)).toBeTruthy();
    expect((screen.getByLabelText("שם המטופל") as HTMLInputElement).required).toBe(true);
    expect((screen.getByLabelText("גיל") as HTMLInputElement).required).toBe(true);
    expectNoOverlayOverflow(dialog, 390);
  });

  it("keeps the organization switcher usable for a connected therapist with no private children", () => {
    setViewport(390);
    fixture.hasPrivateChildren = false;
    fixture.organizationState = "connected";
    organizationContext.organization = {
      id: "responsive-fixture-organization",
      name: "קליניקת בדיקה",
      join_code: "A1B2C3D4",
    };
    organizationContext.organization_role = "therapist";

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route
              path="/dashboard"
              element={<><Dashboard /><LocationProbe /></>}
            />
            <Route
              path="/organization"
              element={<div data-testid="organization-workspace-route">מרחב ארגוני</div>}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.getByTestId("private-dashboard")).toBeTruthy();
    expect(screen.getByTestId("new-therapist-empty-dashboard")).toBeTruthy();
    const organizationButton = screen.getByTestId("button-switch-to-organizations");
    expect((organizationButton as HTMLButtonElement).disabled).toBe(false);
    expect(organizationButton.getAttribute("hidden")).toBeNull();

    fireEvent.click(organizationButton);
    expect(screen.getByTestId("organization-workspace-route")).toBeTruthy();
  });

  it("shows a saved session on its explicitly linked one-off meeting", () => {
    const eventId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    calendarFixture.events = [{
      id: eventId,
      therapist_id: therapist.id,
      title: "פגישת מעקב",
      type: "family",
      date: new Date().toISOString(),
      description: encodeCalendarEventMetadata({
        childId: child.id,
        childType: "private",
      }),
    }];
    calendarFixture.sessions = [{
      id: "linked-meeting-session",
      child_id: child.id,
      date: new Date(Date.now() - 86_400_000).toISOString(),
      observations: "תיעוד המפגש נשמר",
      is_locked: false,
      created_at: new Date().toISOString(),
      calendar_event_id: eventId,
    }];

    renderRoute("/calendar", "/calendar", <CalendarPage />);

    expect(screen.getByTestId(`status-calendar-meeting-session-${eventId}`).textContent)
      .toContain("תיעוד המפגש נשמר בתיק");
    expect(screen.getByTestId(`button-calendar-open-meeting-session-${eventId}`)).toBeTruthy();
    expect(screen.queryByTestId(`button-calendar-record-session-${eventId}`)).toBeNull();
  });

  it("opens the exact linked private session from its meeting", async () => {
    const eventId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const sessionId = "private-meeting-session";
    calendarFixture.events = [{
      id: eventId,
      therapist_id: therapist.id,
      title: "פגישת מעקב",
      type: "family",
      date: new Date().toISOString(),
      description: encodeCalendarEventMetadata({ childId: child.id, childType: "private" }),
    }];
    calendarFixture.sessions = [{
      id: sessionId,
      child_id: child.id,
      date: new Date().toISOString(),
      observations: "תיעוד פרטי שמור",
      is_locked: false,
      created_at: new Date().toISOString(),
      calendar_event_id: eventId,
    }];

    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={["/calendar"]}>
          <CalendarPage />
          <LocationProbe />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByTestId(`button-calendar-open-meeting-session-${eventId}`));
    await waitFor(() => {
      const location = screen.getByTestId("current-location").textContent || "";
      expect(location).toBe(`/child/${child.id}?section=sessions&sessionId=${sessionId}`);
    });
  });

  it("opens the exact linked organization session from its meeting", async () => {
    const organizationId = "responsive-fixture-organization";
    const organizationChild = Object.assign(new Child({
      id: "responsive-org-child",
      name: "ילד ארגוני",
      age: 6,
      therapist_id: "",
      organization_id: organizationId,
      created_at: new Date().toISOString(),
      schedule: [],
      yearly_goals: [],
    }), {
      isOrganizationChild: true,
      organizationId,
      organizationName: "קליניקת בדיקה",
    });
    const eventId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const sessionId = "organization-meeting-session";
    calendarFixture.organizationChildren = [organizationChild];
    calendarFixture.events = [{
      id: eventId,
      therapist_id: therapist.id,
      title: "ישיבת צוות",
      type: "staff",
      date: new Date().toISOString(),
      description: encodeCalendarEventMetadata({
        childId: organizationChild.id,
        childType: "organization",
        organizationId,
      }),
    }];
    calendarFixture.sessions = [{
      id: sessionId,
      child_id: organizationChild.id,
      date: new Date().toISOString(),
      observations: "תיעוד ארגוני שמור",
      is_locked: false,
      created_at: new Date().toISOString(),
      calendar_event_id: eventId,
    }];

    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={["/calendar"]}>
          <CalendarPage />
          <LocationProbe />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByTestId(`button-calendar-open-meeting-session-${eventId}`));
    await waitFor(() => {
      expect(screen.getByTestId("current-location").textContent).toBe(
        `/organization/${organizationId}/child/${organizationChild.id}?section=sessions&sessionId=${sessionId}`,
      );
    });
  });

  it("shows an organization-child badge and filters its linked calendar event distinctly", () => {
    setViewport(390);
    const organizationChild = Object.assign(new Child({
      id: "responsive-org-child",
      name: "ת.מ.",
      age: 5,
      therapist_id: "",
      organization_id: "responsive-org",
      created_at: new Date().toISOString(),
      schedule: [],
      yearly_goals: [],
    }), {
      isOrganizationChild: true,
      organizationName: "גן בדיקה",
    });
    calendarFixture.organizationChildren = [organizationChild];
    calendarFixture.events = [{
      id: "org-event-1",
      therapist_id: therapist.id,
      title: "ישיבת צוות",
      type: "staff",
      date: new Date().toISOString(),
      description: encodeCalendarEventMetadata({
        childId: organizationChild.id,
        childType: "organization",
        organizationId: organizationChild.organizationId,
      }),
    }];

    renderRoute("/calendar", "/calendar", <CalendarPage />);

    expect(screen.getByTestId("badge-calendar-organization-child-responsive-org-child")).toBeTruthy();
    expect(screen.getByText(/ילד\/ה ארגוני\/ת · גן בדיקה/)).toBeTruthy();
    const childFilter = screen.getByTestId("select-calendar-filter-child") as HTMLSelectElement;
    expect(within(childFilter).getByRole("option", { name: "ת.מ. · גן בדיקה" })).toBeTruthy();
    fireEvent.change(childFilter, { target: { value: "organization:responsive-org:responsive-org-child" } });
    expect(screen.getByTestId("badge-calendar-organization-child-responsive-org-child")).toBeTruthy();
  });

  it("filters every calendar event by an authorized child and restores all events with one action", () => {
    setViewport(390);
    const now = new Date();
    const otherPrivateChild = new Child({
      id: "responsive-authorized-other-child",
      name: "ילד/ה מורשה נוסף/ת",
      age: 6,
      therapist_id: therapist.id,
      created_at: now.toISOString(),
      schedule: [],
      yearly_goals: [],
    });
    const authorizedOrganizationChild = Object.assign(new Child({
      id: "responsive-authorized-org-child",
      name: "תיק ארגוני מורשה",
      age: 5,
      therapist_id: "",
      organization_id: "responsive-org",
      created_at: now.toISOString(),
      schedule: [],
      yearly_goals: [],
    }), {
      isOrganizationChild: true,
      organizationName: "גן בדיקה",
    });
    calendarFixture.privateChildren = [otherPrivateChild];
    calendarFixture.organizationChildren = [authorizedOrganizationChild];
    calendarFixture.sessions = [
      {
        id: "calendar-filter-session-current",
        child_id: child.id,
        date: now.toISOString(),
        children: { name: child.name },
        calendar_occurrence_id: null,
      },
      {
        id: "calendar-filter-session-other",
        child_id: otherPrivateChild.id,
        date: now.toISOString(),
        children: { name: otherPrivateChild.name },
        calendar_occurrence_id: null,
      },
      {
        id: "calendar-filter-session-org",
        child_id: authorizedOrganizationChild.id,
        date: now.toISOString(),
        children: { name: authorizedOrganizationChild.name },
        calendar_occurrence_id: null,
      },
    ];
    calendarFixture.events = [
      {
        id: "calendar-filter-unassigned-event",
        therapist_id: therapist.id,
        title: "אירוע כללי ללא שיוך",
        type: "staff",
        date: now.toISOString(),
        description: null,
      },
      {
        id: "calendar-filter-org-event",
        therapist_id: therapist.id,
        title: "פגישת צוות לילד הארגוני",
        type: "staff",
        date: now.toISOString(),
        description: encodeCalendarEventMetadata({
          childId: authorizedOrganizationChild.id,
          childType: "organization",
          organizationId: authorizedOrganizationChild.organizationId,
        }),
      },
      {
        id: "calendar-filter-unknown-org-event",
        therapist_id: therapist.id,
        title: "אירוע מתיק שאינו מורשה",
        type: "staff",
        date: now.toISOString(),
        description: encodeCalendarEventMetadata({
          childId: "unauthorized-org-child",
          childType: "organization",
          organizationId: "unauthorized-org",
        }),
      },
    ];

    renderRoute("/calendar", "/calendar", <CalendarPage />);

    const childFilter = screen.getByTestId("select-calendar-filter-child") as HTMLSelectElement;
    expect(within(childFilter).getByRole("option", { name: "כל המפגשים" })).toBeTruthy();
    expect(within(childFilter).getByRole("option", { name: "תיק ארגוני מורשה · גן בדיקה" })).toBeTruthy();
    expect(within(childFilter).queryByRole("option", { name: "ילד לא מורשה" })).toBeNull();
    expect(screen.getAllByTestId(`button-calendar-open-child-${child.id}`).length).toBeGreaterThan(0);
    expect(screen.getAllByTestId(`button-calendar-open-child-${otherPrivateChild.id}`).length).toBeGreaterThan(0);
    expect(screen.getByText("אירוע כללי ללא שיוך")).toBeTruthy();
    expect(screen.getByText("פגישת צוות לילד הארגוני")).toBeTruthy();

    fireEvent.change(childFilter, { target: { value: `private:${child.id}` } });
    const activeFilterStatus = screen.getByTestId("status-calendar-child-filter-active");
    expect(activeFilterStatus.textContent).toContain(child.name);
    expect(activeFilterStatus.getAttribute("dir")).toBe("rtl");
    expect(activeFilterStatus.className).toContain("sm:flex-row");
    expect(screen.getByTestId("button-calendar-clear-child-filter").className).toContain("min-h-11");
    expect(screen.getAllByTestId(`button-calendar-open-child-${child.id}`).length).toBeGreaterThan(0);
    expect(screen.queryAllByTestId(`button-calendar-open-child-${otherPrivateChild.id}`)).toHaveLength(0);
    expect(screen.queryByText("אירוע כללי ללא שיוך")).toBeNull();
    expect(screen.queryByText("פגישת צוות לילד הארגוני")).toBeNull();
    expect(screen.queryByText("אירוע מתיק שאינו מורשה")).toBeNull();

    fireEvent.click(screen.getByTestId("button-calendar-clear-child-filter"));
    expect(childFilter.value).toBe("all");
    expect(screen.queryByTestId("status-calendar-child-filter-active")).toBeNull();
    expect(screen.getAllByTestId(`button-calendar-open-child-${otherPrivateChild.id}`).length).toBeGreaterThan(0);
    expect(screen.getByText("אירוע כללי ללא שיוך")).toBeTruthy();

    fireEvent.change(childFilter, {
      target: { value: "organization:responsive-org:responsive-authorized-org-child" },
    });
    expect(screen.getByTestId("status-calendar-child-filter-active").textContent)
      .toContain("ילד/ה ארגוני/ת · גן בדיקה");
    expect(screen.getByText("פגישת צוות לילד הארגוני")).toBeTruthy();
    expect(screen.getByTestId(`button-calendar-open-child-${authorizedOrganizationChild.id}`)).toBeTruthy();
    expect(screen.queryAllByTestId(`button-calendar-open-child-${child.id}`)).toHaveLength(0);
    expect(screen.queryByText("אירוע כללי ללא שיוך")).toBeNull();
    expect(screen.queryByText("אירוע מתיק שאינו מורשה")).toBeNull();
  });

  it("opens a linked organization meeting's session form route with the meeting time", async () => {
    setViewport(390);
    vi.stubEnv("TZ", "America/Los_Angeles");
    const organizationChild = Object.assign(new Child({
      id: "calendar-meeting-child",
      name: "ילד/ה לפגישת צוות",
      age: 5,
      therapist_id: "",
      organization_id: "responsive-org",
      created_at: new Date().toISOString(),
      schedule: [],
      yearly_goals: [],
    }), {
      isOrganizationChild: true,
      organizationName: "גן בדיקה",
    });
    // 23:59 on the local day before the 2026 spring-forward transition.
    const eventDate = new Date("2026-03-08T07:59:00.000Z");
    const eventTime = "23:59";
    calendarFixture.organizationChildren = [organizationChild];
    const meetingId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    calendarFixture.events = [{
      id: meetingId,
      therapist_id: therapist.id,
      title: "פגישת צוות",
      type: "staff",
      date: eventDate.toISOString(),
      description: encodeCalendarEventMetadata({
        childId: organizationChild.id,
        childType: "organization",
        organizationId: organizationChild.organizationId,
      }),
    }];

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/calendar?calendarDate=2026-03-07"]}>
          <Routes>
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/organization/:organizationId/child/:childId" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByTestId(`button-calendar-record-session-${meetingId}`));
    const currentLocation = screen.getByTestId("current-location").textContent || "";
    expect(currentLocation).toContain(`/organization/${organizationChild.organizationId}/child/${organizationChild.id}`);
    expect(new URLSearchParams(currentLocation.split("?")[1]).get("sessionAction")).toBe("add");
    expect(localDateInput(eventDate)).toBe("2026-03-07");
    expect(new URLSearchParams(currentLocation.split("?")[1]).get("sessionDate")).toBe("2026-03-07");
    expect(new URLSearchParams(currentLocation.split("?")[1]).get("sessionTime")).toBe(eventTime);
    expect(new URLSearchParams(currentLocation.split("?")[1]).get("calendarEventId")).toBe(meetingId);
  });

  it("shows saved organization-session links on their calendar meeting", () => {
    const organizationChild = Object.assign(new Child({
      id: "calendar-linked-org-child",
      name: "ילד/ה לפגישה ארגונית",
      age: 5,
      therapist_id: "",
      organization_id: "responsive-org",
      created_at: new Date().toISOString(),
      schedule: [],
      yearly_goals: [],
    }), {
      isOrganizationChild: true,
      organizationName: "גן בדיקה",
    });
    const eventId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    calendarFixture.organizationChildren = [organizationChild];
    calendarFixture.linkedCalendarEventIds = [eventId];
    calendarFixture.events = [{
      id: eventId,
      therapist_id: therapist.id,
      title: "ישיבת צוות",
      type: "staff",
      date: new Date().toISOString(),
      description: encodeCalendarEventMetadata({
        childId: organizationChild.id,
        childType: "organization",
        organizationId: organizationChild.organizationId,
      }),
    }];

    renderRoute("/calendar", "/calendar", <CalendarPage />);

    expect(screen.getByTestId(`status-calendar-meeting-session-${eventId}`).textContent)
      .toContain("תיעוד המפגש נשמר בתיק");
    expect(screen.queryByTestId(`button-calendar-record-session-${eventId}`)).toBeNull();
  });

  it("opens a prefilled calendar event from an authorized organization-child route", async () => {
    const organizationChild = Object.assign(new Child({
      id: "calendar-prefill-child",
      name: "ת.מ.",
      age: 5,
      therapist_id: "",
      organization_id: "responsive-org",
      created_at: new Date().toISOString(),
      schedule: [],
      yearly_goals: [],
    }), {
      isOrganizationChild: true,
      organizationName: "גן בדיקה",
    });
    calendarFixture.organizationChildren = [organizationChild];
    renderRoute(
      "/calendar?calendarAction=add&calendarMode=date&childId=calendar-prefill-child&childType=organization&organizationId=responsive-org&calendarDate=2026-12-10",
      "/calendar",
      <CalendarPage />,
    );

    await screen.findByTestId("input-calendar-event-title");
    expect(screen.getByTestId("button-calendar-event-mode-date").getAttribute("aria-pressed")).toBe("true");
    expect((screen.getByTestId("input-calendar-event-date") as HTMLInputElement).value).toBe("2026-12-10");
    expect((screen.getByTestId("select-calendar-event-child") as HTMLSelectElement).value)
      .toBe("organization:responsive-org:calendar-prefill-child");
    expect(screen.getByTestId("badge-calendar-event-organization-child").textContent)
      .toContain("ילד/ה ארגוני/ת");
  });

  it("keeps optional therapist details collapsed and lets the therapist open them", () => {
    setViewport(390);
    const therapistWithoutProfession = new Therapist({
      id: "responsive-new-therapist",
      name: "מטפלת חדשה",
      email: "new-therapist@example.test",
      profession: "",
    });
    renderRoute(
      "/dashboard",
      "/dashboard",
      <DashboardLayout therapist={therapistWithoutProfession} onProfileUpdate={vi.fn()}>
        <div>תוכן בדיקה</div>
      </DashboardLayout>,
    );

    const optionalDetails = screen.getByTestId("onboarding-optional-details") as HTMLDetailsElement;
    expect(optionalDetails.open).toBe(false);
    expect(within(optionalDetails).getByLabelText(/מספר זהות/)).toBeTruthy();

    fireEvent.click(within(optionalDetails).getByText(/פרטים נוספים/));
    expect(optionalDetails.open).toBe(true);
    expect(within(optionalDetails).getByLabelText(/מספר זהות/)).toBeTruthy();
    expectUsableControl("שמור והמשך ללוח הבקרה");
  });

  it("uses the persistent sidebar contract at the desktop breakpoint", () => {
    setViewport(1440);
    renderRoute(
      "/dashboard",
      "/dashboard",
      <DashboardLayout therapist={therapist} onProfileUpdate={vi.fn()}>
        <div>תוכן בדיקה</div>
      </DashboardLayout>,
    );

    expect(screen.getByRole("banner").className).toMatch(/xl:hidden/);
    expect(screen.getByRole("complementary").className).toMatch(/xl:flex/);
    expect(screen.getByRole("button", { name: "ארגונים" })).toBeTruthy();
  });

  it("shows therapist shortcuts and selects patients on nested child routes", () => {
    setViewport(390);
    renderRoute(
      `/child/${child.id}`,
      "/child/:id",
      <DashboardLayout therapist={therapist} onProfileUpdate={vi.fn()}>
        <div>תוכן בדיקה</div>
      </DashboardLayout>,
    );

    const nav = screen.getByRole("navigation", { name: "ניווט מהיר" });
    expect(within(nav).getByRole("link", { name: /בית/ })).toBeTruthy();
    expect(within(nav).getByRole("link", { name: /מטופלים/ }).getAttribute("aria-current"))
      .toBe("page");
    expect(within(nav).getByRole("link", { name: /יומן/ })).toBeTruthy();
    expect(within(nav).getByRole("link", { name: /כלים/ })).toBeTruthy();
  });

  it("shows organization-only shortcuts to a manager without private patients", () => {
    setViewport(390);
    fixture.hasPrivateChildren = false;
    renderRoute(
      "/dashboard",
      "/dashboard",
      <DashboardLayout therapist={managerTherapist} onProfileUpdate={vi.fn()}>
        <div>תוכן בדיקה</div>
      </DashboardLayout>,
    );

    const nav = screen.getByRole("navigation", { name: "ניווט מהיר" });
    expect(within(nav).getByRole("link", { name: /ארגון/ })).toBeTruthy();
    expect(within(nav).getByRole("link", { name: /שיתופים/ })).toBeTruthy();
    expect(within(nav).getByRole("link", { name: /הודעות/ })).toBeTruthy();
    expect(within(nav).queryByRole("link", { name: /מטופלים/ })).toBeNull();
    expect(within(nav).queryByRole("link", { name: /יומן/ })).toBeNull();
  });

  it.each(VIEWPORTS)(
    "keeps dashboard actions usable without document overflow at $name",
    ({ width }) => {
      setViewport(width);
      renderRoute("/dashboard", "/dashboard", <Dashboard />);

      expect(screen.getByRole("heading", { name: "לוח העבודה הפרטי" })).toBeTruthy();
      expect(screen.getByTestId("text-private-welcome").textContent).toBe("ברוכים הבאים, מטפלת");
      expect(screen.getByRole("heading", { name: "לוח העבודה הפרטי" }).className).toContain("font-bold");
      expect(screen.getByTestId("text-private-welcome").className).toContain("font-bold");
      expectUsableControl(/רישום מפגש מהיר/);
      expectUsableControl("לוח זמנים");
      expectUsableControl("+ מטופל חדש");
      for (const action of [
        screen.getByTestId("button-quick-session-log"),
        screen.getByTestId("button-dashboard-calendar"),
        screen.getByTestId("button-dashboard-add-child"),
      ]) {
        expect(action.className).toContain("font-bold");
      }
      for (const section of ["attention", "patients", "tools", "activity"]) {
        const card = screen.getByTestId(`private-dashboard-card-${section}`);
        expect(card.getAttribute("aria-expanded")).toBe("false");
        expect(card.querySelector(".font-bold")).toBeTruthy();
      }
      expect(screen.queryByPlaceholderText("חיפוש לפי שם...")).toBeNull();
      expect(screen.getByTestId("private-dashboard-quick-summary")).toBeTruthy();
      expect(screen.getByTestId("summary-today-date").textContent).toBeTruthy();
      expect(screen.getByTestId("summary-today-date").className).toContain("font-bold");
      expect(screen.getByTestId("summary-status-line").className).toContain("font-bold");
      for (const metric of ["summary-treatments-today", "summary-open-documentation", "summary-plans-due"]) {
        expect(screen.getByTestId(metric).querySelectorAll(".font-bold")).toHaveLength(2);
      }
      fireEvent.click(screen.getByTestId("private-dashboard-card-tools"));
      expect(screen.getByRole("heading", { name: "מה תרצו לעשות עכשיו?" })).toBeTruthy();
      expect(screen.queryByTestId("private-dashboard-quick-summary")).toBeNull();
      const quickActions = screen.getByTestId("dashboard-quick-actions");
      expectUsableControlWithin(quickActions, /בניית תל״א/);
      expectUsableControlWithin(quickActions, /עדכון הורים/);
      expectUsableControlWithin(quickActions, /תיעוד מקצועי/);
      expectUsableControlWithin(quickActions, /מרכז הפרטיות/);
      expect(within(quickActions).queryByText(/מתחילים לעבוד|3 מתוך 4 הושלמו|רשימת ההתחלה היא המלצה בלבד/)).toBeNull();
      fireEvent.click(screen.getByTestId("private-dashboard-card-patients"));
      expect(screen.getByPlaceholderText("חיפוש לפי שם...")).toBeTruthy();
      expectNoDocumentOverflow(width);
    },
  );

  it("puts first-session and first-plan actions before the adaptive card in a fresh child profile", async () => {
    calendarFixture.childSessions = [];
    child.yearlyGoals = [];
    profileReports.current = [];
    renderRoute(`/child/${child.id}?section=sessions`, "/child/:id", <ChildProfile />);

    const launchpad = await screen.findByTestId("first-value-child-launchpad");
    const adaptive = screen.getByTestId("adaptive-session-log-workspace-private");
    expect(launchpad.compareDocumentPosition(adaptive) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expectUsableControlWithin(launchpad, /תיעוד מפגש ראשון/);
    expectUsableControlWithin(launchpad, "בניית תל״א ומטרות ראשונות");
    expectUsableControlWithin(launchpad, "תצפית ראשונית");
    expectUsableControlWithin(launchpad, "שיחת הורים");

    fireEvent.click(screen.getByTestId("button-record-first-session"));
    const sessionDialog = await screen.findByRole("dialog");
    expect(sessionDialog.textContent).toContain("תיעוד מפגש יומי");
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.click(screen.getByTestId("button-build-first-iep-goals"));
    await waitFor(() => expect(["profile", "goals"]).toContain(wizardProps.current?.startStep));
  });

  it("keeps direct goal editing visible when approved goals already exist", async () => {
    profileReports.current = [{
      id: "current-iep",
      type: "iep",
      title: "תוכנית נוכחית",
      therapist_id: "responsive-fixture-user",
      therapist_profession: therapist.profession,
      created_at: "2026-09-01T00:00:00.000Z",
      content: { goals: [{ id: "approved-goal", description: "מטרה מאושרת", status: "in_progress" }] },
      is_read: true,
    }];
    renderRoute(`/child/${child.id}?section=programs`, "/child/:id", <ChildProfile />);

    const goalsSection = await screen.findByTestId("child-goals-section");
    expect(within(goalsSection).getByRole("heading", { name: "מטרות מאושרות וסטטוס" })).toBeTruthy();
    const editGoals = within(goalsSection).getByTestId("button-edit-approved-goals-from-section");
    expect(editGoals.textContent).toBe("עריכת מטרות");
    fireEvent.click(editGoals);
    expect(wizardProps.current?.startStep).toBe("goals");
  });

  it("opens the matching dashboard panel and filter from each quick-summary metric", () => {
    renderRoute("/dashboard", "/dashboard", <Dashboard />);

    fireEvent.click(screen.getByTestId("summary-treatments-today"));
    expect(screen.getByTestId("private-dashboard-card-attention").getAttribute("aria-expanded")).toBe("true");
    expect(screen.queryByTestId("private-dashboard-quick-summary")).toBeNull();

    fireEvent.click(screen.getByTestId("button-close-private-dashboard-panel"));
    fireEvent.click(screen.getByTestId("summary-open-documentation"));
    expect(screen.getByTestId("private-dashboard-card-patients").getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: "תיעודים פתוחים" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByTestId("button-close-private-dashboard-panel"));
    fireEvent.click(screen.getByTestId("summary-plans-due"));
    expect(screen.getByTestId("private-dashboard-card-patients").getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: 'תל"א לבדיקה' }).getAttribute("aria-pressed")).toBe("true");
  });

  it("uses a clean welcome fallback when the user's name is unavailable", () => {
    render(
      <MemoryRouter>
        <PrivateWorkspaceHeader hasOrganization={false} />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("text-private-welcome").textContent).toBe("ברוכים הבאים");
  });

  it("keeps patient rows compact and separates row navigation from plan updates", () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/child/:id" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByTestId("private-dashboard-card-patients"));
    expect(screen.getAllByText("רשימת מטופלים")).toHaveLength(2);
    expect(screen.getByTestId("text-private-list-scope").textContent).toBe("פרטיים בלבד");
    const patientRow = screen.getByTestId(`private-patient-row-${child.id}`);
    expect(patientRow.className).toContain("min-h-[48px]");
    expect(screen.getByTestId("patient-list-items").className).toContain("divide-y");

    fireEvent.click(screen.getByRole("button", { name: `עדכן תל״א: ${child.name}` }));
    expect(screen.getByTestId("current-location").textContent).toBe(`/child/${child.id}?report=1`);
  });

  it("keeps long patient names accessible and the plan action usable on narrow screens", () => {
    const longName = "אביגיל-שרה לוי כהן-ברק עם שם משפחה ארוך במיוחד";
    fixture.childName = longName;
    const previousFontSize = document.documentElement.style.fontSize;
    document.documentElement.style.fontSize = "20px";

    try {
      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      render(
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/dashboard"]}>
            <Routes>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/child/:id" element={<LocationProbe />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );

      fireEvent.click(screen.getByTestId("private-dashboard-card-patients"));
      const patientRow = screen.getByTestId(`private-patient-row-${child.id}`);
      const patientName = screen.getByTestId(`private-patient-name-${child.id}`);
      const updateButton = screen.getByRole("button", { name: `עדכן תל״א: ${longName}` });

      expect(patientName.textContent).toBe(longName);
      expect(patientName.getAttribute("title")).toBe(longName);
      expect(patientName.getAttribute("dir")).toBe("auto");
      expect(patientName.className).toContain("min-w-0");
      expect(patientName.className).toContain("truncate");
      expect(patientRow.getAttribute("aria-label")).toBe(`פתיחת תיק מטופל: ${longName}`);
      expect(updateButton.className).toContain("min-h-11");
      expect(updateButton.className).toContain("whitespace-normal");
      expect(updateButton.parentElement).toBe(patientRow.parentElement);
      expect(patientRow.contains(updateButton)).toBe(false);

      for (const width of [320, 360]) {
        setViewport(width);
        expectNoDocumentOverflow(width);
        expectUsableControl(`עדכן תל״א: ${longName}`);
        expectUsableControl(`פתיחת תיק מטופל: ${longName}`);
      }

      fireEvent.click(updateButton);
      expect(screen.getByTestId("current-location").textContent).toBe(`/child/${child.id}?report=1`);
    } finally {
      document.documentElement.style.fontSize = previousFontSize;
      fixture.childName = null;
    }
  });

  it("opens the child record when the patient row is activated", () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/child/:id" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByTestId("private-dashboard-card-patients"));
    fireEvent.click(screen.getByTestId(`private-patient-row-${child.id}`));
    expect(screen.getByTestId("current-location").textContent).toBe(`/child/${child.id}`);
  });

  it("opens one dashboard panel at a time and switches attention filters to patients", () => {
    renderRoute("/dashboard", "/dashboard", <Dashboard />);

    fireEvent.click(screen.getByTestId("private-dashboard-card-attention"));
    expect(screen.getByTestId("private-dashboard-card-attention").getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByTestId("button-briefing-unlocked")).toBeTruthy();

    fireEvent.click(screen.getByTestId("button-briefing-unlocked"));
    expect(screen.getByTestId("private-dashboard-card-attention").getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByTestId("private-dashboard-card-patients").getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByPlaceholderText("חיפוש לפי שם...")).toBeTruthy();
    expect(screen.getByRole("button", { name: "תיעודים פתוחים" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByTestId("private-dashboard-card-tools"));
    expect(screen.getByTestId("private-dashboard-card-patients").getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByTestId("private-dashboard-card-tools").getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByTestId("button-close-private-dashboard-panel"));
    for (const section of ["attention", "patients", "tools", "activity"]) {
      expect(screen.getByTestId(`private-dashboard-card-${section}`).getAttribute("aria-expanded")).toBe("false");
    }
  });

  it("opens the patient list when the mobile patients tab targets its dashboard anchor", async () => {
    renderRoute("/dashboard#patient-list", "/dashboard", <Dashboard />);

    expect(await screen.findByPlaceholderText("חיפוש לפי שם...")).toBeTruthy();
    expect(screen.getByTestId("private-dashboard-card-patients").getAttribute("aria-expanded"))
      .toBe("true");
  });

  it("keeps organization controls out of the regular therapist dashboard", () => {
    const { container } = renderRoute("/dashboard", "/dashboard", <Dashboard />);

    expect(screen.getByRole("heading", { name: "לוח העבודה הפרטי" })).toBeTruthy();
    expect(screen.getByTestId("private-dashboard-card-tools").getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByTestId("card-role-summary")).toBeNull();
    expect(screen.queryByRole("button", { name: "חיבור לארגון" })).toBeNull();
    expect(screen.queryByRole("button", { name: "הצטרפות לארגון" })).toBeNull();
    expect(screen.queryByRole("button", { name: "הארגונים שלי" })).toBeNull();
    expect(screen.queryByText("חיבור לבית ספר או קליניקה")).toBeNull();
    expect(container.querySelector("#organization-connection")).toBeNull();
  });

  it("shows system admins the same organization-free personal dashboard", () => {
    fixture.role = "admin";
    fixture.user = { id: adminTherapist.id, email: adminTherapist.email };
    const { container } = renderRoute("/dashboard", "/dashboard", <Dashboard />);

    expect(screen.getByRole("heading", { name: "לוח העבודה הפרטי" })).toBeTruthy();
    expect(screen.getByTestId("private-dashboard-card-tools").getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByTestId("card-role-summary")).toBeNull();
    expect(screen.queryByRole("button", { name: "חיבור לארגון" })).toBeNull();
    expect(screen.queryByRole("button", { name: "הצטרפות לארגון" })).toBeNull();
    expect(screen.queryByText("חיבור לבית ספר או קליניקה")).toBeNull();
    expect(container.querySelector("#organization-connection")).toBeNull();
  });

  it("keeps the organization manager workspace separate from the regular dashboard", () => {
    fixture.organizationState = "manager";
    organizationContext.organization_role = "manager";
    organizationContext.organization = {
      id: "responsive-fixture-organization",
      name: "קליניקת בדיקה",
      join_code: "A1B2C3D4",
    };

    renderRoute("/dashboard", "/dashboard", <Dashboard />);

    expect(screen.getByRole("heading", { name: "לוח העבודה הפרטי" })).toBeTruthy();
    expect(screen.getByTestId("private-dashboard-card-patients").getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByTestId("button-open-organization-workspace")).toBeNull();
    expect(screen.queryByText("הטיפול הפרטי")).toBeNull();
    expect(screen.queryByRole("button", { name: "חיבור לארגון" })).toBeNull();
  });

  it.each(VIEWPORTS)(
    "keeps child profile navigation and editing usable without document overflow at $name",
    async ({ width }) => {
      setViewport(width);
      renderRoute(
        `/child/${child.id}`,
        "/child/:id",
        <ChildProfile />,
      );

      expectUsableControl("חזרה לרשימת המטופלים");
      const privateHeader = screen.getByTestId("private-child-profile-header");
      expect(privateHeader.textContent).toContain(child.name);
      expect(screen.getByRole("button", { name: "תובנות" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "פעולות" })).toBeTruthy();
      expect(screen.getByTestId("button-open-professional-assistant")).toBeTruthy();
      expect(screen.getByTestId("button-private-profile-menu")).toBeTruthy();
      expect(screen.queryByTestId("button-context-mobile-fab")).toBeNull();
      expect(screen.getByTestId("button-open-child-session-list")).toBeTruthy();
      expect(screen.getAllByRole("button", { name: "מפגש חדש" })).toHaveLength(1);
      fireEvent.pointerDown(screen.getByTestId("button-private-profile-menu"), { button: 0, ctrlKey: false });
      expect(screen.getByRole("menuitem", { name: "עריכת פרטי ילד" })).toBeTruthy();
      expect(screen.getByRole("menuitem", { name: "ייצוא תיק ילד מלא" })).toBeTruthy();
      expect(screen.getByRole("menuitem", { name: "הוספה ליומן" })).toBeTruthy();
      expect(screen.getByRole("menuitem", { name: "שיתוף תל״א" })).toBeTruthy();
      expect(screen.getByRole("menuitem", { name: "תצפית ראשונית" })).toBeTruthy();
      expect(screen.getByRole("menuitem", { name: "שיחת הורים" })).toBeTruthy();
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.getByTestId("child-section-picker")).toBeTruthy();
      expect(screen.getByTestId("child-section-sessions").getAttribute("aria-selected")).toBe("true");
      const sectionPickerContainer = screen.getByTestId("child-section-picker-container");
      expect(sectionPickerContainer.className).not.toMatch(/overflow-x-(auto|scroll)/);
      const sectionPicker = screen.getByTestId("child-section-picker");
      expect(sectionPicker.className).toContain("grid-cols-[repeat(var(--tab-count),minmax(0,1fr))]");
      expect(sectionPicker.className).not.toMatch(/overflow-x-(auto|scroll)/);
      const sectionTabIds = [
        "child-section-sessions",
        "child-section-programs",
        "child-section-documents",
      ];
      expect(within(sectionPicker).getAllByRole("tab")).toHaveLength(3);
      for (const tabId of sectionTabIds) {
        const tab = within(sectionPicker).getByTestId(tabId);
        expect((tab as HTMLButtonElement).disabled).toBe(false);
        expect(tab.getAttribute("hidden")).toBeNull();
        expect(tab.getAttribute("aria-hidden")).not.toBe("true");
        expect(tab.className).toContain("min-h-11");
        expect(tab.className).toContain("w-full");
      }
      expect(within(sectionPicker).getByTestId("child-section-sessions").textContent).toContain("מפגשים");
      expect(within(sectionPicker).getByTestId("child-section-programs").textContent).toContain("תוכניות");
      expect(within(sectionPicker).getByTestId("child-section-documents").textContent).toContain("מסמכים");
      expect(screen.queryByText("אזור חכם בקרוב")).toBeNull();
      expect(within(screen.getByTestId("private-sessions-tab")).getByTestId("adaptive-session-log-workspace-private")).toBeTruthy();
      expect(screen.getByRole("heading", { name: child.name })).toBeTruthy();
      expect(screen.getByRole("heading", { name: "היסטוריית מפגשים" })).toBeTruthy();
      expect(screen.queryByTestId("annual-work-plan-workspace")).toBeNull();
      expect(screen.queryByTestId("button-download-preparation-docx")).toBeNull();
      expect(screen.getByTestId("button-open-child-session-list")).toBeTruthy();

      fireEvent.click(screen.getByTestId("child-section-sessions"));
      await screen.findByText("טרם תועדו מפגשים.");
      expect(screen.getByRole("heading", { name: "היסטוריית מפגשים" })).toBeTruthy();
      expect(screen.getByText("טרם תועדו מפגשים.")).toBeTruthy();
      expect(screen.queryByTestId("session-progress-section")).toBeNull();
      expect(screen.queryByRole("heading", { name: "מגמות התקדמות" })).toBeNull();
      expect(screen.queryByText("הגרף יופיע אחרי המפגש הראשון.")).toBeNull();
      expect(screen.queryByText("טרם הוגדרו מטרות שנתיות.")).toBeNull();
      expectNoDocumentOverflow(width);

      fireEvent.click(screen.getByTestId("child-section-programs"));
      fireEvent.click(screen.getByTestId("program-tab-annual"));
      await screen.findByTestId("annual-work-plan-workspace");
      expect(screen.getByTestId("child-section-programs").getAttribute("aria-selected")).toBe("true");
      fireEvent.pointerDown(screen.getByTestId("button-private-profile-menu"), { button: 0, ctrlKey: false });
      expect(screen.getByRole("menuitem", { name: "עריכת פרטי ילד" })).toBeTruthy();
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("heading", { name: "היסטוריית מפגשים" })).toBeNull();
      expectNoDocumentOverflow(width);

      fireEvent.click(screen.getByTestId("program-tab-annual"));
      expect(screen.getByTestId("annual-work-plan-workspace")).toBeTruthy();
      expect(screen.getByTestId("child-section-picker")).toBeTruthy();
      expect(screen.getByTestId("program-tab-annual").getAttribute("aria-selected")).toBe("true");
      expectNoDocumentOverflow(width);

      fireEvent.click(screen.getByTestId("child-section-documents"));
      expect(screen.getByTestId("child-section-documents").getAttribute("aria-selected")).toBe("true");
      expect(screen.getByRole("heading", { name: "מסמכים קודמים" })).toBeTruthy();
      expect(screen.getByTestId("document-filters")).toBeTruthy();
      expectNoDocumentOverflow(width);

      expect(screen.queryByTestId("child-smart-area-tab")).toBeNull();
      expectNoDocumentOverflow(width);
    },
  );

  it("maps legacy private section links and removes the smart-area placeholder", async () => {
    renderRoute(
      `/child/${child.id}?section=smart_area`,
      "/child/:id",
      <ChildProfile />,
    );

    expect(await screen.findByTestId("private-sessions-tab")).toBeTruthy();
    expect(screen.getAllByRole("tab")).toHaveLength(3);
    expect(screen.queryByTestId("child-smart-area-tab")).toBeNull();
  });

  it("keeps the trend panel hidden until a child has at least two saved sessions", async () => {
    calendarFixture.childSessions = [{
      id: "single-saved-session",
      child_id: child.id,
      therapist_id: therapist.id,
      date: "2026-11-25T09:00:00.000Z",
      observations: "מפגש בדיקה",
      is_locked: false,
      worksheet_name: "",
    }];
    renderRoute(`/child/${child.id}?section=sessions`, "/child/:id", <ChildProfile />);

    expect(await screen.findByTestId("private-session-single-saved-session")).toBeTruthy();
    expect(screen.queryByTestId("session-progress-section")).toBeNull();
    expect(screen.queryByRole("heading", { name: "מגמות התקדמות" })).toBeNull();
    fireEvent.click(screen.getByTestId("button-open-professional-assistant"));
    fireEvent.click(screen.getByTestId("overview-tab-trends"));
    expect(screen.queryByTestId("session-progress-section")).toBeNull();
  });

  it("labels the insights action and displays its unread count", async () => {
    unreadInsights.push({ id: "insight-one" }, { id: "insight-two" });
    renderRoute(`/child/${child.id}`, "/child/:id", <ChildProfile />);

    const insightsButton = screen.getByRole("button", { name: "תובנות, 2 שלא נקראו" });
    expect(screen.getByTestId("badge-unread-insights").textContent).toBe("2");
    fireEvent.click(insightsButton);
    expect(await screen.findByRole("dialog", { name: "מבט על ותובנות" })).toBeTruthy();
  });

  it("groups private session actions in one menu and keeps every action available", async () => {
    calendarFixture.childSessions = [{
      id: "menu-session",
      child_id: child.id,
      therapist_id: therapist.id,
      date: "2026-12-05T09:00:00.000Z",
      observations: "תיעוד מפגש שניתן לקרוא",
      is_locked: false,
      worksheet_name: "",
    }];
    renderRoute(`/child/${child.id}?section=sessions`, "/child/:id", <ChildProfile />);

    const card = await screen.findByTestId("private-session-menu-session");
    expect(screen.getByTestId("private-session-summary-menu-session").className)
      .toContain("text-sm");
    expect(screen.getByTestId("private-session-summary-menu-session").className)
      .toContain("leading-relaxed");
    expect(within(card).getAllByRole("button")).toHaveLength(1);

    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    try {
      fireEvent.pointerDown(screen.getByTestId("button-private-session-menu-menu-session"), { button: 0, ctrlKey: false });
      expect(screen.getByTestId("menu-copy-private-session-menu-session")).toBeTruthy();
      expect(screen.getByTestId("menu-edit-private-session-menu-session")).toBeTruthy();
      expect(screen.getByTestId("menu-toggle-private-session-lock-menu-session")).toBeTruthy();
      expect(screen.getByTestId("menu-delete-private-session-menu-session")).toBeTruthy();
      fireEvent.click(screen.getByTestId("menu-copy-private-session-menu-session"));
      expect(writeText).toHaveBeenCalledOnce();
    } finally {
      if (originalClipboard) Object.defineProperty(navigator, "clipboard", originalClipboard);
      else Reflect.deleteProperty(navigator, "clipboard");
    }

    fireEvent.pointerDown(screen.getByTestId("button-private-session-menu-menu-session"), { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByTestId("menu-edit-private-session-menu-session"));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.pointerDown(screen.getByTestId("button-private-session-menu-menu-session"), { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByTestId("menu-toggle-private-session-lock-menu-session"));
    expect(await screen.findByRole("alertdialog", { name: "נעילת תיעוד מפגש" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "ביטול" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

    fireEvent.pointerDown(screen.getByTestId("button-private-session-menu-menu-session"), { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByTestId("menu-delete-private-session-menu-session"));
    expect(await screen.findByRole("alertdialog", { name: "מחיקת מפגש" })).toBeTruthy();
  });

  it("keeps annual work plans in their own tab and leaves profile editing in the header", async () => {
    renderRoute(`/child/${child.id}`, "/child/:id", <ChildProfile />);
    expect(screen.getByTestId("child-section-sessions").getAttribute("aria-selected")).toBe("true");
    fireEvent.pointerDown(screen.getByTestId("button-private-profile-menu"), { button: 0, ctrlKey: false });
    expect(screen.getByTestId("button-export-child-dossier")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByTestId("child-section-programs"));
    fireEvent.click(screen.getByTestId("program-tab-annual"));
    await screen.findByTestId("annual-work-plan-workspace");
    expect(screen.getByTestId("annual-work-plan-workspace")).toBeTruthy();
    expect(screen.getByTestId("child-section-programs").getAttribute("aria-selected")).toBe("true");
    fireEvent.pointerDown(screen.getByTestId("button-private-profile-menu"), { button: 0, ctrlKey: false });
    expect(screen.getByText("עריכת פרטי ילד")).toBeTruthy();
  });

  it("opens a prefilled calendar event from the private child dossier", async () => {
    renderRoute(`/child/${child.id}`, "/child/:id", <ChildProfile />);

    fireEvent.pointerDown(screen.getByTestId("button-private-profile-menu"), { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByTestId("menu-add-child-calendar-event"));
    await screen.findByTestId("input-calendar-event-title");
    expect((screen.getByTestId("select-calendar-event-child") as HTMLSelectElement).value)
      .toBe(`private:${child.id}`);
    expect(screen.getByTestId("button-calendar-event-mode-meeting").getAttribute("aria-pressed")).toBe("true");
  });

  it("opens a private session form with the scheduled meeting date and time", async () => {
    vi.stubEnv("TZ", "America/Los_Angeles");
    renderRoute(
      `/child/${child.id}?sessionAction=add&sessionDate=2026-03-08&sessionTime=03%3A30`,
      "/child/:id",
      <ChildProfile />,
    );

    const dialog = await screen.findByRole("dialog");
    // 03:30 is the first hour after the spring-forward gap in Los Angeles.
    expect((dialog.querySelector("#session-date") as HTMLInputElement).value).toBe("2026-03-08");
    expect((dialog.querySelector("#session-time") as HTMLInputElement).value).toBe("03:30");
  });

  it("opens the exact saved private session from a session link", async () => {
    const sessionId = "private-meeting-session";
    calendarFixture.childSessions = [{
      id: sessionId,
      child_id: child.id,
      therapist_id: therapist.id,
      date: new Date().toISOString(),
      observations: "תיעוד המפגש המקושר",
      is_locked: false,
      worksheet_name: "",
    }];
    renderRoute(
      `/child/${child.id}?section=sessions&sessionId=${sessionId}`,
      "/child/:id",
      <ChildProfile />,
    );

    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("heading", { name: `תיעוד מפגש יומי - ריפוי בעיסוק: ${child.name}` })).toBeTruthy();
    expect(screen.getByDisplayValue("תיעוד המפגש המקושר")).toBeTruthy();
    expect(screen.getByTestId(`private-session-${sessionId}`)).toBeTruthy();
  });

  it("does not open a private session form when the child is not owned by the therapist", async () => {
    child.therapistId = "another-therapist";
    vi.mocked(showError).mockClear();
    renderRoute(
      `/child/${child.id}?sessionAction=add&sessionDate=2026-12-10&sessionTime=09%3A45`,
      "/child/:id",
      <ChildProfile />,
    );

    await waitFor(() => {
      expect(showError).toHaveBeenCalledWith("אין לך הרשאה לתעד מפגש עבור הילד/ה הזה/ו.");
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("routes report=1 to the active plan and keeps documents limited to history", () => {
    renderRoute(`/child/${child.id}?report=1`, "/child/:id", <ChildProfile />);

    expect(screen.getByTestId("child-section-programs").getAttribute("aria-selected")).toBe("true");
    expect(screen.getByTestId("report-card-current-iep")).toBeTruthy();
    expect(screen.getByTestId("program-tab-active").getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByTestId("child-section-documents"));
    expect(screen.queryByTestId("report-card-current-iep")).toBeNull();
    expect(screen.getByTestId("report-row-older-summary")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "מסמכים קודמים" })).toBeTruthy();
    expect(screen.getByTestId("document-filters")).toBeTruthy();
    expect(screen.getByTestId("professional-document-actions").textContent).toContain("עדכון להורים");
    expect(screen.getByTestId("professional-document-actions").textContent).toContain("סיכום טיפול");
    expect(screen.getByTestId("button-create-new-iep")).toBeTruthy();
    fireEvent.click(screen.getByTestId("document-filter-parent"));
    expect(screen.getByTestId("documents-filter-empty")).toBeTruthy();
    fireEvent.click(screen.getByTestId("document-filter-all"));
    expect(screen.getByTestId("report-row-older-summary")).toBeTruthy();
    expect(screen.queryByTestId("button-view-active-iep")).toBeNull();
    fireEvent.click(screen.getByTestId("child-section-programs"));
    expect(screen.getByTestId("program-tab-active").getAttribute("aria-selected")).toBe("true");
  });

  it("keeps document filters and a composed empty state when there are no prior documents", () => {
    profileReports.current = [profileReports.current[0]];
    renderRoute(`/child/${child.id}?section=documents`, "/child/:id", <ChildProfile />);

    expect(screen.getByTestId("document-filters")).toBeTruthy();
    expect(screen.getByTestId("documents-filter-empty")).toBeTruthy();
    expect(screen.queryByTestId("report-card-current-iep")).toBeNull();
    expect(screen.queryByTestId("button-view-active-iep")).toBeNull();
  });

  it("shows the session prerequisite and blocks private report generation without a documented session", async () => {
    vi.mocked(startOneClickReport).mockClear();
    calendarFixture.childSessions = [];
    renderRoute(`/child/${child.id}?section=documents`, "/child/:id", <ChildProfile />);

    const prerequisite = await screen.findByTestId("report-session-count-empty");
    expect(prerequisite.textContent).toContain("יש לתעד קודם לפחות מפגש אחד");
    const parentUpdate = screen.getByTestId("button-create-parent-update") as HTMLButtonElement;
    const treatmentSummary = screen.getByTestId("button-create-treatment-summary") as HTMLButtonElement;
    expect(parentUpdate.disabled).toBe(true);
    expect(treatmentSummary.disabled).toBe(true);

    fireEvent.click(parentUpdate);
    fireEvent.click(treatmentSummary);
    expect(startOneClickReport).not.toHaveBeenCalled();
  });

  it("gives the mobile document FAB visible feedback and a direct first-session action", async () => {
    setViewport(390);
    calendarFixture.childSessions = [];
    vi.mocked(showError).mockClear();
    renderRoute(`/child/${child.id}?section=documents`, "/child/:id", <ChildProfile />);

    const fab = await screen.findByTestId("button-context-mobile-fab");
    await screen.findByTestId("report-session-count-empty");
    fireEvent.click(fab);
    expect(screen.getByTestId("professional-document-actions").getAttribute("data-highlighted"))
      .toBe("true");

    const toastCall = vi.mocked(showError).mock.calls.find(([message]) =>
      message.includes("יש לתעד תחילה מפגש"),
    );
    expect(toastCall?.[1]?.action?.label).toBe("תיעוד מפגש");
    toastCall?.[1]?.action?.onClick();
    expect(await screen.findByTestId("session-documentation-mode")).toBeTruthy();
  });

  it.each([1, 2])(
    "warns that private reports use only %s documented session and keeps generation available",
    async (sessionCount) => {
      vi.mocked(startOneClickReport).mockReset().mockResolvedValue({ error: null });
      calendarFixture.childSessions = Array.from({ length: sessionCount }, (_, index) => ({
        id: `documented-session-${index + 1}`,
        child_id: child.id,
        therapist_id: therapist.id,
        date: `2026-11-${25 - index}T09:00:00.000Z`,
        observations: `תיעוד מפגש ${index + 1}`,
        is_locked: false,
        worksheet_name: "",
      }));
      renderRoute(`/child/${child.id}?section=documents`, "/child/:id", <ChildProfile />);

      const warning = await screen.findByTestId("report-session-count-limited");
      expect(warning.textContent).toContain(
        `${sessionCount} ${sessionCount === 1 ? "מפגש מתועד" : "מפגשים מתועדים"}`,
      );
      expect(warning.textContent).toContain("מגמה לאורך זמן");

      const parentUpdate = screen.getByTestId("button-create-parent-update") as HTMLButtonElement;
      const treatmentSummary = screen.getByTestId("button-create-treatment-summary") as HTMLButtonElement;
      await waitFor(() => {
        expect(parentUpdate.disabled).toBe(false);
        expect(treatmentSummary.disabled).toBe(false);
      });

      fireEvent.click(treatmentSummary);
      await waitFor(() => expect(startOneClickReport).toHaveBeenCalledWith({
        type: "summary",
        childId: child.id,
        profession: "ריפוי בעיסוק",
      }));
    },
  );

  it("keeps private report generation blocked until the documented-session count finishes loading", async () => {
    vi.mocked(startOneClickReport).mockClear();
    calendarFixture.childSessionsLoading = true;
    calendarFixture.childSessions = [{
      id: "loading-private-session",
      child_id: child.id,
      therapist_id: therapist.id,
      date: "2026-11-25T09:00:00.000Z",
      observations: "מפגש בדיקה",
      is_locked: false,
      worksheet_name: "",
    }];
    const view = renderRoute(`/child/${child.id}?section=documents`, "/child/:id", <ChildProfile />);

    const loadingStatus = await screen.findByTestId("report-session-count-loading");
    expect(loadingStatus.textContent).toContain("המפגשים המתועדים עדיין נטענים");
    const parentUpdate = screen.getByTestId("button-create-parent-update") as HTMLButtonElement;
    const treatmentSummary = screen.getByTestId("button-create-treatment-summary") as HTMLButtonElement;
    expect(parentUpdate.disabled).toBe(true);
    expect(treatmentSummary.disabled).toBe(true);

    fireEvent.click(parentUpdate);
    fireEvent.click(treatmentSummary);
    expect(startOneClickReport).not.toHaveBeenCalled();

    calendarFixture.childSessionsLoading = false;
    view.rerender(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={[`/child/${child.id}?section=documents`]}>
          <Routes>
            <Route path="/child/:id" element={<ChildProfile />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.queryByTestId("report-session-count-loading")).toBeNull();
      expect(screen.getByTestId("report-session-count-limited").textContent).toContain("1 מפגש מתועד");
      expect(parentUpdate.disabled).toBe(false);
      expect(treatmentSummary.disabled).toBe(false);
    });
  });

  it("opens shared-plan settings and the overview in accessible sheets", async () => {
    renderRoute(`/child/${child.id}`, "/child/:id", <ChildProfile />);
    fireEvent.pointerDown(screen.getByTestId("button-private-profile-menu"), { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByTestId("menu-private-shared-plans"));
    expect(await screen.findByRole("dialog", { name: "מסגרת ותוכניות משותפות" })).toBeTruthy();
    expect(screen.getByTestId("private-shared-plans")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "סגירה" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "מסגרת ותוכניות משותפות" })).toBeNull());
    fireEvent.click(screen.getByTestId("button-open-professional-assistant"));
    expect(await screen.findByRole("dialog", { name: "מבט על ותובנות" })).toBeTruthy();
  });

  it("selects one program panel at a time and follows a direct active-plan link", async () => {
    renderRoute(`/child/${child.id}?report=current-iep`, "/child/:id", <ChildProfile />);
    expect(screen.getByTestId("child-section-programs").getAttribute("aria-selected")).toBe("true");
    expect(screen.getByTestId("program-tab-active").getAttribute("aria-selected")).toBe("true");
    expect(screen.getByTestId("private-active-iep-program")).toBeTruthy();
    fireEvent.click(screen.getByTestId("program-tab-ecological"));
    expect(screen.getByTestId("program-tab-ecological").getAttribute("aria-selected")).toBe("true");
    expect(screen.getByTestId("button-open-private-ecological")).toBeTruthy();
  });

  it("keeps a direct historical report ID in Documents", () => {
    renderRoute(`/child/${child.id}?report=older-summary`, "/child/:id", <ChildProfile />);

    expect(screen.getByTestId("child-section-documents").getAttribute("aria-selected")).toBe("true");
    expect(screen.getByTestId("report-row-older-summary")).toBeTruthy();
    expect(screen.queryByTestId("private-active-iep-program")).toBeNull();
  });

  it("passes prior IEP goal descriptions verbatim into the renewal wizard", async () => {
    const priorGoals = [
      "  מטרה קודמת בדיוק  ",
      "   ",
      { description: "מטרה נוספת בדיוק " },
    ];
    profileReports.current = [
      {
        id: "current-iep",
        type: "iep",
        title: "תוכנית נוכחית",
        therapist_id: therapist.id,
        created_at: "2026-09-01T00:00:00.000Z",
        content: { goals: priorGoals },
        is_read: true,
      },
    ];

    renderRoute(`/child/${child.id}`, "/child/:id", <ChildProfile />);
    fireEvent.click(screen.getByTestId("child-section-documents"));
    fireEvent.click(await screen.findByTestId("button-create-new-iep"));

    expect(wizardProps.current).toEqual(
      expect.objectContaining({
        startStep: "generate",
        priorGoals: ["  מטרה קודמת בדיוק  ", "מטרה נוספת בדיוק "],
        renewal: true,
      }),
    );
  });

  it("preserves saved child goal descriptions when no IEP goals are available", async () => {
    child.yearlyGoals = [
      {
        id: "saved-goal-1",
        description: "  מטרה שנשמרה בדיוק  ",
        status: "not_started",
        category: "מאושר",
      },
      {
        id: "saved-goal-2",
        description: "   ",
        status: "not_started",
        category: "מאושר",
      },
    ];
    profileReports.current = [
      {
        id: "older-summary",
        type: "summary",
        title: "סיכום קודם",
        therapist_id: therapist.id,
        created_at: "2026-06-01T00:00:00.000Z",
        content: {},
        is_read: true,
      },
    ];

    renderRoute(
      `/child/${child.id}?action=iep`,
      "/child/:id",
      <ChildProfile />,
    );

    await waitFor(() => {
      expect(wizardProps.current).toEqual(
        expect.objectContaining({
          open: true,
          startStep: "generate",
          priorGoals: ["  מטרה שנשמרה בדיוק  "],
          renewal: false,
        }),
      );
    });
  });

  it.each(VIEWPORTS)(
    "keeps calendar controls usable without document overflow at $name",
    ({ width }) => {
      setViewport(width);
      renderRoute("/calendar", "/calendar", <CalendarPage />);

      expect(screen.getByRole("heading", { name: "יומן פגישות" })).toBeTruthy();
      expectUsableControl("אירוע חדש");
      expect(screen.getByTestId("button-calendar-add-event").parentElement?.className).toContain("grid-cols-2");
      expect(screen.getByTestId("button-calendar-recurring")).toBeTruthy();
      expect(screen.getByTestId("button-calendar-previous").getAttribute("aria-label")).toMatch(/יום קודם|שבוע קודם/);
      expect(screen.getByTestId("button-calendar-next").getAttribute("aria-label")).toMatch(/יום הבא|שבוע הבא/);
      const today = expectUsableControl("היום");
      expect(today.className).toContain("h-11");
      expectUsableControl("יום");
      expectUsableControl("שבוע");
      expectUsableControl("רשימה");
      expect(screen.getByTestId("select-calendar-filter-child")).toBeTruthy();
      expect(screen.getByTestId("select-calendar-filter-status")).toBeTruthy();
      fireEvent.click(screen.getByTestId("button-calendar-view-day"));
      expect(screen.getByTestId("calendar-view-day")).toBeTruthy();
      expect(screen.queryByTestId("calendar-day-header")).toBeNull();
      fireEvent.click(screen.getByTestId("button-calendar-view-list"));
      expect(screen.getByTestId("calendar-view-list")).toBeTruthy();
      fireEvent.click(screen.getByTestId("button-calendar-view-week"));
      expect(screen.getAllByTestId("calendar-day-header").length).toBeGreaterThan(0);
      expectUsableControl("שבוע קודם");
      expectUsableControl("שבוע הבא");
      fireEvent.click(screen.getByTestId("button-calendar-next"));
      expectNoDocumentOverflow(width);
    },
  );

  it("opens compact calendar filters and the event legend on a phone", () => {
    setViewport(390);
    renderRoute("/calendar", "/calendar", <CalendarPage />);

    const filterToggle = screen.getByTestId("button-calendar-filter-toggle");
    const filterPanel = screen.getByTestId("calendar-filter-panel");
    expect(filterToggle.getAttribute("aria-expanded")).toBe("false");
    expect(filterPanel.className).toContain("hidden");
    fireEvent.click(filterToggle);
    expect(filterToggle.getAttribute("aria-expanded")).toBe("true");
    expect(filterPanel.className).toContain("grid");

    fireEvent.change(screen.getByTestId("select-calendar-filter-status"), {
      target: { value: "missing" },
    });
    expect(screen.getByTestId("calendar-active-filter-count").textContent).toBe("1");

    const legendToggle = screen.getByTestId("button-calendar-legend-toggle");
    expect(legendToggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByTestId("calendar-legend-content")).toBeNull();
    fireEvent.click(legendToggle);
    expect(legendToggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByTestId("calendar-legend-content")).toBeTruthy();
    fireEvent.click(legendToggle);
    expect(screen.queryByTestId("calendar-legend-content")).toBeNull();
  });

  it("opens both calendar creation dialogs from the compact action row", async () => {
    setViewport(390);
    renderRoute("/calendar", "/calendar", <CalendarPage />);

    fireEvent.click(screen.getByTestId("button-calendar-add-event"));
    expect(await screen.findByText("הוספת אירוע ליומן")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByText("הוספת אירוע ליומן")).toBeNull();
    });

    fireEvent.click(screen.getByTestId("button-calendar-recurring"));
    expect(await screen.findByText("הוספת טיפול חוזר")).toBeTruthy();
  });

  it("prefills the selected day from the empty-calendar meeting action", async () => {
    setViewport(390);
    const selectedDate = "2026-12-14";
    renderRoute(`/calendar?calendarDate=${selectedDate}`, "/calendar", <CalendarPage />);
    fireEvent.click(screen.getByTestId("button-calendar-view-day"));

    expect(screen.getByText("אין פגישות ליום זה")).toBeTruthy();
    fireEvent.click(screen.getByTestId("button-calendar-empty-create-event"));

    await waitFor(() => {
      expect((screen.getByTestId("input-calendar-event-date") as HTMLInputElement).value)
        .toBe(selectedDate);
    });
  });

  it("returns to the previous calendar route and falls back to the dashboard", () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    window.history.replaceState({ idx: 1 }, "", "/");
    const renderedWithHistory = render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/dashboard", "/calendar"]}>
          <Routes>
            <Route path="/dashboard" element={<div data-testid="calendar-back-target">לוח העבודה</div>} />
            <Route path="/calendar" element={<CalendarPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByTestId("button-calendar-back"));
    expect(screen.getByTestId("calendar-back-target")).toBeTruthy();
    renderedWithHistory.unmount();

    window.history.replaceState({ idx: 0 }, "", "/");
    const fallbackClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={fallbackClient}>
        <MemoryRouter initialEntries={["/calendar"]}>
          <Routes>
            <Route path="/dashboard" element={<div data-testid="calendar-back-fallback">לוח העבודה</div>} />
            <Route path="/calendar" element={<CalendarPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByTestId("button-calendar-back"));
    expect(screen.getByTestId("calendar-back-fallback")).toBeTruthy();
    window.history.replaceState(null, "", "/");
  });
});

describe("authenticated administrator routes at responsive viewports", () => {
  beforeEach(() => {
    fixture.role = "admin";
    fixture.joinRequests = [];
    fixture.user = {
      id: adminTherapist.id,
      email: adminTherapist.email,
    };
  });

  it("uses the persistent admin sidebar contract at the desktop breakpoint", () => {
    setViewport(1440);
    renderRoute(
      "/admin",
      "/admin",
      <AdminLayout>
        <div>תוכן מנהל</div>
      </AdminLayout>,
    );

    expect(screen.getByRole("banner").className).toMatch(/xl:hidden/);
    expect(screen.getByRole("complementary").className).toMatch(/xl:flex/);
  });

  it("shows admin shortcuts and selects a therapist detail under Users", () => {
    setViewport(390);
    renderRoute(
      "/admin/therapist/responsive-target",
      "/admin/therapist/:therapistId",
      <AdminLayout>
        <div>תוכן מנהל</div>
      </AdminLayout>,
    );

    const nav = screen.getByRole("navigation", { name: "ניווט מהיר" });
    expect(within(nav).getByRole("link", { name: /סקירה/ })).toBeTruthy();
    expect(within(nav).getByRole("link", { name: /משתמשים/ }).getAttribute("aria-current"))
      .toBe("page");
    expect(within(nav).getByRole("link", { name: /מוסדות/ })).toBeTruthy();
    expect(within(nav).getByRole("link", { name: /התראות/ })).toBeTruthy();
  });

  it.each(VIEWPORTS)(
    "keeps admin overview actions usable without document overflow at $name",
    ({ width }) => {
      setViewport(width);
      renderRoute("/admin", "/admin", <AdminOverview />);

      expect(screen.getByRole("heading", { name: "מה דורש טיפול היום" })).toBeTruthy();
      const pwaSummary = screen.getByTestId("admin-pwa-summary");
      expect(pwaSummary.textContent).toContain("0 מתוך 1 מטפלות");
      expect(screen.getByTestId("admin-pwa-breakdown").textContent).toContain("Android: 0");
      expect(screen.getByTestId("admin-pwa-admin-count").textContent).toBe(
        "התקנות בחשבונות הנהלה: 1",
      );
      expectUsableControl("ניהול משתמשים");
      expectUsableControl("הגדרות מנוי");
      expectUsableControl("ניהול מוסדות");
      expectNoDocumentOverflow(width);
    },
  );

  it("loads admin AI details and queues only when requested", async () => {
    setViewport(390);
    fixture.apiCalls = [];
    renderRoute("/admin", "/admin", <AdminOverview />);

    expect(fixture.apiCalls).not.toContain("admin/ai-usage");
    expect(screen.queryByText("בקשות הצטרפות")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "הצג פירוט" }));
    await waitFor(() => {
      expect(fixture.apiCalls).toContain("admin/ai-usage");
    });
    expect(screen.getByRole("button", { name: "הסתר פירוט" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "הצג תורים" }));
    expect(screen.getByText("בקשות הצטרפות")).toBeTruthy();
  });

  it("shows linked-account verification states but no status for an unlinked request", () => {
    fixture.joinRequests = [
      {
        id: "verified-request",
        full_name: "מטפלת מאומתת",
        email: "verified@example.test",
        profession: "ריפוי בעיסוק",
        status: "pending",
        created_at: "2026-10-19T12:00:00.000Z",
        user_id: "verified-user",
        verification_status: "verified",
      },
      {
        id: "awaiting-request",
        full_name: "מטפלת ממתינה",
        email: "awaiting@example.test",
        profession: "פיזיותרפיה",
        status: "pending",
        created_at: "2026-10-19T12:00:00.000Z",
        user_id: "awaiting-user",
        verification_status: "awaiting_verification",
      },
      {
        id: "unavailable-request",
        full_name: "מטפלת לא זמינה",
        email: "unavailable@example.test",
        profession: "קלינאות תקשורת",
        status: "pending",
        created_at: "2026-10-19T12:00:00.000Z",
        user_id: "unavailable-user",
        verification_status: "unavailable",
      },
      {
        id: "unlinked-request",
        full_name: "מטפלת ללא חשבון",
        email: "unlinked@example.test",
        profession: "ריפוי בעיסוק",
        status: "pending",
        created_at: "2026-10-19T12:00:00.000Z",
      },
    ];
    setViewport(1440);
    renderRoute("/admin", "/admin", <AdminOverview />);
    fireEvent.click(screen.getByRole("button", { name: "הצג תורים" }));

    expect(screen.getByText("דוא״ל מאומת")).toBeTruthy();
    expect(screen.getByText("ממתין לאימות דוא״ל")).toBeTruthy();
    expect(screen.getByText("סטטוס אימות לא זמין")).toBeTruthy();

    const unlinkedRequest = screen.getByText("מטפלת ללא חשבון").closest(".py-3");
    expect(unlinkedRequest?.textContent).not.toMatch(/דוא״ל מאומת|ממתין לאימות דוא״ל|סטטוס אימות לא זמין/);
  });

  it.each(VIEWPORTS)(
    "keeps admin users actions usable without document overflow at $name",
    ({ width }) => {
      setViewport(width);
      renderRoute("/admin/users", "/admin/users", <AdminUsers />);

      expect(screen.getByRole("heading", { name: "ניהול משתמשים" })).toBeTruthy();
      expectUsableControl("הוסף משתמש חדש");
      expectUsableControl("ייצוא CSV");
      expectUsableControl("שליחת קישור לאיפוס סיסמה באימייל");
      expectUsableControl("פתיחת טיוטת קישור לאיפוס בוואטסאפ; יש ללחוץ על שליחה");
      expectUsableControl("מחיקת משתמש");
      expectNoDocumentOverflow(width);
    },
  );
});

describe("therapist responsive dialogs and navigation sheet", () => {
  it.each(VIEWPORTS)(
    "keeps the add-patient dialog usable at $name",
    ({ width }) => {
      setViewport(width);
      renderRoute(
        "/dashboard",
        "/dashboard",
        <Dashboard />,
      );

      fireEvent.click(screen.getByTestId("button-dashboard-add-child"));
      const dialog = screen.getByRole("dialog");

      expectNoOverlayOverflow(dialog, width);
      expectUsableControlWithin(dialog, "שמור מטופל");
      expectOverlayCloseControl(dialog);
      expect(within(dialog).getByRole("heading", { name: "פתיחת תיק מטופל" }).className).toMatch(
        /pe-12/,
      );
      expect(within(dialog).getByLabelText("שם המטופל")).toBeTruthy();
      expect(within(dialog).getByLabelText("גיל")).toBeTruthy();

      fireEvent.click(within(dialog).getByRole("button", { name: "סגירה" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      expectNoDocumentOverflow(width);
    },
  );

  it.each(VIEWPORTS)(
    "keeps the add-event dialog usable at $name",
    ({ width }) => {
      setViewport(width);
      renderRoute("/calendar", "/calendar", <CalendarPage />);

      fireEvent.click(screen.getByRole("button", { name: "אירוע חדש" }));
      const dialog = screen.getByRole("dialog");

      expectNoOverlayOverflow(dialog, width);
      expectUsableControlWithin(dialog, "שמור אירוע");
      expectOverlayCloseControl(dialog);
      expect(within(dialog).getByPlaceholderText("למשל: שיחת עדכון")).toBeTruthy();

      fireEvent.click(within(dialog).getByRole("button", { name: "סגירה" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      expectNoDocumentOverflow(width);
    },
  );

  it.each(VIEWPORTS)(
    "keeps the session notes dialog usable at $name",
    ({ width }) => {
      setViewport(width);
      renderRoute(
        "/session/new",
        "/session/new",
        <SessionDialog
          childId={child.id}
          childName={child.name}
          onSuccess={vi.fn()}
        />,
      );

      fireEvent.click(screen.getByRole("button", { name: "מפגש חדש" }));
      const dialog = screen.getByRole("dialog");

      expectNoOverlayOverflow(dialog, width);
      expect(dialog.className).toMatch(/session-dialog-content/);
      expect(dialog.className).toMatch(/max-h-\[90dvh\]/);
      const composeButton = within(dialog).getByRole("button", {
        name: "סדר דיווח מקצועי",
      });
      expect(composeButton.getAttribute("hidden")).toBeNull();
      expect(composeButton.getAttribute("aria-hidden")).not.toBe("true");
      expect((composeButton as HTMLButtonElement).disabled).toBe(true);
      expectUsableControlWithin(dialog, "ביטול");
      expectOverlayCloseControl(dialog);
      const sessionTitle = within(dialog).getByRole("heading", {
        name: new RegExp(`תיעוד מפגש: ${child.name}`),
      });
      expect(sessionTitle.className).toMatch(/min-w-0/);
      expect(sessionTitle.className).toMatch(/break-words/);
      expect(dialog.querySelector('input[type="date"]')).toBeTruthy();
      expect(dialog.querySelector('input[type="time"]')).toBeTruthy();
      const dateInput = dialog.querySelector('input[type="date"]');
      const timeInput = dialog.querySelector('input[type="time"]');
      expect(dateInput?.className).toMatch(/w-full.*min-w-0.*max-w-full/);
      expect(timeInput?.className).toMatch(/w-full.*min-w-0.*max-w-full/);
      expect(dateInput?.parentElement?.parentElement?.className).toMatch(/grid-cols-1.*md:grid-cols-2/);
      expect(within(dialog).getByPlaceholderText("ספרו בקצרה מה עשיתם, איך המטופל השתתף ומה חשוב לתעד...")).toBeTruthy();
      expect(within(dialog).getByText(/כל מדד הוא רשות/)).toBeTruthy();
      expect(within(dialog).getByTestId("session-chart-metrics")).toBeTruthy();
      expect(within(dialog).queryByRole("checkbox")).toBeNull();
      expect(within(dialog).queryByRole("button", { name: "פרטים נוספים" })).toBeNull();
      expectUsableControlWithin(dialog, "ביטול");

      fireEvent.click(within(dialog).getByRole("button", { name: "ביטול" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      expectNoDocumentOverflow(width);
    },
  );

  it.each(VIEWPORTS.slice(0, 3))(
    "keeps the therapist side menu navigable at $name",
    ({ width }) => {
      setViewport(width);
      renderRoute(
        "/dashboard",
        "/dashboard",
        <DashboardLayout therapist={therapist} onProfileUpdate={vi.fn()}>
          <div>תוכן בדיקה</div>
        </DashboardLayout>,
      );

      fireEvent.click(screen.getByRole("button", { name: "תפריט" }));
      const menu = screen.getByRole("dialog");

      expectNoOverlayOverflow(menu, width);
      expectOverlayCloseControl(menu);
      expectUsableControlWithin(menu, "מטופלים");
      expectUsableControlWithin(menu, "יומן פגישות");
      expectUsableControlWithin(menu, "דפי עזר");
      for (const id of ["dashboard", "documents", "calendar", "helpers"]) {
        expect(within(menu).getByTestId(`sidebar-nav-${id}`).className).toMatch(/\bfont-bold\b/);
      }
      expect(within(menu).getByTestId("sidebar-nav-dashboard").className).toMatch(/bg-primary\/5/);

      fireEvent.click(within(menu).getByRole("button", { name: "יומן פגישות" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      expectNoDocumentOverflow(width);
    },
  );
});

describe("administrator mobile dialogs and navigation sheet", () => {
  it.each(VIEWPORTS.slice(0, 2))(
    "keeps the add-user dialog usable at $name",
    ({ width }) => {
      setViewport(width);
      renderRoute(
        "/admin/users",
        "/admin/users",
        <AdminLayout>
          <AdminUsers />
        </AdminLayout>,
      );

      fireEvent.click(screen.getByRole("button", { name: "הוסף משתמש חדש" }));
      const dialog = screen.getByRole("dialog");

      expectNoOverlayOverflow(dialog, width);
      expectUsableControlWithin(dialog, "צור משתמש ושלח מייל כניסה");
      expectOverlayCloseControl(dialog);
      expect(dialog.querySelector('input[type="email"]')).toBeTruthy();
      expect(dialog.querySelectorAll('input[type="password"]')).toHaveLength(2);
      const labeledFields = [
        ["שם מלא", "add-user-full-name"],
        ["אימייל לכניסה", "add-user-email"],
        ["סיסמה ראשונית", "add-user-password"],
        ["אימות סיסמה", "add-user-password-confirmation"],
        ["מספר טלפון", "add-user-phone"],
        ["מספר זהות (אופציונלי)", "add-user-id-number"],
        ["מקצוע", "add-user-profession"],
        ["מספר רישיון", "add-user-license-number"],
        ["מוסד", "add-user-institution"],
        ["ארגון / מוסד במערכת", "add-user-organization"],
        ["סטטוס מנוי", "add-user-subscription-status"],
        ["תוקף עד", "add-user-expires-at"],
        ["אופן תשלום", "add-user-payment-method"],
        ["סטטוס תשלום", "add-user-payment-status"],
        ["הערות תשלום", "add-user-payment-notes"],
        ["מנהל מערכת", "is_admin"],
      ] as const;

      for (const [labelText, controlId] of labeledFields) {
        const label = within(dialog).getByText(labelText, { selector: "label" }) as HTMLLabelElement;
        expect(label.getAttribute("for")).toBe(controlId);
        const control = within(dialog).getByLabelText(labelText);
        expect(control.id).toBe(controlId);
        expect(label.control).toBe(control);
      }

      fireEvent.click(within(dialog).getByRole("button", { name: "סגירה" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      expectNoDocumentOverflow(width);
    },
  );

  it.each(VIEWPORTS.slice(0, 2))(
    "keeps the delete confirmation and admin side menu usable at $name",
    ({ width }) => {
      setViewport(width);
      renderRoute(
        "/admin/users",
        "/admin/users",
        <AdminLayout>
          <AdminUsers />
        </AdminLayout>,
      );

      fireEvent.click(screen.getByRole("button", { name: "מחיקת משתמש" }));
      const confirmation = screen.getByRole("alertdialog");

      expectNoOverlayOverflow(confirmation, width);
      expectUsableControlWithin(confirmation, "מחק");
      expectUsableControlWithin(confirmation, "ביטול");
      fireEvent.click(within(confirmation).getByRole("button", { name: "ביטול" }));
      expect(screen.queryByRole("alertdialog")).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "תפריט מנהל" }));
      const menu = screen.getByRole("dialog");

      expectNoOverlayOverflow(menu, width);
      expectOverlayCloseControl(menu);
      expectUsableControlWithin(menu, "סקירה כללית");
      expectUsableControlWithin(menu, "משתמשים");
      expectUsableControlWithin(menu, "מוסדות");
      expectUsableControlWithin(menu, "הגדרות");

      fireEvent.click(within(menu).getByRole("button", { name: "משתמשים" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      expectNoDocumentOverflow(width);
    },
  );

  it.each(VIEWPORTS.slice(0, 3))(
    "keeps profile questionnaire controls reachable at $name ($width px)",
    ({ width }) => {
      setViewport(width);
      const domains = getProfessionFormConfig("ריפוי בעיסוק").domains.slice(0, 2);
      render(
        <GuidedQuestionnaire
          domains={domains}
          professionLabel="ריפוי בעיסוק"
          isOptionSelected={() => false}
          isQuestionAnswered={() => false}
          onToggleOption={vi.fn()}
          getNote={() => ""}
          onNoteChange={vi.fn()}
          onBeforeNavigate={async () => true}
        />,
      );

      const stepper = screen.getByTestId("guided-questionnaire-domain-stepper");
      expect(stepper.className).toContain("overflow-x-auto");
      expect(screen.getByTestId(`guided-questionnaire-domain-step-${domains[0].id}`)).toBeTruthy();
      const firstOption = screen.getByTestId(`guided-question-option-${domains[0].questions[0].id}-0`);
      expect(firstOption.closest("label")?.className).toContain("min-h-12");
      expect(firstOption.closest("label")?.className).toContain("w-full");
      expect(screen.getByTestId("guided-questionnaire-autosave-status")).toBeTruthy();
    },
  );
});

describe("administrator form labels", () => {
  beforeEach(() => {
    fixture.role = "admin";
    fixture.user = {
      id: adminTherapist.id,
      email: adminTherapist.email,
    };
  });

  it.each(VIEWPORTS.slice(0, 2))(
    "keeps the billing search accessible at $name",
    ({ width }) => {
      setViewport(width);
      renderRoute("/admin/billing", "/admin/billing", <AdminBilling />);

      expect(screen.getByRole("textbox", { name: "חיפוש בדוחות" })).toBeTruthy();
      expectNoDocumentOverflow(width);
    },
  );

  it.each(VIEWPORTS.slice(0, 2))(
    "keeps the organizations search accessible at $name",
    ({ width }) => {
      setViewport(width);
      renderRoute(
        "/admin/organizations",
        "/admin/organizations",
        <AdminOrganizations />,
      );

      expect(screen.getByRole("textbox", { name: "חיפוש ארגונים" })).toBeTruthy();
      expectNoDocumentOverflow(width);
    },
  );

  it.each(VIEWPORTS.slice(0, 2))(
    "associates every pricing calculator label with its control at $name",
    ({ width }) => {
      setViewport(width);
      renderRoute(
        "/admin/pricing-calculator",
        "/admin/pricing-calculator",
        <AdminPricingCalculator />,
      );

      const labeledFields = [
        ["שם ארגון / לקוח", "pricing-organization-name"],
        ["סוג לקוח", "pricing-client-type"],
        ["חבילה", "pricing-tier"],
        ["הערות", "pricing-notes"],
      ] as const;

      for (const [labelText, controlId] of labeledFields) {
        const label = screen.getByText(labelText, { selector: "label" }) as HTMLLabelElement;
        expect(label.getAttribute("for")).toBe(controlId);
        const control = screen.getByLabelText(labelText);
        expect(control.id).toBe(controlId);
        expect(label.control).toBe(control);
      }

      const sliders = [
        ["מספר מטפלים", "pricing-therapist-count", "pricing-therapist-count-label"],
        ["מספר ילדים משוער", "pricing-child-count", "pricing-child-count-label"],
      ] as const;

      for (const [labelText, controlId, labelId] of sliders) {
        const label = screen.getByText(labelText, { selector: "label" });
        const slider = screen.getByRole("slider", { name: labelText });
        expect(label.id).toBe(labelId);
        expect(label.getAttribute("for")).toBe(controlId);
        expect(slider.id).toBe(controlId);
        expect(slider.getAttribute("aria-labelledby")).toBe(labelId);
      }

      expectNoDocumentOverflow(width);
    },
  );

  it.each(VIEWPORTS.slice(0, 2))(
    "associates every settings label with its control at $name",
    ({ width }) => {
      setViewport(width);
      renderRoute("/admin/settings", "/admin/settings", <AdminSettings />);

      const labeledFields = [
        ["מגבלת מטופלים בחשבון חינמי", "admin-settings-child-limit"],
        ["מחיר חודשי למטפל (₪)", "admin-settings-monthly-price"],
        ["מחיר שנתי למטפל (₪)", "admin-settings-yearly-price"],
        ["הטקסט שמוצג למטפלים בהרשמה וב-popup", "admin-settings-payment-instructions"],
        ["טקסט תנאי שימוש", "admin-settings-terms"],
      ] as const;

      for (const [labelText, controlId] of labeledFields) {
        const label = screen.getByText(labelText, { selector: "label" }) as HTMLLabelElement;
        expect(label.getAttribute("for")).toBe(controlId);
        const control = screen.getByLabelText(labelText);
        expect(control.id).toBe(controlId);
        expect(label.control).toBe(control);
      }

      expectNoDocumentOverflow(width);
    },
  );
});
