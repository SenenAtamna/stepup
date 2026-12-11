import { describe, expect, it } from "vitest";
import {
  getChartMetricValueDetails,
  getUnknownSessionChartMetrics,
  replaceSessionChartMetricValue,
  SESSION_CHART_METRICS,
} from "./clinical-metrics";

describe("mobile clinical chart metrics", () => {
  it("keeps unknown saved text outside recognized scores", () => {
    const cooperation = SESSION_CHART_METRICS[0];
    expect(getChartMetricValueDetails("**שיתוף פעולה:** ערך לא מוכר", cooperation)).toEqual({
      value: null,
      status: "unknown",
      savedValue: "ערך לא מוכר",
    });
  });

  it("lists unknown values with their source date and lock state", () => {
    expect(getUnknownSessionChartMetrics([
      {
        id: "session-1",
        date: "2026-08-24",
        observations: "**שיתוף פעולה:** ערך ישן",
        is_locked: true,
      },
      {
        id: "session-2",
        date: "2026-08-25",
        observations: "**מיקוד וריכוז:** ערך ישן",
        is_locked: false,
      },
    ])).toEqual([
      {
        sessionId: "session-1",
        date: "2026-08-24",
        metricLabel: "שיתוף פעולה",
        value: "ערך ישן",
        isLocked: true,
      },
      {
        sessionId: "session-2",
        date: "2026-08-25",
        metricLabel: "מיקוד וריכוז",
        value: "ערך ישן",
        isLocked: false,
      },
    ]);
  });

  it("replaces only the selected metric and preserves other unknown text", () => {
    const updated = replaceSessionChartMetricValue(
      [
        "תצפית של המטפל",
        "**שיתוף פעולה:** ערך ישן",
        "**מיקוד וריכוז:** ערך אחר לא מוכר",
      ].join("\n"),
      "שיתוף פעולה",
      "טוב",
    );
    expect(updated).toBe([
      "תצפית של המטפל",
      "**שיתוף פעולה:** טוב",
      "**מיקוד וריכוז:** ערך אחר לא מוכר",
    ].join("\n"));
    expect(getChartMetricValueDetails(updated, SESSION_CHART_METRICS[0])).toMatchObject({
      value: 3,
      status: "valid",
      savedValue: "טוב",
    });
    expect(getChartMetricValueDetails(updated, SESSION_CHART_METRICS[1])).toMatchObject({
      value: null,
      status: "unknown",
      savedValue: "ערך אחר לא מוכר",
    });
  });

  it("excludes missing values instead of treating them as scores", () => {
    expect(getChartMetricValueDetails("**שיתוף פעולה:** לא צוין", SESSION_CHART_METRICS[0])).toEqual({
      value: null,
      status: "missing",
    });
  });
});
