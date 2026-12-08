// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const { shareFixtures } = vi.hoisted(() => ({
  shareFixtures: {
    legacy: { data: { activeReports: [], legacyShares: [] }, isLoading: false },
    reports: { data: [], isLoading: false },
  },
}));

vi.mock("@/hooks/use-report-shares", () => ({
  useReportShares: () => shareFixtures.reports,
  useLegacyChildShares: () => shareFixtures.legacy,
  useReportShareMutations: () => ({
    invite: { isPending: false, mutate: vi.fn() },
    resend: { isPending: false, mutate: vi.fn() },
    cancel: { isPending: false, mutate: vi.fn() },
    revoke: { isPending: false, mutate: vi.fn() },
  }),
  useTransitionLegacyChildShare: () => ({ isPending: false, mutate: vi.fn() }),
}));
vi.mock("@/components/InstantShareCodeManager", () => ({ InstantShareCodeManager: () => null }));

import AIReportCard from "@/components/AIReportCard";
import AIInsightAlert from "@/components/AIInsightAlert";

afterEach(() => {
  cleanup();
});

const report = {
  id: "report-actions-1",
  type: "iep" as const,
  title: "תוכנית טיפולית",
  therapist_id: "therapist-1",
  child_id: "child-1",
  created_at: "2026-12-08T00:00:00.000Z",
  content: { summary: "תוכן", strengths_and_successes: ["יוזמה"] },
  ai_model: "gpt-test",
  is_read: false,
};

describe("AI report card actions", () => {
  it("opts into private compact actions while keeping sharing wired to ReportShareDialog", () => {
    render(<AIReportCard report={report} canShare child={{ name: "ילד/ה", age: 7 }} compactPrivateActions defaultExpanded />);

    fireEvent.click(screen.getByTestId("button-share-report-report-actions-1"));
    expect(screen.getByRole("dialog", { name: "שיתוף דוח" })).toBeTruthy();
    expect(screen.getByTestId("button-download-report-word-report-actions-1")).toBeTruthy();
    expect(screen.getByTestId("button-report-more-report-actions-1")).toBeTruthy();
    expect(screen.getByTestId("report-unread-marker-report-actions-1")).toBeTruthy();
    expect(screen.getByTestId("report-actions-private-report-actions-1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /פתיחת המסמך|סגירת המסמך/ })).toBeNull();
    expect(screen.getByText("יוזמה").closest("li")?.className).toContain("list-disc");
  });

  it("keeps menu actions from expanding the report and catches retry rejection", async () => {
    const onRetryDelivery = vi.fn().mockRejectedValue(new Error("offline"));
    render(
      <AIReportCard
        report={report}
        compactPrivateActions
        delivery={{ id: "delivery-1", reportId: report.id, status: "failed", sentAt: null, expiresAt: null, attemptCount: 1 }}
        onRetryDelivery={onRetryDelivery}
        child={{ name: "ילד/ה", age: 7 }}
      />,
    );

    const overflow = screen.getByTestId("button-report-more-report-actions-1");
    fireEvent.pointerDown(overflow, { button: 0, ctrlKey: false, pointerType: "mouse" });
    fireEvent.click(overflow);
    expect(screen.getByRole("menuitem", { name: /הדפסת PDF/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: /שליחה מחדש/ }));
    await waitFor(() => expect(onRetryDelivery).toHaveBeenCalledWith(report.id));
    expect(screen.queryByRole("button", { name: "סמן כנקרא" })).toBeNull();
    expect(screen.queryByText("יוזמה")).toBeNull();
  });

  it("preserves the old default action layout outside private-profile opt-in", () => {
    render(<AIReportCard report={report} canShare child={{ name: "ילד/ה", age: 7 }} defaultExpanded />);

    expect(screen.getByTestId("report-unread-marker-report-actions-1")).toBeTruthy();
    expect(screen.getByRole("button", { name: "הדפסת או הורדת PDF" })).toBeTruthy();
    expect(screen.queryByTestId("button-report-more-report-actions-1")).toBeNull();
    expect(screen.queryByTestId("report-actions-private-report-actions-1")).toBeNull();
    expect(screen.getByText("• יוזמה").closest("li")?.className).not.toContain("list-disc");
  });

  it("hides the redundant unread dot beside private-profile insight badges", () => {
    const { rerender } = render(
      <AIInsightAlert
        insight={{
          id: "insight-1",
          child_id: "child-1",
          insight_type: "progress",
          message: "תובנה לדוגמה",
          severity: "info",
          is_read: false,
          created_at: "2026-12-08T00:00:00.000Z",
        }}
        hideUnreadDot
      />,
    );

    expect(screen.getByText("התקדמות")).toBeTruthy();
    expect(screen.queryByTestId("insight-unread-dot-insight-1")).toBeNull();
    expect(screen.getByText("תובנה לדוגמה")).toBeTruthy();
    rerender(
      <AIInsightAlert
        insight={{
          id: "insight-1",
          child_id: "child-1",
          insight_type: "progress",
          message: "תובנה לדוגמה",
          severity: "info",
          is_read: false,
          created_at: "2026-12-08T00:00:00.000Z",
        }}
      />,
    );
    expect(screen.getByTestId("insight-unread-dot-insight-1")).toBeTruthy();
  });
});
