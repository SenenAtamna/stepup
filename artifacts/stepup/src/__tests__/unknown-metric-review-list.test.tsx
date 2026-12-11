/** @vitest-environment jsdom */
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import UnknownMetricReviewList from "@/components/UnknownMetricReviewList";

afterEach(() => cleanup());

const entries = [
  {
    childId: "child-1",
    childName: "נועה",
    sessionId: "session-1",
    sessionDate: "24/08/2026",
    metric: "שיתוף פעולה",
    originalValue: "נוסח ישן",
    isLocked: false,
  },
  {
    childId: "child-2",
    childName: "אורי",
    sessionId: "session-2",
    sessionDate: "25/08/2026",
    metric: "מיקוד",
    originalValue: "ערך לא מזוהה",
    isLocked: true,
  },
];

describe("UnknownMetricReviewList", () => {
  it("shows original record details and opens only the selected unlocked session", () => {
    const onOpenSession = vi.fn();
    render(<UnknownMetricReviewList entries={entries} onOpenSession={onOpenSession} />);

    expect(screen.getByTestId("unknown-metric-review-child-0").textContent).toBe("נועה");
    expect(screen.getByTestId("unknown-metric-review-date-0").textContent).toBe("24/08/2026");
    expect(screen.getByTestId("unknown-metric-review-metric-0").textContent).toContain("שיתוף פעולה");
    expect(screen.getByTestId("unknown-metric-review-original-value-0").textContent).toBe("נוסח ישן");
    fireEvent.click(screen.getByTestId("button-open-unknown-metric-session-0"));
    expect(onOpenSession).toHaveBeenCalledExactlyOnceWith("child-1", "session-1");
    expect(screen.getByTestId("unknown-metric-review-locked-1").textContent).toContain("נעול");
    expect(screen.queryByTestId("button-open-unknown-metric-session-1")).toBeNull();
  });

  it("renders loading, error, and empty states", () => {
    const { rerender } = render(<UnknownMetricReviewList entries={[]} isLoading onOpenSession={() => {}} />);
    expect(screen.getByTestId("unknown-metric-review-loading")).toBeTruthy();

    rerender(<UnknownMetricReviewList entries={[]} error={new Error("failed")} onOpenSession={() => {}} />);
    expect(screen.getByTestId("unknown-metric-review-error")).toBeTruthy();

    rerender(<UnknownMetricReviewList entries={[]} onOpenSession={() => {}} />);
    expect(screen.getByTestId("unknown-metric-review-empty")).toBeTruthy();
  });
});
