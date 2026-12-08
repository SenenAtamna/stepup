// @vitest-environment jsdom
import React, { type ReactNode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PageLoader from "@/components/PageLoader";
import TherapistShell from "@/components/TherapistShell";
import { useTherapist } from "@/hooks/use-therapist";
import { Therapist } from "@/lib/models";

vi.mock("@/hooks/use-therapist", () => ({
  useTherapist: vi.fn(),
}));

vi.mock("@/components/DashboardLayout", () => ({
  default: ({ children }: { children: ReactNode }) => (
    <div data-testid="dashboard-layout">{children}</div>
  ),
}));

vi.mock("@/components/TrialWelcomeDialog", () => ({
  default: () => null,
}));

vi.mock("@/components/RouteErrorBoundary", () => ({
  RouteErrorBoundary: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/hooks/use-therapist-system-messages", () => ({
  TherapistSystemMessagesRealtimeSync: () => null,
}));

vi.mock("@/lib/supabase", () => ({
  supabase: { auth: { signOut: vi.fn() } },
}));

vi.mock("@/lib/profile-completion", () => ({
  needsProfessionalProfileCompletion: () => false,
}));

const mockedUseTherapist = vi.mocked(useTherapist);

function renderShell() {
  return render(
    <MemoryRouter initialEntries={["/dashboard"]}>
      <Routes>
        <Route path="/dashboard" element={<TherapistShell />}>
          <Route index element={<main>תוכן הדשבורד</main>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

function renderShellWithRoutes(dashboard: ReactNode) {
  return render(
    <MemoryRouter initialEntries={["/dashboard"]}>
      <Routes>
        <Route path="/" element={<TherapistShell />}>
          <Route path="dashboard" element={dashboard} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

function readyTherapist() {
  return {
    therapist: new Therapist({
      id: "therapist-test",
      name: "מטפל",
      profession: "ריפוי בעיסוק",
    }),
    loading: false,
    refreshing: false,
    error: null,
    refetch: vi.fn(),
  };
}

afterEach(() => cleanup());

beforeEach(() => {
  mockedUseTherapist.mockReset();
});

describe("TherapistShell loading", () => {
  it("uses the same branded pulse in contained route loading", () => {
    const { container } = render(<PageLoader variant="contained" />);
    const loader = screen.getByRole("status", { name: "טוען את StepUp" });

    expect(loader.className).toContain("stepup-loader--contained");
    expect(container.querySelector(".stepup-loader-pulse-line")).toBeTruthy();
    expect(screen.getByText("StepUp")).toBeTruthy();
  });

  it("keeps the branded fullscreen loader until the therapist profile is ready", () => {
    mockedUseTherapist.mockReturnValue({
      therapist: null,
      loading: true,
      refreshing: false,
      error: null,
      refetch: vi.fn(),
    });

    const view = renderShell();

    expect(screen.getByRole("status", { name: "טוען את StepUp" })).toBeTruthy();
    expect(screen.getByText("StepUp")).toBeTruthy();
    expect(screen.queryByText("טוען את המסך...")).toBeNull();
    expect(screen.queryByTestId("dashboard-layout")).toBeNull();

    mockedUseTherapist.mockReturnValue({
      therapist: new Therapist({
        id: "therapist-test",
        name: "מטפל",
        profession: "ריפוי בעיסוק",
      }),
      loading: false,
      refreshing: false,
      error: null,
      refetch: vi.fn(),
    });
    view.rerender(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route path="/dashboard" element={<TherapistShell />}>
            <Route index element={<main>תוכן הדשבורד</main>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByRole("status", { name: "טוען את StepUp" })).toBeNull();
    expect(screen.getByTestId("dashboard-layout")).toBeTruthy();
    expect(screen.getByText("תוכן הדשבורד")).toBeTruthy();
  });

  it("keeps the fullscreen loader until the first route chunk is ready", async () => {
    mockedUseTherapist.mockReturnValue(readyTherapist());

    let resolveDashboard!: (module: { default: React.ComponentType }) => void;
    const dashboardModule = new Promise<{ default: React.ComponentType }>((resolve) => {
      resolveDashboard = resolve;
    });
    const LazyDashboard = React.lazy(() => dashboardModule);

    renderShellWithRoutes(<LazyDashboard />);

    const initialLoader = screen.getByRole("status", { name: "טוען את StepUp" });
    expect(initialLoader.className).toContain("stepup-loader--fullscreen");

    await act(async () => {
      resolveDashboard({
        default: () => <main>הדשבורד מוכן</main>,
      });
    });

    expect(await screen.findByText("הדשבורד מוכן")).toBeTruthy();
    expect(screen.queryByRole("status", { name: "טוען את StepUp" })).toBeNull();
  });
});
