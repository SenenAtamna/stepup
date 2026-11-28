import { describe, expect, it } from "vitest";
import { buildExportFilename } from "@/lib/export-filename";

describe("buildExportFilename", () => {
  const afterIsraelMidnight = new Date("2026-11-27T22:30:00.000Z");

  it("formats document, sanitized patient name, and Israel-local date consistently", () => {
    expect(buildExportFilename("תוכנית עבודה שנתית", "  דנה / כהן: *בדיקה?  ", "docx", afterIsraelMidnight))
      .toBe("תוכנית עבודה שנתית - דנה כהן בדיקה - 28-11-2026.docx");
  });

  it("omits the patient section when no usable name is available", () => {
    expect(buildExportFilename("דף עבודה", "  /:*?  ", ".PDF", afterIsraelMidnight))
      .toBe("דף עבודה - 28-11-2026.pdf");
  });

  it("normalizes excess spaces and uses a safe fallback for an empty type", () => {
    expect(buildExportFilename("  ", undefined, "docx", afterIsraelMidnight))
      .toBe("מסמך - 28-11-2026.docx");
  });
});
