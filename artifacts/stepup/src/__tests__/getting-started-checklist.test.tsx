// @vitest-environment jsdom
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import GettingStartedChecklist from "@/components/GettingStartedChecklist";
import { Child } from "@/lib/models";

function makeChild(): Child {
  return new Child({
    id: "checklist-child",
    name: "מטופל/ת",
    gender: "זכר",
    age: 7,
    therapist_id: "therapist-1",
    created_at: "2026-01-01T00:00:00.000Z",
    yearly_goals: [],
  });
}

describe("GettingStartedChecklist", () => {
  it("does not flash before saved patient data finishes loading", () => {
    const { container } = render(
      <GettingStartedChecklist
        children={[]}
        loading
        onChildAdded={vi.fn()}
        onOpenChild={vi.fn()}
      />,
    );

    expect(container.querySelector('[data-testid="getting-started-checklist"]')).toBeNull();
  });

  it("shows saved progress and opens the patient profile for the next step", () => {
    const onOpenChild = vi.fn();
    render(
      <GettingStartedChecklist
        children={[makeChild()]}
        onChildAdded={vi.fn()}
        onOpenChild={onOpenChild}
      />,
    );

    expect(screen.getByText("1 מתוך 3 הושלמו")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "פתיחת פרופיל" }));
    expect(onOpenChild).toHaveBeenCalledWith("checklist-child");
  });

  it("hides after all three steps are complete", () => {
    const child = makeChild();
    child.sensoryNotes = "מידע שנשמר בפרופיל";
    child.yearlyGoals = [{
      id: "goal-1",
      description: "יתרגל/תתרגל בחירה",
      category: "תקשורת",
      status: "not_started",
    }];
    const { container } = render(
      <GettingStartedChecklist
        children={[child]}
        onChildAdded={vi.fn()}
        onOpenChild={vi.fn()}
      />,
    );

    expect(container.querySelector('[data-testid="getting-started-checklist"]')).toBeNull();
  });
});
