import { describe, expect, it } from "vitest";
import {
  countUniqueDocumentedSessions,
  normalizeAdaptiveSessionEvidence,
  reconcileProgressAlerts,
} from "../src/lib/clinical-session-evidence";
import {
  buildParentSnapshotPrompt,
  buildProgressPrompt,
} from "../src/routes/smart-content/engine";

const child = {
  name: "בדיקה",
  gender: "נקבה",
  age: 7,
  yearly_goals: [{ id: "goal-1", description: "מטרה לבדיקה", status: "in_progress" }],
};

describe("clinical session evidence", () => {
  it("counts unique documented sessions and excludes empty session placeholders", () => {
    expect(countUniqueDocumentedSessions([
      { id: "session-1", observations: "נרשם תיעוד" },
      { id: "empty-session", observations: "", form_data: { profession: "גננת" } },
    ], [
      { id: "step-1", status: "completed", linked_private_session_id: "session-1" },
      { id: "step-2", status: "completed", linked_private_session_id: "session-2" },
      { id: "step-3", status: "planned", linked_private_session_id: "session-3" },
    ])).toBe(2);
  });

  it("normalizes completed adaptive evidence with linked session dates", () => {
    const evidence = normalizeAdaptiveSessionEvidence([{
      id: "step-1",
      status: "completed",
      linked_private_session_id: "session-1",
      goal_id: "goal-1",
      goal_title: "מטרה לבדיקה",
      outcome: "needs_more_practice",
      actual_support_level: "partial",
      completed_at: "2026-11-18T12:00:00.000Z",
      therapist_note: "תיעוד",
    }], new Map([["session-1", "2026-11-17T12:00:00.000Z"]]));
    expect(evidence[0]).toMatchObject({
      sessionId: "session-1",
      goalId: "goal-1",
      outcome: "needs_more_practice",
      actualSupportLevel: "partial",
      date: "2026-11-17T12:00:00.000Z",
    });
  });

  it("removes ungrounded broad progress and stagnation alerts", () => {
    const result = reconcileProgressAlerts([
      { type: "progress", severity: "info", message: "התקדמות כללית" },
      { type: "stagnation", severity: "critical", message: "אין התקדמות כללית" },
    ], new Set(["goal-1"]));
    expect(result.mixedEvidence).toBe(false);
    expect(result.alerts).toEqual([]);
  });

  it("keeps progress and stagnation only when tied to different approved goals", () => {
    const result = reconcileProgressAlerts([
      { type: "progress", severity: "info", message: "התקדמות", related_goal_id: "goal-1" },
      { type: "stagnation", severity: "warning", message: "נדרשת בדיקה", related_goal_id: "goal-2" },
    ], new Set(["goal-1", "goal-2"]));
    expect(result.mixedEvidence).toBe(true);
    expect(result.alerts).toHaveLength(2);
  });

  it("grounds progress and parent prompts in structured adaptive evidence and session limits", () => {
    const adaptiveSessions = [{
      id: "step-1",
      sessionId: "session-1",
      goalId: "goal-1",
      goalTitle: "מטרה לבדיקה",
      outcome: "needs_more_practice" as const,
      actualSupportLevel: "partial" as const,
      date: "2026-11-17",
      therapistNote: "נדרש תרגול",
    }];
    const progressPrompt = buildProgressPrompt(child, "גננת", [{
      id: "session-1",
      date: "2026-11-17",
      observations: "תיעוד מפגש",
    }], undefined, undefined, undefined, undefined, {
      documentedSessionCount: 1,
      adaptiveSessions,
    });
    expect(progressPrompt).toContain("LIMITED SESSION EVIDENCE");
    expect(progressPrompt).toContain("do not count these as additional sessions");
    expect(progressPrompt).toContain("נדרש תרגול נוסף");
    expect(progressPrompt).toContain("goal-1");
    expect(progressPrompt).not.toContain("Compare to previous report recommendations");
    expect(progressPrompt).not.toContain("Identify 2-3 trends");

    const parentPrompt = buildParentSnapshotPrompt(child, "גננת", [{
      id: "session-1",
      date: "2026-11-17",
      observations: "תיעוד מפגש",
    }], undefined, { documentedSessionCount: 1, adaptiveSessions });
    expect(parentPrompt).toContain("LIMITED SESSION EVIDENCE");
    expect(parentPrompt).toContain("נדרש תרגול נוסף");
    expect(parentPrompt).toContain("no claim about a long-term trend");
  });
});
