// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const { fixture } = vi.hoisted(() => ({
  fixture: { alerts: [] as Array<Record<string, unknown>> },
}));

vi.mock("@/hooks/use-system-alerts", () => ({
  useSystemAlerts: () => ({
    alerts: fixture.alerts,
    signupSummary: null,
    loading: false,
    error: null,
    refetch: vi.fn(),
    updateSignupAlert: vi.fn(),
  }),
}));

vi.mock("@/components/AdminDataError", () => ({
  AdminDataError: () => null,
}));

import AdminAlerts from "@/pages/admin/AdminAlerts";

describe("admin alert filtering", () => {
  afterEach(() => {
    cleanup();
    fixture.alerts = [];
  });

  it("filters the list by alert type", () => {
    fixture.alerts = [
      {
        id: "alert-expiring",
        type: "expiring",
        message: "מנוי עומד לפוג",
        target_id: "therapist-1",
        target_name: "מטפל ראשון",
        created_at: "2026-10-25T12:00:00.000Z",
        is_read: false,
      },
      {
        id: "alert-inactive",
        type: "inactive",
        message: "מטפל לא פעיל",
        target_id: "therapist-2",
        target_name: "מטפל שני",
        created_at: "2026-10-24T12:00:00.000Z",
        is_read: false,
      },
    ];

    render(<AdminAlerts />);
    fireEvent.change(screen.getByLabelText("סינון לפי סוג התראה"), {
      target: { value: "inactive" },
    });

    expect(screen.getByTestId("mobile-system-alert-alert-inactive")).toBeTruthy();
    expect(screen.queryByTestId("mobile-system-alert-alert-expiring")).toBeNull();
    expect(screen.getByText("מוצגות 1 מתוך 1 התראות")).toBeTruthy();
  });

  it("renders a technical session-note failure as an admin alert", () => {
    fixture.alerts = [
      {
        id: "ai-failure-failure-1",
        type: "ai_generation_failure",
        message: "כשל טכני בניסוח תיעוד מפגש · gpt-5-nano · provider_unavailable",
        target_id: "therapist-1",
        target_name: "משתמש/ת therapist-1",
        created_at: "2026-10-19T10:00:00.000Z",
        is_read: false,
      },
    ];

    render(<AdminAlerts />);

    const row = screen.getByTestId(
      "system-alert-ai_generation_failure-ai-failure-failure-1",
    );
    expect(row.textContent).toContain("כשל בשירות AI");
    expect(row.textContent).toContain("כשל טכני בניסוח תיעוד מפגש · gpt-5-nano · provider_unavailable");
    expect(row.textContent).toContain("משתמש/ת therapist-1");
  });

  it("renders the soft fallback in a readable mobile card with its complete target and message", () => {
    fixture.alerts = [
      {
        id: "ai-failure-fallback-1",
        type: "ai_fallback",
        message: "מעבר לגיבוי מובנה (Fallback) · המלצות מטרות · /api/goal-recommendations · gpt-6-luna · HTTP 200",
        target_id: "",
        target_name: "שירות AI — המלצות מטרות",
        created_at: "2026-12-23T10:30:00.000Z",
        is_read: false,
      },
    ];

    render(<AdminAlerts />);

    const card = screen.getByTestId("mobile-system-alert-ai-failure-fallback-1");
    expect(card.className).toContain("border");
    expect(screen.getByTestId("mobile-system-alert-message-ai-failure-fallback-1").textContent)
      .toContain("מעבר לגיבוי מובנה (Fallback)");
    expect(screen.getByTestId("mobile-system-alert-target-ai-failure-fallback-1").textContent)
      .toBe("שירות AI — המלצות מטרות");
    expect(card.textContent).toContain("HTTP 200");
    expect(card.textContent).toContain("יעד:");
  });
});
