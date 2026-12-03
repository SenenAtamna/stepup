// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const mocks = vi.hoisted(() => ({
  suggestions: vi.fn(),
  createAssignment: vi.fn(),
  getParentPractice: vi.fn(),
  completeExercise: vi.fn(),
  getSummary: vi.fn(),
  revokeAssignment: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/home-practice", () => ({
  getHomePracticeSuggestions: mocks.suggestions,
  createHomePracticeAssignment: mocks.createAssignment,
  getParentHomePractice: mocks.getParentPractice,
  completeParentHomePracticeExercise: mocks.completeExercise,
  getHomePracticeSummary: mocks.getSummary,
  revokeHomePracticeAssignment: mocks.revokeAssignment,
}));

vi.mock("@/utils/toast", () => ({
  showError: mocks.showError,
  showSuccess: mocks.showSuccess,
}));

import { HomePracticeComposer } from "@/components/HomePracticeComposer";
import { HomePracticeWeeklySummary } from "@/components/HomePracticeWeeklySummary";
import HomePracticeParent from "@/pages/HomePracticeParent";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("home-practice UI", () => {
  it("lets a therapist edit suggestions, create a temporary link, then open WhatsApp on click", async () => {
    mocks.suggestions.mockResolvedValue({
      exercises: [{ title: "משחק תורות", instructions: "שחקו משחק קצר והמתינו לתור הבא." }],
    });
    mocks.createAssignment.mockResolvedValue({
      url: "https://stepupapp.co/home-practice/v1.token",
      expiresAt: "2026-12-10T10:00:00.000Z",
    });
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    render(<HomePracticeComposer childId="child" sessionId="session" />);

    fireEvent.click(screen.getByTestId("button-home-practice-suggestions"));
    await screen.findByDisplayValue("משחק תורות");
    fireEvent.change(screen.getByLabelText("הנחיות לתרגיל 1"), {
      target: { value: "נוסח שהמטפל/ת ערך/ה" },
    });
    fireEvent.click(screen.getByTestId("button-create-home-practice-link"));

    await waitFor(() => expect(mocks.createAssignment).toHaveBeenCalledWith({
      childId: "child",
      sessionId: "session",
      exercises: [{ title: "משחק תורות", instructions: "נוסח שהמטפל/ת ערך/ה" }],
    }));
    fireEvent.click(await screen.findByTestId("button-send-home-practice-whatsapp"));
    expect(open).toHaveBeenCalledWith(
      expect.stringContaining("https://wa.me/?text="),
      "_blank",
      "noopener,noreferrer",
    );
    open.mockRestore();
  });

  it("shows only first-name exercise content and lets a parent mark it complete", async () => {
    mocks.getParentPractice.mockResolvedValue({
      childFirstName: "מיה",
      exercises: [{
        position: 0,
        title: "משחק תורות",
        instructions: "שחקו משחק קצר והמתינו לתור הבא.",
        isCompleted: false,
        completedAt: null,
        parentEmoji: null,
        parentNote: null,
      }],
    });
    mocks.completeExercise.mockResolvedValue({
      exercise: {
        position: 0,
        title: "משחק תורות",
        instructions: "שחקו משחק קצר והמתינו לתור הבא.",
        isCompleted: true,
        completedAt: "2026-12-03T10:00:00.000Z",
        parentEmoji: "👏",
        parentNote: "היה נעים",
      },
    });
    render(
      <MemoryRouter initialEntries={["/home-practice/v1.test"]}>
        <Routes>
          <Route path="/home-practice/:token" element={<HomePracticeParent />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByText("תרגול קצר עבור מיה");
    expect(screen.queryByText(/כהן|אבחנה|אבחון/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "בחירת תגובה 👏" }));
    fireEvent.change(screen.getByLabelText("הערה קצרה למטפל/ת"), {
      target: { value: "היה נעים" },
    });
    fireEvent.click(screen.getByTestId("button-mark-home-practice-0"));

    await waitFor(() => expect(mocks.completeExercise).toHaveBeenCalledWith(
      "v1.test",
      0,
      { emoji: "👏", note: "היה נעים" },
    ));
    await screen.findByText(/סומן שבוצע/);
  });

  it("shows weekly completion feedback and lets the therapist revoke the active link", async () => {
    mocks.getSummary.mockResolvedValue({
      completedThisWeek: 1,
      feedback: [{ title: "משחק תורות", completedAt: "2026-12-03T10:00:00.000Z", emoji: "👏", note: "היה נעים" }],
      activeAssignment: { id: "assignment", expiresAt: "2026-12-10T10:00:00.000Z" },
    });
    mocks.revokeAssignment.mockResolvedValue({ revoked: true });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <HomePracticeWeeklySummary childId="child" />
      </QueryClientProvider>,
    );

    await screen.findByText("תרגול בבית בשבעת הימים האחרונים");
    expect(screen.getByText(/הורים סימנו 1 תרגיל/)).toBeTruthy();
    expect(screen.getByText("היה נעים")).toBeTruthy();
    fireEvent.click(screen.getByTestId("button-revoke-home-practice"));
    await waitFor(() => expect(mocks.revokeAssignment).toHaveBeenCalledWith("child", "assignment"));
  });

  it("shows the same friendly Hebrew message when the public link is unavailable", async () => {
    mocks.getParentPractice.mockRejectedValue(new Error("הקישור אינו זמין. ייתכן שפג תוקפו או שבוטל."));
    render(
      <MemoryRouter initialEntries={["/home-practice/v1.invalid"]}>
        <Routes>
          <Route path="/home-practice/:token" element={<HomePracticeParent />} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByText("הקישור אינו זמין");
    expect(screen.getByText("הקישור אינו זמין. ייתכן שפג תוקפו או שבוטל.")).toBeTruthy();
  });
});
