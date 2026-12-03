// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import GettingStartedChecklist from "@/components/GettingStartedChecklist";
import { Child } from "@/lib/models";

vi.mock("@/components/AddChildDialog", () => ({
  default: ({ trigger }: { trigger: React.ReactNode }) => trigger,
}));

afterEach(() => cleanup());

function makeChild(withGoal = false): Child {
  return new Child({
    id: "checklist-child",
    name: "מטופל/ת",
    gender: "זכר",
    age: 7,
    therapist_id: "therapist-1",
    created_at: "2026-01-01T00:00:00.000Z",
    yearly_goals: withGoal
      ? [{ id: "goal-1", description: "יתרגל בחירה", category: "תקשורת", status: "not_started" }]
      : [],
  });
}

function renderChecklist(overrides: Partial<React.ComponentProps<typeof GettingStartedChecklist>> = {}) {
  return render(
    <GettingStartedChecklist
      children={[]}
      sessions={[]}
      calendarEvents={[]}
      onChildAdded={vi.fn()}
      onOpenChild={vi.fn()}
      onOpenFirstSession={vi.fn()}
      onScheduleReminder={vi.fn()}
      {...overrides}
    />,
  );
}

describe("GettingStartedChecklist core loop", () => {
  it("does not flash before saved patient, session, and calendar data finish loading", () => {
    const { container } = renderChecklist({ loading: true });
    expect(container.querySelector('[data-testid="getting-started-checklist"]')).toBeNull();
  });

  it("shows one active patient action and the remaining steps as progress only", () => {
    renderChecklist();
    expect(screen.getByText("0 מתוך 4 הושלמו")).toBeTruthy();
    expect(screen.getByTestId("getting-started-step-patient").getAttribute("aria-current")).toBe("step");
    expect(screen.getByRole("button", { name: "הוספת מטופל/ת" })).toBeTruthy();
    expect(screen.queryByTestId("getting-started-open-goal")).toBeNull();
    expect(screen.queryByTestId("getting-started-open-session")).toBeNull();
    expect(screen.queryByTestId("getting-started-open-reminder")).toBeNull();
  });

  it("routes the goal step to the selected patient's record", () => {
    const onOpenChild = vi.fn();
    renderChecklist({ children: [makeChild()], onOpenChild });
    fireEvent.click(screen.getByTestId("getting-started-open-goal"));
    expect(onOpenChild).toHaveBeenCalledWith("checklist-child");
  });

  it("opens QuickSessionLog directly for the first documented session", () => {
    const onOpenFirstSession = vi.fn();
    renderChecklist({ children: [makeChild(true)], onOpenFirstSession });
    expect(screen.getByTestId("getting-started-step-session").getAttribute("aria-current")).toBe("step");
    fireEvent.click(screen.getByTestId("getting-started-open-session"));
    expect(onOpenFirstSession).toHaveBeenCalledWith("checklist-child");
  });

  it("opens a reminder draft in the calendar for the next treatment", () => {
    const onScheduleReminder = vi.fn();
    renderChecklist({
      children: [makeChild(true)],
      sessions: [{ id: "session-1" }],
      onScheduleReminder,
    });
    fireEvent.click(screen.getByTestId("getting-started-open-reminder"));
    expect(onScheduleReminder).toHaveBeenCalledWith("checklist-child");
  });

  it("hides completely after the final step is complete", () => {
    const { container } = renderChecklist({
      children: [makeChild(true)],
      sessions: [{ id: "session-1" }],
      calendarEvents: [{ date: "2099-01-01T09:00:00.000Z" }],
    });
    expect(container.querySelector('[data-testid="getting-started-checklist"]')).toBeNull();
  });
});
