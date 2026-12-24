// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import EditChildDialog from "@/components/EditChildDialog";
import { Child } from "@/lib/models";
import { getProfessionFormConfig } from "@/utils/profession-form-config";

const { fetchGoalRecommendations, update, showError, showSuccess } = vi.hoisted(() => ({
  fetchGoalRecommendations: vi.fn(),
  update: vi.fn((_values: Record<string, unknown>) => ({
    eq: vi.fn(async () => ({ error: null })),
  })),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal("ResizeObserver", ResizeObserverMock);
vi.mock("@/lib/supabase", () => ({
  supabase: { from: vi.fn(() => ({ update })) },
}));
vi.mock("@/lib/smartContent", () => ({ fetchGoalRecommendations }));
vi.mock("@/utils/toast", () => ({ showError, showSuccess }));

const child = new Child({
  id: "private-profile-goal-child",
  name: "מטופל להצעות מטרה",
  gender: "זכר",
  age: 7,
  diagnosis: "עיכוב התפתחותי",
  therapist_id: "therapist-1",
  created_at: "2026-01-01T00:00:00.000Z",
  yearly_goals: [],
  schedule: [],
});

afterEach(() => {
  cleanup();
  fetchGoalRecommendations.mockReset();
  update.mockClear();
  showError.mockReset();
  showSuccess.mockReset();
});

describe("private profile goal suggestions", () => {
  it("keeps suggestions unselected, supports inline edits, and persists only after approval", async () => {
    fetchGoalRecommendations.mockResolvedValue({
      recommendations: [{
        id: "goal-1",
        description: "ישפר/תשפר תכנון מוטורי במהלך פעילות יומיומית",
        category: "מוטוריקה עדינה",
        fitReason: "בפרופיל נשמר מידע בתחום המוטוריקה העדינה.",
      }],
    });
    const onSuccess = vi.fn();

    render(
      <EditChildDialog
        child={child}
        therapistProfession="ריפוי בעיסוק"
        onSuccess={onSuccess}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "מילוי פרופיל ילד" }));
    const domain = getProfessionFormConfig("ריפוי בעיסוק").domains[0];
    const question = domain.questions[0];
    fireEvent.click(screen.getByTestId("edit-child-next-domains"));
    fireEvent.click(screen.getByTestId(`edit-child-domain-toggle-${domain.id}`));
    fireEvent.click(screen.getByTestId("edit-child-next-questionnaire"));
    fireEvent.click(screen.getByTestId(`guided-question-note-toggle-${question.id}`));
    fireEvent.change(screen.getByTestId(`guided-question-note-${question.id}`), {
      target: { value: "פרט מהתצפית הפרטנית" },
    });

    fireEvent.click(screen.getByTestId("edit-child-save-profile-goals"));
    expect(await screen.findByDisplayValue("ישפר/תשפר תכנון מוטורי במהלך פעילות יומיומית")).toBeTruthy();
    expect(screen.getByText("בפרופיל נשמר מידע בתחום המוטוריקה העדינה.")).toBeTruthy();
    expect(fetchGoalRecommendations).toHaveBeenCalledWith({
      childId: child.id,
      profession: "ריפוי בעיסוק",
    });
    expect(onSuccess).not.toHaveBeenCalled();

    const toggle = screen.getByTestId("private-profile-goal-suggestions-toggle-goal-1");
    expect(toggle.getAttribute("data-state")).toBe("unchecked");
    fireEvent.change(screen.getByTestId("private-profile-goal-suggestions-edit-goal-1"), {
      target: { value: "נוסח מותאם אחרי בדיקה" },
    });
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: "שמירת מטרות וסיום" }));

    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({
      yearly_goals: expect.arrayContaining([
        expect.objectContaining({
          description: "נוסח מותאם אחרי בדיקה",
          category: "מוטוריקה עדינה",
        }),
      ]),
    }));
    const savedPayload = update.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect(
      Object.entries(savedPayload)
        .filter(([key]) => key.endsWith("_notes"))
        .map(([, value]) => String(value))
        .join("\n"),
    ).toContain("פרט מהתצפית הפרטנית");
  });
});
