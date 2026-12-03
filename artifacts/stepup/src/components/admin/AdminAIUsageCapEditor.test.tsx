/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminAIUsageCapEditor } from "./AdminAIUsageCapEditor";
import type { AdminAIUsageCapStatus } from "@/hooks/use-admin-ai-usage";

afterEach(cleanup);

const capStatus: AdminAIUsageCapStatus = {
  adminExempt: false,
  allowed: true,
  daily: {
    usedTokens: 800,
    limitTokens: 1_000,
    utilizationPercent: 80,
    nearLimit: true,
    exceeded: false,
    resetAt: "2026-12-04T22:00:00.000Z",
    overrideTokenCap: null,
  },
  monthly: {
    usedTokens: 2_500,
    limitTokens: 10_000,
    utilizationPercent: 25,
    nearLimit: false,
    exceeded: false,
    resetAt: "2026-12-31T22:00:00.000Z",
    overrideTokenCap: 10_000,
  },
};

describe("AdminAIUsageCapEditor", () => {
  it("shows near-cap usage and lets an administrator save a personal override", async () => {
    const onSave = vi.fn(async () => undefined);
    render(
      <AdminAIUsageCapEditor
        therapistId="user-1"
        therapistName="משתמשת לבדיקה"
        capStatus={capStatus}
        overrideStorageAvailable
        onSave={onSave}
      />,
    );

    expect(screen.getByText("קרוב למכסה")).toBeTruthy();
    expect(screen.getByText("800 / 1,000 (80%)")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("מכסה יומית אישית"), {
      target: { value: "1500" },
    });
    fireEvent.submit(screen.getByLabelText("מכסה יומית אישית").closest("form")!);

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({
        therapistId: "user-1",
        dailyTokenCap: 1_500,
        monthlyTokenCap: 10_000,
      });
    });
    expect(await screen.findByText("המכסה עודכנה.")).toBeTruthy();
  });

  it("disables edits until the server-only override table is installed", () => {
    render(
      <AdminAIUsageCapEditor
        therapistId="user-1"
        therapistName="משתמשת לבדיקה"
        capStatus={capStatus}
        overrideStorageAvailable={false}
        onSave={vi.fn(async () => undefined)}
      />,
    );
    expect(screen.getByText(/הגדרות מכסה אישית עדיין אינן פעילות/)).toBeTruthy();
    expect(screen.getByLabelText("מכסה יומית אישית").hasAttribute("disabled")).toBe(true);
  });
});
