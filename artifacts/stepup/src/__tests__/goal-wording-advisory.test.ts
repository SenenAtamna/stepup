import { describe, expect, it } from "vitest";
import { shouldShowFutureTenseGoalAdvisory } from "@workspace/stepup-catalog/goal-wording";

describe("overarching goal wording advisory", () => {
  it("recognizes common future-tense action verbs with or without a student subject", () => {
    expect(shouldShowFutureTenseGoalAdvisory("ישתתף במשחק קבוצתי")).toBe(true);
    expect(shouldShowFutureTenseGoalAdvisory("התלמיד/ה יבצע/תבצע רצף פעולות")).toBe(true);
    expect(shouldShowFutureTenseGoalAdvisory("הילדה תזהה רגשות")).toBe(true);
  });

  it("does not flag verbal-noun titles or reject empty and non-text values", () => {
    expect(shouldShowFutureTenseGoalAdvisory("קידום השתתפות ותקשורת")).toBe(false);
    expect(shouldShowFutureTenseGoalAdvisory("פיתוח מיומנויות תכנון")).toBe(false);
    expect(shouldShowFutureTenseGoalAdvisory("")).toBe(false);
    expect(shouldShowFutureTenseGoalAdvisory(null)).toBe(false);
  });
});
