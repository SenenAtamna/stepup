// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import AdaptiveSessionLogWorkspace from "@/components/AdaptiveSessionLogWorkspace";
import { isIosPwaStandalone } from "@/lib/adaptive-session-print";

const pdfMocks = vi.hoisted(() => ({ source: null as HTMLElement | null }));
vi.mock("html2pdf.js", () => ({
  default: () => ({
    set: vi.fn().mockReturnThis(),
    from: vi.fn(function (this: any, source: HTMLElement) {
      pdfMocks.source = source;
      return this;
    }),
    outputPdf: vi.fn().mockResolvedValue(new Blob(["%PDF-test"], { type: "application/pdf" })),
  }),
}));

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
  compact?: boolean;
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
      compact={props.compact}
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

  it("shows clear compact expand, plan, and step-recording actions", async () => {
    const view = renderWorkspace({ compact: true });
    const compactCard = screen.getByTestId("adaptive-session-compact-disclosure");

    expect(screen.getByTestId("adaptive-session-compact-progress").textContent).toBe("0/4");
    expect(screen.getByTestId("adaptive-session-compact-current-goal").textContent)
      .toContain("צעד 1: שיפור אחיזת עיפרון");
    expect(screen.getByTestId("button-open-compact-session-plan").textContent).toContain("מערך מלא");
    expect(screen.getByTestId("button-focus-adaptive-step-recording").textContent).toContain("תעד צעד");
    expect(screen.getByTestId("adaptive-session-log-workspace").closest("[hidden]")).not.toBeNull();

    fireEvent.click(screen.getByTestId("button-focus-adaptive-step-recording"));

    await waitFor(() => {
      expect(screen.getByTestId("button-expand-adaptive-sequence").getAttribute("aria-expanded")).toBe("true");
      expect(screen.getByTestId("adaptive-session-log-workspace").closest("[hidden]")).toBeNull();
    });
    expect(screen.getByTestId("form-record-adaptive-step")).toBeTruthy();
    expect(compactCard).toBeTruthy();
    view.unmount();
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
    renderWorkspace({ autoPrepare: true });
    const refreshButton = screen.getByTestId("button-prepare-current-step") as HTMLButtonElement;
    expect(refreshButton.disabled).toBe(true);

    return waitFor(() => expect(refreshButton.disabled).toBe(false)).then(() => {
      fireEvent.click(refreshButton);
      expect(mocks.startAIGenerationJob).toHaveBeenCalledTimes(2);
      expect(mocks.startAIGenerationJob.mock.calls[1][0]).toMatchObject({
      operation: "adaptive_session_preparation",
      input: {
        stepId: "step-1",
        forceRegenerate: true,
      },
      });
    });
  });

  it("shows separated planning and documentation cards, plus a clean print action", () => {
    setup();
    expect(screen.getByTestId("adaptive-session-plan-heading").textContent).toContain("מה עושים במפגש 1");
    expect(screen.getByTestId("adaptive-documentation-heading").textContent).toContain("תיעוד לאחר המפגש");
    expect(screen.getByTestId("button-print-adaptive-session")).not.toBeNull();
    expect(screen.queryByTestId("button-prepare-current-step")).toBeNull();
    expect(screen.getByTestId("adaptive-print-layout").textContent).not.toContain("שם מטופל חסוי");
    expect(screen.getByTestId("visual-worksheet").getAttribute("data-template-id")).toBe("cut-paste-shapes");
    expect(screen.getByTestId("visual-worksheet").getAttribute("dir")).toBe("rtl");
    expect(screen.getByTestId("adaptive-print-worksheet-page").textContent).toContain("שם:");
    expect(screen.getByTestId("adaptive-print-worksheet-page").textContent).toContain("תאריך:");
  });

  it("opens an in-app RTL print view with working back and print actions", async () => {
    setup();
    const openSpy = vi.spyOn(window, "open").mockReturnValue(null);
    const pagePrint = vi.spyOn(window, "print").mockImplementation(() => undefined);

    fireEvent.click(screen.getByTestId("button-print-adaptive-session"));

    const printView = screen.getByTestId("adaptive-session-print-view");
    const printDocument = screen.getByTestId("adaptive-session-print-document");
    expect(printView.getAttribute("dir")).toBe("rtl");
    expect(printDocument.textContent).toContain("הכנה ממוקדת למפגש הבא");
    expect(printDocument.textContent).toContain("גוזרים וממיינים צורות");
    expect(printDocument.textContent).not.toContain("שם מטופל חסוי");
    expect(openSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId("button-back-adaptive-print")).toBeTruthy();
    expect(pagePrint).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("button-print-adaptive-print-view"));
    expect(pagePrint).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByTestId("button-back-adaptive-print"));
    await waitFor(() => expect(screen.getByTestId("adaptive-session-log-workspace")).toBeTruthy());
  });

  it("shares a print-ready file instead of calling window.print in iOS standalone mode", async () => {
    setup();
    const descriptors = ["userAgent", "standalone", "canShare", "share"]
      .map((key) => [key, Object.getOwnPropertyDescriptor(navigator, key)] as const);
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperties(navigator, {
      userAgent: { configurable: true, value: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" },
      standalone: { configurable: true, value: true },
      canShare: { configurable: true, value: vi.fn(() => true) },
      share: { configurable: true, value: share },
    });
    const pagePrint = vi.spyOn(window, "print").mockImplementation(() => undefined);
    pagePrint.mockClear();

    try {
      expect(isIosPwaStandalone()).toBe(true);
      fireEvent.click(screen.getByTestId("button-print-adaptive-session"));
      fireEvent.click(screen.getByTestId("button-print-adaptive-print-view"));
      await screen.findByText("נפתח תפריט השיתוף. בחרו ״הדפסה״.");
      expect(share).toHaveBeenCalledOnce();
      const sharedFile = share.mock.calls[0][0].files[0] as File;
      expect(sharedFile.name).toBe("stepup-session-print.pdf");
      expect(sharedFile.type).toBe("application/pdf");
      expect(pdfMocks.source?.textContent).toContain("הכנה ממוקדת למפגש הבא");
      expect(pagePrint).not.toHaveBeenCalled();
    } finally {
      for (const [key, descriptor] of descriptors) {
        if (descriptor) Object.defineProperty(navigator, key, descriptor);
        else delete (navigator as unknown as Record<string, unknown>)[key];
      }
    }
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
