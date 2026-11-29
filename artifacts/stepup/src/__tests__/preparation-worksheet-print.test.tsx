// @vitest-environment jsdom
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import PreparationWorksheet from "@/pages/PreparationWorksheet";
import { VISUAL_WORKSHEET_TEMPLATES } from "@/lib/visual-worksheets";

const pageMocks = vi.hoisted(() => ({
  preparation: null as any,
  generatePDF: vi.fn(),
  navigate: vi.fn(),
}));
const globalPrintStyles = readFileSync(resolve(__dirname, "../globals.css"), "utf8");

vi.mock("react-router-dom", () => ({
  useParams: () => ({ id: "child-1", preparationId: "preparation-1" }),
  useNavigate: () => pageMocks.navigate,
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
  it("retains an isolated A4 print layout for the worksheet route", () => {
    expect(globalPrintStyles).toContain("@page {\n  size: A4 portrait;");
    expect(globalPrintStyles).toContain("body.worksheet-print-active .worksheet-print-card");
    expect(globalPrintStyles).toContain("body.worksheet-print-active .worksheet-print-route .no-print");
  });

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
    const { container } = render(<PreparationWorksheet />);
    expect(screen.getByTestId("visual-worksheet")).toBeTruthy();
    expect(document.body.textContent).not.toContain("פרטי למטפל/ת בלבד");
    expect(container.firstElementChild?.classList.contains("worksheet-print-route")).toBe(true);
    expect(container.querySelector(".worksheet-mobile-actions")?.classList.contains("sticky")).toBe(true);
    expect((screen.getByTestId("button-print-worksheet") as HTMLButtonElement).disabled).toBe(false);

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

  it("returns to the child case from a standalone worksheet URL", () => {
    pageMocks.preparation = {
      id: "preparation-1",
      child_id: "child-1",
      session_date: "2026-11-20",
      status: "ready",
      worksheet: { title: "תרגול", instructions: "הנחיה" },
    };
    render(<PreparationWorksheet />);

    fireEvent.click(screen.getByTestId("button-back-worksheet"));

    expect(pageMocks.navigate).toHaveBeenCalledWith("/child/child-1");
  });

  it("keeps back navigation available if a standalone worksheet cannot load", () => {
    pageMocks.preparation = null;
    render(<PreparationWorksheet />);

    expect(screen.getByRole("alert").textContent).toContain("לא ניתן לטעון");
    expect((screen.getByTestId("button-print-worksheet") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId("button-back-worksheet"));
    expect(pageMocks.navigate).toHaveBeenCalledWith("/child/child-1");
  });
});
