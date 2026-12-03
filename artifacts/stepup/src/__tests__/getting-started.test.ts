import { describe, expect, it } from "vitest";
import { Child } from "@/lib/models";
import {
  getGettingStartedSteps,
  getMinutesToFirstSession,
} from "@/lib/getting-started";

const now = new Date("2026-12-01T12:00:00.000Z");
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

describe("getting-started core loop", () => {
  it("returns the four core steps and points first to adding a patient", () => {
    expect(getGettingStartedSteps([], [], [], now)).toEqual([
      { id: "patient", complete: false, childId: undefined },
      { id: "goal", complete: false, childId: undefined },
      { id: "session", complete: false, childId: undefined },
      { id: "reminder", complete: false, childId: undefined },
    ]);
  });

  it("advances the next incomplete action from patient to goal, session, and calendar", () => {
    const patient = makeChild();
    const child = makeChild({
      yearly_goals: [{ id: "goal-1", description: "יתרגל בחירה", category: "תקשורת", status: "not_started" }],
    });
    const justAdded = getGettingStartedSteps([patient], [], [], now);
    expect(justAdded.find((step) => !step.complete)?.id).toBe("goal");

    const goalSelected = getGettingStartedSteps([child], [], [], now);
    expect(goalSelected.find((step) => !step.complete)?.id).toBe("session");

    const firstSessionRecorded = getGettingStartedSteps(
      [child],
      [{ id: "session-1", created_at: "2026-12-01T10:00:00.000Z" }],
      [],
      now,
    );
    expect(firstSessionRecorded.find((step) => !step.complete)?.id).toBe("reminder");

    const allDone = getGettingStartedSteps(
      [child],
      [{ id: "session-1", created_at: "2026-12-01T10:00:00.000Z" }],
      [{ date: "2026-12-02T09:00:00.000Z" }],
      now,
    );
    expect(allDone.every((step) => step.complete)).toBe(true);
  });

  it("does not count an expired or malformed calendar event as a scheduled reminder", () => {
    const child = makeChild();
    const steps = getGettingStartedSteps(
      [child],
      [{ id: "session-1" }],
      [{ date: "2026-11-30T09:00:00.000Z" }, { date: "invalid" }],
      now,
    );
    expect(steps.find((step) => step.id === "reminder")?.complete).toBe(false);
  });
});

describe("time to first documented session", () => {
  it("returns elapsed minutes without including record identifiers", () => {
    expect(getMinutesToFirstSession(
      "2026-12-01T09:00:00.000Z",
      "2026-12-01T10:45:00.000Z",
    )).toBe(105);
  });

  it("returns null for missing or invalid timestamps", () => {
    expect(getMinutesToFirstSession(null, "2026-12-01T10:00:00.000Z")).toBeNull();
    expect(getMinutesToFirstSession("invalid", "2026-12-01T10:00:00.000Z")).toBeNull();
    expect(getMinutesToFirstSession("2026-12-01T10:00:00.000Z", "2026-12-01T09:00:00.000Z")).toBeNull();
  });
});
