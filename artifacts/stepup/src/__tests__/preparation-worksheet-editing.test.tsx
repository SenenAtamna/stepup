// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import PreparationWorkspace from "@/components/PreparationWorkspace";

const mocks = vi.hoisted(() => ({
  update: vi.fn(async (_id: string, _patch: unknown) => undefined),
  generate: vi.fn(async (_input: unknown): Promise<{ data: any; error: any }> => ({ data: {}, error: null })),
  createTemplateFallback: vi.fn(async (_input: unknown) => ({
    id: "prep-fallback",
    generation_metadata: { fallback_source: "stepup_visual_worksheet_library" },
  })),
  refetch: vi.fn(),
  navigate: vi.fn(),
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
}));

vi.mock("@/lib/session-preparations", () => ({
  generateSessionPreparation: mocks.generate,
}));

vi.mock("@/hooks/use-session-preparations", () => ({
  useSessionPreparations: () => ({
    preparations: [mocks.preparation],
    isLoading: false,
    error: null,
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
});

describe("worksheet selection and editing", () => {
  it("creates a requested activity from type, skill, age, and difficulty", () => {
    render(<PreparationWorkspace child={{ id: "child-1", name: "ילד", schedule: null } as any} />);
    fireEvent.change(screen.getByTestId("select-worksheet-builder-activity"), { target: { value: "matching" } });
    fireEvent.change(screen.getByTestId("input-worksheet-builder-skill"), { target: { value: "התאמת פריטים" } });
    fireEvent.change(screen.getByTestId("select-worksheet-builder-level"), { target: { value: "challenge" } });
    fireEvent.change(screen.getByTestId("input-worksheet-builder-age"), { target: { value: "7–10" } });
    fireEvent.click(screen.getByTestId("button-create-visual-worksheet"));

    expect(screen.getByTestId("visual-worksheet").textContent).toContain("התאמת פריטים");
    expect(screen.getByTestId("visual-worksheet").textContent).toContain("מאתגר");
    expect(screen.getByTestId("visual-worksheet").textContent).toContain("7–10");
    expect(screen.getByTestId("matching-activity-items").querySelectorAll(".contents")).toHaveLength(6);
  });

  it("copies an original template into the preparation and saves edits as structured visuals", async () => {
    render(<PreparationWorkspace child={{ id: "child-1", name: "ילד", schedule: null } as any} />);

    fireEvent.click(screen.getByTestId("button-worksheet-template-coloring-garden"));
    fireEvent.change(screen.getByTestId("input-worksheet-title"), { target: { value: "צביעה מותאמת" } });
    fireEvent.change(screen.getByTestId("input-worksheet-instructions"), { target: { value: "צבעו לאט והוסיפו פרח." } });
    fireEvent.change(screen.getByTestId("input-worksheet-skill"), { target: { value: "תיאום יד ועין" } });
    fireEvent.change(screen.getByTestId("select-worksheet-level"), { target: { value: "challenge" } });
    expect(screen.getByTestId("visual-worksheet").textContent).toContain("צביעה מותאמת");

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
      yearlyGoals: [{ id: "goal-1", description: "ישתתף בפעילות משותפת", status: "in_progress" }],
    } as any} />);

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
      yearlyGoals: [{ id: "goal-1", description: "ישתתף בפעילות משותפת", status: "in_progress" }],
    } as any} />);

    fireEvent.click(screen.getByRole("button", { name: /צור \/ רענן הכנה/ }));
    const fallbackButton = await screen.findByTestId("button-use-fallback-template-coloring-garden");
    expect(screen.getByTestId("ai-transparency-disclaimer").textContent).toBe(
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
});
