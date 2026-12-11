// @vitest-environment jsdom

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { invokeApi, showError, showSuccess } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showError, showSuccess }));

import { WhatsNewEmailOptInPrompt } from "@/components/WhatsNewEmailOptInPrompt";

const eligiblePromptProps = {
  userId: "user-1",
  emailVerified: true,
  isAdmin: false,
  hasRealChild: true,
  isDashboardRoute: true,
  trialWelcomeShownThisSession: false,
  childrenLoading: false,
};

describe("WhatsNewEmailOptInPrompt", () => {
  beforeEach(() => {
    window.localStorage.clear();
    invokeApi.mockResolvedValue({
      data: { subscribed: false, preferenceSet: false },
      error: null,
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows the new features and saves opt-in only after a direct choice", async () => {
    render(
      <WhatsNewEmailOptInPrompt {...eligiblePromptProps} />,
    );

    expect(await screen.findByTestId("whats-new-email-opt-in-prompt")).toBeTruthy();
    expect(screen.getByText("מה חדש ב-STEPUP?")).toBeTruthy();
    expect(screen.getByText(/תח״י/)).toBeTruthy();
    expect(screen.getByText(/תל״א משותפת/)).toBeTruthy();
    expect(screen.getByText(/שבעה מקצועות/)).toBeTruthy();
    expect(screen.getByTestId("whats-new-email-opt-in-choice")).toBeTruthy();
    expect(screen.getByText(/נפרדת לחלוטין מהודעות שירות ב-WhatsApp או ב-SMS/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "כן, אני מסכים/ה לקבל עדכונים במייל" })).toBeTruthy();
    expect(invokeApi).toHaveBeenCalledWith(
      "email-marketing-preferences",
      {},
      { method: "GET", cache: "no-store" },
    );

    invokeApi.mockResolvedValueOnce({
      data: { subscribed: true, preferenceSet: true },
      error: null,
    });
    fireEvent.click(screen.getByTestId("whats-new-email-opt-in"));
    await waitFor(() => {
      expect(invokeApi).toHaveBeenLastCalledWith(
        "email-marketing-preferences",
        { subscribed: true },
        { method: "PUT" },
      );
    });
    expect(showSuccess).toHaveBeenCalledWith(
      "נרשמת לקבלת עדכונים במייל. אפשר לבטל בכל עת.",
    );
  });

  it("dismisses without saving a preference", async () => {
    render(
      <WhatsNewEmailOptInPrompt {...eligiblePromptProps} userId="user-2" />,
    );

    fireEvent.click(await screen.findByTestId("whats-new-email-dismiss"));
    await waitFor(() => {
      expect(screen.queryByTestId("whats-new-email-opt-in-prompt")).toBeNull();
    });
    expect(invokeApi).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem("stepup:whats-new-email-opt-in:v1:user-2")).toBe("dismissed");
  });

  it("does not prompt opted-out users, admins, or unverified accounts", async () => {
    invokeApi.mockResolvedValueOnce({
      data: { subscribed: false, preferenceSet: true },
      error: null,
    });
    const { rerender } = render(
      <WhatsNewEmailOptInPrompt {...eligiblePromptProps} userId="user-3" />,
    );
    await waitFor(() => {
      expect(screen.queryByTestId("whats-new-email-opt-in-prompt")).toBeNull();
    });

    rerender(<WhatsNewEmailOptInPrompt {...eligiblePromptProps} userId="admin-1" isAdmin />);
    rerender(<WhatsNewEmailOptInPrompt {...eligiblePromptProps} userId="unverified-1" emailVerified={false} />);
    expect(invokeApi).toHaveBeenCalledTimes(1);
  });

  it("waits for a real child, the dashboard, and a separate trial-welcome session", async () => {
    const { rerender } = render(
      <WhatsNewEmailOptInPrompt {...eligiblePromptProps} hasRealChild={false} />,
    );
    rerender(<WhatsNewEmailOptInPrompt {...eligiblePromptProps} isDashboardRoute={false} />);
    rerender(<WhatsNewEmailOptInPrompt {...eligiblePromptProps} trialWelcomeShownThisSession />);
    rerender(<WhatsNewEmailOptInPrompt {...eligiblePromptProps} childrenLoading />);
    expect(invokeApi).not.toHaveBeenCalled();
    expect(screen.queryByTestId("whats-new-email-opt-in-prompt")).toBeNull();

    rerender(<WhatsNewEmailOptInPrompt {...eligiblePromptProps} />);
    expect(await screen.findByTestId("whats-new-email-opt-in-prompt")).toBeTruthy();
  });
});
