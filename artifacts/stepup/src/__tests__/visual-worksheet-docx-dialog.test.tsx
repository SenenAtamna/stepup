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
  downloadVisualWorksheetDocx: (input: unknown) => downloadMock(input),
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
    sensoryStatus: "תקין",
    motorGrossStatus: "תקין",
    motorFineStatus: "נדרש תרגול",
    socialStatus: "",
    cognitiveStatus: "",
    adlStatus: "",
    motorFineNotes: "מוטוריקה עדינה",
    yearlyGoals: [
      { id: "goal-ot", description: "תרגול מוטוריקה עדינה", status: "in_progress" },
      { id: "goal-complete", description: "מטרה שהושלמה", status: "achieved" },
    ],
    ...overrides,
  } as unknown as Child;
}

describe("standalone worksheet DOCX inline flow", () => {
  it("renders inline, reveals optional controls on demand, and downloads without creating a preparation", async () => {
    render(<VisualWorksheetDocxDialog child={makeChild()} profession="ריפוי בעיסוק" />);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("visual-worksheet-panel")).toBeTruthy();
    expect(screen.queryByTestId("visual-worksheet-options")).toBeNull();
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));
    expect(screen.getByTestId("visual-worksheet-options")).toBeTruthy();
    expect(screen.getByTestId("text-worksheet-profession").textContent).toContain("ריפוי בעיסוק");
    expect(screen.getByTestId("worksheet-preview").textContent).toContain("עוקבים אחרי הגלים");
    expect(screen.getByTestId("select-visual-worksheet-goal").textContent).not.toContain("מטרה שהושלמה");

    fireEvent.change(screen.getByTestId("select-visual-worksheet-goal"), {
      target: { value: "goal-ot" },
    });
    fireEvent.change(screen.getByTestId("select-visual-worksheet-template"), {
      target: { value: "cut-paste-shapes" },
    });
    fireEvent.change(screen.getByTestId("select-visual-worksheet-difficulty"), {
      target: { value: "challenge" },
    });
    fireEvent.change(screen.getByTestId("select-visual-worksheet-interest"), {
      target: { value: "dinosaurs" },
    });
    fireEvent.click(screen.getByTestId("button-download-visual-worksheet-docx"));

    await waitFor(() => expect(downloadMock).toHaveBeenCalledWith({
      childId: "child-safe-id",
      templateId: "cut-paste-shapes",
      difficulty: "challenge",
      themeInterest: "dinosaurs",
    }));
    expect(JSON.stringify(downloadMock.mock.calls[0][0])).not.toContain("שם מטופל חסוי");
    expect(JSON.stringify(downloadMock.mock.calls[0][0])).not.toContain("תרגול מוטוריקה עדינה");
  });

  it("allows a standalone worksheet without an active goal", async () => {
    render(
      <VisualWorksheetDocxDialog
        child={makeChild({ yearlyGoals: [{ id: "done", description: "הושלמה", status: "achieved" }] })}
        profession="occupational_therapy"
      />,
    );
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));
    fireEvent.click(screen.getByTestId("button-download-visual-worksheet-docx"));
    await waitFor(() => expect(downloadMock).toHaveBeenCalledWith({
      childId: "child-safe-id",
      templateId: "tracing-curves",
      difficulty: "easy",
    }));
  });

  it("allows choosing profession-matched worksheet templates outside the child's age band", async () => {
    render(
      <VisualWorksheetDocxDialog
        child={makeChild({ age: 12 })}
        profession="ריפוי בעיסוק"
      />,
    );
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));

    const ageFilter = screen.getByTestId("select-visual-worksheet-age-filter") as HTMLSelectElement;
    expect(ageFilter.value).toBe("child");
    fireEvent.change(ageFilter, { target: { value: "all" } });

    const templates = screen.getByTestId("select-visual-worksheet-template") as HTMLSelectElement;
    await waitFor(() => {
      expect([...templates.options].some((option) => option.value === "cut-paste-shapes")).toBe(true);
    });
  });

  it("uses the current ILA goal to tune the recommendation without exporting goal text", async () => {
    const ilaGoalText = "ישלים רצף חזותי בתכנון הפעילות";
    render(
      <VisualWorksheetDocxDialog
        child={makeChild({
          yearlyGoals: [],
          cognitiveNotes: "מסלול ומעקב חזותי",
        })}
        profession="ריפוי בעיסוק"
        approvedGoals={[{
          id: "ila-sequence-goal",
          description: ilaGoalText,
          category: "תכנון וארגון",
          profession: "ריפוי בעיסוק",
          status: "in_progress",
          sourceLabel: "תל״א אישית",
        }]}
      />,
    );
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));

    expect(screen.getByTestId("select-visual-worksheet-goal").textContent).toContain(ilaGoalText);
    expect(screen.getByTestId("select-visual-worksheet-template")).toHaveProperty(
      "value",
      "cut-paste-pattern",
    );
    expect(screen.getByTestId("text-worksheet-ila-context").textContent)
      .toContain("מטרות פעילות בתל״א");

    fireEvent.click(screen.getByTestId("button-download-visual-worksheet-docx"));
    await waitFor(() => expect(downloadMock).toHaveBeenCalledOnce());
    const payload = JSON.stringify(downloadMock.mock.calls[0][0]);
    expect(payload).not.toContain(ilaGoalText);
    expect(payload).not.toContain("שם מטופל חסוי");
  });

  it("shows only speech-language templates and downloads an SLP-matched worksheet", async () => {
    const speechChild = makeChild({
      yearlyGoals: [{
        id: "goal-speech",
        description: "הפקת הגה מדויק בהברות ובמילים",
        category: "דיבור ומבנה",
        status: "in_progress",
      }],
    });
    render(
      <VisualWorksheetDocxDialog
        child={speechChild}
        profession="קלינאית תקשורת"
        initialGoalId="goal-speech"
        interestTopic="music"
      />,
    );
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));
    const options = [...(screen.getByTestId("select-visual-worksheet-template") as HTMLSelectElement).options];
    expect(options.length).toBe(5);
    expect(options.every((option) => option.value.startsWith("slp-"))).toBe(true);
    expect(screen.getByTestId("select-visual-worksheet-template")).toHaveProperty(
      "value",
      "slp-speech-sounds",
    );
    expect(screen.getByTestId("worksheet-preview").textContent).toContain("צליל, הברה ומילה");
    expect(screen.getByTestId("worksheet-preview-instructions").textContent).toContain("צליל יעד");
    expect(screen.getByTestId("worksheet-image-spec").textContent).toContain("sound-wave cue");
    expect(screen.getByTestId("worksheet-image-spec").textContent).toContain("musical-note motifs");

    fireEvent.click(screen.getByTestId("button-download-visual-worksheet-docx"));
    await waitFor(() => expect(downloadMock).toHaveBeenCalledWith({
      childId: "child-safe-id",
      templateId: "slp-speech-sounds",
      difficulty: "easy",
      themeInterest: "music",
    }));
    expect(JSON.stringify(downloadMock.mock.calls[0][0])).not.toContain("שם מטופל חסוי");
    expect(JSON.stringify(downloadMock.mock.calls[0][0])).not.toContain("הפקת הגה מדויק");
    expect(emailMock).not.toHaveBeenCalled();
  });

  it("offers PT visual-tracking templates and keeps hands-on motor goals unlinked", async () => {
    const physicalTherapyChild = makeChild({
      yearlyGoals: [{
        id: "goal-pt-midline",
        description: "חיזוק קו האמצע ויישור הגו",
        category: "יציבה ויישור",
        status: "in_progress",
      }],
    });
    render(
      <VisualWorksheetDocxDialog
        child={physicalTherapyChild}
        profession="פיזיותרפיה"
        initialGoalId="goal-pt-midline"
      />,
    );
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));

    const select = screen.getByTestId("select-visual-worksheet-template") as HTMLSelectElement;
    const options = [...select.options];
    expect(options.map((option) => option.value)).toEqual([
      "maze-garden",
      "tracing-curves",
      "tracing-paths",
    ]);
    expect(select.value).toBe("tracing-curves");
    expect(screen.getByTestId("worksheet-preview-instructions").textContent)
      .toContain("מנח נוח ונתמך");
    expect(screen.getByTestId("worksheet-image-spec").textContent)
      .toContain("Do not depict or instruct stair climbing");

    fireEvent.click(screen.getByTestId("button-download-visual-worksheet-docx"));
    await waitFor(() => expect(downloadMock).toHaveBeenCalledWith({
      childId: "child-safe-id",
      templateId: "tracing-curves",
      difficulty: "easy",
    }));
    expect(JSON.stringify(downloadMock.mock.calls[0][0])).not.toContain("שם מטופל חסוי");
    expect(emailMock).not.toHaveBeenCalled();
  });

  it("offers an emotional-therapy creation sheet without forcing emotional disclosure", async () => {
    const emotionalChild = makeChild({
      yearlyGoals: [{
        id: "goal-emotional-creation",
        description: "חוויית עשייה שאין בה נכון או לא נכון",
        category: "דימוי עצמי, ביטחון והתמודדות עם פחד מכישלון",
        status: "in_progress",
      }],
    });
    render(
      <VisualWorksheetDocxDialog
        child={emotionalChild}
        profession="טיפול רגשי"
        initialGoalId="goal-emotional-creation"
        interestTopic="nature"
      />,
    );
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));

    const select = screen.getByTestId("select-visual-worksheet-template") as HTMLSelectElement;
    expect([...select.options].map((option) => option.value)).toEqual(["coloring-garden"]);
    expect(select.value).toBe("coloring-garden");
    expect(screen.getByTestId("worksheet-preview-instructions").textContent)
      .toContain("אין דרך נכונה או לא נכונה");
    expect(screen.getByTestId("worksheet-image-spec").textContent)
      .toContain("do not imply a right answer");
    expect(screen.getByTestId("worksheet-tailoring-context").textContent)
      .toContain("טבע");

    fireEvent.click(screen.getByTestId("button-download-visual-worksheet-docx"));
    await waitFor(() => expect(downloadMock).toHaveBeenCalledWith({
      childId: "child-safe-id",
      templateId: "coloring-garden",
      difficulty: "easy",
      themeInterest: "nature",
    }));
    expect(JSON.stringify(downloadMock.mock.calls[0][0])).not.toContain("שם מטופל חסוי");
    expect(emailMock).not.toHaveBeenCalled();
  });

  it("offers behavior-analysis choice and predictable-step sheets only", async () => {
    const behaviorChild = makeChild({
      yearlyGoals: [{
        id: "goal-transition",
        description: "הכנה צפויה למעבר מפעילות מועדפת",
        status: "in_progress",
      }],
    });
    render(
      <VisualWorksheetDocxDialog
        child={behaviorChild}
        profession="ניתוח התנהגות"
        initialGoalId="goal-transition"
        interestTopic="animals"
      />,
    );
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));

    const select = screen.getByTestId("select-visual-worksheet-template") as HTMLSelectElement;
    expect([...select.options].map((option) => option.value)).toEqual([
      "cut-paste-pattern",
      "matching-shapes",
    ]);
    expect(select.value).toBe("matching-shapes");
    expect(screen.getByTestId("worksheet-preview").textContent).toContain("בוחרים מה עכשיו");
    expect(screen.getByTestId("worksheet-preview-instructions").textContent)
      .toContain("אפשר לבחור, להצביע, לשנות בחירה או לבקש עזרה או הפסקה");
    expect(screen.getByTestId("worksheet-image-spec").textContent).toContain("Do not show scores");
    expect(screen.getByTestId("worksheet-image-spec").textContent)
      .toContain("Do not imply that a worksheet replaces functional behavior assessment");
    expect(screen.getByTestId("worksheet-tailoring-context").textContent).toContain("בעלי חיים");

    fireEvent.click(screen.getByTestId("button-download-visual-worksheet-docx"));
    await waitFor(() => expect(downloadMock).toHaveBeenCalledWith({
      childId: "child-safe-id",
      templateId: "matching-shapes",
      difficulty: "easy",
      themeInterest: "animals",
    }));
    expect(JSON.stringify(downloadMock.mock.calls[0][0])).not.toContain("שם מטופל חסוי");
    expect(JSON.stringify(downloadMock.mock.calls[0][0])).not.toContain("הכנה צפויה למעבר");
  });

  it("uses a short sequence sheet for an approved behavioral-momentum goal", async () => {
    const behaviorChild = makeChild({
      yearlyGoals: [{
        id: "goal-momentum",
        description: "יצירת מומנטום חיובי (3 בקשות קלות ומהנות לפני בקשת המטרה)",
        status: "in_progress",
      }],
    });
    render(
      <VisualWorksheetDocxDialog
        child={behaviorChild}
        profession="behavior_analysis"
        initialGoalId="goal-momentum"
      />,
    );
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));
    const select = screen.getByTestId("select-visual-worksheet-template") as HTMLSelectElement;
    expect(select.value).toBe("cut-paste-pattern");
    expect(screen.getByTestId("worksheet-preview").textContent).toContain("רצף צעדים קצר");
    expect(screen.getByTestId("worksheet-preview-instructions").textContent)
      .toContain("הדף אינו מחייב השלמה");
    expect(screen.getByTestId("worksheet-image-spec").textContent).toContain("reward symbols");
  });

  it("offers special-education sequence and sorting sheets with bounded academic scope", async () => {
    const specialEducationChild = makeChild({
      yearlyGoals: [{
        id: "goal-learning-steps",
        description: "פירוק משימה מורכבת לשלבים ברורים",
        status: "in_progress",
      }],
    });
    render(
      <VisualWorksheetDocxDialog
        child={specialEducationChild}
        profession="חינוך מיוחד"
        initialGoalId="goal-learning-steps"
        interestTopic="building"
      />,
    );
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));

    const select = screen.getByTestId("select-visual-worksheet-template") as HTMLSelectElement;
    expect([...select.options].map((option) => option.value)).toEqual([
      "cut-paste-pattern",
      "matching-objects",
    ]);
    expect(select.value).toBe("cut-paste-pattern");
    expect(screen.getByTestId("worksheet-preview").textContent).toContain("מחלקים משימה לצעדים");
    expect(screen.getByTestId("worksheet-preview-instructions").textContent)
      .toContain("הדף אינו בודק קריאה, כתיבה או חשבון");
    expect(screen.getByTestId("worksheet-image-spec").textContent)
      .toContain("Do not pretend the template assesses reading");
    expect(screen.getByTestId("worksheet-tailoring-context").textContent).toContain("בנייה");

    fireEvent.click(screen.getByTestId("button-download-visual-worksheet-docx"));
    await waitFor(() => expect(downloadMock).toHaveBeenCalledWith({
      childId: "child-safe-id",
      templateId: "cut-paste-pattern",
      difficulty: "easy",
      themeInterest: "building",
    }));
    expect(JSON.stringify(downloadMock.mock.calls[0][0])).not.toContain("שם מטופל חסוי");
    expect(JSON.stringify(downloadMock.mock.calls[0][0])).not.toContain("פירוק משימה מורכבת");
  });

  it("uses an organizer sheet for school-material sorting goals", () => {
    const specialEducationChild = makeChild({
      yearlyGoals: [{
        id: "goal-backpack",
        description: "סידור עצמאי של הילקוט בהתאם למערכת השעות",
        status: "in_progress",
      }],
    });
    render(
      <VisualWorksheetDocxDialog
        child={specialEducationChild}
        profession="class_teacher"
        initialGoalId="goal-backpack"
      />,
    );
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));
    expect(screen.getByTestId("select-visual-worksheet-template")).toHaveProperty(
      "value",
      "matching-objects",
    );
    expect(screen.getByTestId("worksheet-preview").textContent).toContain("ממיינים ומארגנים");
    expect(screen.getByTestId("worksheet-preview-instructions").textContent)
      .toContain("התאימו או מיינו אותם לקבוצות");
  });

  it("offers only kindergarten worksheets and selects the mapped transition board", async () => {
    render(
      <VisualWorksheetDocxDialog
        child={makeChild({
          yearlyGoals: [{
            id: "goal-kindergarten-transition",
            description: "יעבור בין פעילויות ושגרות הגן לאחר הכנה חזותית",
            status: "in_progress",
          }],
        })}
        profession="kindergarten_teacher"
        initialGoalId="goal-kindergarten-transition"
      />,
    );
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));

    const select = screen.getByTestId("select-visual-worksheet-template") as HTMLSelectElement;
    expect([...select.options].map((option) => option.value)).toEqual([
      "kt-transition-board",
      "kt-activity-steps",
      "kt-choice-board",
      "kt-turn-taking",
      "kt-personal-routine",
    ]);
    expect(select.value).toBe("kt-transition-board");
    expect(screen.getByTestId("worksheet-preview").textContent).toContain("מתכוננים לשלב הבא");
    expect(screen.getByTestId("worksheet-preview-instructions").textContent)
      .toContain("אינו מחליף הכנה ותיווך במעבר עצמו");

    fireEvent.click(screen.getByTestId("button-download-visual-worksheet-docx"));
    await waitFor(() => expect(downloadMock).toHaveBeenCalledWith(expect.objectContaining({
      templateId: "kt-transition-board",
    })));
  });

  it("still allows a generic kindergarten worksheet for an unmapped goal", () => {
    render(
      <VisualWorksheetDocxDialog
        child={makeChild({
          yearlyGoals: [{
            id: "goal-playground-safety",
            description: "ישתתף בחצר הגן תוך שימוש בטוח במתקנים",
            status: "in_progress",
          }],
        })}
        profession="גננת"
        initialGoalId="goal-playground-safety"
      />,
    );
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));
    expect(screen.queryByTestId("text-worksheet-goal-mapping-unavailable")).toBeNull();
    expect((screen.getByTestId("button-download-visual-worksheet-docx") as HTMLButtonElement).disabled).toBe(false);
  });

  it("allows standalone SLP worksheets when a goal has no mapping", () => {
    render(
      <VisualWorksheetDocxDialog
        child={makeChild({
          yearlyGoals: [{
            id: "goal-unmapped",
            description: "שיפור שטף הדיבור והפחתת גמגום",
            category: "דיבור ומבנה",
            status: "in_progress",
          }],
        })}
        profession="speech_language_pathology"
        initialGoalId="goal-unmapped"
      />,
    );
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));
    expect(screen.queryByTestId("text-worksheet-goal-mapping-unavailable")).toBeNull();
    expect((screen.getByTestId("button-download-visual-worksheet-docx") as HTMLButtonElement).disabled).toBe(false);
    expect(downloadMock).not.toHaveBeenCalled();
  });

  it("prefills the approved goal and interest for download without placing them in email", async () => {
    render(
      <VisualWorksheetDocxDialog
        child={makeChild()}
          profession="ריפוי בעיסוק"
        initialGoalId="goal-ot"
        interestTopic="animals"
      />,
    );
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));

    await waitFor(() => {
      expect(screen.getByTestId("select-visual-worksheet-goal")).toHaveProperty("value", "goal-ot");
      expect(screen.getByTestId("select-visual-worksheet-template")).toHaveProperty("value", "tracing-curves");
    });
    expect(screen.getByTestId("worksheet-tailoring-context").textContent).toContain("בעלי חיים");
    fireEvent.click(screen.getByTestId("button-download-visual-worksheet-docx"));
    await waitFor(() => expect(downloadMock).toHaveBeenCalledWith({
      childId: "child-safe-id",
      templateId: "tracing-curves",
      difficulty: "easy",
      themeInterest: "animals",
    }));
  });

  it("emails only the generic selected worksheet and confirms success", async () => {
    render(<VisualWorksheetDocxDialog child={makeChild()} profession="ריפוי בעיסוק" />);
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));
    fireEvent.change(screen.getByTestId("select-visual-worksheet-goal"), {
      target: { value: "goal-ot" },
    });
    fireEvent.change(screen.getByTestId("select-visual-worksheet-template"), {
      target: { value: "cut-paste-shapes" },
    });
    fireEvent.change(screen.getByTestId("select-visual-worksheet-difficulty"), {
      target: { value: "challenge" },
    });
    fireEvent.change(screen.getByTestId("select-visual-worksheet-interest"), {
      target: { value: "dinosaurs" },
    });
    fireEvent.click(screen.getByTestId("button-email-visual-worksheet-docx"));
    await waitFor(() => expect(emailMock).toHaveBeenCalledWith({
      childId: "child-safe-id",
      templateId: "cut-paste-shapes",
      difficulty: "challenge",
      themeInterest: "dinosaurs",
    }));
    expect(JSON.stringify(emailMock.mock.calls[0][0])).toContain("child-safe-id");
    expect(JSON.stringify(emailMock.mock.calls[0][0])).not.toContain("goal-ot");
    expect(JSON.stringify(emailMock.mock.calls[0][0])).not.toContain("שם מטופל חסוי");
    expect(JSON.stringify(emailMock.mock.calls[0][0])).not.toContain("תרגול מוטוריקה עדינה");
    expect(await screen.findByTestId("success-email-visual-worksheet")).toBeTruthy();
  });

  it("shows an email error inline and leaves download available for retry", async () => {
    emailMock.mockRejectedValueOnce(new Error("שליחת דף העבודה נכשלה"));
    render(<VisualWorksheetDocxDialog child={makeChild()} profession="occupational_therapy" />);
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));
    fireEvent.click(screen.getByTestId("button-email-visual-worksheet-docx"));

    expect(await screen.findByTestId("error-email-visual-worksheet")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("visual-worksheet-panel")).toBeTruthy();
    expect(screen.getByTestId("button-download-visual-worksheet-docx")).toBeTruthy();
  });

  it("keeps template instructions curated and updates them with the selected template", () => {
    render(<VisualWorksheetDocxDialog child={makeChild()} profession="occupational_therapy" />);
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));
    expect(screen.getByTestId("text-worksheet-curated-instructions").textContent).toContain("הקווים המקווקווים");

    fireEvent.change(screen.getByTestId("select-visual-worksheet-template"), {
      target: { value: "matching-shapes" },
    });
    expect(screen.getByTestId("text-worksheet-curated-instructions").textContent).toContain("מתחו קו");
  });

  it("shows an in-progress state and blocks duplicate clicks while sending", async () => {
    emailMock.mockReturnValueOnce(new Promise<void>(() => {}));
    render(<VisualWorksheetDocxDialog child={makeChild()} profession="occupational_therapy" />);
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));
    const sendButton = screen.getByTestId("button-email-visual-worksheet-docx") as HTMLButtonElement;
    fireEvent.click(sendButton);

    await waitFor(() => {
      expect(sendButton.disabled).toBe(true);
      expect(sendButton.textContent).toContain("שולח למייל");
    });
    expect(emailMock).toHaveBeenCalledTimes(1);
  });

  it("allows an occupational-therapy fallback when a goal has no worksheet mapping", () => {
    render(
      <VisualWorksheetDocxDialog
        child={makeChild({
          yearlyGoals: [{
            id: "adl-goal",
            description: "התארגנות עצמאית עם ציוד אישי",
            category: "עצמאות (ADL)",
            status: "in_progress",
          }],
        })}
        profession="occupational_therapy"
        initialGoalId="adl-goal"
      />,
    );
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));

    expect(screen.queryByTestId("text-worksheet-goal-mapping-unavailable")).toBeNull();
    expect((screen.getByTestId("button-download-visual-worksheet-docx") as HTMLButtonElement).disabled).toBe(false);
    expect(downloadMock).not.toHaveBeenCalled();
  });

  it("requires only the complete profile and offers a direct path to complete it", () => {
    const onCompleteProfile = vi.fn();
    render(
      <VisualWorksheetDocxDialog
        child={makeChild({
          sensoryStatus: "",
          motorGrossStatus: "",
          motorFineStatus: "",
          yearlyGoals: [],
        })}
        profession="occupational_therapy"
        onCompleteProfile={onCompleteProfile}
      />,
    );
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));
    expect(screen.getByTestId("worksheet-incomplete-profile").textContent).toContain("לפחות 3 מתוך 6");
    expect((screen.getByTestId("button-download-visual-worksheet-docx") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("button-email-visual-worksheet-docx") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId("button-complete-worksheet-profile"));
    expect(onCompleteProfile).toHaveBeenCalledOnce();
    expect(downloadMock).not.toHaveBeenCalled();
    expect(emailMock).not.toHaveBeenCalled();
  });

  it("recommends a worksheet with a complete profile but no goal, session, or notes", async () => {
    render(
      <VisualWorksheetDocxDialog
        child={makeChild({
          yearlyGoals: [],
          sensoryStatus: "תקין",
          motorGrossStatus: "תקין",
          motorFineStatus: "נדרש תרגול",
          motorFineNotes: "",
        })}
        profession="occupational_therapy"
      />,
    );
    fireEvent.click(screen.getByTestId("button-open-visual-worksheet-docx"));
    expect((screen.getByTestId("button-download-visual-worksheet-docx") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId("button-download-visual-worksheet-docx"));
    await waitFor(() => expect(downloadMock).toHaveBeenCalledWith({
      childId: "child-safe-id",
      templateId: "coloring-garden",
      difficulty: "easy",
    }));
  });
});
