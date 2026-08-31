// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Child, Therapist } from "@/lib/models";

/**
 * This fixture deliberately lives in the test module instead of Supabase.
 * Responsive checks must be repeatable and must never depend on production
 * accounts, RLS policies, or live clinical data.
 */
const { fixture } = vi.hoisted(() => ({
  fixture: {
    role: "therapist" as "therapist" | "admin",
    user: {
      id: "responsive-fixture-user",
      email: "responsive-fixture@example.test",
    },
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
    therapist: fixture.role === "admin" ? adminTherapist : therapist,
    loading: false,
    error: null,
    refreshing: false,
    refetch: vi.fn(),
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

vi.mock("@/components/AddChildDialog", () => ({
  default: ({ disabled }: { disabled?: boolean }) => (
    <button type="button" disabled={disabled}>
      הוספת מטופל
    </button>
  ),
}));

vi.mock("@/components/AddEventDialog", () => ({
  default: () => <button type="button">הוספת אירוע</button>,
}));

vi.mock("@/components/SessionDialog", () => ({
  default: ({ trigger }: { trigger?: React.ReactNode }) =>
    trigger ?? <button type="button">תעד מפגש</button>,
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

vi.mock("@/components/AddUserDialog", () => ({
  AddUserDialog: () => <button type="button">הוספת משתמש</button>,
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

vi.mock("@/components/ConfirmDeleteDialog", () => ({
  default: () => null,
}));

vi.mock("@/components/AdminDataError", () => ({
  AdminDataError: () => null,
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
      update: vi.fn(() => ({
        eq: vi.fn(async () => ({ error: null })),
      })),
    })),
  },
}));

import Dashboard from "@/pages/Dashboard";
import ChildProfile from "@/pages/ChildProfile";
import CalendarPage from "@/pages/Calendar";
import AdminOverview from "@/pages/admin/AdminOverview";
import AdminUsers from "@/pages/admin/AdminUsers";

const VIEWPORTS = [
  { name: "small phone", width: 320 },
  { name: "common phone", width: 390 },
  { name: "desktop", width: 1280 },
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
 * jsdom does not calculate CSS layout, but it does expose the same document
 * metrics used by the browser assertion. Keeping this helper browser-shaped
 * means it becomes a real overflow check when the suite is run in a browser
 * runner, while still catching accidental metric regressions in unit tests.
 */
function expectNoDocumentOverflow(width: number) {
  const documentWidth = Math.max(
    document.documentElement.scrollWidth,
    document.body.scrollWidth,
  );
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

beforeEach(() => {
  fixture.role = "therapist";
  setViewport(390);
});

afterEach(() => {
  cleanup();
});

describe("authenticated therapist routes at responsive viewports", () => {
  it.each(VIEWPORTS)(
    "keeps dashboard actions usable without document overflow at $name",
    ({ width }) => {
      setViewport(width);
      renderRoute("/dashboard", "/dashboard", <Dashboard />);

      expect(screen.getByRole("heading", { name: /שלום/ })).toBeTruthy();
      expectUsableControl("הוספת מטופל");
      expectUsableControl("ללוח המלא");
      expect(screen.getByPlaceholderText("חיפוש לפי שם...")).toBeTruthy();
      expectNoDocumentOverflow(width);
    },
  );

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
      expectUsableControl("הוספת אירוע");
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
      expectUsableControl("הוספת משתמש");
      expectUsableControl("ייצוא CSV");
      expectUsableControl("שליחת קישור לאיפוס סיסמה");
      expectUsableControl("מחיקת משתמש");
      expectNoDocumentOverflow(width);
    },
  );
});