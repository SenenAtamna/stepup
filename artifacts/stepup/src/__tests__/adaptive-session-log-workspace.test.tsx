// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import AdaptiveSessionLogWorkspace from "@/components/AdaptiveSessionLogWorkspace";

const mocks = vi.hoisted(() => ({
  auth: { session: { access_token: "test-session-token" } as any, loading: false },
  cycleQuery: { data: null as any, isLoading: false, isError: false, isSuccess: true, refetch: vi.fn() },
  planQuery: { data: { plan: null }, isLoading: false, isError: false, isSuccess: true, refetch: vi.fn() },
  cycleCalls: [] as any[],
  planCalls: [] as any[],
  createMutate: vi.fn(),
  prepareMutate: vi.fn(),
  recordMutate: vi.fn(),
  resolveMutate: vi.fn(),
  savePlanMutate: vi.fn(),
  updatePreparationMutate: vi.fn(),
  downloadPreparationMutate: vi.fn().mockResolvedValue(new Blob(["docx"])),
  invalidateQueries: vi.fn(),
  downloadWorksheet: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: mocks.invalidateQueries }),
}));

vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => mocks.auth,
}));

vi.mock("@workspace/api-client-react", () => ({
  getGetAdaptiveSessionCycleQueryKey: () => ["adaptive-cycle"],
  getGetStoredAnnualWorkPlanQueryKey: () => ["annual-plan"],
  useCreateAdaptiveSessionCycle: () => ({ mutate: mocks.createMutate, isPending: false }),
  useGetAdaptiveSessionCycle: (...args: any[]) => {
    mocks.cycleCalls.push(args);
    return mocks.cycleQuery;
  },
  useGetStoredAnnualWorkPlan: (...args: any[]) => {
    mocks.planCalls.push(args);
    return mocks.planQuery;
  },
  usePrepareNextAdaptiveSessionStep: () => ({ mutate: mocks.prepareMutate, isPending: false }),
  useResolveAdaptiveSessionStepAdaptation: () => ({ mutate: mocks.resolveMutate, isPending: false }),
  useRecordAdaptiveSessionStep: () => ({ mutate: mocks.recordMutate, isPending: false }),
  useSaveStoredAnnualWorkPlan: () => ({ mutate: mocks.savePlanMutate, isPending: false }),
  useUpdateAdaptiveSessionPreparation: () => ({ mutate: mocks.updatePreparationMutate, isPending: false }),
  useDownloadAdaptiveSessionPreparationDocx: () => ({
    mutateAsync: mocks.downloadPreparationMutate,
    isPending: false,
  }),
}));

vi.mock("@/utils/visual-worksheet-docx", () => ({
  downloadVisualWorksheetDocx: mocks.downloadWorksheet,
}));

afterEach(() => {
  cleanup();
  Object.values(mocks).forEach((mock) => {
    if (typeof mock === "function" && "mockClear" in mock) mock.mockClear();
  });
  mocks.cycleCalls.length = 0;
  mocks.planCalls.length = 0;
  mocks.auth.session = { access_token: "test-session-token" };
  mocks.auth.loading = false;
});

function renderWorkspace(props: {
  scope?: "private" | "organization";
  childId?: string;
  organizationId?: string;
} = {}) {
  const scope = props.scope ?? "private";
  const step = {
    id: "step-1",
    stepNumber: 1,
    goalId: "goal-ot",
    goalTitle: "תרגול מוטוריקה עדינה",
    goalArea: "מוטוריקה עדינה",
    plannedActivity: "התאמת צורות",
    targetSupportLevel: "partial",
    difficultyLevel: "standard",
    worksheetRecommended: true,
    status: "prepared",
    linkedPreparationId: null,
    linkedPrivateSessionId: null,
    linkedOrganizationSessionId: null,
    outcome: null,
    actualSupportLevel: null,
    suggestedSupportLevel: null,
    suggestedDifficultyLevel: null,
    adaptationSuggestion: "",
    therapistNote: "",
    preparationContent: {
      opening: "פתיחה קצרה",
      core: "התאמת צורות",
      closing: "סיכום והכללה",
      materials: ["כרטיסי צורות"],
      supportDescription: "תיווך חלקי",
    },
  };
  mocks.cycleQuery.data = {
    cycle: {
      id: "cycle-private",
      scope: "private",
      organizationId: null,
      childId: "child-private",
      therapistId: "therapist-private",
      profession: "occupational_therapy",
      annualWorkPlanId: null,
      cycleNumber: 1,
      currentStep: 1,
      status: "active",
      steps: [step, ...[2, 3, 4].map((stepNumber) => ({
        ...step,
        id: `step-${stepNumber}`,
        stepNumber,
        status: "planned",
        preparationContent: {},
      }))],
    },
    annualPlan: null,
  };
  mocks.recordMutate.mockImplementation((_variables: unknown, callbacks: any) => {
    callbacks?.onSuccess?.({ adaptationSuggestion: "נשמרה הצעה" });
  });
  return render(
    <AdaptiveSessionLogWorkspace
      scope={scope}
      childId={props.childId ?? "child-private"}
      organizationId={props.organizationId}
      childName="שם מטופל חסוי"
      profession="occupational_therapy"
      approvedGoals={[{ id: "goal-ot", description: "תרגול מוטוריקה עדינה" }]}
      worksheetAge={5}
      worksheetProfileComplete
    />,
  );
}

function setup() {
  renderWorkspace();
}

describe("adaptive session log workspace", () => {
  it("waits for an authenticated session before enabling either private query", () => {
    mocks.auth.session = null;
    mocks.auth.loading = true;
    renderWorkspace();

    expect(mocks.cycleCalls.at(-1)[2].query.enabled).toBe(false);
    expect(mocks.planCalls.at(-1)[2].query.enabled).toBe(false);
    expect(screen.queryByTestId("adaptive-session-loading")).not.toBeNull();
  });

  it("enables private and organization reads only after session readiness", () => {
    mocks.auth.session = null;
    mocks.auth.loading = true;
    const props = { scope: "organization" as const, childId: "child-org", organizationId: "org-1" };
    const view = renderWorkspace(props);

    expect(mocks.cycleCalls.at(-1)[2].query.enabled).toBe(false);
    expect(mocks.planCalls.at(-1)[2].query.enabled).toBe(false);

    mocks.auth.session = { access_token: "test-session-token" };
    mocks.auth.loading = false;
    view.rerender(
      <AdaptiveSessionLogWorkspace
        scope={props.scope}
        childId={props.childId}
        organizationId={props.organizationId}
        profession="occupational_therapy"
        approvedGoals={[]}
      />,
    );

    expect(mocks.cycleCalls.at(-1)[2].query.enabled).toBe(true);
    expect(mocks.planCalls.at(-1)[2].query.enabled).toBe(true);
    expect(mocks.cycleCalls.at(-1)[2].request.headers["x-organization-id"]).toBe("org-1");
    expect(mocks.planCalls.at(-1)[2].request.headers["x-organization-id"]).toBe("org-1");
  });

  it("records a quick session without sending the child name or goal text", async () => {
    setup();
    fireEvent.click(screen.getByTestId("button-outcome-achieved"));
    fireEvent.click(screen.getByTestId("button-support-independent"));
    fireEvent.click(screen.getByTestId("button-record-adaptive-step"));

    await waitFor(() => expect(mocks.recordMutate).toHaveBeenCalledTimes(1));
    const request = mocks.recordMutate.mock.calls[0][0];
    expect(request.cycleId).toBe("cycle-private");
    expect(request.stepId).toBe("step-1");
    expect(request.data.outcome).toBe("achieved");
    expect(request.data.actualSupportLevel).toBe("independent");
    expect(JSON.stringify(request)).not.toContain("שם מטופל חסוי");
    expect(JSON.stringify(request)).not.toContain("תרגול מוטוריקה עדינה");
  });

  it("offers the matching worksheet but keeps the child name only in the local filename arguments", async () => {
    setup();
    fireEvent.click(screen.getByTestId("button-download-adaptive-worksheet"));

    await waitFor(() => expect(mocks.downloadWorksheet).toHaveBeenCalledTimes(1));
    const [request, localFilenameName, organizationHeaders, label] = mocks.downloadWorksheet.mock.calls[0];
    expect(request).toMatchObject({
      childId: "child-private",
      scope: "private",
      difficulty: "easy",
    });
    expect(JSON.stringify(request)).not.toContain("שם מטופל חסוי");
    expect(localFilenameName).toBe("שם מטופל חסוי");
    expect(organizationHeaders).toEqual({});
    expect(label).toMatch(/^דף עבודה מפגש 1$/);
  });
});
