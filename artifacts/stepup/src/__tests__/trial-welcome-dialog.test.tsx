// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import TrialWelcomeDialog from "@/components/TrialWelcomeDialog";
import { Therapist } from "@/lib/models";
import { announcePwaInstallGuideState } from "@/lib/pwa-install";

const auth = vi.hoisted(() => ({
  getUser: vi.fn(async () => ({ data: { user: { id: "free-user", user_metadata: {} as Record<string, unknown> } }, error: null })),
  updateUser: vi.fn(async () => ({ error: null })),
}));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth,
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
    announcePwaInstallGuideState(false);
  });

  it("shows the permanent free account welcome on first login", async () => {
    const onShown = vi.fn();
    render(
      <TrialWelcomeDialog
        therapist={
          new Therapist({
            id: "free-user",
            name: "מטפל בדיקה",
            subscription_status: "free",
            subscription_expires_at: null,
          })
        }
        onShown={onShown}
      />,
    );

    expect(await screen.findByText("חשבון חינמי קבוע")).toBeTruthy();
    expect(onShown).toHaveBeenCalledTimes(1);
    expect(screen.getByText("ללא תשלום וללא תאריך תפוגה")).toBeTruthy();
    expect(screen.getByText(/כל הכלים פתוחים/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "למדריך התקנה לנייד" }).getAttribute("href"))
      .toBe("/install");
  });

  it("waits for the mobile install guide to close before showing welcome", async () => {
    announcePwaInstallGuideState(true);
    render(
      <TrialWelcomeDialog
        therapist={new Therapist({ id: "free-user", name: "מטפל בדיקה", subscription_status: "free" })}
      />,
    );

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    announcePwaInstallGuideState(false);
    expect(await screen.findByText("חשבון חינמי קבוע")).toBeTruthy();
  });

  it("stores acknowledgment on the account and does not reopen after remount", async () => {
    const therapist = new Therapist({ id: "free-user", name: "בדיקה", subscription_status: "free" });
    const view = render(<TrialWelcomeDialog therapist={therapist} />);
    fireEvent.click(await screen.findByRole("button", { name: "הבנתי, כניסה למערכת" }));
    expect(auth.updateUser).toHaveBeenCalledWith({ data: { stepup_welcome_seen: true } });
    view.unmount();
    render(<TrialWelcomeDialog therapist={therapist} />);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("honors the account acknowledgment on a new device", async () => {
    auth.getUser.mockResolvedValueOnce({ data: { user: { id: "other-user", user_metadata: { stepup_welcome_seen: true } } }, error: null });
    render(<TrialWelcomeDialog therapist={new Therapist({ id: "other-user", name: "בדיקה", subscription_status: "free" })} />);
    await waitFor(() => expect(window.localStorage.getItem("stepup-free-welcome-seen:other-user")).toBe("1"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});