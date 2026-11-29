// @vitest-environment jsdom
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import PreparationWorksheet from "@/pages/PreparationWorksheet";
import { VISUAL_WORKSHEET_TEMPLATES } from "@/lib/visual-worksheets";

vi.mock("html2pdf.js", () => ({
  default: () => ({
    set: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    outputPdf: vi.fn().mockResolvedValue(new Blob(["%PDF-test"], { type: "application/pdf" })),
  }),
}));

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

  it("shares a standalone worksheet file instead of calling window.print in iOS PWA mode", async () => {
    pageMocks.preparation = {
      id: "preparation-1",
      child_id: "child-1",
      session_date: "2026-11-20",
      status: "ready",
      worksheet: {
        title: "תרגול חזותי",
        child_message: "בהצלחה",
        visual: VISUAL_WORKSHEET_TEMPLATES[0],
      },
    };
    const descriptors = ["userAgent", "standalone", "canShare", "share"]
      .map((key) => [key, Object.getOwnPropertyDescriptor(navigator, key)] as const);
    const urlDescriptors = ["createObjectURL", "revokeObjectURL"]
      .map((key) => [key, Object.getOwnPropertyDescriptor(URL, key)] as const);
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperties(navigator, {
      userAgent: { configurable: true, value: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" },
      standalone: { configurable: true, value: true },
      canShare: { configurable: true, value: vi.fn(() => true) },
      share: { configurable: true, value: share },
    });
    const downloadClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => undefined);

    try {
      render(<PreparationWorksheet />);
      fireEvent.click(screen.getByTestId("button-print-worksheet"));

      expect(await screen.findByText("נפתח תפריט השיתוף. בחרו ״הדפסה״.")).toBeTruthy();
      expect(share).toHaveBeenCalledOnce();
      const sharedFile = share.mock.calls[0][0].files[0] as File;
      expect(sharedFile.name).toBe("stepup-worksheet-print.pdf");
      expect(sharedFile.type).toBe("application/pdf");
      expect(downloadClick).not.toHaveBeenCalled();
      expect(printSpy).not.toHaveBeenCalled();
    } finally {
      for (const [key, descriptor] of descriptors) {
        if (descriptor) Object.defineProperty(navigator, key, descriptor);
        else delete (navigator as unknown as Record<string, unknown>)[key];
      }
      for (const [key, descriptor] of urlDescriptors) {
        if (descriptor) Object.defineProperty(URL, key, descriptor);
        else delete (URL as unknown as Record<string, unknown>)[key];
      }
    }
  });

  it("downloads an application/pdf file when the iOS share sheet cannot accept files", async () => {
    pageMocks.preparation = {
      id: "preparation-1",
      child_id: "child-1",
      session_date: "2026-11-20",
      status: "ready",
      worksheet: { title: "תרגול חזותי", visual: VISUAL_WORKSHEET_TEMPLATES[0] },
    };
    const descriptors = ["userAgent", "standalone", "canShare", "share"]
      .map((key) => [key, Object.getOwnPropertyDescriptor(navigator, key)] as const);
    const urlDescriptors = ["createObjectURL", "revokeObjectURL"]
      .map((key) => [key, Object.getOwnPropertyDescriptor(URL, key)] as const);
    const share = vi.fn();
    Object.defineProperties(navigator, {
      userAgent: { configurable: true, value: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" },
      standalone: { configurable: true, value: true },
      canShare: { configurable: true, value: vi.fn(() => false) },
      share: { configurable: true, value: share },
    });
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:worksheet-pdf") });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    const clicked: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { clicked.push(this); });
    try {
      render(<PreparationWorksheet />);
      fireEvent.click(screen.getByTestId("button-print-worksheet"));

      expect(await screen.findByText("קובץ PDF נשמר במכשיר. פתחו אותו ובחרו שתף > הדפסה.")).toBeTruthy();
      expect(share).not.toHaveBeenCalled();
      expect(clicked).toHaveLength(1);
      expect(clicked[0].download).toBe("stepup-worksheet-print.pdf");
      expect(clicked[0].href).toContain("blob:worksheet-pdf");
    } finally {
      for (const [key, descriptor] of descriptors) {
        if (descriptor) Object.defineProperty(navigator, key, descriptor);
        else delete (navigator as unknown as Record<string, unknown>)[key];
      }
      for (const [key, descriptor] of urlDescriptors) {
        if (descriptor) Object.defineProperty(URL, key, descriptor);
        else delete (URL as unknown as Record<string, unknown>)[key];
      }
    }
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
