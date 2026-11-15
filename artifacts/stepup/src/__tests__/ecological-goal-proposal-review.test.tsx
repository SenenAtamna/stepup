// @vitest-environment jsdom
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GoalsEditor } from "../../../../lib/stepup-catalog/src/ecological/GoalsEditor";

const candidate = {
  id: "approved-ot-goal",
  profession: "occupational_therapist",
  domainId: "transitions",
  domainLabel: "עצמאות במעברים",
  goal: "ישלים מעבר בין פעילויות בעזרת רמז חזותי",
  activity: "הכנה חזותית",
  materials: "לוח חזותי",
  adaptations: ["הפחתת עומס"],
  source: "approved-json",
  ageMin: 3,
  ageMax: 9,
  evidenceContributionIds: [],
};
const objectiveCandidate = {
  ...candidate,
  id: "approved-ot-short-objective",
  goal: "יתחיל במעבר לאחר הצגת רמז חזותי",
};

describe("ecological goal proposal review", () => {
  it("adds only an exact approved-JSON goal to the manager's draft after selection", () => {
    const onChange = vi.fn();
    render(
      <GoalsEditor
        candidates={[candidate, objectiveCandidate]}
        goals={[]}
        environments={[{ id: "transitions", label: "מעברים" }]}
        overarchingGoals={[]}
        childAge={5}
        settingType="special_ed_kindergarten"
        goalProposals={[
          {
            id: "proposal-approved",
            planId: "individual-plan",
            schoolYear: "2026–2027",
            period: "beginning",
            profession: "ריפוי בעיסוק",
            therapistName: "מטפלת",
            description: candidate.goal,
            category: candidate.domainLabel,
            environmentLabel: "מעברים",
            objectives: [objectiveCandidate.goal],
            indicators: "ב־4 מתוך 5 הזדמנויות",
            strategies: "הכנה חזותית",
            accommodations: [],
            timeline: "עד אמצע שנה",
          },
          {
            id: "proposal-incomplete",
            planId: "individual-plan",
            schoolYear: "2026–2027",
            period: "beginning",
            profession: "ריפוי בעיסוק",
            therapistName: "מטפלת",
            description: candidate.goal,
            category: candidate.domainLabel,
            objectives: [],
            indicators: "",
            strategies: "",
            accommodations: [],
            timeline: "",
          },
          {
            id: "proposal-unapproved",
            planId: "individual-plan",
            schoolYear: "2026–2027",
            period: "beginning",
            profession: "ריפוי בעיסוק",
            therapistName: "מטפלת",
            description: "מטרה שנוסחה מחדש ואינה במאגר",
            category: candidate.domainLabel,
            objectives: [],
            indicators: "",
            strategies: "",
            accommodations: [],
            timeline: "",
          },
        ]}
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByText("הצעות ממטרות אישיות לבדיקה"));
    const unapprovedButton = screen.getByTestId("button-review-eco-goal-proposal-proposal-unapproved") as HTMLButtonElement;
    const incompleteButton = screen.getByTestId("button-review-eco-goal-proposal-proposal-incomplete") as HTMLButtonElement;
    expect(unapprovedButton.disabled).toBe(true);
    expect(incompleteButton.disabled).toBe(true);
    fireEvent.click(screen.getByTestId("button-review-eco-goal-proposal-proposal-approved"));
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({
        candidateId: candidate.id,
        evaluation: "ב־4 מתוך 5 הזדמנויות",
        environmentIds: ["transitions"],
        timeline: "עד אמצע שנה",
        objectives: [expect.objectContaining({ candidateId: objectiveCandidate.id })],
      }),
    ]);
  });
});
