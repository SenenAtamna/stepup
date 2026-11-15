// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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

  it("shows the approved kindergarten wording and paired short-term measures in early-childhood settings", async () => {
    queryGoals.mockResolvedValueOnce({
      data: [{
        id: "early-childhood-goal",
        profession: "קלינאית תקשורת",
        category: "cognitive",
        category_he: "תקשורת בשגרות הגן",
        base_goal: "שיפור אוצר מילים וביטוי מילולי",
        goal_he: "הרחבת אוצר מילים והבעה בשגרות הגן",
        age_min: 3,
        age_max: 6,
        short_term_objectives: [
          {
            objective: "יביע בחירה בין שתי פעילויות בגן.",
            success_indicator: "ב־4 מתוך 5 הזדמנויות, יביע בחירה בדרך מוסכמת עד ינואר 2027.",
          },
        ],
        indicators: [],
        strategies: [],
      }],
      error: null,
    });
    render(
      <GoalBankDialog
        onSelect={vi.fn()}
        profession="קלינאית תקשורת"
        age={5}
        settingType="special_ed_kindergarten"
      />,
    );

    fireEvent.click(await screen.findByRole("button", { name: "בחירת מטרות מאושרות" }));
    const goalButton = await screen.findByTestId("button-select-approved-goal-recommended-early-childhood-goal");
    expect(goalButton.textContent).toContain("הרחבת אוצר מילים והבעה בשגרות הגן");
    expect(goalButton.textContent).toContain("תקשורת בשגרות הגן");
    expect(goalButton.textContent).not.toContain("שיפור אוצר מילים וביטוי מילולי");

    fireEvent.click(goalButton);
    expect(screen.getByText("יביע בחירה בין שתי פעילויות בגן.")).toBeTruthy();
    expect(screen.getByText(/מדד הצלחה: ב־4 מתוך 5 הזדמנויות/)).toBeTruthy();
  });

  it("blocks a database goal when no approved short-term objective exists", async () => {
    const onSelect = vi.fn();
    render(<GoalBankDialog onSelect={onSelect} profession="קלינאית תקשורת" age={5} />);

    fireEvent.click(await screen.findByRole("button", { name: "בחירת מטרות מאושרות" }));
    fireEvent.click(await screen.findByTestId("button-select-approved-goal-recommended-goal-1"));
    fireEvent.change(screen.getByTestId("select-goal-environment"), { target: { value: "therapy_session" } });
    const addButton = screen.getByTestId("button-confirm-unified-goal-selection") as HTMLButtonElement;
    expect(addButton.disabled).toBe(true);
    expect(screen.getByText(/אין למטרה יעד קצר מאושר/)).toBeTruthy();
    fireEvent.click(addButton);
    expect(onSelect).not.toHaveBeenCalled();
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
    expect(screen.getByText(/אין למטרה מדד הצלחה מאושר/)).toBeTruthy();
    fireEvent.click(addButton);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("finds the saved special-education goals under the educator label and blocks missing objectives", async () => {
    queryGoals.mockResolvedValueOnce({
      data: [{
        id: "teacher-goal-1",
        profession: "מחנך",
        category: "השתתפות בלמידה",
        base_goal: "השתתפות בפעילות לימודית",
        age_min: 5,
        age_max: 6,
        indicators: ["ב־4 מתוך 5 הזדמנויות"],
        strategies: [],
      }],
      error: null,
    });
    const onSelect = vi.fn();
    render(<GoalBankDialog onSelect={onSelect} profession="חינוך מיוחד" age={6} />);

    fireEvent.click(await screen.findByRole("button", { name: "בחירת מטרות מאושרות" }));
    fireEvent.click(await screen.findByTestId("button-select-approved-goal-recommended-teacher-goal-1"));

    expect((screen.getByTestId("button-confirm-unified-goal-selection") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/אין למטרה יעד קצר מאושר/)).toBeTruthy();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it.each([3, 6])("shows five approved kindergarten recommendations at age %s", async (age) => {
    const onSelect = vi.fn();
    render(<GoalBankDialog onSelect={onSelect} profession="גננת" age={age} settingType="special_ed_kindergarten" />);

    fireEvent.click(await screen.findByRole("button", { name: "בחירת מטרות מאושרות" }));

    const recommendations = screen.getAllByTestId(/^button-select-approved-goal-recommended-/);
    expect(recommendations).toHaveLength(5);
    fireEvent.click(recommendations[0]);

    const environment = screen.getByTestId("select-goal-environment") as HTMLSelectElement;
    if (!environment.value) {
      fireEvent.change(environment, { target: { value: environment.options[1].value } });
    }
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    const addButton = screen.getByTestId("button-confirm-unified-goal-selection") as HTMLButtonElement;
    expect(addButton.disabled).toBe(false);
    fireEvent.click(addButton);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({
      objectives: expect.arrayContaining([expect.any(String)]),
      successIndicator: expect.any(String),
    }));
  });

  it("does not load or substitute goals when age is missing", () => {
    render(<GoalBankDialog onSelect={vi.fn()} profession="קלינאית תקשורת" />);

    expect(screen.getByTestId("goal-bank-load-message").textContent).toContain("נדרשים מקצוע וגיל");
    expect(screen.getByTestId("button-open-unified-goal-selection").hasAttribute("disabled")).toBe(true);
  });
});
