// @vitest-environment jsdom

import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import SharedWithMe from "@/pages/SharedWithMe";

const { useReceivedReportShare, useReceivedReportShares } = vi.hoisted(() => ({
  useReceivedReportShare: vi.fn(),
  useReceivedReportShares: vi.fn(),
}));

vi.mock("@/hooks/use-report-shares", () => ({
  useReceivedReportShare,
  useReceivedReportShares,
}));

describe("shared reports labels", () => {
  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  it("clarifies that this inbox contains read-only reports, not child-case access", () => {
    useReceivedReportShare.mockReturnValue({ isLoading: false, data: null });
    useReceivedReportShares.mockReturnValue({ isLoading: false, data: [] });

    render(
      <MemoryRouter>
        <SharedWithMe />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "דוחות ששיתפו איתי" })).toBeTruthy();
    expect(screen.getByText(/דוחות ותל״אות שקיבלתם לצפייה בלבד/)).toBeTruthy();
    expect(screen.getByText(/השיתוף אינו מעניק גישה לתיק הילד/)).toBeTruthy();
  });
});
