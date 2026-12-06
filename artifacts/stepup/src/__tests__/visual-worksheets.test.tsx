// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { VisualWorksheetCanvas } from "@/components/VisualWorksheetCanvas";
import {
  filterWorksheetTemplatesByAge,
  VISUAL_WORKSHEET_TEMPLATES,
} from "@/lib/visual-worksheets";
import {
  buildTracingWorksheetArtwork,
  getTracingWorksheetTracks,
} from "@workspace/stepup-catalog/worksheet-professions";

afterEach(cleanup);

describe("original visual worksheet templates", () => {
  it("shows every template when the age filter is set to all ages", () => {
    const ageMatched = filterWorksheetTemplatesByAge(VISUAL_WORKSHEET_TEMPLATES, 12, "child");
    const allAges = filterWorksheetTemplatesByAge(VISUAL_WORKSHEET_TEMPLATES, 12, "all");
    expect(ageMatched).toHaveLength(0);
    expect(allAges).toHaveLength(VISUAL_WORKSHEET_TEMPLATES.length);
  });

  it.each(VISUAL_WORKSHEET_TEMPLATES)("$templateId renders a printable activity", (template) => {
    const { container } = render(
      <VisualWorksheetCanvas visual={template} title={template.title} instructions={template.instructions} />,
    );
    expect(screen.getByTestId("visual-worksheet")).toBeTruthy();
    expect(screen.getByText(template.title)).toBeTruthy();
    expect(screen.getByText(template.instructions)).toBeTruthy();
    expect(
      container.querySelector("svg") ||
      container.querySelector(`[data-testid="${template.templateId}-preview"]`),
    ).toBeTruthy();
    expect(container.textContent).toContain("יצירה מקורית של StepUp");
    expect(container.textContent).toContain(
      "התוכן המופק באמצעות כלי ה-AI של STEPUP נועד לשמש ככלי עזר מקצועי בלבד ואינו מחליף שיקול דעת פדגוגי או טיפולי של איש המקצוע. האחריות לבדיקת התוכן ואישורו הסופי חלה על המשתמש. הנתונים מעובדים לצורך הפקת המסמך בלבד ואינם משמשים לאימון מודלי בינה מלאכותית ציבוריים.",
    );
  });

  it("increases the number of visual tasks when difficulty increases", () => {
    const easy = render(
      <VisualWorksheetCanvas
        visual={{ templateId: "matching-shapes", activityType: "matching", skill: "התאמה", difficulty: "easy", ageRange: "3–6" }}
      />,
    );
    const easyCards = easy.container.querySelectorAll('[data-testid="matching-activity-items"] > .contents');
    easy.unmount();
    const challenge = render(
      <VisualWorksheetCanvas
        visual={{ templateId: "matching-shapes", activityType: "matching", skill: "התאמה", difficulty: "challenge", ageRange: "6–10" }}
      />,
    );
    const challengeCards = challenge.container.querySelectorAll('[data-testid="matching-activity-items"] > .contents');
    expect(challengeCards.length).toBeGreaterThan(easyCards.length);
  });

  it("previews physical-therapy tracing as visual midline tracking", () => {
    const { container } = render(
      <VisualWorksheetCanvas
        professionKey="physical_therapy"
        visual={{
          templateId: "tracing-curves",
          activityType: "tracing",
          skill: "מעקב חזותי",
          difficulty: "easy",
          ageRange: "3–6",
        }}
      />,
    );
    expect(screen.getByTestId("tracing-worksheet-preview")).toBeTruthy();
    expect(container.textContent).toContain("מעקב חזותי");
  });

  it.each(["tracing-curves", "tracing-paths"] as const)(
    "%s uses three separate circle-to-star tracks in the approved artwork",
    (templateId) => {
      const template = VISUAL_WORKSHEET_TEMPLATES.find((item) => item.templateId === templateId)!;
      const { container } = render(
        <VisualWorksheetCanvas
          professionKey="occupational_therapy"
          visual={template}
        />,
      );
      const svg = screen.getByTestId("tracing-worksheet-preview");
      const tracks = getTracingWorksheetTracks("easy");
      expect(tracks).toHaveLength(3);
      expect(tracks.every((track, index) =>
        index === 0 ||
        tracks[index - 1].centerY + tracks[index - 1].maxDeviation <
          track.centerY - track.maxDeviation,
      )).toBe(true);
      expect(svg.querySelectorAll("path")).toHaveLength(3);
      expect(svg.querySelectorAll("circle[cx='75']")).toHaveLength(3);
      expect(svg.querySelectorAll("polygon")).toHaveLength(3);
      const expectedArtwork = buildTracingWorksheetArtwork(templateId, template.difficulty)
        .replace(/<(path|circle|polygon)([^>]*)\/>/g, "<$1$2></$1>");
      expect(svg.innerHTML).toBe(expectedArtwork);
      expect(container.textContent).toContain(template.instructions);
    },
  );

  it("previews emotional therapy as open-ended, non-evaluative creative work", () => {
    render(
      <VisualWorksheetCanvas
        professionKey="emotional_therapy"
        visual={{
          templateId: "coloring-garden",
          activityType: "coloring",
          skill: "יצירה חופשית",
          difficulty: "easy",
          ageRange: "3–6",
        }}
        instructions="אין דרך נכונה או לא נכונה ליצור."
      />,
    );
    expect(screen.getByTestId("emotional-open-creation-preview")).toBeTruthy();
    expect(screen.getByText("אין דרך נכונה או לא נכונה ליצור.")).toBeTruthy();
  });

  it("previews behavior-analysis choice and short-step cards without reward scoring", () => {
    const choice = render(
      <VisualWorksheetCanvas
        professionKey="behavior_analysis"
        visual={{
          templateId: "matching-shapes",
          activityType: "matching",
          skill: "בחירה חזותית בין אפשרויות",
          difficulty: "easy",
          ageRange: "3–6",
        }}
        title="בוחרים מה עכשיו"
      />,
    );
    expect(screen.getByTestId("behavior-choice-preview")).toBeTruthy();
    expect(screen.getByText("בוחרים מה עכשיו")).toBeTruthy();
    choice.unmount();

    render(
      <VisualWorksheetCanvas
        professionKey="behavior_analysis"
        visual={{
          templateId: "cut-paste-pattern",
          activityType: "cut-paste",
          skill: "רצף חזותי של שלבים",
          difficulty: "medium",
          ageRange: "5–9",
        }}
        title="רצף צעדים קצר"
      />,
    );
    expect(screen.getByTestId("behavior-sequence-preview")).toBeTruthy();
    expect(screen.getByText("רצף צעדים קצר")).toBeTruthy();
  });

  it("previews special-education step planning and sorting organizers", () => {
    const sequence = render(
      <VisualWorksheetCanvas
        professionKey="special_education"
        visual={{
          templateId: "cut-paste-pattern",
          activityType: "cut-paste",
          skill: "פירוק משימה ורצף חזותי",
          difficulty: "medium",
          ageRange: "5–9",
        }}
        title="מחלקים משימה לצעדים"
      />,
    );
    expect(screen.getByTestId("special-education-sequence-preview")).toBeTruthy();
    expect(screen.getByText("מחלקים משימה לצעדים")).toBeTruthy();
    sequence.unmount();

    render(
      <VisualWorksheetCanvas
        professionKey="special_education"
        visual={{
          templateId: "matching-objects",
          activityType: "matching",
          skill: "מיון חזותי וארגון ציוד",
          difficulty: "easy",
          ageRange: "5–9",
        }}
        title="ממיינים ומארגנים"
      />,
    );
    expect(screen.getByTestId("special-education-sorting-preview")).toBeTruthy();
    expect(screen.getByText("ממיינים ומארגנים")).toBeTruthy();
  });

  it.each([
    ["kt-transition-board", "kindergarten-transition-board-preview"],
    ["kt-activity-steps", "kindergarten-activity-steps-preview"],
    ["kt-choice-board", "kindergarten-choice-board-preview"],
    ["kt-turn-taking", "kindergarten-turn-taking-preview"],
    ["kt-personal-routine", "kindergarten-personal-routine-preview"],
  ])("previews kindergarten support %s with its scope note", (templateId, previewId) => {
    const template = VISUAL_WORKSHEET_TEMPLATES.find((item) => item.templateId === templateId);
    if (!template) throw new Error(`Missing template ${templateId}`);
    const { unmount } = render(<VisualWorksheetCanvas visual={template} />);
    expect(screen.getByTestId(previewId)).toBeTruthy();
    expect(screen.getByTestId("kindergarten-worksheet-scope").textContent)
      .toContain("אינו מחליף שגרות גן בפועל");
    unmount();
  });
});
