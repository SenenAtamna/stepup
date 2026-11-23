// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import EditChildDialog from "@/components/EditChildDialog";
import { Child } from "@/lib/models";

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal("ResizeObserver", ResizeObserverMock);

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: vi.fn(() => ({
      update: vi.fn(() => ({
        eq: vi.fn(async () => ({ error: null })),
      })),
    })),
  },
}));

vi.mock("@/utils/toast", () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

const VIEWPORTS = [
  { name: "small phone", width: 360 },
  { name: "common phone", width: 390 },
  { name: "tablet", width: 768 },
  { name: "desktop", width: 1440 },
] as const;

const child = new Child({
  id: "responsive-edit-child",
  name: "מטופל בדיקת רספונסיביות",
  gender: "זכר",
  age: 7,
  diagnosis: "עיכוב התפתחותי",
  therapist_id: "responsive-edit-therapist",
  created_at: "2026-01-01T00:00:00.000Z",
  yearly_goals: [],
  schedule: [],
});

function setViewport(width: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: width,
  });
  Object.defineProperty(document.documentElement, "clientWidth", {
    configurable: true,
    value: width,
  });
}

afterEach(() => {
  cleanup();
});

describe("edit-patient dialog responsive contract", () => {
  it.each(VIEWPORTS)(
    "keeps the real edit dialog scrollable and its header reflowable at $name",
    ({ width }) => {
      setViewport(width);
      render(
        <EditChildDialog
          child={child}
          therapistProfession="ריפוי בעיסוק"
          onSuccess={vi.fn()}
        />,
      );

      fireEvent.click(screen.getByRole("button", { name: "מילוי פרופיל ילד" }));
      const dialog = screen.getByRole("dialog");
      const title = within(dialog).getByRole("heading", {
        name: "בניית פרופיל חכם להפקת תל\"א",
      });
      const goalsHeading = within(dialog).getByRole("heading", {
        name: "מטרות שנתיות (תל\"א)",
      });
      const goalsActions = goalsHeading.parentElement;
      const nameInput = within(dialog).getByLabelText("שם המטופל");
      const genderSelect = within(dialog).getByLabelText("מגדר");
      const ageInput = within(dialog).getByLabelText("גיל");

      expect(dialog.className).toMatch(/max-h-\[90vh\]/);
      expect(dialog.className).toMatch(/overflow-y-auto/);
      expect(title.className).toMatch(/min-w-0/);
      expect(title.className).toMatch(/break-words/);
      expect(goalsActions?.className).toMatch(/flex-col/);
      expect(goalsActions?.className).toMatch(/sm:flex-row/);
      expect((nameInput as HTMLInputElement).readOnly).toBe(true);
      expect(nameInput.getAttribute("aria-readonly")).toBe("true");
      expect(genderSelect.getAttribute("aria-disabled")).toBe("true");
      expect((ageInput as HTMLInputElement).readOnly).toBe(true);
      expect(ageInput.getAttribute("aria-readonly")).toBe("true");
    },
    15_000,
  );
});