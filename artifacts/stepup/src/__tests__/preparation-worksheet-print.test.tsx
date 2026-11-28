// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import PreparationWorksheet from "@/pages/PreparationWorksheet";
import { VISUAL_WORKSHEET_TEMPLATES } from "@/lib/visual-worksheets";

const pageMocks = vi.hoisted(() => ({
  preparation: null as any,
  generatePDF: vi.fn(),
}));

vi.mock("react-router-dom", () => ({
  useParams: () => ({ id: "child-1", preparationId: "preparation-1" }),
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: pageMocks.preparation, isLoading: false, error: null }),
}));

vi.mock("@/hooks/use-children", () => ({
  useChild: () => ({ data: { id: "child-1", name: "ילד" } }),
}));

vi.mock("@/utils/pdf", () => ({
  generatePDF: pageMocks.generatePDF,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("child-facing worksheet print and export", () => {
  it.each(VISUAL_WORKSHEET_TEMPLATES)("prints and exports the $templateId graphic", (template) => {
    pageMocks.preparation = {
      id: "preparation-1",
      child_id: "child-1",
      session_date: "2026-11-20",
      status: "ready",
      therapist_plan: { therapist_notes: "פרטי למטפל/ת בלבד" },
      worksheet: {
        title: template.title,
        child_message: "בהצלחה",
        instructions: template.instructions,
        prompts: ["משימה נוספת"],
        visual: template,
      },
    };
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {
      expect(document.title).toMatch(/^דף עבודה למפגש - ילד - \d{2}-\d{2}-\d{4}\.pdf$/);
    });
    render(<PreparationWorksheet />);
    expect(screen.getByTestId("visual-worksheet")).toBeTruthy();
    expect(document.body.textContent).not.toContain("פרטי למטפל/ת בלבד");

    fireEvent.click(screen.getByRole("button", { name: "הדפסה" }));
    fireEvent.click(screen.getByRole("button", { name: "ייצוא" }));

    expect(printSpy).toHaveBeenCalledOnce();
    expect(pageMocks.generatePDF).toHaveBeenCalledWith(
      "session_preparation_worksheet",
      expect.objectContaining({ visual: expect.objectContaining({ templateId: template.templateId }) }),
      "דף עבודה למפגש",
      "ילד",
    );
  });
});
