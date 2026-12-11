import { describe, expect, it } from "vitest";
import { buildUnknownMetricReviewEntries } from "@/lib/unknown-metric-review";

describe("unknown metric caseload review entries", () => {
  it("includes exact unknown values for private children and excludes known or unrelated rows", () => {
    const entries = buildUnknownMetricReviewEntries(
      [
        {
          id: "session-1",
          child_id: "child-1",
          date: "2026-08-24",
          observations: [
            "**שיתוף פעולה:** ערך היסטורי",
            "**מיקוד וריכוז:** גבוה",
            "**התקדמות במפגש:** טקסט ישן",
          ].join("\n"),
        },
        {
          id: "session-2",
          child_id: "child-2",
          date: "2026-08-25",
          observations: "**שיתוף פעולה:** נמוך",
        },
        {
          id: "session-outside-caseload",
          child_id: "organization-child",
          date: "2026-08-26",
          observations: "**שיתוף פעולה:** ערך לא מזוהה",
        },
      ],
      [
        { id: "child-1", name: "נועה" },
        { id: "child-2", name: "אורי" },
      ],
    );

    expect(entries).toEqual([
      {
        childId: "child-1",
        childName: "נועה",
        sessionId: "session-1",
        sessionDate: "24/08/2026",
        metric: "שיתוף פעולה",
        originalValue: "ערך היסטורי",
        isLocked: false,
      },
      {
        childId: "child-1",
        childName: "נועה",
        sessionId: "session-1",
        sessionDate: "24/08/2026",
        metric: "התקדמות",
        originalValue: "טקסט ישן",
        isLocked: false,
      },
    ]);
  });

  it("keeps locked state and omits rows that cannot be opened safely", () => {
    expect(buildUnknownMetricReviewEntries(
      [
        {
          id: "locked-session",
          child_id: "child-1",
          date: "2026-08-24",
          observations: "**מיקוד וריכוז:** תיאור לא מוכר",
          is_locked: true,
        },
        {
          child_id: "child-1",
          date: "2026-08-24",
          observations: "**שיתוף פעולה:** חסר מזהה מפגש",
        },
        {
          id: "invalid-date",
          child_id: "child-1",
          date: "not-a-date",
          observations: "**שיתוף פעולה:** ערך ישן",
        },
      ],
      [{ id: "child-1", name: "נועה" }],
    )).toMatchObject([
      {
        sessionId: "locked-session",
        metric: "מיקוד",
        originalValue: "תיאור לא מוכר",
        isLocked: true,
      },
    ]);
  });
});
