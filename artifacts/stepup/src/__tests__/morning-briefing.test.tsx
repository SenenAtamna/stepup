// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import MorningBriefing from "@/components/MorningBriefing";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("morning briefing", () => {
  it("shows actionable empty-day copy and sends the day action when selected", () => {
    const onFilter = vi.fn();
    render(
      <MorningBriefing
        todayPatients={[]}
        unlockedSessionsCount={0}
        pendingIepReviewsCount={0}
        onFilter={onFilter}
      />,
    );

    expect(screen.getByText("אין טיפולים מתוכננים להיום")).toBeTruthy();
    expect(screen.getByText("לפתיחת היומן ותכנון טיפול")).toBeTruthy();
    fireEvent.click(screen.getByTestId("button-briefing-today"));
    expect(onFilter).toHaveBeenCalledWith("today");
  });

  it("exposes the summary actions as keyboard-focusable buttons", () => {
    const onFilter = vi.fn();
    render(
      <MorningBriefing
        todayPatients={["נועה"]}
        unlockedSessionsCount={2}
        pendingIepReviewsCount={1}
        onFilter={onFilter}
      />,
    );

    expect(screen.getByRole("button", { name: /נועה/ })).toBeTruthy();
    fireEvent.click(screen.getByTestId("button-briefing-unlocked"));
    fireEvent.click(screen.getByTestId("button-briefing-iep-due"));
    expect(onFilter.mock.calls).toEqual([["unlocked"], ["iep_due"]]);
  });
});
