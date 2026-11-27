// @vitest-environment jsdom

import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import SharedWorkspace from "@/pages/SharedWorkspace";

vi.mock("@/pages/SharedWithMe", () => ({
  default: () => <div data-testid="shared-report-content">דוחות משותפים</div>,
}));

vi.mock("@/pages/PrivateSharedPlans", () => ({
  default: () => <div data-testid="shared-plans-content">תוכניות משותפות</div>,
}));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="*" element={<SharedWorkspace />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("unified sharing workspace", () => {
  afterEach(() => cleanup());

  it("groups the two share areas under one tabbed workspace without a popup", async () => {
    renderAt("/sharing");

    expect(screen.getByRole("heading", { name: "שיתופים" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /דוחות ותל״אות/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /תוכניות משותפות/ })).toBeTruthy();
    expect(await screen.findByTestId("shared-report-content")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.mouseDown(screen.getByRole("tab", { name: /תוכניות משותפות/ }), { button: 0 });
    expect(await screen.findByTestId("shared-plans-content")).toBeTruthy();
    expect(screen.queryByTestId("shared-report-content")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens the matching section when arriving through an existing share route", async () => {
    renderAt("/private-shared-plans");

    expect(screen.getByRole("tab", { name: /תוכניות משותפות/ }).getAttribute("data-state")).toBe("active");
    expect(await screen.findByTestId("shared-plans-content")).toBeTruthy();
  });
});
