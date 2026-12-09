import { describe, expect, it } from "vitest";
import type { AIInsight, AIReport } from "@/hooks/use-ai-reports";
import { getProgressPanelState } from "@/lib/progress-panel-state";

const report = (createdAt: string, overallStatus: string, kind?: string): AIReport => ({
  id: `report-${createdAt}`,
  child_id: "child-1",
  therapist_id: "therapist-1",
  type: "progress",
  title: "דוח",
  content: { overall_status: overallStatus, ...(kind ? { kind } : {}) },
  ai_model: "test",
  created_at: createdAt,
  is_read: true,
});

const insight = (createdAt: string, severity: AIInsight["severity"]): AIInsight => ({
  id: `insight-${createdAt}`,
  child_id: "child-1",
  insight_type: "suggestion",
  message: "התראה",
  severity,
  is_read: false,
  created_at: createdAt,
});

describe("AI progress panel state", () => {
  it("does not infer good progress when there is no progress report", () => {
    const state = getProgressPanelState([], [insight("2026-11-20T10:00:00Z", "warning")], 5, false);
    expect(state.status).toBe("neutral");
    expect(state.activeInsights).toEqual([]);
  });

  it("keeps the status neutral below three sessions even after a good report", () => {
    const state = getProgressPanelState([
      report("2026-11-20T10:00:00Z", "good"),
    ], [], 2, false);
    expect(state.status).toBe("neutral");
  });

  it("shows only insights created with the latest progress analysis", () => {
    const state = getProgressPanelState([
      report("2026-11-20T10:00:00Z", "good"),
    ], [
      insight("2026-11-19T10:00:00Z", "critical"),
      insight("2026-11-20T10:00:00Z", "warning"),
    ], 3, false);
    expect(state.activeInsights.map((item) => item.severity)).toEqual(["warning"]);
    expect(state.status).toBe("warning");
  });

  it("does not treat a parent update as a progress analysis", () => {
    const state = getProgressPanelState([
      report("2026-11-20T10:00:00Z", "good", "parent_snapshot"),
    ], [], 4, false);
    expect(state.latestProgressReport).toBeUndefined();
    expect(state.status).toBe("neutral");
  });
});
