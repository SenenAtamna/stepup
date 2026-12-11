// @vitest-environment jsdom

import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const { invokeApi } = vi.hoisted(() => ({ invokeApi: vi.fn() }));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showError: vi.fn(), showSuccess: vi.fn() }));
vi.mock("@/components/SessionProgressChart", () => ({
  default: ({ sessions }: { sessions: readonly { date: string }[] }) => (
    <div data-testid="demo-chart-rendered">{sessions.length}</div>
  ),
}));

import DemoChildProfile from "@/pages/DemoChildProfile";

afterEach(() => {
  cleanup();
  invokeApi.mockReset();
});

describe("isolated child demo", () => {
  it("renders illustrative progress and tabs without API calls and opens the real-child dialog", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/child/demo"]}>
        <Routes>
          <Route path="/child/demo" element={<DemoChildProfile />} />
          <Route path="/dashboard" element={<p>לוח עבודה</p>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("badge-demo-profile").textContent).toBe("תיק לדוגמה");
    expect(screen.getByTestId("text-demo-notice-description").textContent)
      .toContain("נתונים להמחשה בלבד — אינם נשמרים בחשבון");
    expect(screen.getByTestId("demo-chart-rendered").textContent).toBe("4");
    expect(screen.getByText("תובנות קליניות מבוססות מדדים")).toBeTruthy();
    expect(screen.getByTestId("card-demo-session-4")).toBeTruthy();
    expect(screen.getByTestId("goal-session-progress")).toBeTruthy();
    expect(screen.getByTestId("goal-history-sample-goal-attention")).toBeTruthy();
    expect(screen.getByTestId("demo-profile-tabs").className).not.toMatch(/overflow-x-(auto|scroll)/);
    expect(container.querySelector("main")?.className).not.toMatch(/min-w-\[440px\]/);
    expect(invokeApi).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("tab-demo-programs"));
    expect(screen.getByTestId("card-demo-adaptive-sequence")).toBeTruthy();
    expect(screen.getByTestId("status-demo-sequence-progress").textContent)
      .toContain("2 מתוך 4 שלבים תועדו");

    fireEvent.click(screen.getByTestId("tab-demo-documents"));
    expect(screen.getByTestId("card-demo-iep")).toBeTruthy();
    expect(screen.getByTestId("card-demo-treatment-summary")).toBeTruthy();
    expect(invokeApi).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("button-create-real-child"));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByLabelText("שם המטופל")).toBeTruthy();
    expect(invokeApi).not.toHaveBeenCalled();
  });
});
