// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GoalBankDialog from "@/components/GoalBankDialog";

const { queryGoals, querySessions } = vi.hoisted(() => ({
  queryGoals: vi.fn(),
  querySessions: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: vi.fn((table: string) => ({
      select: vi.fn(() => ({
        in: vi.fn(() => table === "goal_bank" ? queryGoals() : Promise.resolve({ data: [], error: null })),
        eq: vi.fn(() => ({
          order: vi.fn(() => ({
            limit: vi.fn(() => querySessions()),
          })),
        })),
      })),
    })),
  },
}));

afterEach(cleanup);

beforeEach(() => {
  queryGoals.mockResolvedValue({
    data: [{
      id: "goal-1",
      profession: "קלינאות תקשורת",
      category: "דיבור ומבנה",
      base_goal: "שיפור מובנות הדיבור בשיח ספונטני",
      age_min: 4,
      age_max: 7,
      indicators: ["יובן ב־4 מתוך 5 הזדמנויות"],
      strategies: ["חזרה והרחבה"],
    }],
    error: null,
  });
  querySessions.mockResolvedValue({ data: [], error: null });
});

describe("GoalBankDialog", () => {
  it("shows only approved goals and their recommendation reasons", async () => {
    render(<GoalBankDialog onSelect={vi.fn()} profession="קלינאית תקשורת" age={5} />);

    const openButton = await screen.findByRole("button", { name: "בחירת מטרות מאושרות" });
    fireEvent.click(openButton);

    expect((await screen.findByTestId("button-select-approved-goal-recommended-goal-1")).textContent)
      .toContain("שיפור מובנות הדיבור בשיח ספונטני");
    expect(screen.getByTestId("button-select-approved-goal-recommended-goal-1").textContent)
      .toContain("דיבור ומבנה");
  });

  it("returns the approved selection with its configured environment and metric", async () => {
    const onSelect = vi.fn();
    render(<GoalBankDialog onSelect={onSelect} profession="קלינאית תקשורת" age={5} />);

    fireEvent.click(await screen.findByRole("button", { name: "בחירת מטרות מאושרות" }));
    fireEvent.click(await screen.findByTestId("button-select-approved-goal-recommended-goal-1"));
    fireEvent.change(screen.getByTestId("select-goal-environment"), { target: { value: "therapy_session" } });
    fireEvent.click(screen.getByTestId("button-confirm-unified-goal-selection"));

    await waitFor(() => expect(onSelect).toHaveBeenCalledTimes(1));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({
      profession: "קלינאות תקשורת",
      environmentId: "therapy_session",
      environmentLabel: "מפגש טיפולי",
      successIndicator: "יובן ב־4 מתוך 5 הזדמנויות",
      timeline: "עד הערכת אמצע שנה (ינואר 2027)",
    }));
  });

  it("does not let a goal without an approved metric be added", async () => {
    queryGoals.mockResolvedValueOnce({
      data: [{
        id: "goal-without-measure",
        profession: "קלינאות תקשורת",
        category: "דיבור ומבנה",
        base_goal: "מטרה ללא מדד מאושר",
        age_min: 4,
        age_max: 7,
        indicators: [],
        strategies: [],
      }],
      error: null,
    });
    const onSelect = vi.fn();
    render(<GoalBankDialog onSelect={onSelect} profession="קלינאות תקשורת" age={5} />);

    fireEvent.click(await screen.findByRole("button", { name: "בחירת מטרות מאושרות" }));
    fireEvent.click(await screen.findByTestId("button-select-approved-goal-recommended-goal-without-measure"));
    fireEvent.change(screen.getByTestId("select-goal-environment"), { target: { value: "therapy_session" } });
    const addButton = screen.getByTestId("button-confirm-unified-goal-selection") as HTMLButtonElement;
    expect(addButton.disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toContain("אין למטרה מדד הצלחה מאושר");
    fireEvent.click(addButton);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("does not load or substitute goals when age is missing", () => {
    render(<GoalBankDialog onSelect={vi.fn()} profession="קלינאית תקשורת" />);

    expect(screen.getByTestId("goal-bank-load-message").textContent).toContain("נדרשים מקצוע וגיל");
    expect(screen.getByTestId("button-open-unified-goal-selection").hasAttribute("disabled")).toBe(true);
  });
});
