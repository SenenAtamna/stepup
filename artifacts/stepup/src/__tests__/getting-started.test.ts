import { describe, expect, it } from "vitest";
import { Child } from "@/lib/models";
import { getGettingStartedSteps } from "@/lib/getting-started";

const makeChild = (overrides: Record<string, unknown> = {}) => new Child({
  id: "child-1",
  name: "מטופל/ת",
  gender: "זכר",
  age: 7,
  therapist_id: "therapist-1",
  created_at: "2026-01-01T00:00:00.000Z",
  yearly_goals: [],
  ...overrides,
});

describe("getting-started checklist progress", () => {
  it("starts with no completed steps and points to adding a first patient", () => {
    expect(getGettingStartedSteps([])).toEqual([
      { id: "patient", complete: false, childId: undefined },
      { id: "profile", complete: false, childId: undefined },
      { id: "goal", complete: false, childId: undefined },
    ]);
  });

  it("counts a partially filled profile and a saved goal without requiring every field", () => {
    const child = makeChild({
      sensory_status: "[question:q1] זקוק/ה לתמיכה",
      yearly_goals: [{ id: "goal-1", description: "יתרגל בחירה", category: "תקשורת", status: "not_started" }],
    });
    expect(getGettingStartedSteps([child])).toEqual([
      { id: "patient", complete: true, childId: "child-1" },
      { id: "profile", complete: true, childId: "child-1" },
      { id: "goal", complete: true, childId: "child-1" },
    ]);
  });

  it("routes incomplete steps to an existing child with the relevant unfinished work", () => {
    const first = makeChild({ id: "first" });
    const second = makeChild({
      id: "second",
      strengths: "נהנה/ית ממשחקי תנועה",
    });
    expect(getGettingStartedSteps([first, second])).toEqual([
      { id: "patient", complete: true, childId: "first" },
      { id: "profile", complete: true, childId: "second" },
      { id: "goal", complete: false, childId: "second" },
    ]);
  });
});
