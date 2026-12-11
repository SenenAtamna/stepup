// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { cycleQuery, recordMutation } = vi.hoisted(() => ({
  cycleQuery: { data: null as unknown, isLoading: false, isError: false, error: null, refetch: vi.fn() },
  recordMutation: { mutate: vi.fn(), isPending: false },
}));

vi.mock("@workspace/api-client-react", () => ({
  getGetAdaptiveSessionCycleQueryKey: () => ["cycle"],
  useCreateAdaptiveSessionCycle: () => ({ mutate: vi.fn(), isPending: false }),
  useGetAdaptiveSessionCycle: () => cycleQuery,
  useResolveAdaptiveSessionStepAdaptation: () => ({ mutate: vi.fn(), isPending: false }),
  useRecordAdaptiveSessionStep: () => recordMutation,
  useUpdateAdaptiveSessionPreparation: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({ session: { access_token: "test-token" }, loading: false }),
}));
vi.mock("@/lib/smartContent", () => ({ startAIGenerationJob: vi.fn() }));

import AdaptiveSessionLogWorkspace from "@/components/AdaptiveSessionLogWorkspace";

afterEach(() => {
  cleanup();
  recordMutation.mutate.mockReset();
});

const step = {
  id: "step-private-1",
  stepNumber: 1,
  goalId: "goal-1",
  goalTitle: "תכנון רצף",
  goalArea: "תפקוד",
  plannedActivity: "משחק רצף קצר",
  targetSupportLevel: "partial" as const,
  difficultyLevel: "standard" as const,
  worksheetRecommended: false,
  status: "planned" as const,
  linkedPreparationId: null,
  linkedPrivateSessionId: null,
  linkedOrganizationSessionId: null,
  outcome: null,
  actualSupportLevel: null,
  suggestedSupportLevel: null,
  suggestedDifficultyLevel: null,
  adaptationSuggestion: "",
  therapistNote: "",
  preparationContent: { opening: "פתיחה ממוקדת", core: "תרגול רצף", closing: "סיכום קצר", materials: ["כרטיסים"], supportDescription: "רמז חזותי" },
};

describe("private adaptive session compact plan and date", () => {
  it("directs a fresh private profile to goals instead of trying to create an empty cycle", () => {
    cycleQuery.data = { cycle: null };
    const onNoApprovedGoals = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AdaptiveSessionLogWorkspace
          scope="private"
          compact
          childId="fresh-child"
          childName="ילד/ה"
          profession="ריפוי בעיסוק"
          approvedGoals={[]}
          onNoApprovedGoals={onNoApprovedGoals}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByTestId("adaptive-cycle-needs-goals").textContent)
      .toContain("נבנה מתוך מטרות התיק");
    expect(screen.queryByText("יצירת מחזור בן 4 צעדים")).toBeNull();
    fireEvent.click(screen.getByTestId("button-create-goals-before-adaptive-cycle"));
    expect(onNoApprovedGoals).toHaveBeenCalledTimes(1);
  });

  it("opens the complete plan sheet and saves a localized date without overflowing its input", () => {
    cycleQuery.data = {
      cycle: {
        id: "cycle-private-1",
        scope: "private",
        organizationId: null,
        childId: "child-1",
        therapistId: "therapist-1",
        profession: "ריפוי בעיסוק",
        annualPlanId: null,
        cycleNumber: 1,
        currentStep: 1,
        status: "active",
        steps: [step, { ...step, id: "step-2", stepNumber: 2 }, { ...step, id: "step-3", stepNumber: 3 }, { ...step, id: "step-4", stepNumber: 4 }],
      },
    };
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <AdaptiveSessionLogWorkspace scope="private" childId="child-1" childName="ילד/ה" profession="ריפוי בעיסוק" approvedGoals={[{ id: "goal-1", description: "מתכנן רצף" }]} />
      </QueryClientProvider>,
    );

    expect(screen.getByTestId("adaptive-session-plan-summary")).toBeTruthy();
    expect(screen.getByTestId("badge-preparation-ready-summary").textContent).toBe("מוכן לביצוע");
    expect(screen.getByTestId("adaptive-session-plan").className).toContain("hidden");
    fireEvent.click(screen.getByTestId("button-open-full-session-plan"));
    expect(screen.getByTestId("full-session-plan-sheet")).toBeTruthy();
    expect(screen.getAllByText("פתיחה ממוקדת").length).toBeGreaterThan(0);
    expect(screen.getByTestId("button-sheet-download-preparation")).toBeTruthy();
    expect(screen.getByTestId("button-sheet-print-preparation")).toBeTruthy();

    const date = screen.getByTestId("input-adaptive-session-date") as HTMLInputElement;
    const datePicker = screen.getByTestId("input-adaptive-session-date-picker") as HTMLInputElement;
    expect(date.value).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    expect(date.className).toContain("w-full");
    expect(date.className).toContain("min-w-0");
    expect(datePicker.type).toBe("date");
    fireEvent.change(datePicker, { target: { value: "2026-12-09" } });
    expect(date.value).toBe("09/12/2026");
    fireEvent.change(date, { target: { value: "08/12/2026" } });
    expect(date.value).toBe("08/12/2026");
    fireEvent.click(screen.getByTestId("button-record-adaptive-step"));
    expect(recordMutation.mutate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ sessionDate: "2026-12-08" }),
    }), expect.anything());
  });
});
