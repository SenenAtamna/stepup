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

  it("shows only the final profession after several rapid switches with out-of-order responses", async () => {
    const professions = ["ריפוי בעיסוק", "קלינאות תקשורת", "פיזיותרפיה"];
    const recommendationResolvers: Record<string, (value: any) => void> = {};
    const bankResolvers: Record<string, (value: any) => void> = {};

    mockFetchGoalRecommendations.mockImplementation(
      ({ profession: selectedProfession }: { profession: string }) =>
        new Promise((resolve) => {
          recommendationResolvers[selectedProfession] = resolve;
        }),
    );
    mockFetchGoalBank.mockImplementation(
      async (_client: unknown, selectedProfession: string) =>
        new Promise((resolve) => {
          bankResolvers[selectedProfession] = resolve;
        }),
    );

    const view = renderWizard();
    fireEvent.click(
      screen.getByRole("button", { name: /שמירה והמשך לאישור מטרות/ }),
    );

    await waitFor(() => {
      expect(recommendationResolvers[professions[0]]).toBeDefined();
      expect(bankResolvers[professions[0]]).toBeDefined();
    });

    view.rerender(
      <OnboardingWizard
        open
        onOpenChange={mockOnOpenChange}
        child={child}
        profession={professions[1]}
        onComplete={mockOnComplete}
      />,
    );
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /שמירה והמשך לאישור מטרות/ })).toBeTruthy();
    });
    fireEvent.click(
      screen.getByRole("button", { name: /שמירה והמשך לאישור מטרות/ }),
    );
    await waitFor(() => {
      expect(recommendationResolvers[professions[1]]).toBeDefined();
      expect(bankResolvers[professions[1]]).toBeDefined();
    });

    view.rerender(
      <OnboardingWizard
        open
        onOpenChange={mockOnOpenChange}
        child={child}
        profession={professions[2]}
        onComplete={mockOnComplete}
      />,
    );
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /שמירה והמשך לאישור מטרות/ })).toBeTruthy();
    });
    fireEvent.click(
      screen.getByRole("button", { name: /שמירה והמשך לאישור מטרות/ }),
    );
    await waitFor(() => {
      expect(recommendationResolvers[professions[2]]).toBeDefined();
      expect(bankResolvers[professions[2]]).toBeDefined();
    });

    recommendationResolvers[professions[2]]({
      recommendations: [
        {
          id: "final-profession-recommendation",
          description: "מטרה סופית מהמלצה",
          category: "פיזיותרפיה",
        },
      ],
    });
    bankResolvers[professions[2]]({
      "מטרות פיזיותרפיה": ["מטרה סופית ידנית"],
    });
    recommendationResolvers[professions[0]]({
      recommendations: [
        {
          id: "first-profession-recommendation",
          description: "מטרה ישנה מהמלצה",
          category: "ריפוי בעיסוק",
        },
      ],
    });
    bankResolvers[professions[1]]({
      "מטרות קלינאות": ["מטרה אמצעית ידנית"],
    });
    recommendationResolvers[professions[1]]({
      recommendations: [
        {
          id: "second-profession-recommendation",
          description: "מטרה אמצעית מהמלצה",
          category: "קלינאות תקשורת",
        },
      ],
    });
    bankResolvers[professions[0]]({
      "מטרות ריפוי בעיסוק": ["מטרה ישנה ידנית"],
    });

    await waitFor(() => {
      expect(screen.getByText("מטרה סופית מהמלצה")).toBeTruthy();
      expect(screen.getByText("מטרה סופית ידנית")).toBeTruthy();
    });
    expect(screen.queryByText("מטרה ישנה מהמלצה")).toBeNull();
    expect(screen.queryByText("מטרה אמצעית מהמלצה")).toBeNull();
    expect(screen.queryByText("מטרה ישנה ידנית")).toBeNull();
    expect(screen.queryByText("מטרה אמצעית ידנית")).toBeNull();
  });
});