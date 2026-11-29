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
  startAIGenerationJob: vi.fn().mockResolvedValue({ ok: true, jobId: "background-job-1" }),
  prepareCalls: [] as any[],
  recordMutate: vi.fn(),
  resolveMutate: vi.fn(),
  savePlanMutate: vi.fn(),
  updatePreparationMutate: vi.fn(),
  downloadBundle: vi.fn().mockResolvedValue({ blob: new Blob(["docx"]), worksheetIncluded: true }),
  invalidateQueries: vi.fn(),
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
  usePrepareNextAdaptiveSessionStep: (options: unknown) => {
    mocks.prepareCalls.push(options);
    return { mutate: mocks.prepareMutate, isPending: false };
  },
  useResolveAdaptiveSessionStepAdaptation: () => ({ mutate: mocks.resolveMutate, isPending: false }),
  useRecordAdaptiveSessionStep: () => ({ mutate: mocks.recordMutate, isPending: false }),
  useSaveStoredAnnualWorkPlan: () => ({ mutate: mocks.savePlanMutate, isPending: false }),
  useUpdateAdaptiveSessionPreparation: () => ({ mutate: mocks.updatePreparationMutate, isPending: false }),
}));

vi.mock("@/lib/session-preparations", () => ({
  downloadAdaptiveSessionBundle: mocks.downloadBundle,
}));
vi.mock("@/lib/smartContent", () => ({
  startAIGenerationJob: mocks.startAIGenerationJob,
}));

afterEach(() => {
  cleanup();
  Object.values(mocks).forEach((mock) => {
    if (typeof mock === "function" && "mockClear" in mock) mock.mockClear();
  });
  mocks.cycleCalls.length = 0;
  mocks.planCalls.length = 0;
  mocks.prepareCalls.length = 0;
  mocks.auth.session = { access_token: "test-session-token" };
  mocks.auth.loading = false;
});

function renderWorkspace(props: {
  scope?: "private" | "organization";
  childId?: string;
  organizationId?: string;
  autoPrepare?: boolean;
} = {}) {
  const scope = props.scope ?? "private";
  const childId = props.childId ?? "child-private";
  const step = {
    id: "step-1",
    stepNumber: 1,
    goalId: "goal-ot",
    goalTitle: "שיפור אחיזת עיפרון לאחיזה פונקציונלית",
    goalArea: "מוטוריקה עדינה",
    plannedActivity: "מעקב אחר קו",
    targetSupportLevel: "partial",
    difficultyLevel: "standard",
    worksheetRecommended: true,
    status: props.autoPrepare ? "planned" : "prepared",
    linkedPreparationId: null,
    linkedPrivateSessionId: null,
    linkedOrganizationSessionId: null,
    outcome: null,
    actualSupportLevel: null,
    suggestedSupportLevel: null,
    suggestedDifficultyLevel: null,
    adaptationSuggestion: "",
    therapistNote: "",
    preparationContent: props.autoPrepare ? {} : {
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
      scope,
      organizationId: props.organizationId ?? null,
      childId,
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
      childId={childId}
      organizationId={props.organizationId}
      childName="שם מטופל חסוי"
      profession="occupational_therapy"
       approvedGoals={[{ id: "goal-ot", description: "שיפור אחיזת עיפרון לאחיזה פונקציונלית" }]}
      worksheetAge={5}
      worksheetProfileComplete
    />,
  );
}

function setup() {
  renderWorkspace();
}

describe("adaptive session log workspace", () => {
  it("waits for an authenticated session before enabling the private cycle query", () => {
    mocks.auth.session = null;
    mocks.auth.loading = true;
    renderWorkspace();

    expect(mocks.cycleCalls.at(-1)[2].query.enabled).toBe(false);
    expect(screen.queryByTestId("adaptive-session-loading")).not.toBeNull();
  });

  it("enables the organization cycle read only after session readiness and scopes it to the organization", () => {
    mocks.auth.session = null;
    mocks.auth.loading = true;
    const props = { scope: "organization" as const, childId: "child-org", organizationId: "org-1" };
    const view = renderWorkspace(props);

    expect(mocks.cycleCalls.at(-1)[2].query.enabled).toBe(false);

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
    expect(mocks.cycleCalls.at(-1)[2].request.headers["x-organization-id"]).toBe("org-1");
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

  it.each([
    ["private", null],
    ["organization", "org-1"],
  ] as const)("automatically prepares the current %s step with a canonical date", async (scope, organizationId) => {
    mocks.prepareMutate.mockImplementation((_request: any, callbacks: any) => {
      callbacks.onSuccess({
        step: { id: "step-1" },
        preparationContent: { opening: "פתיחה", core: "פעילות", closing: "סגירה" },
      });
    });
    renderWorkspace({ scope, childId: scope === "private" ? "child-private" : "child-org", organizationId: organizationId || undefined, autoPrepare: true });

    await waitFor(() => expect(mocks.startAIGenerationJob).toHaveBeenCalledTimes(1));
    const request = mocks.startAIGenerationJob.mock.calls[0][0];
    expect(request).toMatchObject({
      operation: "adaptive_session_preparation",
      childId: scope === "private" ? "child-private" : "child-org",
      ...(organizationId ? { organizationId } : {}),
      input: { cycleId: "cycle-private", stepId: "step-1" },
    });
    expect(request.input.sessionDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(JSON.stringify(request)).not.toContain("שם מטופל חסוי");
  });

  it("sends forceRegenerate for an intentional preparation refresh", () => {
    setup();
    fireEvent.click(screen.getByTestId("button-prepare-current-step"));

    expect(mocks.startAIGenerationJob).toHaveBeenCalledTimes(1);
    expect(mocks.startAIGenerationJob.mock.calls[0][0]).toMatchObject({
      operation: "adaptive_session_preparation",
      input: {
        stepId: "step-1",
        forceRegenerate: true,
      },
    });
  });

  it("shows separated planning and documentation cards, plus a clean print action", () => {
    setup();
    expect(screen.getByTestId("adaptive-session-plan-heading").textContent).toContain("מה עושים במפגש 1");
    expect(screen.getByTestId("adaptive-documentation-heading").textContent).toContain("תיעוד לאחר המפגש");
    expect(screen.getByTestId("button-print-adaptive-session")).not.toBeNull();
    expect(screen.getByTestId("adaptive-print-layout").textContent).not.toContain("שם מטופל חסוי");
    expect(screen.getByTestId("visual-worksheet").getAttribute("data-template-id")).toBe("cut-paste-shapes");
    expect(screen.getByTestId("visual-worksheet").getAttribute("dir")).toBe("rtl");
    expect(screen.getByTestId("adaptive-print-worksheet-page").textContent).toContain("שם:");
    expect(screen.getByTestId("adaptive-print-worksheet-page").textContent).toContain("תאריך:");
  });

  it("opens a standalone RTL print document instead of printing the app page", async () => {
    setup();
    const printDocument = {
      open: vi.fn(),
      write: vi.fn(),
      close: vi.fn(),
      readyState: "complete",
      fonts: { ready: Promise.resolve() },
    };
    const popup = {
      document: printDocument,
      opener: window,
      closed: false,
      addEventListener: vi.fn(),
      requestAnimationFrame: (callback: FrameRequestCallback) => window.setTimeout(() => callback(0), 0),
      print: vi.fn(),
      close: vi.fn(),
    } as unknown as Window;
    const openSpy = vi.spyOn(window, "open").mockReturnValue(popup);
    const pagePrint = vi.spyOn(window, "print").mockImplementation(() => undefined);

    fireEvent.click(screen.getByTestId("button-print-adaptive-session"));

    await waitFor(() => expect(printDocument.write).toHaveBeenCalledTimes(1));
    const html = printDocument.write.mock.calls[0][0] as string;
    expect(openSpy).toHaveBeenCalledWith("", "_blank");
    expect(html).toContain('<html lang="he" dir="rtl">');
    expect(html).toContain("הכנה ממוקדת למפגש הבא");
    expect(html).toContain("גוזרים וממיינים צורות");
    expect(html).not.toContain("שם מטופל חסוי");
    expect(html.match(/class="adaptive-print-page/g)).toHaveLength(2);
    expect(popup.opener).toBeNull();
    await waitFor(() => expect(popup.print).toHaveBeenCalledTimes(1));
    expect(pagePrint).not.toHaveBeenCalled();
  });

  it("uses an isolated print-only fallback when the browser blocks the popup", async () => {
    setup();
    vi.spyOn(window, "open").mockReturnValue(null);
    const pagePrint = vi.spyOn(window, "print").mockImplementation(() => undefined);

    fireEvent.click(screen.getByTestId("button-print-adaptive-session"));

    const printOnly = document.body.querySelector<HTMLElement>("#stepup-print-only");
    expect(printOnly).not.toBeNull();
    expect([...document.head.querySelectorAll("[data-stepup-print-style]")].at(-1)?.textContent).toContain(
      "body > *:not(#stepup-print-only)",
    );
    expect(printOnly?.innerHTML).toContain("גוזרים וממיינים צורות");
    expect(printOnly?.textContent).not.toContain("שם מטופל חסוי");
    await waitFor(() => expect(pagePrint).toHaveBeenCalledTimes(1));

    window.dispatchEvent(new Event("afterprint"));
    expect(document.body.querySelector("#stepup-print-only")).toBeNull();
    expect(document.head.querySelector("[data-stepup-print-style]")).toBeNull();
  });

  it("downloads the combined session and matching worksheet with a local child-name filename", async () => {
    setup();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:adaptive-test") });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    const clicked: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { clicked.push(this); });
    fireEvent.click(screen.getByTestId("button-download-adaptive-preparation"));

    await waitFor(() => expect(mocks.downloadBundle).toHaveBeenCalledTimes(1));
    expect(mocks.downloadBundle).toHaveBeenCalledWith({
      cycleId: "cycle-private",
      stepId: "step-1",
    });
    expect(clicked[0]?.download).toContain("מפגש 1 ודף עבודה");
    expect(clicked[0]?.download).toContain("שם מטופל חסוי");
    expect(clicked[0]?.download).toMatch(/\d{2}-\d{2}-\d{4}\.docx$/);
  });
});
