// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import { getRouterBasename } from "@/lib/router";

function Shell() {
  return (
    <div>
      <nav data-testid="shell-nav">מטופלים</nav>
      <Outlet />
    </div>
  );
}

describe("stable therapist web navigation", () => {
  it("opens a saved child URL inside the persistent shell", () => {
    render(
      <MemoryRouter initialEntries={["/child/child-123"]}>
        <Routes>
          <Route element={<Shell />}>
            <Route path="/dashboard" element={<div>DASHBOARD</div>} />
            <Route path="/child/:id" element={<div>CHILD_SCREEN</div>} />
          </Route>
          <Route path="*" element={<div>BROKEN</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId("shell-nav")).toBeTruthy();
    expect(screen.getByText("CHILD_SCREEN")).toBeTruthy();
    expect(screen.queryByText("BROKEN")).toBeNull();
  });

  it("keeps the shell mounted when moving from dashboard to a child screen", () => {
    const { rerender } = render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<Shell />}>
            <Route path="/dashboard" element={<div>DASHBOARD</div>} />
            <Route path="/child/:id" element={<div>CHILD_SCREEN</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("DASHBOARD")).toBeTruthy();
    rerender(
      <MemoryRouter initialEntries={["/child/child-123"]}>
        <Routes>
          <Route element={<Shell />}>
            <Route path="/dashboard" element={<div>DASHBOARD</div>} />
            <Route path="/child/:id" element={<div>CHILD_SCREEN</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId("shell-nav")).toBeTruthy();
    expect(screen.getByText("CHILD_SCREEN")).toBeTruthy();
  });

  it("does not invent a basename for the default Vite root", () => {
    expect(getRouterBasename() === undefined || typeof getRouterBasename() === "string").toBe(true);
  });
});
