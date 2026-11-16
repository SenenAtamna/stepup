// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgreedGoalPicker } from "@/components/AgreedGoalPicker";
import { AgreedGoalsSummary } from "@/components/AgreedGoalsSummary";
import { normalizeAgreedGoals } from "@/lib/agreed-goals";

afterEach(cleanup);

describe("agreed goals", () => {
  it("shows the approved goal, profession, environment, and shortened indicator", () => {
    const goals = normalizeAgreedGoals([{
      id: "goal-1",
      description: "ישתתף במפגש קבוצתי",
      profession: "גננת",
      environment: "מפגש קבוצתי",
      successIndicator: "ב־4 מתוך 5 הזדמנויות, במשך שלושה שבועות רצופים, ללא תזכורת",
      sourceLabel: "תל״א אקולוגית",
    }]);

    render(<AgreedGoalsSummary goals={goals} />);

    expect(screen.getByText("המטרות המוסכמות לתקופה הנוכחית")).toBeTruthy();
    expect(screen.getByText("ישתתף במפגש קבוצתי")).toBeTruthy();
    expect(screen.getByText("גננת")).toBeTruthy();
    expect(screen.getByText("מפגש קבוצתי")).toBeTruthy();
    expect(screen.getByText("תל״א אקולוגית")).toBeTruthy();
    expect(screen.getByText(/ב־4 מתוך 5 הזדמנויות/)).toBeTruthy();
  });

  it("shows a clear default status and opens a quick record for that goal", () => {
    const onQuickRecordGoal = vi.fn();
    const goals = normalizeAgreedGoals([{
      id: "goal-quick-record",
      description: "יבקש עזרה בזמן פעילות",
      profession: "קלינאית תקשורת",
    }]);

    render(
      <AgreedGoalsSummary
        goals={goals}
        onQuickRecordGoal={onQuickRecordGoal}
      />,
    );

    expect(screen.getByText("טרם החל")).toBeTruthy();
    expect(screen.getAllByText("טרם החל")).toHaveLength(1);
    expect(screen.getByTestId("button-quick-record-goal-goal-quick-record").className)
      .toMatch(/min-h-11/);
    fireEvent.click(screen.getByTestId("button-quick-record-goal-goal-quick-record"));
    expect(onQuickRecordGoal).toHaveBeenCalledWith(goals[0]);
  });

  it("lets the user mark and unmark an agreed goal with one press", () => {
    const onToggle = vi.fn();
    const goals = normalizeAgreedGoals([{
      id: "goal-2",
      description: "יבקש עזרה בזמן פעילות",
      profession: "קלינאית תקשורת",
      environment: "משחק חופשי",
    }]);
    render(<AgreedGoalPicker goals={goals} selectedIds={[]} onToggle={onToggle} />);

    const chip = screen.getByRole("button", { name: /סמן: יבקש עזרה בזמן פעילות/ });
    fireEvent.click(chip);

    expect(onToggle).toHaveBeenCalledWith("goal-2");
  });
});
