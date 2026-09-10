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
  });

  it("shows the permanent free account welcome on first login", async () => {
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
      />,
    );

    expect(screen.getByText("חשבון חינמי קבוע")).toBeTruthy();
    expect(screen.getByText("ללא תשלום וללא תאריך תפוגה")).toBeTruthy();
    expect(screen.getByText(/כל הכלים פתוחים/)).toBeTruthy();
  });
});