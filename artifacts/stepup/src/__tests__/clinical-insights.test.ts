import { describe, expect, it } from "vitest";
import { analyzeClinicalTrend } from "@/components/ClinicalInsights";

const metricSession = (date: string, value: string) => ({
  date,
  observations: `**שיתוף פעולה:** ${value}`,
});

describe("analyzeClinicalTrend", () => {
  it("sorts chronologically, drops missing values before the six-item window, and reports the evidence range", () => {
    const result = analyzeClinicalTrend([
      metricSession("2026-05-04", "מצוין"),
      metricSession("2026-05-03", "מצוין"),
      metricSession("2026-05-02", "נמוך"),
      metricSession("2026-05-01", "נמוך"),
      metricSession("2026-05-08", "לא צוין"),
      metricSession("2026-05-07", "לא ידוע"),
      metricSession("2026-05-06", ""),
    ], "שיתוף פעולה");

    expect(result).toEqual({
      type: "improvement",
      text: "שיפור במדד שיתוף פעולה",
      sampleCount: 4,
      dateRange: expect.stringMatching(/1 במאי–4 במאי/),
    });
  });

  it("requires at least four valid metric observations", () => {
    expect(analyzeClinicalTrend([
      metricSession("2026-05-01", "נמוך"),
      metricSession("2026-05-02", "נמוך"),
      metricSession("2026-05-03", "מצוין"),
      metricSession("2026-05-04", "לא צוין"),
    ], "שיתוף פעולה")).toBeNull();
  });

  it("does not infer a trend across a large gap in documented evidence", () => {
    expect(analyzeClinicalTrend([
      metricSession("2026-01-01", "נמוך"),
      metricSession("2026-01-02", "נמוך"),
      metricSession("2026-06-01", "מצוין"),
      metricSession("2026-06-02", "מצוין"),
    ], "שיתוף פעולה")).toBeNull();
  });
});
