// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import PreparationWorkspaceComponent from "@/components/PreparationWorkspace";

function PreparationWorkspace(props: any) {
  const child = Object.assign({
    age: 5,
    sensoryStatus: "נבדק",
    motorGrossStatus: "נבדק",
    motorFineStatus: "נבדק",
  }, props.child);
  return (
    <PreparationWorkspaceComponent
      {...props}
      child={child}
    />
  );
}

function openDisclosure(testId: string) {
  const disclosure = screen.getByTestId(testId) as HTMLDetailsElement;
  if (!disclosure.open) fireEvent.click(disclosure.querySelector("summary")!);
}

const mocks = vi.hoisted(() => ({
  update: vi.fn(async (_id: string, _patch: unknown) => undefined),
  generate: vi.fn(async (_input: unknown): Promise<{ data: any; error: any }> => ({ data: {}, error: null })),
  downloadDocx: vi.fn(async (_id: string) => undefined),
  emailDocx: vi.fn(async (_id: string) => undefined),
  createTemplateFallback: vi.fn(async (_input: unknown) => ({
    id: "prep-fallback",
    generation_metadata: { fallback_source: "stepup_visual_worksheet_library" },
  })),
  refetch: vi.fn(),
  navigate: vi.fn(),
  preparationLoadError: false,
  preparation: {
    id: "prep-1",
    therapist_id: "therapist-1",
    child_id: "child-1",
    session_date: "2026-11-20",
    status: "ready",
    therapist_instruction: "",
    therapist_plan: {},
    activities: [],
    materials: [],
    goal_links: [],
    worksheet: { title: "דף קיים", child_message: "", instructions: "", prompts: [] },
    created_at: "2026-11-12T08:00:00.000Z",
    updated_at: "2026-11-12T08:00:00.000Z",
  },
  history: [] as any[],
}));

vi.mock("@/lib/session-preparations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/session-preparations")>()),
  generateSessionPreparation: mocks.generate,
  downloadSessionPreparationDocx: mocks.downloadDocx,
  emailSessionPreparationDocx: mocks.emailDocx,
}));

vi.mock("@/hooks/use-session-preparations", () => ({
  useSessionPreparations: () => ({
    preparations: mocks.preparationLoadError ? [] : (mocks.history.length ? mocks.history : [mocks.preparation]),
    isLoading: false,
    error: mocks.preparationLoadError ? new Error("session preparation unavailable") : null,
    refetch: mocks.refetch,
    update: mocks.update,
    createTemplateFallback: mocks.createTemplateFallback,
  }),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => mocks.navigate,
}));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.generate.mockResolvedValue({ data: {}, error: null });
  mocks.downloadDocx.mockResolvedValue(undefined);
  mocks.emailDocx.mockResolvedValue(undefined);
  mocks.preparationLoadError = false;
  mocks.preparation = {
    id: "prep-1",
    therapist_id: "therapist-1",
    child_id: "child-1",
    session_date: "2026-11-20",
    status: "ready",
    therapist_instruction: "",
    therapist_plan: {},
    activities: [],
    materials: [],
    goal_links: [],
    worksheet: { title: "דף קיים", child_message: "", instructions: "", prompts: [] },
    created_at: "2026-11-12T08:00:00.000Z",
    updated_at: "2026-11-12T08:00:00.000Z",
  };
  mocks.history = [];
});

describe("worksheet selection and editing", () => {
  it("downloads the combined Word guide and reports secure email delivery", async () => {
    render(<PreparationWorkspace child={{ id: "child-1", name: "Synthetic child", schedule: null } as any} />);

    fireEvent.click(screen.getByTestId("button-download-preparation-docx"));
    await waitFor(() => expect(mocks.downloadDocx).toHaveBeenCalledWith("prep-1", "Synthetic child"));
    expect(screen.getByTestId("preparation-docx-status").textContent).toContain("מוכן לפתיחה או לשמירה");

    fireEvent.click(screen.getByTestId("button-email-preparation-docx"));
    await waitFor(() => expect(mocks.emailDocx).toHaveBeenCalledWith("prep-1"));
    expect(screen.getByTestId("preparation-docx-status").textContent).toContain("קישור מאובטח");
  });

  it("requires a complete profile before preparation documents can be created", () => {
    const onCompleteProfile = vi.fn();
    render(<PreparationWorkspace
      child={{
        id: "child-incomplete",
        name: "Synthetic child",
        age: null,
        sensoryStatus: "",
        motorGrossStatus: "",
        motorFineStatus: "",
        socialStatus: "",
        cognitiveStatus: "",
        adlStatus: "",
        schedule: null,
      } as any}
      onCompleteProfile={onCompleteProfile}
    />);

    expect(screen.getByTestId("preparation-profile-required").textContent).toContain("פרופיל מלא");
    expect((screen.getByRole("button", { name: /צור \/ רענן הכנה/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("button-download-preparation-docx") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "השלמת פרופיל" }));
    expect(onCompleteProfile).toHaveBeenCalledOnce();
    expect(mocks.generate).not.toHaveBeenCalled();
    expect(mocks.downloadDocx).not.toHaveBeenCalled();
  });

  it("shows a clear document-generation error", async () => {
    mocks.downloadDocx.mockRejectedValueOnce(new Error("המכסה היומית נוצלה"));
    render(<PreparationWorkspace child={{ id: "child-1", name: "Synthetic child", schedule: null } as any} />);

    fireEvent.click(screen.getByTestId("button-download-preparation-docx"));
    await waitFor(() =>
      expect(screen.getByTestId("preparation-docx-status").textContent).toContain("המכסה היומית נוצלה"),
    );
  });

  it("labels AI and StepUp-template history while preserving revision and automatic labels", () => {
    const basePreparation = {
      ...mocks.preparation,
      session_date: "2026-11-20",
    };
    mocks.history = [
      {
        ...basePreparation,
        id: "prep-ai",
        created_at: "2026-11-12T10:00:00.000Z",
        generation_metadata: { source: "ai", automatic: true },
      },
      {
        ...basePreparation,
        id: "prep-template",
        created_at: "2026-11-12T09:00:00.000Z",
        generation_metadata: {
          source: "stepup_template",
          fallback_source: "stepup_visual_worksheet_library",
        },
      },
    ];
    render(<PreparationWorkspace child={{ id: "child-1", name: "ילד", schedule: null } as any} />);

    const aiChoice = screen.getByTestId("preparation-history-prep-ai");
    const templateChoice = screen.getByTestId("preparation-history-prep-template");
    expect(aiChoice.textContent).toContain("נוצרה ב-AI");
    expect(aiChoice.textContent).toContain("גרסה 2");
    expect(aiChoice.textContent).toContain("אוטומטית");
    expect(templateChoice.textContent).toContain("תבנית StepUp");
    expect(templateChoice.textContent).toContain("גרסה 1");

    // Re-selecting a history item uses its persisted source metadata, as it does after a refetch.
    fireEvent.click(templateChoice);
    expect(screen.getByTestId("preparation-history-prep-template").textContent).toContain("תבנית StepUp");
  });
  it("creates a requested activity from type, skill, age, and difficulty", () => {
    render(<PreparationWorkspace child={{ id: "child-1", name: "ילד", schedule: null } as any} profession="ריפוי בעיסוק" />);
    fireEvent.click(screen.getByTestId("summary-worksheet-library"));
    expect(
      [...(screen.getByTestId("select-worksheet-builder-activity") as HTMLSelectElement).options]
        .map((option) => option.value),
    ).toEqual(["coloring", "cut-paste", "maze", "matching", "tracing"]);
    fireEvent.change(screen.getByTestId("select-worksheet-builder-activity"), { target: { value: "matching" } });
    fireEvent.change(screen.getByTestId("input-worksheet-builder-skill"), { target: { value: "התאמת פריטים" } });
    fireEvent.change(screen.getByTestId("select-worksheet-builder-level"), { target: { value: "challenge" } });
    fireEvent.change(screen.getByTestId("input-worksheet-builder-age"), { target: { value: "7–10" } });
    fireEvent.click(screen.getByTestId("button-create-visual-worksheet"));

    const preparationPreview = screen.getAllByTestId("visual-worksheet")[0];
    expect(preparationPreview.textContent).toContain("התאמת פריטים");
    expect(preparationPreview.textContent).toContain("מאתגר");
    expect(preparationPreview.textContent).toContain("7–10");
    expect(screen.getByTestId("matching-activity-items").querySelectorAll(".contents")).toHaveLength(6);
  });

  it("copies an original template into the preparation and saves edits as structured visuals", async () => {
    render(<PreparationWorkspace child={{ id: "child-1", name: "ילד", schedule: null } as any} profession="ריפוי בעיסוק" />);

    const worksheetEditor = screen.getByTestId("child-worksheet-editor-disclosure") as HTMLDetailsElement;
    expect(worksheetEditor.open).toBe(false);
    fireEvent.click(worksheetEditor.querySelector("summary")!);
    expect(worksheetEditor.open).toBe(true);

    fireEvent.click(screen.getByTestId("summary-worksheet-library"));
    fireEvent.click(screen.getByTestId("button-worksheet-template-coloring-garden"));
    fireEvent.change(screen.getByTestId("input-worksheet-title"), { target: { value: "צביעה מותאמת" } });
    fireEvent.change(screen.getByTestId("input-worksheet-instructions"), { target: { value: "צבעו לאט והוסיפו פרח." } });
    fireEvent.change(screen.getByTestId("input-worksheet-skill"), { target: { value: "תיאום יד ועין" } });
    fireEvent.change(screen.getByTestId("select-worksheet-level"), { target: { value: "challenge" } });
    expect(screen.getAllByTestId("visual-worksheet")[0].textContent).toContain("צביעה מותאמת");

    fireEvent.click(screen.getByText("שמור עריכה"));

    await waitFor(() => expect(mocks.update).toHaveBeenCalledOnce());
    const savedPatch = mocks.update.mock.calls[0][1] as any;
    expect(savedPatch.worksheet).toMatchObject({
      title: "צביעה מותאמת",
      instructions: "צבעו לאט והוסיפו פרח.",
      visual: {
        templateId: "coloring-garden",
        activityType: "coloring",
        skill: "תיאום יד ועין",
        difficulty: "challenge",
      },
    });
    expect(savedPatch.worksheet).not.toHaveProperty("therapist_notes");
  });

  it("sends the chosen approved goal, interest, and support level to session preparation", async () => {
    render(<PreparationWorkspace child={{
      id: "child-1",
      name: "ילד",
      age: 5,
      schedule: null,
      yearlyGoals: [{
        id: "goal-1",
        description: "ישפר אחיזת עיפרון",
        category: "מוטוריקה עדינה",
        status: "in_progress",
      }],
    } as any} />);

    fireEvent.change(screen.getByTestId("select-preparation-target-goal"), { target: { value: "goal-1" } });
    openDisclosure("preparation-adjustments-disclosure");
    fireEvent.click(screen.getByTestId("chip-preparation-theme-dinosaurs"));
    fireEvent.click(screen.getByTestId("chip-preparation-support-full_support"));
    fireEvent.click(screen.getByRole("button", { name: /צור \/ רענן הכנה/ }));

    await waitFor(() => expect(mocks.generate).toHaveBeenCalledWith(expect.objectContaining({
      childId: "child-1",
      targetGoalId: "goal-1",
      quickThemeInterest: "dinosaurs",
      difficultyScaffoldingLevel: "full_support",
    })));
  });

  it("uses an active IEP goal passed from the child profile when it is absent from yearly goals", async () => {
    render(
      <PreparationWorkspace
        child={{
          id: "child-1",
          name: "Synthetic child",
          age: 5,
          schedule: null,
          yearlyGoals: [],
        } as any}
        profession="ריפוי בעיסוק"
        approvedGoals={[{
          id: "iep-goal-1",
          description: "ישפר תכנון ואחיזת מספריים",
          category: "מוטוריקה עדינה",
          profession: "occupational_therapy",
          status: "in_progress",
          sourceLabel: "תל״א אישית",
        }]}
      />,
    );

    expect((screen.getByTestId("select-preparation-target-goal") as HTMLSelectElement).value)
      .toBe("");
    fireEvent.change(screen.getByTestId("select-preparation-target-goal"), { target: { value: "iep-goal-1" } });
    fireEvent.click(screen.getByRole("button", { name: /צור \/ רענן הכנה/ }));

    await waitFor(() => expect(mocks.generate).toHaveBeenCalledWith(expect.objectContaining({
      targetGoalId: "iep-goal-1",
    })));
  });

  it("does not let a goal from another profession enter the preparation request", async () => {
    render(
      <PreparationWorkspace
        child={{
          id: "child-1",
          name: "Synthetic child",
          age: 5,
          schedule: null,
          yearlyGoals: [],
        } as any}
        profession="occupational_therapy"
        approvedGoals={[{
          id: "slp-goal",
          description: "ירחיב אוצר מילים",
          profession: "speech_language_pathology",
          status: "in_progress",
        }]}
      />,
    );

    const foreignGoalOption = screen.getByRole("option", { name: /ירחיב אוצר מילים/ });
    expect(foreignGoalOption).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("button", { name: /צור \/ רענן הכנה/ }));

    await waitFor(() => expect(mocks.generate).toHaveBeenCalledWith(expect.objectContaining({
      targetGoalId: undefined,
    })));
  });

  it("selects the newly saved preparation after generation returns its ID", async () => {
    const newPreparation = {
      ...mocks.preparation,
      id: "prep-new",
      session_date: "2026-11-27",
      therapist_plan: { focus: "NEW-SAVED-FOCUS" },
    };
    mocks.history = [mocks.preparation];
    mocks.generate.mockImplementationOnce(async () => {
      mocks.history = [newPreparation, mocks.preparation];
      return { data: { preparationId: "prep-new" }, error: null };
    });
    render(
      <PreparationWorkspace
        child={{ id: "child-1", name: "Synthetic child", age: 5, schedule: null } as any}
        profession="ריפוי בעיסוק"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /צור \/ רענן הכנה/ }));

    await waitFor(() =>
      expect(screen.getByTestId("session-tailoring-summary").textContent).toContain("NEW-SAVED-FOCUS"),
    );
  });

  it("creates a manual preparation without a schedule, session, notes, or chosen interest", async () => {
    render(<PreparationWorkspace child={{
      id: "child-1",
      name: "ילד",
      age: 5,
      schedule: null,
      yearlyGoals: [{
        id: "goal-1",
        description: "ישפר אחיזת עיפרון",
        category: "מוטוריקה עדינה",
        status: "in_progress",
      }],
    } as any} />);

    openDisclosure("preparation-adjustments-disclosure");
    expect(screen.getByTestId("chip-preparation-theme-none").getAttribute("aria-pressed")).toBe("true");
    fireEvent.change(screen.getByTestId("select-preparation-target-goal"), { target: { value: "goal-1" } });
    const dateInput = document.querySelector<HTMLInputElement>('input[type="date"]');
    expect(dateInput?.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    fireEvent.click(screen.getByRole("button", { name: /צור \/ רענן הכנה/ }));

    await waitFor(() => expect(mocks.generate).toHaveBeenCalledOnce());
    expect(mocks.generate).toHaveBeenCalledWith(expect.objectContaining({
      childId: "child-1",
      sessionDate: dateInput?.value,
      therapistInstruction: "",
      targetGoalId: "goal-1",
      automatic: false,
    }));
    expect(mocks.generate.mock.calls[0][0]).not.toHaveProperty("sessionId");
    expect((mocks.generate.mock.calls[0][0] as any).quickThemeInterest).toBeUndefined();
  });

  it("shows distinct recovery guidance for a contract failure and an unavailable provider", async () => {
    mocks.generate.mockResolvedValueOnce({
      data: null,
      error: Object.assign(new Error("הפעילות לא נקשרה למטרה המאושרת שנבחרה"), {
        code: "session_preparation_contract_missing_goal_link",
      }),
    });
    render(<PreparationWorkspace child={{
      id: "child-1",
      name: "ילד",
      age: 5,
      schedule: null,
      yearlyGoals: [{ id: "goal-1", description: "ישפר אחיזת עיפרון", status: "in_progress" }],
    } as any} />);

    fireEvent.click(screen.getByRole("button", { name: /צור \/ רענן הכנה/ }));
    let panel = await screen.findByTestId("preparation-recovery-panel");
    expect(panel.textContent).toContain("יצירת ההכנה לא הצליחה");
    expect(panel.textContent).toContain("הפעילות לא נקשרה למטרה המאושרת שנבחרה");
    expect(panel.textContent).not.toContain("אין מטרה מאושרת שניתן לקשר");

    cleanup();
    mocks.generate.mockReset();
    mocks.generate.mockResolvedValueOnce({
      data: null,
      error: Object.assign(new Error("שירות יצירת ההצעות אינו זמין כרגע"), {
        code: "session_preparation_provider_failure",
      }),
    });
    render(<PreparationWorkspace child={{
      id: "child-1",
      name: "ילד",
      age: 5,
      schedule: null,
      yearlyGoals: [{ id: "goal-1", description: "ישפר אחיזת עיפרון", status: "in_progress" }],
    } as any} />);
    fireEvent.click(screen.getByRole("button", { name: /צור \/ רענן הכנה/ }));
    panel = await screen.findByTestId("preparation-recovery-panel");
    expect(panel.textContent).toContain("שירות יצירת ההצעות אינו זמין");
    expect(panel.textContent).toContain("שירות יצירת ההצעות אינו זמין כרגע");
  });

  it("sends the normalized profession label and explains a genuinely missing bank", async () => {
    mocks.generate.mockResolvedValueOnce({
      data: null,
      error: Object.assign(new Error("לא נמצאה במאגר המאושר פעילות"), {
        code: "session_preparation_contract_no_supported_activities",
      }),
    });
    render(
      <PreparationWorkspace
        profession="speech_language_pathology"
        child={{
          id: "child-1",
          name: "ילד",
          age: 5,
          schedule: null,
          yearlyGoals: [{
            id: "goal-1",
            description: "יתרגל אוצר מילים",
            profession: "speech_language_pathology",
            status: "in_progress",
          }],
        } as any}
      />,
    );

    fireEvent.change(screen.getByTestId("select-preparation-target-goal"), { target: { value: "goal-1" } });
    fireEvent.click(screen.getByRole("button", { name: /צור \/ רענן הכנה/ }));
    const panel = await screen.findByTestId("preparation-recovery-panel");
    expect(panel.textContent).toContain("לא נמצאה פעילות מאושרת למקצוע ולגיל שבתיק");
    expect(mocks.generate).toHaveBeenCalledWith(expect.objectContaining({
      profession: "קלינאות תקשורת",
      targetGoalId: "goal-1",
    }));
  });

  it("asks the therapist to refresh when the previously selected goal is no longer active", async () => {
    mocks.generate.mockResolvedValueOnce({
      data: null,
      error: Object.assign(new Error("המטרה שנבחרה אינה מופיעה כמטרה פעילה"), {
        code: "session_preparation_goal_invalid",
      }),
    });
    render(<PreparationWorkspace child={{
      id: "child-1",
      name: "ילד",
      age: 5,
      schedule: null,
      yearlyGoals: [{ id: "goal-1", description: "ישפר אחיזת עיפרון", status: "in_progress" }],
    } as any} />);

    fireEvent.click(screen.getByRole("button", { name: /צור \/ רענן הכנה/ }));
    const panel = await screen.findByTestId("preparation-recovery-panel");
    expect(panel.textContent).toContain("המטרה שנבחרה אינה זמינה");
    expect(panel.textContent).toContain("רעננו את פרטי הילד");
    expect(screen.queryByTestId("button-retry-preparation-with-wizard")).toBeNull();
    expect(screen.queryByTestId(/^button-use-fallback-template-/)).toBeNull();
  });

  it("labels a history-save failure separately from generation failures", async () => {
    mocks.generate.mockResolvedValueOnce({
      data: null,
      error: Object.assign(new Error("ההצעה נוצרה אך לא ניתן היה לשמור אותה בהיסטוריה"), {
        code: "save_failed",
      }),
    });
    render(<PreparationWorkspace child={{
      id: "child-1",
      name: "ילד",
      age: 5,
      schedule: null,
      yearlyGoals: [{ id: "goal-1", description: "ישפר אחיזת עיפרון", status: "in_progress" }],
    } as any} />);

    fireEvent.click(screen.getByRole("button", { name: /צור \/ רענן הכנה/ }));
    const panel = await screen.findByTestId("preparation-recovery-panel");
    expect(panel.textContent).toContain("ההכנה לא נשמרה");
    expect(panel.textContent).toContain("לא ניתן היה לשמור");
  });

  it("shows only age-matched fallback templates compatible with the selected goal skill", async () => {
    mocks.generate.mockResolvedValue({
      data: null,
      error: new Error("ההצעה לא נוצרה"),
    });
    render(<PreparationWorkspace child={{
      id: "child-1",
      name: "ילד",
      age: 5,
      schedule: null,
      yearlyGoals: [{
        id: "visual-goal",
        description: "ישפר סריקה חזותית",
        category: "תפיסה חזותית",
        status: "in_progress",
      }],
    } as any} profession="ריפוי בעיסוק" />);

    fireEvent.change(screen.getByTestId("select-preparation-target-goal"), { target: { value: "visual-goal" } });
    fireEvent.click(screen.getByRole("button", { name: /צור \/ רענן הכנה/ }));
    await waitFor(() => expect(screen.getByTestId("preparation-recovery-panel")).toBeTruthy());

    expect(screen.getByTestId("button-use-fallback-template-matching-shapes")).toBeTruthy();
    expect(screen.getByTestId("button-use-fallback-template-matching-objects")).toBeTruthy();
    expect(screen.queryByTestId("button-use-fallback-template-tracing-curves")).toBeNull();
    expect(screen.getByText(/מתאימות למטרה ולגיל/)).toBeTruthy();
  });

  it("does not block generation when the selected goal has no recognized worksheet skill", async () => {
    mocks.generate.mockResolvedValue({
      data: null,
      error: new Error("ההצעה לא נוצרה"),
    });
    render(<PreparationWorkspace child={{
      id: "child-1",
      name: "ילד",
      age: 5,
      schedule: null,
      yearlyGoals: [{
        id: "communication-goal",
        description: "יבקש עזרה באופן עצמאי",
        category: "תקשורת",
        status: "in_progress",
      }],
    } as any} profession="ריפוי בעיסוק" />);

    fireEvent.change(screen.getByTestId("select-preparation-target-goal"), { target: { value: "communication-goal" } });
    fireEvent.click(screen.getByRole("button", { name: /צור \/ רענן הכנה/ }));
    await waitFor(() => expect(screen.getByTestId("preparation-recovery-panel")).toBeTruthy());

    expect(screen.queryByTestId(/^button-use-fallback-template-/)).toBeNull();
    expect(screen.getByRole("button", { name: /צור \/ רענן הכנה/ })).toBeTruthy();
    expect(screen.getByTestId("preparation-recovery-panel").textContent).toContain(
      "לא נמצאה תבנית מוכנה שמותאמת אוטומטית למטרה",
    );
    expect(screen.getByTestId("preparation-recovery-panel").textContent).not.toContain(
      "לא זוהתה מיומנות מוכרת",
    );
    expect(mocks.generate).toHaveBeenCalledWith(expect.objectContaining({
      targetGoalId: "communication-goal",
      therapistInstruction: "",
    }));
  });

  it("keeps a distinct worksheet flow available when session preparation cannot load", async () => {
    mocks.preparationLoadError = true;
    render(<PreparationWorkspace child={{
      id: "child-1",
      name: "שם מלא שלא יישלח",
      age: 5,
      schedule: null,
      yearlyGoals: [{
        id: "fine-motor-goal",
        description: "ישפר אחיזת עיפרון ותיאום עין־יד",
        status: "in_progress",
      }],
    } as any} profession="ריפוי בעיסוק" />);

    expect(screen.getByTestId("standalone-worksheet-section")).toBeTruthy();
    expect(screen.getByTestId("text-preparations-load-error")).toBeTruthy();
    openDisclosure("preparation-adjustments-disclosure");
    fireEvent.click(screen.getByTestId("chip-preparation-theme-dinosaurs"));
    expect(screen.getByTestId("worksheet-selected-interest").textContent).toContain("דינוזאורים");
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));

    await waitFor(() => {
      expect(screen.getByTestId("select-visual-worksheet-goal")).toHaveProperty("value", "fine-motor-goal");
      expect(screen.getByTestId("select-visual-worksheet-template")).toHaveProperty("value", "cut-paste-shapes");
    });
    expect(screen.getByTestId("worksheet-tailoring-context").textContent).toContain("אחיזת עיפרון");
    expect(screen.getByTestId("worksheet-tailoring-context").textContent).toContain("דינוזאורים");
    expect(mocks.generate).not.toHaveBeenCalled();
  });

  it("keeps the three mediation buttons equally tappable with one explicit active state", () => {
    render(<PreparationWorkspace child={{ id: "child-1", name: "ילד", age: 5, schedule: null } as any} />);
    openDisclosure("preparation-adjustments-disclosure");
    const full = screen.getByTestId("chip-preparation-support-full_support");
    const partial = screen.getByTestId("chip-preparation-support-partial_support");
    const independent = screen.getByTestId("chip-preparation-support-mostly_independent");

    expect(full.className).toContain("min-h-11");
    expect(partial.className).toContain("min-h-11");
    expect(independent.className).toContain("min-h-11");
    expect(partial.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(full);
    expect(full.getAttribute("aria-pressed")).toBe("true");
    expect(partial.getAttribute("aria-pressed")).toBe("false");
  });

  it("allows a manual preparation with no goal, notes, or scheduled session", async () => {
    render(<PreparationWorkspace
      child={{ id: "private-child", name: "Synthetic child", age: 5, schedule: null, yearlyGoals: [] } as any}
      profession="ריפוי בעיסוק"
    />);
    const goalSelect = screen.getByTestId("select-preparation-target-goal") as HTMLSelectElement;
    expect(goalSelect.value).toBe("");
    expect(screen.getByText(/המערכת תבחר מטרה פעילה אחת לפי ההתקדמות/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /צור \/ רענן הכנה/ }));
    await waitFor(() => expect(mocks.generate).toHaveBeenCalledOnce());
    expect(mocks.generate).toHaveBeenCalledWith(expect.objectContaining({
      childId: "private-child",
      targetGoalId: undefined,
      therapistInstruction: "",
    }));
  });

  it("keeps profession-matched approved goals first and labels goals from another profession", () => {
    render(<PreparationWorkspace
      child={{
        id: "child-1",
        name: "שם בדוי",
        age: 6,
        schedule: null,
        yearlyGoals: [
          { id: "slp-goal", description: "מטרה לשונית", profession: "speech_language_pathologist", status: "in_progress" },
          { id: "ot-goal", description: "מטרה מוטורית", profession: "ריפוי בעיסוק", status: "in_progress" },
          { id: "open-goal", description: "מטרה ללא מקצוע", status: "in_progress" },
        ],
      } as any}
      profession="ריפוי בעיסוק"
    />);

    const select = screen.getByTestId("select-preparation-target-goal");
    const groups = [...select.querySelectorAll("optgroup")];
    expect(groups[0]?.label).toContain("ריפוי בעיסוק");
    expect(groups[0]?.querySelector("option")?.value).toBe("ot-goal");
    expect(groups.map((group) => group.label)).toContain("מטרות ממקצוע אחר — אינן זמינות להכנה זו");
  });

  it("separates child fit from the current session and keeps rationale behind disclosure", () => {
    mocks.preparation = {
      ...mocks.preparation,
      therapist_instruction: "להתחיל במשחק קצר",
      therapist_plan: {
        focus: "תרגול תורות במשחק",
        session_structure: [{ duration: "10 דקות", activity: "משחק תורות", purpose: "יוזמה תקשורתית" }],
      },
      activities: [{
        name: "משחק תורות",
        goal: "יוזמה תקשורתית",
        rationale: "הפעילות נקשרה למטרה המאושרת",
        age_adaptation: "להשתמש בתורות קצרים",
        environmental_adaptations: ["להפחית רעשי רקע"],
        scaffolding: { if_too_hard: "לתת בחירה בין שתי אפשרויות" },
        steps: ["להציע בחירה", "להמתין לתגובה"],
      }],
      goal_links: [{ id: "goal-1", description: "ישתתף בפעילות משותפת" }],
      worksheet: {
        title: "דף תרגול",
        child_message: "",
        instructions: "",
        prompts: [],
        visual: {
          templateId: "matching-shapes",
          activityType: "matching",
          skill: "סריקה חזותית",
          difficulty: "medium",
          ageRange: "3–6",
        },
      },
    } as any;
    render(<PreparationWorkspace child={{
      id: "child-1",
      name: "שם מלא שלא יוצג",
      age: 5,
      schedule: null,
      yearlyGoals: [{
        id: "goal-1",
        description: "ישפר אחיזת עיפרון",
        category: "מוטוריקה עדינה",
        status: "in_progress",
      }],
    } as any} profession="קלינאות תקשורת" />);

    const childSummary = screen.getByTestId("child-tailoring-summary");
    const sessionSummary = screen.getByTestId("session-tailoring-summary");
    expect(childSummary.textContent).toContain("מטרה / מיקוד:");
    expect(childSummary.textContent).toContain("ישתתף בפעילות משותפת");
    expect(childSummary.textContent).toContain("סריקה חזותית");
    expect(childSummary.textContent).not.toContain("שם מלא שלא יוצג");
    expect(sessionSummary.textContent).toContain("תרגול תורות במשחק");
    expect(sessionSummary.textContent).toContain("10 דקות");
    expect(screen.getByTestId("activity-rationale-disclosure").hasAttribute("open")).toBe(false);
    openDisclosure("preparation-result-actions");
    fireEvent.click(screen.getByTestId("button-open-worksheet-library"));
    expect(screen.getByTestId("worksheet-library-disclosure").hasAttribute("open")).toBe(true);
  });

  it("shows age-compatible worksheet templates first by default", () => {
    render(<PreparationWorkspace child={{ id: "child-1", name: "ילד", age: 5, yearlyGoals: [], schedule: null } as any} profession="ריפוי בעיסוק" />);
    fireEvent.click(screen.getByTestId("summary-worksheet-library"));

    expect(screen.getByTestId("button-worksheet-template-coloring-garden")).toBeTruthy();
    expect(screen.queryByTestId("button-worksheet-template-maze-home")).toBeNull();
  });

  it("shows all profession-compatible ages when the all-ages filter is selected", () => {
    render(<PreparationWorkspace child={{ id: "child-1", name: "ילד", age: 12, yearlyGoals: [], schedule: null }} profession="ריפוי בעיסוק" />);
    fireEvent.click(screen.getByTestId("summary-worksheet-library"));

    expect(screen.queryByTestId("button-worksheet-template-coloring-garden")).toBeNull();
    fireEvent.change(screen.getByTestId("select-worksheet-age-filter"), { target: { value: "all" } });
    expect(screen.getByTestId("button-worksheet-template-coloring-garden")).toBeTruthy();
  });

  it("shows only SLP templates in the session-preparation library for an SLP therapist", () => {
    render(
      <PreparationWorkspace
        child={{ id: "child-1", name: "ילד", age: 5, yearlyGoals: [], schedule: null } as any}
        profession="קלינאות תקשורת"
      />,
    );
    fireEvent.click(screen.getByTestId("summary-worksheet-library"));

    expect(screen.getByTestId("button-worksheet-template-slp-vocabulary-network")).toBeTruthy();
    expect(screen.queryByTestId("button-worksheet-template-coloring-garden")).toBeNull();
    expect(screen.getByTestId("button-open-visual-worksheet-docx")).toBeTruthy();
  });

  it("offers an age-matched library template after safe AI preparation fails", async () => {
    mocks.generate.mockResolvedValueOnce({
      data: null,
      error: new Error("לא ניתן ליצור הכנה בטוחה"),
    });
    render(<PreparationWorkspace child={{
      id: "child-1",
      name: "ילד",
      age: 5,
      schedule: null,
      yearlyGoals: [{
        id: "goal-1",
        description: "ישפר אחיזת עיפרון",
        category: "מוטוריקה עדינה",
        status: "in_progress",
      }],
    } as any} profession="ריפוי בעיסוק" />);

    fireEvent.change(screen.getByTestId("select-preparation-target-goal"), { target: { value: "goal-1" } });
    fireEvent.click(screen.getByRole("button", { name: /צור \/ רענן הכנה/ }));
    const fallbackButton = await screen.findByTestId("button-use-fallback-template-coloring-garden");
    expect(screen.getByTestId("preparation-recovery-panel").textContent).toContain(
      "אפשר לבחור תבנית מוכנה, לקשר אותה למטרה המאושרת שנבחרה",
    );
    expect(screen.getAllByTestId("ai-transparency-disclaimer")[0].textContent).toBe(
      "התוכן המופק באמצעות כלי ה-AI של STEPUP נועד לשמש ככלי עזר מקצועי בלבד ואינו מחליף שיקול דעת פדגוגי או טיפולי של איש המקצוע. האחריות לבדיקת התוכן ואישורו הסופי חלה על המשתמש. הנתונים מעובדים לצורך הפקת המסמך בלבד ואינם משמשים לאימון מודלי בינה מלאכותית ציבוריים.",
    );
    fireEvent.click(fallbackButton);

    await waitFor(() => expect(mocks.createTemplateFallback).toHaveBeenCalledWith(expect.objectContaining({
      childId: "child-1",
      templateId: "coloring-garden",
      targetGoalId: "goal-1",
      scaffoldingLevel: "partial_support",
    })));
  });

  it("explains when no curated fallback template fits the child's recorded age", async () => {
    mocks.generate.mockResolvedValueOnce({
      data: null,
      error: new Error("לא התקבלה פעילות מאושרת"),
    });
    render(<PreparationWorkspace child={{
      id: "child-1",
      name: "ילד",
      age: 12,
      schedule: null,
      yearlyGoals: [{
        id: "goal-1",
        description: "ישפר אחיזת עיפרון",
        category: "מוטוריקה עדינה",
        status: "in_progress",
      }],
    } as any} profession="ריפוי בעיסוק" />);

    fireEvent.click(screen.getByRole("button", { name: /צור \/ רענן הכנה/ }));
    const panel = await screen.findByTestId("preparation-recovery-panel");
    expect(panel.textContent).toContain(
      "לא נמצאה כרגע תבנית מוכנה לגיל הרשום בתיק",
    );
    expect(screen.queryByTestId("button-use-fallback-template-coloring-garden")).toBeNull();
    expect(mocks.createTemplateFallback).not.toHaveBeenCalled();
  });

  it("does not offer an age-matched fallback without a compatible goal skill", async () => {
    mocks.generate.mockResolvedValueOnce({
      data: null,
      error: new Error("לא התקבלה פעילות מאושרת"),
    });
    render(<PreparationWorkspace child={{
      id: "child-1",
      name: "ילד",
      age: 6,
      schedule: null,
      yearlyGoals: [{
        id: "goal-1",
        description: "ישתתף במשחק משותף",
        category: "מיומנויות חברתיות",
        status: "in_progress",
      }],
    } as any} profession="ריפוי בעיסוק" />);

    fireEvent.change(screen.getByTestId("select-preparation-target-goal"), { target: { value: "goal-1" } });
    fireEvent.click(screen.getByRole("button", { name: /צור \/ רענן הכנה/ }));
    const panel = await screen.findByTestId("preparation-recovery-panel");

    expect(panel.textContent).toContain("לא נמצאה תבנית מוכנה שמותאמת אוטומטית למטרה");
    expect(panel.textContent).not.toContain("לא זוהתה מיומנות מוכרת במטרה שנבחרה");
    expect(screen.queryByTestId("button-use-fallback-template-coloring-garden")).toBeNull();
    expect(screen.queryByTestId("button-use-fallback-template-maze-garden")).toBeNull();
    expect(mocks.createTemplateFallback).not.toHaveBeenCalled();
  });
});
