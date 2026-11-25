// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Child } from "@/lib/models";
import { VisualWorksheetDocxDialog } from "@/components/VisualWorksheetDocxDialog";

const { downloadMock, emailMock } = vi.hoisted(() => ({
  downloadMock: vi.fn().mockResolvedValue(undefined),
  emailMock: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/utils/visual-worksheet-docx", () => ({
  downloadVisualWorksheetDocx: downloadMock,
  emailVisualWorksheetDocx: emailMock,
}));

vi.mock("@/components/VisualWorksheetCanvas", () => ({
  VisualWorksheetCanvas: ({ title, instructions }: { title: string; instructions: string }) => (
    <div data-testid="worksheet-preview">
      {title}
      <p data-testid="worksheet-preview-instructions">{instructions}</p>
    </div>
  ),
}));

afterEach(() => {
  cleanup();
  downloadMock.mockClear();
  emailMock.mockClear();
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
    expect(screen.getByTestId("worksheet-preview").textContent).toContain("בגינה שלי");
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
    fireEvent.change(screen.getByTestId("input-visual-worksheet-instructions"), {
      target: { value: "גזרו יחד, בקצב שמתאים לילד/ה." },
    });
    expect(screen.getByTestId("worksheet-preview-instructions").textContent).toBe("גזרו יחד, בקצב שמתאים לילד/ה.");
    fireEvent.click(screen.getByTestId("button-download-visual-worksheet-docx"));

    await waitFor(() => expect(downloadMock).toHaveBeenCalledWith({
      childId: "child-safe-id",
      templateId: "cut-paste-shapes",
      difficulty: "challenge",
      goalId: "goal-ot",
      instructions: "גזרו יחד, בקצב שמתאים לילד/ה.",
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
      instructions: "צבעו את הפרחים, העלים והשמש. אפשר להוסיף ציור משלכם.",
    }));
  });

  it("prefills the approved goal and interest for download without placing them in email", async () => {
    render(
      <VisualWorksheetDocxDialog
        child={makeChild()}
        initialGoalId="goal-ot"
        interestTopic="animals"
      />,
    );
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));

    await waitFor(() => {
      expect(screen.getByTestId("select-visual-worksheet-goal")).toHaveProperty("value", "goal-ot");
      expect(screen.getByTestId("select-visual-worksheet-template")).toHaveProperty("value", "cut-paste-shapes");
    });
    expect(screen.getByTestId("worksheet-tailoring-context").textContent).toContain("בעלי חיים");
    fireEvent.click(screen.getByTestId("button-download-visual-worksheet-docx"));
    await waitFor(() => expect(downloadMock).toHaveBeenCalledWith({
      childId: "child-safe-id",
      templateId: "cut-paste-shapes",
      difficulty: "easy",
      goalId: "goal-ot",
      themeInterest: "animals",
      instructions: "גזרו לאורך הקווים המקווקווים והדביקו כל צורה במקום המתאים.",
    }));
  });

  it("emails only the generic selected worksheet and confirms success", async () => {
    render(<VisualWorksheetDocxDialog child={makeChild()} profession="ריפוי בעיסוק" />);
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));
    fireEvent.change(screen.getByTestId("select-visual-worksheet-template"), {
      target: { value: "cut-paste-shapes" },
    });
    fireEvent.change(screen.getByTestId("select-visual-worksheet-difficulty"), {
      target: { value: "challenge" },
    });
    fireEvent.change(screen.getByTestId("select-visual-worksheet-goal"), {
      target: { value: "goal-ot" },
    });
    fireEvent.change(screen.getByTestId("input-visual-worksheet-instructions"), {
      target: { value: "התאמה אישית שנשארת רק בהורדה" },
    });

    fireEvent.click(screen.getByTestId("button-email-visual-worksheet-docx"));
    await waitFor(() => expect(emailMock).toHaveBeenCalledWith({
      templateId: "cut-paste-shapes",
      difficulty: "challenge",
    }));
    expect(JSON.stringify(emailMock.mock.calls[0][0])).not.toContain("child-safe-id");
    expect(JSON.stringify(emailMock.mock.calls[0][0])).not.toContain("goal-ot");
    expect(JSON.stringify(emailMock.mock.calls[0][0])).not.toContain("שם מטופל חסוי");
    expect(JSON.stringify(emailMock.mock.calls[0][0])).not.toContain("התאמה אישית שנשארת רק בהורדה");
    expect(await screen.findByTestId("success-email-visual-worksheet")).toBeTruthy();
  });

  it("shows an email error and leaves the dialog available for retry or download", async () => {
    emailMock.mockRejectedValueOnce(new Error("שליחת דף העבודה נכשלה"));
    render(<VisualWorksheetDocxDialog child={makeChild()} />);
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));
    fireEvent.click(screen.getByTestId("button-email-visual-worksheet-docx"));

    expect(await screen.findByTestId("error-email-visual-worksheet")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByTestId("button-download-visual-worksheet-docx")).toBeTruthy();
  });

  it("limits edited instructions to 500 characters and resets them when the template changes", () => {
    render(<VisualWorksheetDocxDialog child={makeChild()} />);
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));
    const instructions = screen.getByTestId("input-visual-worksheet-instructions") as HTMLTextAreaElement;
    fireEvent.change(instructions, { target: { value: "x".repeat(520) } });
    expect(instructions.value).toHaveLength(500);

    fireEvent.change(screen.getByTestId("select-visual-worksheet-template"), {
      target: { value: "matching-shapes" },
    });
    expect(instructions.value).toBe("מתחו קו בין כל צורה לצורה הזהה לה.");
  });

  it("shows an in-progress state and blocks duplicate clicks while sending", async () => {
    emailMock.mockReturnValueOnce(new Promise<void>(() => {}));
    render(<VisualWorksheetDocxDialog child={makeChild()} />);
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));
    const sendButton = screen.getByTestId("button-email-visual-worksheet-docx") as HTMLButtonElement;
    fireEvent.click(sendButton);

    await waitFor(() => {
      expect(sendButton.disabled).toBe(true);
      expect(sendButton.textContent).toContain("שולח למייל");
    });
    expect(emailMock).toHaveBeenCalledTimes(1);
  });
});
