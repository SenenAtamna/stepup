// @vitest-environment jsdom
import React, { lazy, Suspense } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { lazyWithRetry } from "@/lib/lazyWithRetry";

const crashReport = vi.hoisted(() => vi.fn());
vi.mock("@/lib/client-crash-reporting", () => ({
  reportClientCrash: crashReport,
}));

afterEach(() => cleanup());

describe("lazy route loading", () => {
  it("shows a Hebrew loading state and renders the route after its chunk loads", async () => {
    const LazyAdminScreen = lazyWithRetry(
      async () => ({
        default: () => <main>מסך ניהול שנטען</main>,
      }),
      "lazy-route-loading-test",
    );

    render(
      <MemoryRouter initialEntries={["/admin/users"]}>
        <Suspense fallback={<div role="status">טוען את המסך...</div>}>
          <Routes>
            <Route path="/admin/users" element={<LazyAdminScreen />} />
          </Routes>
        </Suspense>
      </MemoryRouter>,
    );

    expect(screen.getByRole("status").textContent).toBe("טוען את המסך...");
    expect(await screen.findByText("מסך ניהול שנטען")).toBeTruthy();
  });

  it("offers a Hebrew page refresh when a route chunk cannot load", async () => {
    const BrokenChunk = lazy(async () => {
      throw new Error("Failed to fetch dynamically imported module");
    });

    render(
      <ErrorBoundary>
        <Suspense fallback={<div role="status">טוען את המסך...</div>}>
          <BrokenChunk />
        </Suspense>
      </ErrorBoundary>,
    );

    expect(await screen.findByText("לא הצלחנו לטעון את העמוד. כדאי לרענן את הדף ולנסות שוב.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "רענון הדף" })).toBeTruthy();
  });

  it("reports a root UI crash using only the safe boundary label", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    function BrokenScreen(): React.ReactElement {
      throw new Error("private clinical text and patient@example.org");
    }
    render(
      <ErrorBoundary>
        <BrokenScreen />
      </ErrorBoundary>,
    );
    expect(await screen.findByText("אופס! משהו השתבש")).toBeTruthy();
    expect(crashReport).toHaveBeenCalledWith("/", "app");
    expect(JSON.stringify(crashReport.mock.calls)).not.toMatch(/clinical|patient@example.org/);
    consoleError.mockRestore();
  });
});
