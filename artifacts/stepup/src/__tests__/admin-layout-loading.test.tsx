// @vitest-environment jsdom
import React, { act } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdminLayout from "@/components/AdminLayout";

vi.mock("@/hooks/use-join-requests", () => ({
  useJoinRequests: () => ({ pending: [] }),
}));
vi.mock("@/hooks/use-system-alerts", () => ({
  useSystemAlerts: () => ({ alerts: [] }),
}));
vi.mock("@/components/RouteErrorBoundary", () => ({
  RouteErrorBoundary: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/lib/supabase", () => ({
  supabase: { auth: { signOut: vi.fn() } },
}));

afterEach(cleanup);

describe("AdminLayout loading", () => {
  it("keeps admin chrome and uses the quiet skeleton for a lazy page", async () => {
    let resolvePage!: (module: { default: React.ComponentType }) => void;
    const pageModule = new Promise<{ default: React.ComponentType }>((resolve) => {
      resolvePage = resolve;
    });
    const LazyPage = React.lazy(() => pageModule);

    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <Routes>
          <Route path="/" element={<AdminLayout />}>
            <Route path="admin" element={<LazyPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    const loadingStatus = screen.getByRole("status", { name: "טוען תוכן" });
    expect(loadingStatus.getAttribute("data-testid")).toBe("page-content-skeleton");
    expect(loadingStatus.querySelector("[data-stepup-wordmark]")).toBeNull();

    await act(async () => {
      resolvePage({ default: () => <main>מסך המנהל מוכן</main> });
    });

    expect(await screen.findByText("מסך המנהל מוכן")).toBeTruthy();
    expect(screen.queryByRole("status", { name: "טוען תוכן" })).toBeNull();
  });
});
