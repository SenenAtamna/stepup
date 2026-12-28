// @vitest-environment jsdom
import React from "react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { Toaster, toast } from "sonner";
import { showError, showSuccess } from "@/utils/toast";

afterEach(() => {
  act(() => toast.dismiss());
  cleanup();
});

describe("toast announcements", () => {
  it("keeps the RTL close target inside the banner while preserving its 44px target", () => {
    const css = readFileSync("src/index.css", "utf8");
    expect(css).toMatch(/\[dir="rtl"\]\s+\[data-sonner-toaster\]\s+\[data-sonner-toast\]\[data-styled="true"\]\s+\[data-close-button\]/);
    expect(css).toContain("width: 44px !important;");
    expect(css).toContain("height: 44px !important;");
    expect(css).toContain("right: 8px !important;");
    expect(css).toContain("top: 8px !important;");
    expect(css).toContain("transform: none !important;");
    expect(css).toContain("padding-inline-start: 3.75rem !important;");
  });

  it.each([
    ["success", "הפרופיל נשמר בהצלחה."],
    ["error", "לא הצלחנו לשמור את הפרופיל."],
  ])("%s feedback remains visible and is announced once", async (kind, message) => {
    const { container } = render(<Toaster position="top-center" />);

    act(() => {
      if (kind === "success") showSuccess(message);
      else showError(message);
    });

    await waitFor(() => {
      expect(container.querySelector('[aria-live="polite"]')?.textContent).toContain(message);
    });
    expect(container.querySelectorAll('[aria-live="polite"]')).toHaveLength(1);
    expect(screen.getAllByText(message)).toHaveLength(1);
    expect(container.querySelector('[aria-live="polite"]')?.contains(screen.getByText(message))).toBe(true);
  });
});
