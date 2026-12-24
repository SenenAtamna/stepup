// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ProfileGoalSuggestions from "@/components/ProfileGoalSuggestions";
import type { GoalRecommendation } from "@/lib/smartContent";

afterEach(() => cleanup());

const suggestions: GoalRecommendation[] = [
  { id: "bank-1", description: "מטרה ראשונה", category: "חברתי" },
  { id: "bank-2", description: "מטרה שנייה", category: "תקשורת" },
];

describe("profile goal suggestion selection", () => {
  it("does not preselect recommendations and exposes select-all and clear actions", () => {
    const onToggle = vi.fn();
    const onSelectAll = vi.fn();
    const onClearSelection = vi.fn();
    render(
      <ProfileGoalSuggestions
        suggestions={suggestions}
        loading={false}
        onToggle={onToggle}
        onSelectAll={onSelectAll}
        onClearSelection={onClearSelection}
        testId="suggestions"
      />,
    );

    expect(screen.getByTestId("suggestions-toggle-bank-1").getAttribute("data-state")).toBe("unchecked");
    expect(screen.getByTestId("suggestions-toggle-bank-2").getAttribute("data-state")).toBe("unchecked");
    fireEvent.click(screen.getByRole("button", { name: "בחירת כל ההצעות" }));
    fireEvent.click(screen.getByRole("button", { name: "ניקוי הבחירה" }));
    expect(onSelectAll).toHaveBeenCalledOnce();
    expect(onClearSelection).toHaveBeenCalledOnce();
  });

  it("supports inline therapist edits without changing the bank recommendation", () => {
    const onEdit = vi.fn();
    render(
      <ProfileGoalSuggestions
        suggestions={suggestions}
        loading={false}
        editedDescriptions={{ "bank-1": "נוסח מותאם" }}
        onEdit={onEdit}
        testId="suggestions"
      />,
    );
    const textarea = screen.getByTestId("suggestions-edit-bank-1");
    expect((textarea as HTMLTextAreaElement).value).toBe("נוסח מותאם");
    fireEvent.change(textarea, { target: { value: "נוסח חדש" } });
    expect(onEdit).toHaveBeenCalledWith(suggestions[0], "נוסח חדש");
    expect(screen.getByTestId("suggestions-item-bank-1").textContent).toContain("למה הוצעה?");
  });
});
