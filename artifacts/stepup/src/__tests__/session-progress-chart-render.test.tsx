/** @vitest-environment jsdom */
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import SessionProgressChart from "@/components/SessionProgressChart";

describe("SessionProgressChart unavailable metric explanation", () => {
  it("shows neutral counts and dates for missing and unrecognized values", () => {
    render(
      <SessionProgressChart
        sessions={[
          { date: "2026-08-23", observations: "**שיתוף פעולה:** טוב" },
          { date: "2026-08-24", observations: "**שיתוף פעולה:** ערך לא מוכר" },
          { date: "2026-08-25", observations: "**שיתוף פעולה:** לא צוין" },
        ]}
      />,
    );

    expect(screen.getByText("שיתוף פעולה: 1 מתוך 3 מפגשים עם ערך תקין.")).toBeTruthy();
    expect(screen.getByText("לא תועד ערך ב-1 מפגשים: 25/08/2026.")).toBeTruthy();
    expect(screen.getByText("ערך לא מזוהה ב-1 מפגשים: 24/08/2026.")).toBeTruthy();
    expect(screen.getByTestId("session-progress-chart-unavailable-metrics")).toBeTruthy();
    expect(screen.queryByText(/אין התקדמות/)).toBeNull();
  });
});
