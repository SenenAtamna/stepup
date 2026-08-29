// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import TrialWelcomeDialog from "@/components/TrialWelcomeDialog";
import { Therapist } from "@/lib/models";

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        order: async () => ({ data: [], error: null }),
      }),
    }),
  },
}));

describe("TrialWelcomeDialog", () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.useRealTimers();
  });

  it("shows the remaining trial days and configured default pricing on first login", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-27T12:00:00.000Z"));

    render(
      <TrialWelcomeDialog
        therapist={
          new Therapist({
            id: "trial-user",
            name: "מטפל בדיקה",
            subscription_status: "trial",
             subscription_expires_at: "2026-09-10T12:00:00.000Z",
          })
        }
      />,
    );

    await act(async () => {
      await vi.runAllTimersAsync();
    });
    // A newly provisioned 14-day trial expires 14x24 hours after creation.
     const trialMessages = screen.getAllByText(
      (_, element) =>
        element?.tagName === "P" &&
         (element.textContent || "").replace(/\s+/g, " ").includes("תקופת ניסיון: 14 ימים נותרו"),
    );
     expect(trialMessages.length).toBeGreaterThan(0);
    expect(screen.getByText("₪49")).toBeTruthy();
    expect(screen.getByText("₪490")).toBeTruthy();
    expect(screen.getByText(/כל הכלים פתוחים/)).toBeTruthy();
  });
});