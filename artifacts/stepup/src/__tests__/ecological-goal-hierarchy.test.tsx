// @vitest-environment jsdom
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GoalsEditor } from "../../../../lib/stepup-catalog/src/ecological/GoalsEditor";

const professionalGoal = {
  id: "kindergarten-professional-goal",
  profession: "kindergarten_teacher",
  domainId: "kt_goal_01",
  domainLabel: "השתתפות במפגש ולמידה בקבוצה",
  goal: "ישתתף במפגש קבוצתי קצר בגן",
  activity: "מטרה שנתית",
  materials: "",
  adaptations: [],
  objectives: ["יישב במקום המוסכם במעגל המפגש במשך 5 דקות."],
  indicators: ["ב־4 מתוך 5 מפגשים, ישתתף במשך 5 דקות."],
  strategies: [],
  source: "approved-json",
  ageMin: 3,
  ageMax: 6,
  evidenceContributionIds: [],
};
const shortTermObjective = {
  ...professionalGoal,
  id: "kindergarten-short-objective",
  goal: professionalGoal.objectives[0],
  activity: "יעד 1",
  objectives: undefined,
  indicators: ["ב־4 מתוך 5 מפגשים, יישב במעגל במשך 5 דקות."],
};

describe("ecological professional goal hierarchy", () => {
  it("selects and saves an approved short-term objective under its professional goal", () => {
    const onChange = vi.fn();
    render(
      <GoalsEditor
        candidates={[professionalGoal, shortTermObjective]}
        goals={[]}
        environments={[{ id: "group_meeting", label: "מפגש קבוצתי" }]}
        overarchingGoals={[]}
        childAge={5}
        settingType="special_ed_kindergarten"
        onChange={onChange}
      />,
    );

    expect(screen.getByText("המלצות מועמדות (1)")).toBeTruthy();
    fireEvent.click(screen.getByTestId("button-open-unified-goal-selection"));
    expect(screen.getByTestId("button-select-approved-goal-recommended-kindergarten-professional-goal")).toBeTruthy();
    expect(screen.queryByTestId("button-select-approved-goal-recommended-kindergarten-short-objective")).toBeNull();

    fireEvent.click(screen.getByTestId("button-select-approved-goal-recommended-kindergarten-professional-goal"));
    fireEvent.click(screen.getByTestId("checkbox-unified-objective-kindergarten-professional-goal-0"));
    fireEvent.change(screen.getByTestId("select-goal-environment"), { target: { value: "group_meeting" } });
    fireEvent.click(screen.getByTestId("button-confirm-unified-goal-selection"));

    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({
        candidateId: professionalGoal.id,
        evaluation: professionalGoal.indicators[0],
        objectives: [{
          candidateId: shortTermObjective.id,
          timeline: expect.any(String),
          evaluation: shortTermObjective.indicators[0],
        }],
      }),
    ]);
  });
});
