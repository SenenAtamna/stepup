import { describe, expect, it } from "vitest";
import { buildSessionProgressData } from "@/components/SessionProgressChart";
import { getMetricValue } from "@/utils/metrics";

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
});