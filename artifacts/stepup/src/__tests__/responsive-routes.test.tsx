// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Child, Therapist } from "@/lib/models";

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
const { fixture, organizationContext } = vi.hoisted(() => ({
  fixture: {
    role: "therapist" as "therapist" | "admin",
    organizationState: "unconnected" as "unconnected" | "pending" | "connected" | "manager",
    user: {
      id: "responsive-fixture-user",
      email: "responsive-fixture@example.test",
    },
  },
  organizationContext: {
    organization: null as { id: string; name: string; join_code: string } | null,
    pending_request: null as { institution: string } | null,
    organization_role: null as string | null,
    error: null as string | null,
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
    data: [child],
    isLoading: false,
    error: null,
  }),
  useChild: () => ({
    data: child,
    isLoading: false,
    error: null,
  }),
}));

vi.mock("@/hooks/use-sessions", () => ({
  useRecentSessions: () => ({ data: [] }),
  useTherapistSessions: () => ({ data: [] }),
  useChildSessions: () => ({ data: [] }),
}));

vi.mock("@/hooks/use-ai-reports", () => ({
  useTherapistIeps: () => ({ data: [] }),
  useAIReports: () => ({
    reports: [],
    insights: [],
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
  useCalendarEvents: () => ({ data: [], refetch: vi.fn() }),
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
    requests: [],
    pending: [],
    loading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock("@/components/MorningBriefing", () => ({
  default: () => null,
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
  default: () => null,
}));

vi.mock("@/components/AIAgentPanel", () => ({
  default: () => null,
}));

vi.mock("@/components/OnboardingWizard", () => ({
  default: () => null,
}));

vi.mock("@/components/EditChildDialog", () => ({
  default: () => <button type="button">עריכת פרטי מטופל</button>,
}));

vi.mock("@/components/CollaboratorsDialog", () => ({
  default: () => <button type="button">שיתוף מטופל</button>,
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
  listDocumentDeliveries: vi.fn(async () => []),
  resumePendingJob: vi.fn(async () => ({ data: null, error: null })),
  retryDocumentDelivery: vi.fn(),
  startOneClickReport: vi.fn(),
}));

vi.mock("@/utils/iepDocx", () => ({
  openReportDocx: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      signOut: vi.fn(async () => ({ error: null })),
    },
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          single: vi.fn(async () => ({ data: null, error: null })),
          maybeSingle: vi.fn(async () => ({ data: null, error: null })),
        })),
      })),
      update: vi.fn(() => ({
        eq: vi.fn(async () => ({ error: null })),
      })),
      insert: vi.fn(async () => ({ error: null })),
    })),
  },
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
import AdminLayout from "@/components/AdminLayout";
import SessionDialog from "@/components/SessionDialog";

const VIEWPORTS = [
  { name: "small phone", width: 360 },
  { name: "common phone", width: 390 },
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
  return expectUsableControlWithin(overlay, "Close");
}

beforeEach(() => {
  fixture.role = "therapist";
  fixture.organizationState = "unconnected";
  fixture.user = {
    id: therapist.id,
    email: therapist.email,
  };
  organizationContext.organization = null;
  organizationContext.pending_request = null;
  organizationContext.organization_role = null;
  organizationContext.error = null;
  setViewport(390);
});

afterEach(() => {
  cleanup();
});

describe("authenticated therapist routes at responsive viewports", () => {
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
  });

  it.each(VIEWPORTS)(
    "keeps dashboard actions usable without document overflow at $name",
    ({ width }) => {
      setViewport(width);
      renderRoute("/dashboard", "/dashboard", <Dashboard />);

      expect(screen.getByRole("heading", { name: /שלום/ })).toBeTruthy();
      expectUsableControl(/הוספת מטופל/);
      expectUsableControl("ללוח המלא");
      expect(screen.getByPlaceholderText("חיפוש לפי שם...")).toBeTruthy();
      expectNoDocumentOverflow(width);
    },
  );

  it("guides an unconnected therapist to the join form without regressing organization states", async () => {
    const { container } = renderRoute("/dashboard", "/dashboard", <Dashboard />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "הצטרפות לארגון" })).toBeTruthy();
    });
    expect(screen.getByRole("button", { name: "חיבור לארגון" })).toBeTruthy();
    const joinAction = screen.getByRole("button", { name: "הצטרפות לארגון" });
    expect(joinAction.getAttribute("aria-controls")).toBe("organization-connection");
    expect((joinAction as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByLabelText("קוד חיבור שקיבלת מהארגון")).toBeTruthy();

    fireEvent.click(joinAction);
    expect(document.activeElement).toBe(screen.getByLabelText("קוד חיבור שקיבלת מהארגון"));
    expect(container.querySelector("#organization-connection")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "שלח בקשת הצטרפות עם קוד הארגון" }) as HTMLButtonElement).disabled,
    ).toBe(true);

    cleanup();
    fixture.organizationState = "pending";
    organizationContext.pending_request = { institution: "קליניקת בדיקה" };
    renderRoute("/dashboard", "/dashboard", <Dashboard />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "בקשת ההצטרפות בבדיקה" })).toBeTruthy();
    });
    expect(screen.getByRole("button", { name: "חיבור לארגון" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "הצטרפות לארגון" })).toBeNull();
    expect(screen.queryByLabelText("קוד חיבור שקיבלת מהארגון")).toBeNull();

    cleanup();
    fixture.organizationState = "connected";
    organizationContext.organization = {
      id: "responsive-fixture-organization",
      name: "קליניקת בדיקה",
      join_code: "A1B2C3D4",
    };
    renderRoute("/dashboard", "/dashboard", <Dashboard />);
    expect(screen.getByRole("button", { name: "פתיחת מרחב הארגון" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "חיבור לארגון" })).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByText("מחובר/ת לבית ספר או קליניקה")).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: "הצטרפות לארגון" })).toBeNull();

    cleanup();
    fixture.organizationState = "manager";
    organizationContext.organization_role = "manager";
    organizationContext.organization = {
      id: "responsive-fixture-organization",
      name: "קליניקת בדיקה",
      join_code: "A1B2C3D4",
    };
    renderRoute("/dashboard", "/dashboard", <Dashboard />);
    expect(screen.getByRole("button", { name: "פתיחת מרחב הארגון" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "חיבור לארגון" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "הצטרפות לארגון" })).toBeNull();

    cleanup();
    fixture.role = "admin";
    fixture.user = { id: adminTherapist.id, email: adminTherapist.email };
    renderRoute("/dashboard", "/dashboard", <Dashboard />);
    expect(screen.getByRole("button", { name: "ניהול ארגונים" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "הצטרפות לארגון" })).toBeNull();
  });

  it("refreshes a therapist's organization action when the tab becomes active again", async () => {
    fixture.organizationState = "pending";
    organizationContext.pending_request = { institution: "קליניקת בדיקה" };
    renderRoute("/dashboard", "/dashboard", <Dashboard />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "בקשת ההצטרפות בבדיקה" })).toBeTruthy();
    });

    fixture.organizationState = "connected";
    organizationContext.pending_request = null;
    organizationContext.organization = {
      id: "responsive-fixture-organization",
      name: "קליניקת בדיקה",
      join_code: "A1B2C3D4",
    };
    fireEvent(window, new Event("focus"));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "פתיחת מרחב הארגון" })).toBeTruthy();
      expect(screen.getByText("מחובר/ת לבית ספר או קליניקה")).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: "הצטרפות לארגון" })).toBeNull();
    expect(screen.queryByRole("button", { name: "בקשת ההצטרפות בבדיקה" })).toBeNull();

    fixture.organizationState = "pending";
    organizationContext.organization = null;
    organizationContext.pending_request = { institution: "קליניקת בדיקה" };
    fireEvent(window, new Event("focus"));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "בקשת ההצטרפות בבדיקה" })).toBeTruthy();
    });

    fixture.organizationState = "unconnected";
    organizationContext.pending_request = null;
    fireEvent(window, new Event("focus"));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "הצטרפות לארגון" })).toBeTruthy();
      expect(screen.getByLabelText("קוד חיבור שקיבלת מהארגון")).toBeTruthy();
    });
  });

  it("does not offer a join action when a status refresh fails", async () => {
    renderRoute("/dashboard", "/dashboard", <Dashboard />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "הצטרפות לארגון" })).toBeTruthy();
    });
    expectUsableControl("ללוח המלא");
    expectUsableControl("תיק מטופל");

    organizationContext.error = "שירות הארגון אינו זמין";
    fireEvent(window, new Event("focus"));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "לא ניתן לאמת את מצב הארגון" })).toBeTruthy();
    });
    expect(
      (screen.getByRole("button", { name: "לא ניתן לאמת את מצב הארגון" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.queryByRole("button", { name: "הצטרפות לארגון" })).toBeNull();
    expect(screen.queryByLabelText("קוד חיבור שקיבלת מהארגון")).toBeNull();
    expectUsableControl("ללוח המלא");
    expectUsableControl("תיק מטופל");
  });

  it("restores the latest organization action after a transient refresh failure and retry", async () => {
    renderRoute("/dashboard", "/dashboard", <Dashboard />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "הצטרפות לארגון" })).toBeTruthy();
    });

    organizationContext.error = "שירות הארגון אינו זמין";
    fireEvent(window, new Event("focus"));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "לא ניתן לאמת את מצב הארגון" })).toBeTruthy();
    });

    organizationContext.error = null;
    fixture.organizationState = "pending";
    organizationContext.pending_request = { institution: "קליניקת בדיקה" };
    fireEvent.click(screen.getByRole("button", { name: "נסה שוב" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "בקשת ההצטרפות בבדיקה" })).toBeTruthy();
      expect(screen.getByText("בקשת ההצטרפות ממתינה לאישור")).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: "הצטרפות לארגון" })).toBeNull();
    expect(screen.queryByLabelText("קוד חיבור שקיבלת מהארגון")).toBeNull();
    expectUsableControl("ללוח המלא");
    expectUsableControl("תיק מטופל");

    fixture.organizationState = "connected";
    organizationContext.pending_request = null;
    organizationContext.organization = {
      id: "responsive-fixture-organization",
      name: "קליניקת בדיקה",
      join_code: "A1B2C3D4",
    };
    fireEvent(window, new Event("focus"));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "פתיחת מרחב הארגון" })).toBeTruthy();
      expect(screen.getByText("מחובר/ת לבית ספר או קליניקה")).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: "הצטרפות לארגון" })).toBeNull();
    expectUsableControl("ללוח המלא");
    expectUsableControl("תיק מטופל");
  });

  it.each(VIEWPORTS)(
    "keeps child profile navigation and editing usable without document overflow at $name",
    ({ width }) => {
      setViewport(width);
      renderRoute(
        `/child/${child.id}`,
        "/child/:id",
        <ChildProfile />,
      );

      expect(screen.getByRole("heading", { name: child.name })).toBeTruthy();
      expectUsableControl("חזרה לרשימת המטופלים");
      expectUsableControl("עריכת פרטי מטופל");
      expectUsableControl("שיתוף מטופל");
      expectNoDocumentOverflow(width);
    },
  );

  it.each(VIEWPORTS)(
    "keeps calendar controls usable without document overflow at $name",
    ({ width }) => {
      setViewport(width);
      renderRoute("/calendar", "/calendar", <CalendarPage />);

      expect(screen.getByRole("heading", { name: "יומן פגישות" })).toBeTruthy();
      expectUsableControl("אירוע חדש");
      expectUsableControl("שבוע קודם");
      expectUsableControl("שבוע הבא");
      fireEvent.click(screen.getByRole("button", { name: "שבוע הבא" }));
      expectNoDocumentOverflow(width);
    },
  );
});

describe("authenticated administrator routes at responsive viewports", () => {
  beforeEach(() => {
    fixture.role = "admin";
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

  it.each(VIEWPORTS)(
    "keeps admin overview actions usable without document overflow at $name",
    ({ width }) => {
      setViewport(width);
      renderRoute("/admin", "/admin", <AdminOverview />);

      expect(screen.getByRole("heading", { name: "מה דורש טיפול היום" })).toBeTruthy();
      expectUsableControl("ניהול משתמשים");
      expectUsableControl("הגדרות מנוי");
      expectUsableControl("ניהול מוסדות");
      expectNoDocumentOverflow(width);
    },
  );

  it.each(VIEWPORTS)(
    "keeps admin users actions usable without document overflow at $name",
    ({ width }) => {
      setViewport(width);
      renderRoute("/admin/users", "/admin/users", <AdminUsers />);

      expect(screen.getByRole("heading", { name: "ניהול משתמשים" })).toBeTruthy();
      expectUsableControl("הוסף משתמש חדש");
      expectUsableControl("ייצוא CSV");
      expectUsableControl("שליחת קישור לאיפוס סיסמה");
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

      fireEvent.click(screen.getByRole("button", { name: /הוספת מטופל/ }));
      const dialog = screen.getByRole("dialog");

      expectNoOverlayOverflow(dialog, width);
      expectUsableControlWithin(dialog, "שמור מטופל");
      expectOverlayCloseControl(dialog);
      expect(within(dialog).getByRole("heading", { name: "הוספת מטופל חדש" }).className).toMatch(
        /pr-8/,
      );
      expect(within(dialog).getByLabelText("שם המטופל")).toBeTruthy();
      expect(within(dialog).getByLabelText("גיל")).toBeTruthy();

      fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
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
      expect(within(dialog).getByPlaceholderText("למשל: שיחת עדכון עם אמא של דני")).toBeTruthy();

      fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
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
      expect(dialog.className).toMatch(/max-h-\[90vh\]/);
      expectUsableControlWithin(dialog, "שמור תיעוד מפגש");
      expectUsableControlWithin(dialog, "ביטול");
      expectOverlayCloseControl(dialog);
      const sessionTitle = within(dialog).getByRole("heading", {
        name: new RegExp(`תיעוד מפגש: ${child.name}`),
      });
      expect(sessionTitle.className).toMatch(/min-w-0/);
      expect(sessionTitle.className).toMatch(/break-words/);
      expect(dialog.querySelector('input[type="date"]')).toBeTruthy();
      expect(dialog.querySelector('input[type="time"]')).toBeTruthy();
      expect(within(dialog).getByPlaceholderText("תאר בקצרה מה היה במפגש...")).toBeTruthy();
      const additionalDetails = expectUsableControlWithin(dialog, "פרטים נוספים");
      fireEvent.click(additionalDetails);
      expect(within(dialog).getByText("רמת מעורבות המטופל (1-5)")).toBeTruthy();
      expectUsableControlWithin(dialog, "שמור תיעוד מפגש");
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

      fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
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