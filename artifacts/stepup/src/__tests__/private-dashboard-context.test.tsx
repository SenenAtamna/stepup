// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, it, expect } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import PrivateWorkspaceHeader from "@/components/PrivateWorkspaceHeader";

function renderHeader(hasOrganization: boolean) {
  return render(
    <MemoryRouter initialEntries={["/dashboard"]}>
      <Routes>
        <Route path="/dashboard" element={<PrivateWorkspaceHeader hasOrganization={hasOrganization} />} />
        <Route path="/organization" element={<p>organizations-page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(cleanup);

describe("private dashboard context", () => {
  it("labels the private workspace without a duplicate statistics block", () => {
    renderHeader(false);
    expect(screen.getByTestId("text-workspace-context").textContent).toContain("מרחב פרטי");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("לוח העבודה הפרטי");
    expect(screen.queryByTestId("stat-private-patients")).toBeNull();
    expect(screen.queryByTestId("text-dual-context-note")).toBeNull();
    expect(screen.queryByTestId("button-switch-to-organizations")).toBeNull();
  });

  it("keeps private workspace for dual-context clinicians and navigates to organizations only on click", () => {

    renderHeader(true);
    expect(screen.getByTestId("private-workspace-header")).toBeTruthy();
    expect(screen.getByTestId("button-switch-to-organizations")).toBeTruthy();
    expect(screen.queryByText("organizations-page")).toBeNull();
    fireEvent.click(screen.getByTestId("button-switch-to-organizations"));
    expect(screen.getByText("organizations-page")).toBeTruthy();
  });
});

import { scopeToPrivateChildren } from "@/lib/private-scope";

describe("private data scoping", () => {
  it("drops sessions/reports of organization children", () => {
    const ids = new Set(["p1"]);
    const rows = [{ id: "a", child_id: "p1" }, { id: "b", child_id: "org-9" }, { id: "c", child_id: null }];
    expect(scopeToPrivateChildren(rows, ids).map((r) => r.id)).toEqual(["a"]);
  });
});
