// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import PreparationWorkspace from "@/components/PreparationWorkspace";

const mocks = vi.hoisted(() => ({
  update: vi.fn(async (_id: string, _patch: unknown) => undefined),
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

vi.mock("@/hooks/use-session-preparations", () => ({
  useSessionPreparations: () => ({
    preparations: [mocks.preparation],
    isLoading: false,
    error: null,
    refetch: mocks.refetch,
    update: mocks.update,
  }),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => mocks.navigate,
}));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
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
});
