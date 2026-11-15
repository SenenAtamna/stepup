import { describe, expect, it } from "vitest";
import {
  getLibraryProfessionGoalBank,
} from "../src/routes/smart-content/library";
import { buildIEPPrompt } from "../src/routes/smart-content/engine";

describe("approved kindergarten teacher goal bank", () => {
  it("keeps the ten approved goals separate and filters them to ages three through six", () => {
    const atMinimumAge = getLibraryProfessionGoalBank("kindergarten_teacher", 3);
    const atMaximumAge = getLibraryProfessionGoalBank("גננת", 6);

    expect(atMinimumAge).toHaveLength(10);
    expect(atMaximumAge).toHaveLength(10);
    expect(getLibraryProfessionGoalBank("גננת", 2)).toEqual([]);
    expect(getLibraryProfessionGoalBank("גננת", 7)).toEqual([]);
    expect(getLibraryProfessionGoalBank("ריפוי בעיסוק", 5)).toBeNull();
    expect(new Set(atMinimumAge?.map((goal) => goal.id)).size).toBe(10);
    expect(atMinimumAge?.every((goal) => goal.profession === "גננת")).toBe(true);
    expect(atMinimumAge?.filter((goal) => goal.id !== "kt_goal_08")).toHaveLength(9);
    expect(atMinimumAge?.filter((goal) => goal.id !== "kt_goal_08")
      .every((goal) => goal.indicators.some((indicator) => indicator.includes("עד הערכת אמצע שנה"))))
      .toBe(true);
  });

  it("uses only individually approved source details in a kindergarten IEP prompt", () => {
    const bank = getLibraryProfessionGoalBank("kindergarten_teacher", 5)!;
    const selectedGoal = bank[0];
    const unselectedGoal = bank[1];
    const prompt = buildIEPPrompt(
      {
        name: "ילד",
        age: 5,
        gender: "זכר",
        diagnosis: "",
        background: "",
        strengths: "",
        adaptations: "",
      } as any,
      "kindergarten_teacher",
      bank as any,
      undefined,
      undefined,
      undefined,
      undefined,
      [selectedGoal.base_goal],
    );

    expect(prompt).toContain(selectedGoal.base_goal);
    expect(prompt).toContain(selectedGoal.objectives[0]);
    expect(prompt).toContain(selectedGoal.accommodations[0]);
    expect(prompt).toContain(selectedGoal.timeline);
    expect(prompt).not.toContain(unselectedGoal.base_goal);
    expect(prompt).toContain("Never create or automatically link a child-level overarching goal");
  });

  it("requires therapist approval instead of selecting kindergarten goals automatically", () => {
    const bank = getLibraryProfessionGoalBank("גננת", 5)!;
    const prompt = buildIEPPrompt(
      {
        name: "ילד",
        age: 5,
        gender: "זכר",
        diagnosis: "",
        background: "",
        strengths: "",
        adaptations: "",
      } as any,
      "גננת",
      bank as any,
      undefined,
      undefined,
      undefined,
      undefined,
      [],
    );

    expect(prompt).toContain("Return an empty \"goals\" array");
  });
});
