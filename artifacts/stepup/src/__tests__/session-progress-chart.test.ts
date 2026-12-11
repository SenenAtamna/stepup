import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import SessionProgressChart, {
  buildSessionProgressData,
  getInsufficientProgressMetrics,
  getRenderableProgressMetrics,
} from "@/components/SessionProgressChart";
import { analyzeClinicalTrend } from "@/components/ClinicalInsights";
import {
  getMetricSeriesSummary,
  getMetricValue,
  getMetricValueDetails,
  getUnknownSessionMetricValues,
} from "@/utils/metrics";

describe("session progress chart data", () => {
  it("sorts sessions chronologically and keeps missing metrics as gaps", () => {
    const data = buildSessionProgressData([
      { date: "2026-08-25T10:00:00Z", observations: "**שיתוף פעולה:** לא צוין" },
      { date: "2026-08-23T10:00:00Z", observations: "**שיתוף פעולה:** מצוין" },
    ]);
    expect(data.map((point) => point.date)).toHaveLength(2);
    expect(data[0]["שיתוף פעולה"]).toBe(4);
    expect(data[1]["שיתוף פעולה"]).toBeNull();
  });

  it("does not turn absent or unknown values into clinical zeroes", () => {
    expect(getMetricValue("", "שיתוף פעולה")).toBeNull();
    expect(getMetricValue("**שיתוף פעולה:** לא צוין", "שיתוף פעולה")).toBeNull();
    expect(getMetricValue("**שיתוף פעולה:** ערך לא מוכר", "שיתוף פעולה")).toBeNull();
    expect(getMetricValueDetails("**שיתוף פעולה:** ערך לא מוכר", "שיתוף פעולה")).toEqual({
      value: null,
      status: "unknown",
      unknownValue: "ערך לא מוכר",
    });
  });

  it("lists only original unrecognized metric text and leaves recognized values scored normally", () => {
    expect(getUnknownSessionMetricValues([
      "**שיתוף פעולה:** טוב",
      "**מיקוד וריכוז:** נוסח היסטורי",
      "**התקדמות במפגש:** ערך מותאם",
    ].join("\n"))).toEqual([
      { metric: "מיקוד", originalValue: "נוסח היסטורי" },
      { metric: "התקדמות", originalValue: "ערך מותאם" },
    ]);
  });

  it("keeps an empty value separate from the next metric on the following line", () => {
    expect(getMetricValueDetails(
      "**שיתוף פעולה:**\n**מיקוד וריכוז:** גבוה",
      "שיתוף פעולה",
    )).toEqual({ value: null, status: "missing" });
  });

  it("distinguishes missing and unknown values and reports exact dates and counts", () => {
    const data = buildSessionProgressData([
      { date: "2026-08-23", observations: "**שיתוף פעולה:** טוב" },
      { date: "2026-08-24", observations: "**שיתוף פעולה:** ערך לא מוכר" },
      { date: "2026-08-25", observations: "**שיתוף פעולה:** לא צוין" },
    ]);

    expect(getInsufficientProgressMetrics(data)).toEqual([
      {
        key: "שיתוף פעולה",
        validCount: 1,
        totalCount: 3,
        missingDates: ["25/08/2026"],
        unknownDates: ["24/08/2026"],
        unknownValues: [{
          date: "24/08/2026",
          sessionId: null,
          isLocked: false,
          value: "ערך לא מוכר",
        }],
      },
      {
        key: "מיקוד",
        validCount: 0,
        totalCount: 3,
        missingDates: ["23/08/2026", "24/08/2026", "25/08/2026"],
        unknownDates: [],
        unknownValues: [],
      },
      {
        key: "התקדמות",
        validCount: 0,
        totalCount: 3,
        missingDates: ["23/08/2026", "24/08/2026", "25/08/2026"],
        unknownDates: [],
        unknownValues: [],
      },
    ]);
  });

  it("uses independent scales for similarly named metric values", () => {
    const mappings = [
      ["שיתוף פעולה", "מצוין", 4],
      ["שיתוף פעולה", "טוב", 3],
      ["שיתוף פעולה", "חלקי", 2],
      ["שיתוף פעולה", "נמוך", 1],
      ["מיקוד", "גבוה", 4],
      ["מיקוד וריכוז", "בינוני", 3],
      ["מיקוד וריכוז", "נמוך", 2],
      ["מיקוד", "מוסח", 1],
      ["התקדמות במפגש", "משמעותית", 4],
      ["התקדמות במפגש", "מתונה", 3],
      ["התקדמות במפגש", "מינימלית", 2],
      ["התקדמות במפגש", "ללא שינוי", 1],
    ] as const;
    for (const [label, value, score] of mappings) {
      expect(getMetricValue(`**${label}:** ${value}`, label)).toBe(score);
    }
    expect(getMetricValue("**שיתוף פעולה:** נמוך", "שיתוף פעולה")).toBe(1);
    expect(getMetricValue("**מיקוד וריכוז:** נמוך", "מיקוד וריכוז")).toBe(2);
    expect(getMetricValue("**התקדמות במפגש:** נמוכה", "התקדמות במפגש")).toBeNull();
  });

  it("reads the quick metric values saved by the free-text session flow", () => {
    const points = buildSessionProgressData([{
      date: "2026-11-15T10:00:00Z",
      observations: [
        "**שיתוף פעולה:** טוב",
        "**מיקוד וריכוז:** בינוני",
        "**התקדמות במפגש:** מתונה",
      ].join("\n"),
    }]);
    expect(points[0]).toMatchObject({
      "שיתוף פעולה": 3,
      "מיקוד": 3,
      "התקדמות": 3,
    });
  });

  it("renders only metric series with at least two valid observations", () => {
    const data = buildSessionProgressData([
      { date: "2026-08-23", observations: "**שיתוף פעולה:** טוב" },
      { date: "2026-08-24", observations: "**מיקוד וריכוז:** בינוני" },
      { date: "2026-08-25", observations: "**שיתוף פעולה:** מצוין" },
    ]);
    expect(getRenderableProgressMetrics(data)).toEqual(["שיתוף פעולה"]);
  });

  it("reports each visible metric's own valid-point count and exact date range", () => {
    const sessions = [
      {
        date: "2026-08-20",
        observations: [
          "**שיתוף פעולה:** טוב",
          "**מיקוד וריכוז:** לא צוין",
        ].join("\n"),
      },
      {
        date: "2026-08-21",
        observations: [
          "**מיקוד וריכוז:** גבוה",
          "**התקדמות במפגש:** משמעותית",
        ].join("\n"),
      },
      {
        date: "2026-08-22",
        observations: [
          "**שיתוף פעולה:** ערך לא מוכר",
          "**מיקוד וריכוז:** בינוני",
          "**התקדמות במפגש:** ערך לא מוכר",
        ].join("\n"),
      },
      {
        date: "2026-08-24",
        observations: [
          "**שיתוף פעולה:** מצוין",
          "**מיקוד וריכוז:** ערך לא מוכר",
          "**התקדמות במפגש:** מתונה",
        ].join("\n"),
      },
      {
        date: "2026-08-26",
        observations: "**שיתוף פעולה:** נמוך",
      },
    ];
    const data = buildSessionProgressData(sessions);

    expect(getRenderableProgressMetrics(data)).toEqual([
      "שיתוף פעולה",
      "מיקוד",
      "התקדמות",
    ]);
    expect(getMetricSeriesSummary(data, "שיתוף פעולה")).toEqual({
      validCount: 3,
      startDate: "20/08/2026",
      endDate: "26/08/2026",
    });
    expect(getMetricSeriesSummary(data, "מיקוד")).toEqual({
      validCount: 2,
      startDate: "21/08/2026",
      endDate: "22/08/2026",
    });
    expect(getMetricSeriesSummary(data, "התקדמות")).toEqual({
      validCount: 2,
      startDate: "21/08/2026",
      endDate: "24/08/2026",
    });

    const markup = renderToStaticMarkup(
      React.createElement(SessionProgressChart, { sessions }),
    );
    expect(markup).toContain(
      "שיתוף פעולה: 3 נקודות תקינות · טווח תאריכים: 20/08/2026–26/08/2026",
    );
    expect(markup).toContain(
      "מיקוד: 2 נקודות תקינות · טווח תאריכים: 21/08/2026–22/08/2026",
    );
    expect(markup).toContain(
      "התקדמות: 2 נקודות תקינות · טווח תאריכים: 21/08/2026–24/08/2026",
    );
    expect(markup.match(/class="min-w-0 max-w-full leading-5 \[overflow-wrap:anywhere\]"/g)).toHaveLength(3);
  });

  it("keeps unknown text visible even when the metric already has enough valid points", () => {
    const data = buildSessionProgressData([
      { date: "2026-08-23", observations: "**שיתוף פעולה:** טוב" },
      { date: "2026-08-24", observations: "**שיתוף פעולה:** נוסח ישן", id: "session-unknown" },
      { date: "2026-08-25", observations: "**שיתוף פעולה:** מצוין" },
    ]);

    const cooperationSummary = getInsufficientProgressMetrics(data)
      .find((metric) => metric.key === "שיתוף פעולה");
    expect(cooperationSummary?.unknownValues).toEqual([{
        date: "24/08/2026",
        sessionId: "session-unknown",
        isLocked: false,
        value: "נוסח ישן",
      }]);
    expect(getRenderableProgressMetrics(data)).toContain("שיתוף פעולה");
    expect(data[1]["שיתוף פעולה"]).toBeNull();
  });

  it("filters missing values before taking a chronological trend sample", () => {
    const trend = analyzeClinicalTrend([
      { date: "2026-01-04", observations: "**מיקוד וריכוז:** גבוה" },
      { date: "2026-01-01", observations: "**מיקוד וריכוז:** נמוך" },
      { date: "2026-01-06", observations: "**מיקוד וריכוז:** לא צוין" },
      { date: "2026-01-03", observations: "**מיקוד וריכוז:** נמוך" },
      { date: "2026-01-02", observations: "**מיקוד וריכוז:** נמוך" },
      { date: "2026-01-05", observations: "**מיקוד וריכוז:** גבוה" },
      { date: "2026-01-07", observations: "**מיקוד וריכוז:** לא צוין" },
    ], "מיקוד וריכוז");
    expect(trend).toMatchObject({ type: "improvement", sampleCount: 5 });
  });

  it("suppresses trends with large gaps or fewer than four valid points", () => {
    expect(analyzeClinicalTrend([
      { date: "2026-01-01", observations: "**שיתוף פעולה:** נמוך" },
      { date: "2026-02-01", observations: "**שיתוף פעולה:** נמוך" },
      { date: "2026-07-01", observations: "**שיתוף פעולה:** טוב" },
      { date: "2026-08-01", observations: "**שיתוף פעולה:** מצוין" },
    ], "שיתוף פעולה")).toBeNull();
    expect(analyzeClinicalTrend([
      { date: "2026-01-01", observations: "**שיתוף פעולה:** נמוך" },
      { date: "2026-02-01", observations: "**שיתוף פעולה:** נמוך" },
      { date: "2026-03-01", observations: "**שיתוף פעולה:** טוב" },
    ], "שיתוף פעולה")).toBeNull();
  });
});
