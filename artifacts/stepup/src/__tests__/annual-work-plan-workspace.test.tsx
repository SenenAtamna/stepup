// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AnnualWorkPlanWorkspace } from "@/components/AnnualWorkPlanWorkspace";

const api = vi.hoisted(() => ({ invokeApi: vi.fn() }));

vi.mock("@/lib/apiClient", () => ({
  invokeApi: api.invokeApi,
}));

afterEach(() => {
  cleanup();
  api.invokeApi.mockReset();
});

const generatedPlan = {
  profession: "קלינאות תקשורת",
  ageBand: "גיל הרך (5)",
  supportSummary: ["התאמות ותמיכות: רמזים חזותיים"],
  overview: "התקדמות הדרגתית בשלוש תקופות שנתיות.",
  principles: [
    "נשתמש בתמונות כדי לתמוך בהבנת מילים חדשות.",
    "נחבר את אוצר המילים לתחומי העניין ולשגרה.",
    "נפחית רמזים בהדרגה ונעודד שימוש עצמאי.",
  ],
  goals: [{
    id: "goal-synthetic-1",
    description: "הרחבת אוצר מילים",
    periods: [
      { label: "תחילת שנה", sessionEstimate: 12, objective: "תרגול בחירה", strategies: ["הדגמה"], mediation: ["רמז"], activities: ["מיון"], successIndicators: ["בחירה נכונה"] },
      { label: "אמצע שנה", sessionEstimate: 12, objective: "תרגול תיאור", strategies: ["תרגול"], mediation: ["שאלות מנחות"], activities: ["תיאור תמונה"], successIndicators: ["שימוש בשתי מילים"] },
      { label: "סוף שנה", sessionEstimate: 12, objective: "הכללה לשיחה", strategies: ["שיחה קצרה"], mediation: ["המתנה"], activities: ["משחק תפקידים"], successIndicators: ["השתתפות בשיחה"] },
    ],
  }],
  parentRecommendations: ["משחק מיון קצר בבית.", "המתינו לתגובה לפני עזרה."],
};

describe("annual work plan inline workspace", () => {
  it("generates without an estimated session count and presents the plan inline", async () => {
    api.invokeApi.mockResolvedValue({
      data: {
        annualPlan: generatedPlan,
        docxBase64: "c3ludGhldGlj",
        fileName: "StepUp-annual-work-plan.docx",
        quota: { used: 1, remaining: 4 },
      },
      error: null,
    });
    render(
      <AnnualWorkPlanWorkspace
        childId="synthetic-child-id"
        profession="קלינאות תקשורת"
        onCompleteProfile={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId("button-generate-annual-work-plan"));
    await screen.findByTestId("annual-plan-result");

    expect(api.invokeApi).toHaveBeenCalledWith("annual-work-plans/generate", {
      childId: "synthetic-child-id",
    });
    expect(screen.getByText("רעיונות פשוטים לבית")).toBeTruthy();
    expect(screen.getByText("נשתמש בתמונות כדי לתמוך בהבנת מילים חדשות.")).toBeTruthy();
    expect(screen.getAllByText("כ־12 מפגשים משוערים")).toHaveLength(3);
    expect(screen.getByTestId("button-download-annual-work-plan")).toBeTruthy();
    expect(screen.getByTestId("annual-work-plan-workspace").querySelector("[role=dialog]")).toBeNull();
    await waitFor(() => expect(screen.queryByText("יוצרים תוכנית...")).toBeNull());
  });

  it("shows server errors without opening a popup", async () => {
    api.invokeApi.mockResolvedValue({ data: null, error: new Error("לא נמצאה מטרה מאושרת") });
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    render(
      <AnnualWorkPlanWorkspace
        childId="synthetic-child-id"
        profession="קלינאות תקשורת"
        onCompleteProfile={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId("button-generate-annual-work-plan"));
    expect((await screen.findByTestId("annual-plan-error")).textContent).toContain("לא נמצאה מטרה מאושרת");
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });
});
