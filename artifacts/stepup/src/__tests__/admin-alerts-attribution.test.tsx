// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminAlerts from "@/pages/admin/AdminAlerts";

const mocks = vi.hoisted(() => ({
  useSystemAlerts: vi.fn(),
  invokeApi: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/hooks/use-system-alerts", () => ({
  useSystemAlerts: mocks.useSystemAlerts,
}));
vi.mock("@/lib/apiClient", () => ({ invokeApi: mocks.invokeApi }));
vi.mock("@/utils/toast", () => ({
  showError: mocks.showError,
  showSuccess: mocks.showSuccess,
}));
vi.mock("@/lib/admin-help", () => ({
  sendEmailVerificationViaWhatsApp: vi.fn(),
}));

describe("admin signup alert attribution", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.invokeApi.mockResolvedValue({ data: { success: true }, error: null });
    mocks.useSystemAlerts.mockReturnValue({
      alerts: [
        {
          id: "new-user-request-1",
          type: "new_user",
          message: "נרשם משתמש חדש ל‑StepUp",
          target_id: "user-1",
          target_name: "מטפלת לדוגמה",
          created_at: "2026-12-12T09:00:00.000Z",
          is_read: false,
          verification_status: "verified",
          signupAttribution: {
            utm_source: "Meta",
            utm_campaign: "StepUp-Signups",
            utm_content: "Hebrew",
            landing_path: "/join",
            captured_at: "2026-12-12T09:00:00.000Z",
          },
        },
      ],
      signupSummary: { total: 1, last30Days: 1, last24Hours: 1 },
      loading: false,
      error: null,
      refetch: vi.fn(),
      updateSignupAlert: vi.fn(),
    });
  });

  afterEach(() => cleanup());

  it("shows the linked signup source on a new-user alert", () => {
    render(<AdminAlerts />);

    expect(
      screen.getByTestId("signup-attribution-alert-new-user-request-1")
        .textContent,
    ).toBe("Meta • StepUp-Signups • Hebrew");
  });

  it("offers a test email and confirms successful delivery", async () => {
    render(<AdminAlerts />);
    fireEvent.click(screen.getByTestId("button-test-system-alert-email"));
    await waitFor(() => expect(mocks.invokeApi).toHaveBeenCalledWith(
      "admin/system-alerts/test-email",
      {},
      { method: "POST" },
    ));
    await waitFor(() => expect(mocks.showSuccess).toHaveBeenCalledWith(
      "הודעת בדיקה נשלחה לכתובת מנהל המערכת",
    ));
  });
});
