// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const {
  mockFetchGoalRecommendations,
  mockFetchGoalBank,
  mockStartBackgroundGeneration,
  mockUpdate,
  mockOnOpenChange,
  mockOnComplete,
} = vi.hoisted(() => ({
  mockFetchGoalRecommendations: vi.fn(),
  mockFetchGoalBank: vi.fn(),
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
  fetchGoalBankFromDB: mockFetchGoalBank,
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

function renderWizard(
  overrides: { child?: typeof child; startStep?: "profile" | "goals" | "generate" } = {},
) {
  return render(
    <OnboardingWizard
      open
      onOpenChange={mockOnOpenChange}
      child={overrides.child || child}
      profession="ריפוי בעיסוק"
      startStep={overrides.startStep}
      onComplete={mockOnComplete}
    />,
  );
}

const childB = {
  ...child,
  id: "child-goal-recovery-test-b",
  name: "ילד ב׳",
};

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
    mockFetchGoalBank.mockResolvedValue({
      "מטרות ידניות": ["שיפור השתתפות בפעילות משותפת"],
    });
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

  it("ignores child A recommendations after switching to child B", async () => {
    let resolveChildA!: (value: any) => void;
    let resolveChildB!: (value: any) => void;
    mockFetchGoalRecommendations
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveChildA = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveChildB = resolve;
          }),
      );

    const view = renderWizard();
    fireEvent.click(
      screen.getByRole("button", { name: /שמירה והמשך לאישור מטרות/ }),
    );

    await waitFor(() => {
      expect(mockFetchGoalRecommendations).toHaveBeenCalledWith(
        expect.objectContaining({ childId: child.id }),
      );
    });

    view.rerender(
      <OnboardingWizard
        open
        onOpenChange={mockOnOpenChange}
        child={childB}
        profession="ריפוי בעיסוק"
        onComplete={mockOnComplete}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/אשף הקמת תל"א — ילד ב׳/)).toBeTruthy();
    });
    fireEvent.click(
      screen.getByRole("button", { name: /שמירה והמשך לאישור מטרות/ }),
    );

    await waitFor(() => {
      expect(mockFetchGoalRecommendations).toHaveBeenCalledWith(
        expect.objectContaining({ childId: childB.id }),
      );
    });
    expect(screen.getByText("שיפור השתתפות בפעילות משותפת")).toBeTruthy();

    resolveChildA({
      recommendations: [
        {
          id: "child-a-goal",
          description: "מטרה סודית של ילד א׳",
          category: "ילד א׳",
        },
      ],
    });

    await waitFor(() => {
      expect(screen.queryByText("מטרה סודית של ילד א׳")).toBeNull();
    });

    fireEvent.click(screen.getByText("שיפור השתתפות בפעילות משותפת"));
    await waitFor(() => {
      expect(screen.getByDisplayValue("שיפור השתתפות בפעילות משותפת")).toBeTruthy();
    });

    resolveChildB({
      recommendations: [
        {
          id: "child-b-goal",
          description: "מטרה של ילד ב׳",
          category: "ילד ב׳",
        },
      ],
    });
    await waitFor(() => {
      expect(screen.getByText("מטרה של ילד ב׳")).toBeTruthy();
    });
  });

  it("ignores old-profession recommendations and keeps the current manual goal bank usable", async () => {
    let resolveOldProfession!: (value: any) => void;
    mockFetchGoalRecommendations
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveOldProfession = resolve;
          }),
      )
      .mockResolvedValueOnce({ recommendations: [] });
    mockFetchGoalBank.mockImplementation(async (_client: unknown, selectedProfession: string) => ({
      "מטרות ידניות": [
        selectedProfession === "קלינאות תקשורת"
          ? "הרחבת אוצר מילים"
          : "שיפור השתתפות בפעילות משותפת",
      ],
    }));

    const view = renderWizard();
    fireEvent.click(
      screen.getByRole("button", { name: /שמירה והמשך לאישור מטרות/ }),
    );

    await waitFor(() => {
      expect(mockFetchGoalRecommendations).toHaveBeenCalledWith(
        expect.objectContaining({
          childId: child.id,
          profession: "ריפוי בעיסוק",
        }),
      );
    });

    view.rerender(
      <OnboardingWizard
        open
        onOpenChange={mockOnOpenChange}
        child={child}
        profession="קלינאות תקשורת"
        onComplete={mockOnComplete}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/אשף הקמת תל"א — ילד בדיקה/)).toBeTruthy();
    });
    fireEvent.click(
      screen.getByRole("button", { name: /שמירה והמשך לאישור מטרות/ }),
    );

    await waitFor(() => {
      expect(mockFetchGoalRecommendations).toHaveBeenCalledWith(
        expect.objectContaining({
          childId: child.id,
          profession: "קלינאות תקשורת",
        }),
      );
      expect(screen.getByText("הרחבת אוצר מילים")).toBeTruthy();
    });

    resolveOldProfession({
      recommendations: [
        {
          id: "old-profession-goal",
          description: "מטרה ישנה ממקצוע אחר",
          category: "ריפוי בעיסוק",
        },
      ],
    });

    await waitFor(() => {
      expect(screen.queryByText("מטרה ישנה ממקצוע אחר")).toBeNull();
    });

    fireEvent.click(screen.getByText("הרחבת אוצר מילים"));
    await waitFor(() => {
      expect(screen.getByDisplayValue("הרחבת אוצר מילים")).toBeTruthy();
    });
  });
});