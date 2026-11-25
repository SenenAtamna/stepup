// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Child } from "@/lib/models";
import { VisualWorksheetDocxDialog } from "@/components/VisualWorksheetDocxDialog";

const downloadMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock("@/utils/visual-worksheet-docx", () => ({
  downloadVisualWorksheetDocx: downloadMock,
}));

vi.mock("@/components/VisualWorksheetCanvas", () => ({
  VisualWorksheetCanvas: ({ title }: { title: string }) => (
    <div data-testid="worksheet-preview">{title}</div>
  ),
}));

afterEach(() => {
  cleanup();
  downloadMock.mockClear();
});

function makeChild(overrides: Record<string, unknown> = {}) {
  return {
    id: "child-safe-id",
    name: "שם מטופל חסוי",
    age: 5,
    yearlyGoals: [
      { id: "goal-ot", description: "תרגול מוטוריקה עדינה", status: "in_progress" },
      { id: "goal-complete", description: "מטרה שהושלמה", status: "achieved" },
    ],
    ...overrides,
  } as unknown as Child;
}

describe("standalone worksheet DOCX dialog", () => {
  it("opens from the child context and downloads without creating a preparation", async () => {
    render(<VisualWorksheetDocxDialog child={makeChild()} profession="ריפוי בעיסוק" />);

    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByTestId("text-worksheet-profession").textContent).toContain("ריפוי בעיסוק");
    expect(screen.getByTestId("worksheet-preview").textContent).toBe("בגינה שלי");
    expect(screen.getByTestId("select-visual-worksheet-goal").textContent).not.toContain("מטרה שהושלמה");

    fireEvent.change(screen.getByTestId("select-visual-worksheet-template"), {
      target: { value: "cut-paste-shapes" },
    });
    fireEvent.change(screen.getByTestId("select-visual-worksheet-difficulty"), {
      target: { value: "challenge" },
    });
    fireEvent.change(screen.getByTestId("select-visual-worksheet-goal"), {
      target: { value: "goal-ot" },
    });
    fireEvent.click(screen.getByTestId("button-download-visual-worksheet-docx"));

    await waitFor(() => expect(downloadMock).toHaveBeenCalledWith({
      childId: "child-safe-id",
      templateId: "cut-paste-shapes",
      difficulty: "challenge",
      goalId: "goal-ot",
    }));
    expect(JSON.stringify(downloadMock.mock.calls[0][0])).not.toContain("שם מטופל חסוי");
    expect(JSON.stringify(downloadMock.mock.calls[0][0])).not.toContain("תרגול מוטוריקה עדינה");
  });

  it("allows a standalone worksheet without an active goal", async () => {
    render(
      <VisualWorksheetDocxDialog
        child={makeChild({ yearlyGoals: [{ id: "done", description: "הושלמה", status: "achieved" }] })}
      />,
    );
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));
    fireEvent.click(screen.getByTestId("button-download-visual-worksheet-docx"));
    await waitFor(() => expect(downloadMock).toHaveBeenCalledWith({
      childId: "child-safe-id",
      templateId: "coloring-garden",
      difficulty: "easy",
      goalId: null,
    }));
  });
});
