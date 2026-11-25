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

    expect(screen.getByText("מטפל שני")).toBeTruthy();
    expect(screen.queryByText("מטפל ראשון")).toBeNull();
    expect(screen.getByText("מוצגות 1 מתוך 1 התראות")).toBeTruthy();
  });
});
