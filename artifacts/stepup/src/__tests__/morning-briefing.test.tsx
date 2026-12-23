// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import MorningBriefing from "@/components/MorningBriefing";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  if (originalMatchMedia) {
    Object.defineProperty(window, "matchMedia", originalMatchMedia);
  } else {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: undefined,
    });
  }
});

const originalMatchMedia = Object.getOwnPropertyDescriptor(window, "matchMedia");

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

  it("shows the install reminder in browser mode and hides it in standalone mode", () => {
    render(
      <MorningBriefing
        todayPatients={[]}
        unlockedSessionsCount={0}
        pendingIepReviewsCount={0}
      />,
    );
    const reminder = screen.getByTestId("pwa-reminder-morning-briefing");
    expect(reminder).toBeTruthy();
    expect(reminder.textContent).toContain(
      "כדי להקל על העבודה שלכם ובלי לחפש את StepUp בכל פעם מחדש",
    );
    expect(reminder.textContent).toContain(
      "הוסיפו את האפליקציה למסך הבית בנייד",
    );
    expect(screen.getByTestId("link-pwa-install-morning-briefing").getAttribute("href")).toBe("/install");

    cleanup();
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn(() => ({ matches: true })),
    });
    render(
      <MorningBriefing
        todayPatients={[]}
        unlockedSessionsCount={0}
        pendingIepReviewsCount={0}
      />,
    );
    expect(screen.queryByTestId("pwa-reminder-morning-briefing")).toBeNull();
  });
});
