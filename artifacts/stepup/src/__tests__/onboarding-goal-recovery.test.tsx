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
    ai: "מנתח את נתוני הילד",
    saving: "שומר",
  },
  STAGE_ORDER: ["collecting", "ai", "saving"],
}));

vi.mock("@/utils/goal-bank", () => ({
  fetchGoalBankFromDB: mockFetchGoalBank,
  displayClinicalText: (value: string) => value,
  displayDomainLabel: (value: string) => value,
  displayGoalCategory: (value: string) => value,
  displayGoalText: (value: string) => value,
}));

vi.mock("@/utils/toast", () => ({
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

import OnboardingWizard from "@/components/OnboardingWizard";
import { getCurrentSchoolYear } from "@/lib/utils";
import { getProfessionFormConfig } from "@/utils/profession-form-config";
import { saveIepWizardDraft } from "@/utils/iep-wizard-draft";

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
  overrides: {
    child?: typeof child;
    profession?: string;
    startStep?: "profile" | "goals" | "generate";
    priorGoals?: string[];
    renewal?: boolean;
  } = {},
) {
  return render(
    <OnboardingWizard
      open
      onOpenChange={mockOnOpenChange}
      child={overrides.child || child}
      profession={overrides.profession || "ריפוי בעיסוק"}
      startStep={overrides.startStep}
      priorGoals={overrides.priorGoals}
      renewal={overrides.renewal}
      onComplete={mockOnComplete}
    />,
  );
}

async function saveMinimalProfileAndLoadGoals(profession = "ריפוי בעיסוק") {
  const domain = getProfessionFormConfig(profession).domains[0];
  const question = domain.questions[0];
  fireEvent.click(screen.getByTestId("wizard-next-domains"));
  fireEvent.click(screen.getByTestId(`wizard-domain-toggle-${domain.id}`));
  fireEvent.click(screen.getByTestId("wizard-next-questionnaire"));
  fireEvent.click(screen.getByTestId(`guided-question-option-${question.id}-0`));
  fireEvent.click(screen.getByTestId("wizard-save-profile"));
  await waitFor(() => expect(mockFetchGoalRecommendations).toHaveBeenCalled());
}

const approvedSourceGoals = [
  {
    profession: "ריפוי בעיסוק",
    description: " ישתמש/תשתמש באסטרטגיית התארגנות שנלמדה לפני תחילת משימה. ",
  },
  {
    profession: "קלינאות תקשורת",
    description: " יבחר/תבחר בין שתי אפשרויות תקשורתיות באמצעות לוח תקשורת. ",
  },
  {
    profession: "חינוך מיוחד",
    description: " ישלים/תשלים משימה לימודית בת שלושה שלבים בעזרת רצף חזותי. ",
  },
];

function saveGenerateDraft(profession: string, approvedGoals: string[]) {
  saveIepWizardDraft(
    {
      userId: "therapist-recovery-test",
      childId: child.id,
      professionKey: getProfessionFormConfig(profession).professionKey,
      schoolYear: getCurrentSchoolYear(),
      flowStartStep: "profile",
    },
    {
      currentStep: "generate",
      approvedGoals,
    },
  );
}

function childWithCompletedFirstDomain(profession: string) {
  const domain = getProfessionFormConfig(profession).domains[0];
  return {
    ...child,
    selectedDomainIds: [domain.id],
    [domain.notesStorageKey]: "הערה קלינית קיימת",
  };
}

function StatefulWizardHarness() {
  const [open, setOpen] = React.useState(true);
  const [profession, setProfession] = React.useState("ריפוי בעיסוק");

  return (
    <>
      <span data-testid="stateful-profession">{profession}</span>
      <button type="button" onClick={() => setProfession("ריפוי בעיסוק")}>
        בחר ריפוי בעיסוק
      </button>
      <button type="button" onClick={() => setProfession("קלינאות תקשורת")}>
        בחר קלינאות תקשורת
      </button>
      <button type="button" onClick={() => setOpen(true)}>
        פתח אשף
      </button>
      <OnboardingWizard
        open={open}
        onOpenChange={setOpen}
        child={child}
        profession={profession}
        onComplete={mockOnComplete}
      />
    </>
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
    mockFetchGoalRecommendations.mockResolvedValue({ recommendations: [] });
    mockFetchGoalBank.mockResolvedValue({
      "מטרות ידניות": [{ description: "שיפור השתתפות בפעילות משותפת" }],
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

  it("shows and focuses the missing age instead of treating a blank field as zero", async () => {
    renderWizard({ child: { ...child, age: undefined } as typeof child });
    const ageInput = await screen.findByTestId("wizard-child-age") as HTMLInputElement;
    expect(ageInput.value).toBe("");
    expect(screen.getByTestId("wizard-child-age-error").textContent).toContain("חסר גיל תקין");

    fireEvent.click(screen.getByTestId("wizard-next-domains"));
    await waitFor(() => expect(ageInput.getAttribute("aria-invalid")).toBe("true"));
    expect(screen.getByRole("alert").textContent).toContain("חסר גיל תקין");
    expect(mockFetchGoalRecommendations).not.toHaveBeenCalled();
  });

  it("returns to the age field instead of generating a restored plan with age 0", async () => {
    saveGenerateDraft("ריפוי בעיסוק", ["שיפור השתתפות בפעילות משותפת"]);
    renderWizard({
      child: { ...childWithCompletedFirstDomain("ריפוי בעיסוק"), age: undefined } as typeof child,
    });

    fireEvent.click(await screen.findByRole("button", { name: /הפק תל"א לשנת/ }));

    const ageInput = await screen.findByTestId("wizard-child-age") as HTMLInputElement;
    expect(ageInput.value).toBe("");
    expect(screen.getByTestId("wizard-child-age-error").textContent).toContain("חסר גיל תקין");
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockStartBackgroundGeneration).not.toHaveBeenCalled();
  });

  it("blocks a whitespace-only restored plan and generates after a nonblank goal is added", async () => {
    saveGenerateDraft("ריפוי בעיסוק", ["   ", "\t"]);
    renderWizard({ child: childWithCompletedFirstDomain("ריפוי בעיסוק") });

    const generateButton = await screen.findByRole("button", {
      name: /הפק תל"א לשנת/,
    });
    expect(screen.getByRole("alert").textContent).toContain(
      "לאשר או להוסיף לפחות מטרה אחת שאינה ריקה",
    );
    expect((generateButton as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(generateButton);
    expect(mockStartBackgroundGeneration).not.toHaveBeenCalled();

    cleanup();
    localStorage.clear();
    renderWizard();
    await saveMinimalProfileAndLoadGoals();
    await screen.findByTestId("wizard-approved-goals-count");
    expect(
      (screen.getByRole("button", {
        name: "המשך לבניית התל\"א",
      }) as HTMLButtonElement).disabled,
    ).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "הוסף מטרה" }));
    const goalInputs = await screen.findAllByTestId(/^wizard-approved-goal-edit-/);
    const newGoalInput = goalInputs[goalInputs.length - 1];
    fireEvent.change(newGoalInput, {
      target: { value: "השתתפות בפעילות משותפת" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "המשך לבניית התל\"א" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /הפק תל"א לשנת/ }),
    );

    await waitFor(() => {
      expect(mockStartBackgroundGeneration).toHaveBeenCalledTimes(1);
    });
    expect(mockStartBackgroundGeneration).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "initial_iep",
        childId: child.id,
        approvedGoals: ["השתתפות בפעילות משותפת"],
      }),
    );
  });

  it.each(approvedSourceGoals)(
    "sends the exact $profession goal-bank description selected in a fresh wizard",
    async ({ profession, description }) => {
      mockFetchGoalBank.mockResolvedValue({
        "מטרות מאושרות": [{ description }],
      });
      renderWizard({ profession });

      await saveMinimalProfileAndLoadGoals(profession);
      const sourceGoalLabel = await screen.findByText(
        (_content, element) =>
          element?.tagName === "LABEL" &&
          element.textContent?.trim() === description.trim(),
      );
      fireEvent.click(sourceGoalLabel);
      await waitFor(() => {
        expect(
          Array.from(document.querySelectorAll("input")).some(
            (input) => input.value === description,
          ),
        ).toBe(true);
      });

      fireEvent.click(
        screen.getByRole("button", { name: "המשך לבניית התל\"א" }),
      );
      fireEvent.click(screen.getByRole("button", { name: /הפק תל"א לשנת/ }));

      await waitFor(() => {
        expect(mockStartBackgroundGeneration).toHaveBeenCalledTimes(1);
      });
      expect(mockStartBackgroundGeneration).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "initial_iep",
          childId: child.id,
          profession,
          approvedGoals: [description],
        }),
      );
    },
  );

  it.each(approvedSourceGoals)(
    "sends the exact $profession goal description after restoring a draft",
    async ({ profession, description }) => {
      saveGenerateDraft(profession, [description]);
      renderWizard({
        profession,
        child: childWithCompletedFirstDomain(profession),
      });

      await waitFor(() => {
        expect(document.body.textContent).toContain(description);
      });
      fireEvent.click(screen.getByRole("button", { name: /הפק תל"א לשנת/ }));

      await waitFor(() => {
        expect(mockStartBackgroundGeneration).toHaveBeenCalledTimes(1);
      });
      expect(mockStartBackgroundGeneration).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "initial_iep",
          childId: child.id,
          profession,
          approvedGoals: [description],
        }),
      );
    },
  );

  it.each(approvedSourceGoals)(
    "preserves prior $profession goal text and order in a one-click renewal",
    async ({ profession, description }) => {
      const secondDescription = `  מטרה נוספת ב${profession}  `;
      const priorGoals = ["", description, "   ", secondDescription];
      renderWizard({
        profession,
        startStep: "generate",
        priorGoals,
        renewal: true,
      });

      expect(document.body.textContent).toContain(description);
      expect(document.body.textContent).toContain(secondDescription);
      fireEvent.click(
        screen.getByRole("button", { name: "אישור והחלפת התל\"א" }),
      );

      await waitFor(() => {
        expect(mockStartBackgroundGeneration).toHaveBeenCalledTimes(1);
      });
      expect(mockStartBackgroundGeneration).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "initial_iep",
          childId: child.id,
          profession,
          approvedGoals: [description, secondDescription],
        }),
      );
    },
  );

  it("preserves edited and custom goal text and order while omitting blank-only goals", async () => {
    const firstSourceGoal = "מטרה ראשונה מהבנק";
    const secondSourceGoal = "מטרה שנייה מהבנק";
    const editedGoal = "  מטרה שהמטפלת ערכה בדיוק  ";
    const customGoal = "  מטרה אישית חדשה בדיוק  ";
    mockFetchGoalBank.mockResolvedValue({
      "מטרות מאושרות": [
        { description: firstSourceGoal },
        { description: secondSourceGoal },
      ],
    });
    renderWizard();

    await saveMinimalProfileAndLoadGoals();
    const firstGoalLabel = await screen.findByText(firstSourceGoal);
    const secondGoalLabel = await screen.findByText(secondSourceGoal);
    fireEvent.click(firstGoalLabel);
    fireEvent.click(secondGoalLabel);

    const firstApprovedInput = await screen.findByDisplayValue(firstSourceGoal);
    fireEvent.change(firstApprovedInput, { target: { value: editedGoal } });

    fireEvent.click(screen.getByRole("button", { name: "הוסף מטרה" }));
    const blankCustomInput = await screen.findByDisplayValue("");
    fireEvent.change(blankCustomInput, { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "הוסף מטרה" }));
    const approvedGoalInputs = await screen.findAllByTestId(/^wizard-approved-goal-edit-/);
    const customGoalInput = approvedGoalInputs.find(
      (input) => (input as HTMLInputElement).value === "",
    );
    if (!customGoalInput) throw new Error("Expected a new blank custom-goal input");
    fireEvent.change(customGoalInput, { target: { value: customGoal } });

    fireEvent.click(
      screen.getByRole("button", { name: "המשך לבניית התל\"א" }),
    );
    fireEvent.click(screen.getByRole("button", { name: /הפק תל"א לשנת/ }));

    const expectedGoals = [editedGoal, secondSourceGoal, customGoal];
    await waitFor(() => {
      expect(mockStartBackgroundGeneration).toHaveBeenCalledTimes(1);
    });
    expect(mockStartBackgroundGeneration).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "initial_iep",
        childId: child.id,
        approvedGoals: expectedGoals,
      }),
    );

    const generationSave = [...mockUpdate.mock.calls]
      .reverse()
      .find(([values]) => "yearly_goals" in values)?.[0];
    expect(generationSave?.yearly_goals).toEqual(
      expectedGoals.map((description, index) => ({
        id: `approved_${index + 1}`,
        description,
        status: "not_started",
        category: "מאושר",
      })),
    );
  });

  it("keeps server-bank fallback suggestions unselected until therapist approval", async () => {
    mockFetchGoalRecommendations.mockResolvedValue({
      recommendations: [
        {
          id: "bank-1",
          description: "שיפור השתתפות בפעילות משותפת",
          category: "מטרות ידניות",
        },
      ],
      reason: "deterministic_fallback",
      message: "הוצעו מטרות מתוך בנק המטרות. אפשר לערוך או להחליף אותן.",
    });
    renderWizard();

    await saveMinimalProfileAndLoadGoals();

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledTimes(1);
      expect(mockFetchGoalRecommendations).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.getByTestId("wizard-approved-goals-count").textContent).toContain(
        "מטרות מאושרות (0)",
      );
    });
    expect(document.body.textContent).toContain("מטרות ידניות");
    expect(document.body.textContent).toContain(
      "הוצעו מטרות מתוך בנק המטרות",
    );
    expect(screen.getByDisplayValue("שיפור השתתפות בפעילות משותפת")).toBeTruthy();
    const suggestedGoalCheckbox = document.getElementById("recommended-bank-1");
    if (!suggestedGoalCheckbox) throw new Error("Expected the suggested goal checkbox");
    expect(suggestedGoalCheckbox.getAttribute("data-state")).toBe("unchecked");
    fireEvent.click(suggestedGoalCheckbox);
    await waitFor(() => {
      expect(screen.getByTestId("wizard-approved-goals-count").textContent).toContain(
        "מטרות מאושרות (1)",
      );
    });

    fireEvent.click(
      screen.getByRole("button", { name: "המשך לבניית התל\"א" }),
    );
    expect(screen.queryByText("תצפית ראשונית")).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: /הפק תל"א לשנת/ }),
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
  }, 15000);

  it("keeps stage four closed after an AI error and allows an explicit retry", async () => {
    mockFetchGoalRecommendations
      .mockRejectedValueOnce(new Error("ניתוח AI לא זמין"))
      .mockResolvedValueOnce({
        recommendations: [{
          id: "bank-1",
          description: "שיפור השתתפות בפעילות משותפת",
          category: "מטרות ידניות",
        }],
      });
    renderWizard();

    await saveMinimalProfileAndLoadGoals();

    await waitFor(() => {
      expect(mockFetchGoalRecommendations).toHaveBeenCalledTimes(1);
      expect(document.body.textContent).toContain("ניתוח AI לא זמין");
    });
    expect(screen.getByTestId("wizard-profile-step")).toBeTruthy();
    expect(screen.queryByTestId("wizard-approved-goals-count")).toBeNull();

    fireEvent.click(screen.getByTestId("wizard-save-profile"));
    expect(await screen.findByDisplayValue("שיפור השתתפות בפעילות משותפת")).toBeTruthy();
    expect(mockFetchGoalRecommendations).toHaveBeenCalledTimes(2);
  });

  it("ignores child A recommendations after switching to child B", async () => {
    let resolveChildA!: (value: any) => void;
    mockFetchGoalRecommendations
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveChildA = resolve;
          }),
      )
      .mockResolvedValueOnce({
        recommendations: [{
          id: "child-b-goal",
          description: "מטרה של ילד ב׳",
          category: "ילד ב׳",
        }],
      });

    const view = renderWizard();
    await saveMinimalProfileAndLoadGoals();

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

    await screen.findByTestId("wizard-profile-step");
    expect(screen.getByText(/אשף הקמת תל"א — ילד ב׳/)).toBeTruthy();
    await saveMinimalProfileAndLoadGoals();

    await waitFor(() => {
      expect(mockFetchGoalRecommendations).toHaveBeenCalledWith(
        expect.objectContaining({ childId: childB.id }),
      );
    });
    await waitFor(() => {
      expect(screen.getByText("מטרה של ילד ב׳")).toBeTruthy();
    });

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

    expect(screen.queryByText("מטרה סודית של ילד א׳")).toBeNull();
  });

  it("ignores old-profession recommendations and keeps the current goal bank manual", async () => {
    let resolveOldProfession!: (value: any) => void;
    mockFetchGoalRecommendations
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveOldProfession = resolve;
          }),
      )
      .mockResolvedValueOnce({
        recommendations: [],
        reason: "insufficient_bank",
        message: "אפשר לבחור מטרות מבנק המטרות ידנית.",
      });
    mockFetchGoalBank.mockImplementation(async (_client: unknown, selectedProfession: string) => ({
      "מטרות ידניות": [
        {
          description: selectedProfession === "קלינאות תקשורת"
            ? "הרחבת אוצר מילים"
            : "שיפור השתתפות בפעילות משותפת",
        },
      ],
    }));

    const view = renderWizard();
    await saveMinimalProfileAndLoadGoals("ריפוי בעיסוק");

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

    await screen.findByTestId("wizard-profile-step");
    expect(screen.getByText(/אשף הקמת תל"א — ילד בדיקה/)).toBeTruthy();
    await saveMinimalProfileAndLoadGoals("קלינאות תקשורת");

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
      expect(mockFetchGoalRecommendations).toHaveBeenCalledWith(
        expect.objectContaining({
          childId: child.id,
          profession: "קלינאות תקשורת",
        }),
      );
       expect(screen.getByText("הרחבת אוצר מילים")).toBeTruthy();
       expect(screen.queryByDisplayValue("הרחבת אוצר מילים")).toBeNull();
    });

    await waitFor(() => {
      expect(screen.queryByDisplayValue("מטרה ישנה ממקצוע אחר")).toBeNull();
    });

    await waitFor(() => {
      expect(screen.getByText("הרחבת אוצר מילים")).toBeTruthy();
      expect(screen.queryByDisplayValue("הרחבת אוצר מילים")).toBeNull();
    });
  });

  it("restores each specialty's draft after closing and reopening without cross-specialty goals", async () => {
    mockFetchGoalRecommendations.mockImplementation(
      async ({ profession: selectedProfession }: { profession: string }) => ({
        recommendations: [
          {
            id: selectedProfession === "ריפוי בעיסוק" ? "ot-recommendation" : "speech-recommendation",
            description:
              selectedProfession === "ריפוי בעיסוק"
                ? "המלצת ריפוי בעיסוק"
                : "המלצת קלינאות תקשורת",
            category: selectedProfession,
          },
        ],
      }),
    );
    mockFetchGoalBank.mockImplementation(
      async (_client: unknown, selectedProfession: string) => ({
        "מטרות ידניות": [
          {
            description: selectedProfession === "ריפוי בעיסוק"
              ? "מטרה ידנית בריפוי בעיסוק"
              : "מטרה ידנית בקלינאות תקשורת",
          },
        ],
      }),
    );

    render(<StatefulWizardHarness />);

    const resubmitRestoredProfile = async () => {
      const retryButton = await screen.findByTestId("wizard-retry-recommendations");
      expect((retryButton as HTMLButtonElement).disabled).toBe(false);
      const callsBeforeSubmit = mockFetchGoalRecommendations.mock.calls.length;
      fireEvent.click(retryButton);
      await waitFor(() => {
        expect(mockFetchGoalRecommendations).toHaveBeenCalledTimes(callsBeforeSubmit + 1);
      });
      await screen.findByTestId("wizard-approved-goals-count");
    };
    const enterGoals = async () => {
      if (screen.queryByTestId("wizard-next-domains")) {
        await saveMinimalProfileAndLoadGoals(
          screen.getByTestId("stateful-profession").textContent || "ריפוי בעיסוק",
        );
      }
      if (screen.queryByTestId("wizard-retry-recommendations")) {
        await resubmitRestoredProfile();
      }
      await waitFor(() => {
        expect(screen.getByTestId("wizard-approved-goals-count").textContent).toContain(
          "מטרות מאושרות (0)",
        );
      }, { timeout: 10_000 });
    };
    const closeWizard = async () => {
      fireEvent.click(screen.getByRole("button", { name: "שמירה וסגירה" }));
      await waitFor(() => {
        expect(screen.queryByText("מטרות מאושרות")).toBeNull();
      });
    };

    await enterGoals();
    expect(screen.getByText("המלצת ריפוי בעיסוק")).toBeTruthy();
    expect(screen.getByText("מטרה ידנית בריפוי בעיסוק")).toBeTruthy();
    fireEvent.click(screen.getByText("מטרה ידנית בריפוי בעיסוק"));
    await waitFor(() => {
      expect(screen.getByDisplayValue("מטרה ידנית בריפוי בעיסוק")).toBeTruthy();
    });
    await closeWizard();

    fireEvent.click(screen.getByRole("button", { name: "בחר קלינאות תקשורת" }));
    fireEvent.click(screen.getByRole("button", { name: "פתח אשף" }));
    await enterGoals();
    expect(screen.getByText("המלצת קלינאות תקשורת")).toBeTruthy();
    expect(screen.getByText("מטרה ידנית בקלינאות תקשורת")).toBeTruthy();
    expect(screen.queryByText("המלצת ריפוי בעיסוק")).toBeNull();
    expect(screen.queryByText("מטרה ידנית בריפוי בעיסוק")).toBeNull();
    fireEvent.click(screen.getByText("מטרה ידנית בקלינאות תקשורת"));
    await waitFor(() => {
      expect(screen.getByDisplayValue("מטרה ידנית בקלינאות תקשורת")).toBeTruthy();
    });
    await closeWizard();

    fireEvent.click(screen.getByRole("button", { name: "פתח אשף" }));
    await resubmitRestoredProfile();
    await waitFor(() => {
      expect(screen.getByDisplayValue("המלצת קלינאות תקשורת")).toBeTruthy();
      expect(screen.getByDisplayValue("מטרה ידנית בקלינאות תקשורת")).toBeTruthy();
    });
    expect(screen.queryByText("המלצת ריפוי בעיסוק")).toBeNull();
    expect(screen.queryByText("מטרה ידנית בריפוי בעיסוק")).toBeNull();
    await closeWizard();

    fireEvent.click(screen.getByRole("button", { name: "בחר ריפוי בעיסוק" }));
    fireEvent.click(screen.getByRole("button", { name: "פתח אשף" }));
    await resubmitRestoredProfile();
    await waitFor(() => {
      expect(screen.getByDisplayValue("המלצת ריפוי בעיסוק")).toBeTruthy();
      expect(screen.getByDisplayValue("מטרה ידנית בריפוי בעיסוק")).toBeTruthy();
    });
    expect(screen.queryByText("המלצת קלינאות תקשורת")).toBeNull();
    expect(screen.queryByText("מטרה ידנית בקלינאות תקשורת")).toBeNull();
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
    await saveMinimalProfileAndLoadGoals(professions[0]);

    await waitFor(() => {
      expect(recommendationResolvers[professions[0]]).toBeDefined();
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
    await screen.findByTestId("wizard-profile-step");
    recommendationResolvers[professions[0]]({
      recommendations: [{
        id: "first-profession-recommendation",
        description: "מטרה ישנה מהמלצה",
        category: "ריפוי בעיסוק",
      }],
    });
    await saveMinimalProfileAndLoadGoals(professions[1]);
    await waitFor(() => {
      expect(recommendationResolvers[professions[1]]).toBeDefined();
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
    await screen.findByTestId("wizard-profile-step");
    recommendationResolvers[professions[1]]({
      recommendations: [{
        id: "second-profession-recommendation",
        description: "מטרה אמצעית מהמלצה",
        category: "קלינאות תקשורת",
      }],
    });
    await saveMinimalProfileAndLoadGoals(professions[2]);
    await waitFor(() => {
      expect(recommendationResolvers[professions[2]]).toBeDefined();
    });

    recommendationResolvers[professions[2]]({
      recommendations: [{
        id: "final-profession-recommendation",
        description: "מטרה סופית מהמלצה",
        category: "פיזיותרפיה",
      }],
    });
    await waitFor(() => {
      expect(bankResolvers[professions[2]]).toBeDefined();
    });
    bankResolvers[professions[2]]({
      "מטרות פיזיותרפיה": [{ description: "מטרה סופית ידנית" }],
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