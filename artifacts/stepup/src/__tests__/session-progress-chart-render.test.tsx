/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { vi } from "vitest";
import SessionProgressChart from "@/components/SessionProgressChart";

afterEach(() => cleanup());

describe("SessionProgressChart unavailable metric explanation", () => {
  it("shows neutral counts and dates for missing and unrecognized values", () => {
    const onEditSession = vi.fn();
    render(
      <SessionProgressChart
        onEditSession={onEditSession}
        sessions={[
          { date: "2026-08-23", observations: "**שיתוף פעולה:** טוב" },
          { id: "session-unknown", date: "2026-08-24", observations: "**שיתוף פעולה:** ערך לא מוכר" },
          { date: "2026-08-25", observations: "**שיתוף פעולה:** לא צוין" },
        ]}
      />,
    );

    expect(screen.getByTestId("unavailable-metric-שיתוף פעולה").textContent).toContain(
      "שיתוף פעולה: 1 מתוך 3 מפגשים עם ערך תקין.",
    );
    expect(screen.getByTestId("unavailable-metric-שיתוף פעולה").textContent).toContain(
      "לא תועד ערך ב-1 מפגשים: 25/08/2026.",
    );
    expect(screen.getByText(/24\/08\/2026: הערך השמור „ערך לא מוכר” אינו מזוהה\./)).toBeTruthy();
    expect(screen.getByTestId("session-progress-chart-unavailable-metrics")).toBeTruthy();
    expect(screen.queryByText(/אין התקדמות/)).toBeNull();
    fireEvent.click(screen.getByTestId("button-edit-unknown-metric-שיתוף פעולה-0"));
    expect(onEditSession).toHaveBeenCalledWith("session-unknown");
  });

  it("does not offer editing for locked sessions", () => {
    render(
      <SessionProgressChart
        onEditSession={() => {}}
        sessions={[
          {
            id: "locked-session",
            is_locked: true,
            date: "2026-08-24",
            observations: "**שיתוף פעולה:** ערך לא מוכר",
          },
        ]}
      />,
    );
    expect(screen.getByText("המפגש נעול ולא ניתן לעריכה.")).toBeTruthy();
    expect(screen.queryByText("פתיחת הרישום לתיקון")).toBeNull();
  });
});
