// @vitest-environment jsdom

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import PrivateSharedPlans from "@/pages/PrivateSharedPlans";

const { invokeApi, showError, showSuccess } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showError, showSuccess }));
vi.mock("@/hooks/use-therapist", () => ({
  useTherapist: () => ({ therapist: { profession: "גננת" } }),
}));
vi.mock("@/components/PrivateSharedPlansPanel", () => ({
  PrivateSharedPlansPanel: () => null,
}));

const pendingInvitation = {
  id: "invitation-1",
  child: { id: "child-1", name: "ילד/ה לבדיקה" },
  permission: "contributor" as const,
  can_review: false,
  status: "pending" as const,
  inviter: { full_name: "מטפל/ת מזמין/ה", profession: "גננת" },
  schoolYears: [],
};

describe("private shared-plan invitations", () => {
  beforeEach(() => {
    invokeApi.mockReset();
    showError.mockReset();
    showSuccess.mockReset();
    invokeApi
      .mockResolvedValueOnce({ data: { shares: [pendingInvitation] }, error: null })
      .mockResolvedValueOnce({ data: { declined: true }, error: null })
      .mockResolvedValueOnce({ data: { shares: [] }, error: null });
  });

  afterEach(() => cleanup());

  it("lets an invitee decline a pending invitation and refreshes the inbox", async () => {
    render(<MemoryRouter><PrivateSharedPlans /></MemoryRouter>);

    expect(screen.getByRole("heading", { name: "תוכניות ששיתפו איתי" })).toBeTruthy();
    expect(screen.getByText(/תוכניות ותל״א ששיתפו איתך/)).toBeTruthy();
    expect(screen.getByText(/נפרדת מגישה לתיק הילד/)).toBeTruthy();
    await screen.findByText(pendingInvitation.child.name);
    fireEvent.click(screen.getByRole("button", { name: "דחיית הזמנה" }));

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith("private-plans/invitations/invitation-1/decline", {});
      expect(screen.queryByRole("button", { name: "דחיית הזמנה" })).toBeNull();
    });
    expect(showSuccess).toHaveBeenCalledWith("ההזמנה נדחתה.");
    expect(showError).not.toHaveBeenCalled();
    expect(invokeApi).toHaveBeenCalledTimes(3);
  });
});
