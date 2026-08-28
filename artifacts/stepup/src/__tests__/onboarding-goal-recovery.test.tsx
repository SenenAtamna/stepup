// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const {
  mockFetchGoalRecommendations,
  mockStartBackgroundGeneration,
  mockUpdate,
  mockOnOpenChange,
  mockOnComplete,
} = vi.hoisted(() => ({
  mockFetchGoalRecommendations: vi.fn(),
  mockStartBackgroundGeneration: vi.fn(),
  mockUpdate: vi.fn(),
  mockOnOpenChange: vi.fn(),
  mockOnComplete: vi.fn(),
}));

vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({
    user: { id: "therapist-recovery-test" },
  }),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: vi.fn(() => ({
      update: mockUpdate,
    })),
  },
}));

vi.mock("@/lib/smartContent", () => ({
  fetchGoalRecommendations: mockFetchGoalRecommendations,
  startBackgroundGeneration: mockStartBackgroundGeneration,
  resumePendingJob: vi.fn(),
  getPendingJob: vi.fn(() => null),
  STAGE_LABELS: {
    starting: "מתחיל...",
    collecting: "אוסף נתונים",
    ai: "מנתח עם AI",
    saving: "שומר",
  },
  STAGE_ORDER: ["collecting", "ai", "saving"],
}));

vi.mock("@/utils/goal-bank", () => ({
  fetchGoalBankFromDB: vi.fn(async () => ({
    "מטרות ידניות": ["שיפור השתתפות בפעילות משותפת"],
  })),
}));

vi.mock("@/utils/toast", () => ({
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

import OnboardingWizard from "@/components/OnboardingWizard";

const child = {
  id: "child-goal-recovery-test",
  name: "ילד בדיקה",
  gender: "זכר",
  age: 7,
  diagnosis: "",
  background: "",
  sensoryStatus: "",
  sensoryNotes: "",
  motorGrossStatus: "",
  motorGrossNotes: "",
  motorFineStatus: "",
  motorFineNotes: "",
  socialStatus: "",
  socialNotes: "",
  cognitiveStatus: "",
  cognitiveNotes: "",
  adlStatus: "",
  adlNotes: "",
  strengths: "",
  adaptations: "",
} as any;

function renderWizard() {
  return render(
    <OnboardingWizard
      open
      onOpenChange={mockOnOpenChange}
      child={child}
      profession="ריפוי בעיסוק"
      onComplete={mockOnComplete}
    />,
  );
}

describe("OnboardingWizard goal recommendation recovery", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    mockUpdate.mockReturnValue({
      eq: vi.fn(async () => ({ error: null })),
    });
    mockFetchGoalRecommendations.mockRejectedValue(
      new Error("לא ניתן ליצור המלצות כרגע. אפשר לבחור מטרות מבנק המטרות ידנית."),
    );
    mockStartBackgroundGeneration.mockResolvedValue({
      data: null,
      error: null,
      jobId: "goal-recovery-generation",
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("keeps the saved profile and manual goals usable after recommendations fail", async () => {
    renderWizard();

    fireEvent.click(
      screen.getByRole("button", { name: /שמירה והמשך לאישור מטרות/ }),
    );

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledTimes(1);
      expect(mockFetchGoalRecommendations).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText(/לא ניתן ליצור המלצות כרגע/)).toBeTruthy();
    expect(document.body.textContent).toContain("בנק המטרות הידני נשאר זמין לבחירה.");

    fireEvent.click(screen.getByText("שיפור השתתפות בפעילות משותפת"));

    await waitFor(() => {
      expect(screen.getByDisplayValue("שיפור השתתפות בפעילות משותפת")).toBeTruthy();
    });

    fireEvent.click(
      screen.getByRole("button", { name: "הפק תל\"א מהמטרות המאושרות" }),
    );

    await waitFor(() => {
      expect(mockStartBackgroundGeneration).toHaveBeenCalledTimes(1);
    });
    expect(mockFetchGoalRecommendations).toHaveBeenCalledTimes(1);
    expect(mockStartBackgroundGeneration).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "initial_iep",
        childId: child.id,
        approvedGoals: ["שיפור השתתפות בפעילות משותפת"],
      }),
    );
  });
});