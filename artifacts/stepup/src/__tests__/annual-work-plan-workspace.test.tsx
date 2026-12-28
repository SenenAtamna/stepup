// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  AnnualWorkPlanWorkspace,
  getPrivateAnnualPlanProfilePrecheck,
} from "@/components/AnnualWorkPlanWorkspace";
import { DocxPreviewProvider } from "@/components/DocxPreviewProvider";
import { buildExportFilename } from "@/lib/export-filename";
import { getProfessionFormConfig } from "@/utils/profession-form-config";

const api = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  downloadApiBlob: vi.fn(),
  startAIGenerationJob: vi.fn(),
  fetchAIGenerationJobStatus: vi.fn(),
  showError: vi.fn(),
  query: {
    data: { plan: null as unknown },
    isLoading: false,
    isError: false,
    isSuccess: true,
    refetch: vi.fn().mockResolvedValue(undefined),
  },
  queryCalls: [] as unknown[][],
}));
const convertToHtml = vi.hoisted(() => vi.fn());
const navigatorPropertyNames = ["userAgent", "platform", "maxTouchPoints", "standalone"] as const;
const originalNavigatorProperties = new Map(
  navigatorPropertyNames.map((name) => [name, Object.getOwnPropertyDescriptor(navigator, name)]),
);

vi.mock("mammoth", () => ({
  default: { convertToHtml },
}));

vi.mock("@/lib/apiClient", () => ({
  invokeApi: api.invokeApi,
  downloadApiBlob: api.downloadApiBlob,
}));
vi.mock("@/lib/smartContent", () => ({
  startAIGenerationJob: api.startAIGenerationJob,
  fetchAIGenerationJobStatus: api.fetchAIGenerationJobStatus,
}));
vi.mock("@/utils/toast", () => ({
  showError: api.showError,
}));

vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({ session: { access_token: "test-token" }, loading: false }),
}));

vi.mock("@workspace/api-client-react", () => ({
  getGetStoredAnnualWorkPlanQueryKey: (...args: unknown[]) => ["stored-annual-plan", ...args],
  useGetStoredAnnualWorkPlan: (...args: unknown[]) => {
    api.queryCalls.push(args);
    return api.query;
  },
}));

afterEach(() => {
  cleanup();
  api.invokeApi.mockReset();
  api.downloadApiBlob.mockReset();
  api.startAIGenerationJob.mockReset().mockResolvedValue({ ok: true, jobId: "annual-plan-job-1" });
  api.fetchAIGenerationJobStatus.mockReset().mockResolvedValue(null);
  api.showError.mockReset();
  api.query.data = { plan: null };
  api.query.isLoading = false;
  api.query.isError = false;
  api.query.isSuccess = true;
  api.query.refetch.mockReset().mockResolvedValue(undefined);
  api.queryCalls.length = 0;
  convertToHtml.mockReset();
  for (const name of navigatorPropertyNames) {
    const descriptor = originalNavigatorProperties.get(name);
    if (descriptor) Object.defineProperty(navigator, name, descriptor);
    else Reflect.deleteProperty(navigator, name);
  }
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
  sessionBreakdown: ["תחילת שנה", "אמצע שנה", "סוף שנה"].map((label) => ({
    label,
    goalAllocations: [{ goalId: "goal-synthetic-1", description: "הרחבת אוצר מילים" }],
    blocks: ["פתיחה וביסוס", "תרגול והפחתת תיווך", "הכללה והערכה"].map((blockLabel) => ({
      label: blockLabel,
      guidance: "נשלב תרגול קצר ומדורג בתוך פעילות מוכרת ובחירה פעילה.",
      allocationMode: "מיקוד במטרה",
      goalAllocations: [{ goalId: "goal-synthetic-1", description: "הרחבת אוצר מילים" }],
    })),
  })),
  goals: [{
    id: "goal-synthetic-1",
    description: "הרחבת אוצר מילים",
    periods: [
      {
        label: "תחילת שנה",
        objective: "תרגול בחירה",
        strategies: ["הדגמה"],
        mediation: ["רמז"],
        activities: ["מיון"],
        successIndicators: ["בחירה נכונה"],
        sessionActivityBank: [
          { channel: "משחק", activity: "נמיין תמונות במשחק קצר ונבחר מילה מתאימה לכל קבוצה." },
          { channel: "יצירה", activity: "נבנה כרטיס תמונה ונוסיף לו מילים מתוך הקטגוריה שבחרנו." },
          { channel: "שיחה וסיפור", activity: "נספר סיפור קצר ונזהה בו מילים מאותה קטגוריה." },
        ],
      },
      {
        label: "אמצע שנה",
        objective: "תרגול תיאור",
        strategies: ["תרגול"],
        mediation: ["שאלות מנחות"],
        activities: ["תיאור תמונה"],
        successIndicators: ["שימוש בשתי מילים"],
        sessionActivityBank: [
          { channel: "תנועה", activity: "ננוע בין תחנות תמונה ונאמר מילה המתאימה לכל תחנה." },
          { channel: "עזרים וחומרים", activity: "נשתמש בחפצים מוכרים כדי למיין ולתאר מילים לפי תכונה." },
          { channel: "שגרה תפקודית", activity: "נבחר ציוד לפעילות יומיומית ונאמר לאיזו קטגוריה הוא שייך." },
        ],
      },
      {
        label: "סוף שנה",
        objective: "הכללה לשיחה",
        strategies: ["שיחה קצרה"],
        mediation: ["המתנה"],
        activities: ["משחק תפקידים"],
        successIndicators: ["השתתפות בשיחה"],
        sessionActivityBank: [
          { channel: "משימה יומיומית", activity: "נתכנן רשימת פריטים קצרה ונמיין אותם לפי שימוש." },
          { channel: "יצירה", activity: "ניצור מפת קטגוריות ונוסיף אליה מילים חדשות לפי קשר לוגי." },
          { channel: "תחנות פעילות", activity: "נפתור רצף של כרטיסי התאמה וננמק בקצרה את הבחירה." },
        ],
      },
    ],
    practicalGuidance: {
      whatToDo: ["נציג שתי אפשרויות ברורות ונאפשר זמן לעיבוד.", "נחבר מילים חדשות לדוגמאות מוכרות."],
      whatToAvoid: ["נימנע מרצף ארוך של שאלות ללא הפסקה.", "לא נתקן כל ניסיון לפני שהילד/ה משלים/ה מחשבה."],
      realTimeMediationExample: "אם מתעורר קושי בבחירה, אציע שתי תמונות ואמתין לתגובה לפני שאוסיף רמז.",
      ifTooHard: "נצמצם את מספר הכרטיסים ונשתמש בתמונה אחת לדוגמה לפני בחירה עצמאית.",
      ifTooEasy: "נוסיף פריט חריג ונבקש להסביר בקצרה מדוע הוא שייך או אינו שייך לקבוצה.",
      recommendedMaterials: ["כרטיסי תמונה", "חפצים יומיומיים", "לוח מיון"],
    },
  }],
  parentRecommendations: ["משחק מיון קצר בבית.", "המתינו לתגובה לפני עזרה."],
  classroomActivities: [
    "נארגן תחנת מיון קצרה של חפצי כיתה לפי תכונה או שימוש ונאפשר בחירת קטגוריה.",
    "נוסיף ללוח הכיתה תמונה יומית ונאסוף יחד מילים הקשורות אליה.",
  ],
};

const validPrivateProfile = {
  age: 7,
  birthDate: undefined,
  sensory_status: "בתחום",
  motor_gross_status: "בתחום",
  motor_fine_status: "בתחום",
  social_status: "",
  cognitive_status: "",
  adl_status: "",
};

const validOrganizationClinicalProfile = {
  id: "org-profile-fixture",
  childId: "org-child-fixture",
  therapistId: "therapist-fixture",
  therapistName: "מטפל/ת לדוגמה",
  profession: "ריפוי בעיסוק",
  content: {
    diagnosis: "",
    diagnosisStatus: "none" as const,
    background: "רקע תפקודי",
    answers: { legacy_functional_note: ["מידע תפקודי קודם"] },
    notes: {},
    strengths: "מתמיד/ה",
    adaptations: "רמז חזותי",
  },
  updatedAt: "2026-01-01T00:00:00.000Z",
  isComplete: true,
};

function planWithTwentySessions() {
  const counts = [7, 7, 6];
  const starts = [1, 8, 15];
  const sessionBreakdown = generatedPlan.sessionBreakdown.map((period, periodIndex) => {
    const blockCounts = periodIndex < 2 ? [3, 2, 2] : [2, 2, 2];
    let next = starts[periodIndex];
    const blocks = period.blocks.map((block, blockIndex) => {
      const blockStart = next;
      const blockEnd = blockStart + blockCounts[blockIndex] - 1;
      next = blockEnd + 1;
      return {
        ...block,
        sessionStart: blockStart,
        sessionEnd: blockEnd,
        sessionEstimate: blockCounts[blockIndex],
        goalAllocations: block.goalAllocations.map((allocation) => ({
          ...allocation,
          sessionCount: blockCounts[blockIndex],
        })),
      };
    });
    return {
      ...period,
      sessionEstimate: counts[periodIndex],
      sessionStart: starts[periodIndex],
      sessionEnd: starts[periodIndex] + counts[periodIndex] - 1,
      goalAllocations: period.goalAllocations.map((allocation) => ({
        ...allocation,
        sessionCount: counts[periodIndex],
      })),
      blocks,
    };
  });
  return {
    ...generatedPlan,
    estimatedSessions: 20,
    sessionBreakdown,
    sessionActivities: Array.from({ length: 20 }, (_, index) => {
      const sessionNumber = index + 1;
      const period = sessionBreakdown.find((item) =>
        sessionNumber >= item.sessionStart! && sessionNumber <= item.sessionEnd!,
      )!;
      return {
        sessionNumber,
        periodLabel: period.label,
        goalId: "goal-synthetic-1",
        goalDescription: "הרחבת אוצר מילים",
        channel: ["משחק", "יצירה", "שיחה וסיפור"][index % 3],
        activity: `פעילות מגוונת ומותאמת למטרה במספר מפגש ${sessionNumber}.`,
      };
    }),
  };
}

function planWithOneSessionAndTwoGoals() {
  const allocations = [
    { goalId: "goal-synthetic-1", description: "מטרה ראשונה", sessionCount: 1 },
    { goalId: "goal-synthetic-2", description: "מטרה שנייה", sessionCount: 0 },
  ];
  return {
    ...generatedPlan,
    estimatedSessions: 1,
    sessionBreakdown: generatedPlan.sessionBreakdown.map((period, periodIndex) => (
      periodIndex === 0
        ? {
            ...period,
            sessionEstimate: 1,
            sessionStart: 1,
            sessionEnd: 1,
            goalAllocations: allocations,
            blocks: period.blocks.map((block, blockIndex) => (
              blockIndex === 0
                ? {
                    ...block,
                    sessionEstimate: 1,
                    sessionStart: 1,
                    sessionEnd: 1,
                    goalAllocations: allocations,
                  }
                : block
            )),
          }
        : { ...period, sessionEstimate: 0 }
    )),
  };
}

describe("annual work plan inline workspace", () => {
  it("matches the server's clinical age and trimmed functional-domain checks", () => {
    expect(getPrivateAnnualPlanProfilePrecheck({
      age: "  ",
      birthDate: "2020-02-29",
      sensory_status: " כן ",
      motor_gross_status: " ",
      motor_fine_status: "",
      social_status: " כן ",
      cognitive_status: "לא",
      adl_status: "",
    }, "קלינאות תקשורת", new Date("2026-03-01T00:00:00.000Z"))).toEqual({
      hasValidAge: true,
      filledFunctionalDomainsCount: 3,
      missingDomainsNeeded: 0,
      missingDomainLabels: [],
      selectedDomainCount: null,
      isProfileReadyForAnnualPlan: true,
    });
    expect(getPrivateAnnualPlanProfilePrecheck({
      age: "121",
      birthDate: "2026-02-30",
      sensory_status: "",
      motor_gross_status: "",
      motor_fine_status: "",
      social_status: "",
      cognitive_status: "",
      adl_status: "",
    }, "קלינאות תקשורת", new Date("2026-03-01T00:00:00.000Z"))).toEqual({
      hasValidAge: false,
      filledFunctionalDomainsCount: 0,
      missingDomainsNeeded: 3,
      missingDomainLabels: [],
      selectedDomainCount: null,
      isProfileReadyForAnnualPlan: false,
    });
  });

  it("allows a fully answered set of one or two selected clinical domains", () => {
    const config = getProfessionFormConfig("קלינאות תקשורת");
    for (const selectedCount of [1, 2]) {
      const selected = config.domains.slice(0, selectedCount);
      const profile: any = {
        ...validPrivateProfile,
        selectedDomainIds: selected.map((domain) => domain.id),
      };
      const statusFieldByStorageKey: Record<string, string> = {
        sensory: "sensory_status",
        motor_gross: "motor_gross_status",
        motor_fine: "motor_fine_status",
        social: "social_status",
        cognitive: "cognitive_status",
        adl: "adl_status",
      };
      for (const domain of selected) {
        const question = domain.questions[0];
        const field = statusFieldByStorageKey[domain.notesStorageKey];
        profile[field] = `${profile[field] || ""}\n[question:${question.id}] ${question.options[0]}`.trim();
      }
      expect(getPrivateAnnualPlanProfilePrecheck(
        profile,
        "קלינאות תקשורת",
        new Date("2026-03-01T00:00:00.000Z"),
      )).toMatchObject({
        selectedDomainCount: selectedCount,
        missingDomainLabels: [],
        isProfileReadyForAnnualPlan: true,
      });
    }
  });

  it("blocks a four-domain selection when one selected domain has no evidence", () => {
    const config = getProfessionFormConfig("קלינאות תקשורת");
    const selected = config.domains.slice(0, 4);
    const profile: any = {
      ...validPrivateProfile,
      selectedDomainIds: selected.map((domain) => domain.id),
    };
    const statusFieldByStorageKey: Record<string, string> = {
      sensory: "sensory_status",
      motor_gross: "motor_gross_status",
      motor_fine: "motor_fine_status",
      social: "social_status",
      cognitive: "cognitive_status",
      adl: "adl_status",
    };
    for (const domain of selected.slice(0, 3)) {
      const question = domain.questions[0];
      const field = statusFieldByStorageKey[domain.notesStorageKey];
      profile[field] = `${profile[field] || ""}\n[question:${question.id}] ${question.options[0]}`.trim();
    }
    expect(getPrivateAnnualPlanProfilePrecheck(
      profile,
      "קלינאות תקשורת",
      new Date("2026-03-01T00:00:00.000Z"),
    )).toMatchObject({
      selectedDomainCount: 4,
      missingDomainLabels: [selected[3].label],
      isProfileReadyForAnnualPlan: false,
    });
  });

  it("blocks private generation when a selected domain is not clinically complete", () => {
    const domain = getProfessionFormConfig("קלינאות תקשורת").domains[0];
    render(
      <AnnualWorkPlanWorkspace
        childId="synthetic-child-id"
        profession="קלינאות תקשורת"
        privateChildProfile={{
          ...validPrivateProfile,
          selectedDomainIds: [domain.id],
        }}
        approvedGoals={[{
          id: "goal-1",
          description: "מטרה מאושרת",
          profession: "קלינאות תקשורת",
          status: "in_progress",
        }]}
        approvedGoalsReady
        onCompleteProfile={vi.fn()}
      />,
    );

    expect((screen.getByTestId("button-generate-annual-work-plan") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("annual-plan-profile-precheck").textContent)
      .toContain(domain.label);
    expect(api.startAIGenerationJob).not.toHaveBeenCalled();
  });

  it("allows generation after all selected domains are answered", async () => {
    const config = getProfessionFormConfig("קלינאות תקשורת");
    const selected = config.domains.slice(0, 2);
    const profile: any = {
      age: 7,
      selectedDomainIds: selected.map((domain) => domain.id),
      sensory_status: "",
      motor_gross_status: "",
      motor_fine_status: "",
      social_status: "",
      cognitive_status: "",
      adl_status: "",
    };
    const statusFieldByStorageKey: Record<string, string> = {
      sensory: "sensory_status",
      motor_gross: "motor_gross_status",
      motor_fine: "motor_fine_status",
      social: "social_status",
      cognitive: "cognitive_status",
      adl: "adl_status",
    };
    for (const domain of selected) {
      const question = domain.questions[0];
      const field = statusFieldByStorageKey[domain.notesStorageKey];
      profile[field] = `${profile[field] || ""}\n[question:${question.id}] ${question.options[0]}`.trim();
    }
    render(
      <AnnualWorkPlanWorkspace
        childId="synthetic-child-id"
        profession="קלינאות תקשורת"
        privateChildProfile={profile}
        approvedGoals={[{
          id: "goal-1",
          description: "מטרה מאושרת",
          profession: "קלינאות תקשורת",
          status: "in_progress",
        }]}
        approvedGoalsReady
        onCompleteProfile={vi.fn()}
      />,
    );

    expect((screen.getByTestId("button-generate-annual-work-plan") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId("button-generate-annual-work-plan"));
    await waitFor(() => expect(api.startAIGenerationJob).toHaveBeenCalledTimes(1));
  });

  it("blocks organization generation until each selected profile domain is complete", () => {
    const domains = getProfessionFormConfig("ריפוי בעיסוק").domains.slice(0, 2);
    const incompleteProfile = {
      ...validOrganizationClinicalProfile,
      content: {
        ...validOrganizationClinicalProfile.content,
        selectedDomainIds: domains.map((domain) => domain.id),
        answers: {
          [domains[0].questions[0].id]: [domains[0].questions[0].options[0]],
        },
      },
    };
    render(
      <AnnualWorkPlanWorkspace
        scope="organization"
        organizationId="org-fixture"
        childId="org-child-fixture"
        profession="ריפוי בעיסוק"
        canGenerate
        approvedGoals={[{ id: "org-goal-1", description: "מטרה מאושרת" }]}
        approvedGoalsReady
        organizationClinicalProfile={incompleteProfile}
        organizationChildAge={6}
        onCompleteProfile={vi.fn()}
      />,
    );

    expect((screen.getByTestId("button-generate-annual-work-plan") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("annual-plan-organization-profile-guidance").textContent)
      .toContain(domains[1].label);
    expect(api.startAIGenerationJob).not.toHaveBeenCalled();
  });

  it("blocks private generation with missing age and fewer than three functional domains", () => {
    const onEditChildProfile = vi.fn();
    render(
      <AnnualWorkPlanWorkspace
        childId="synthetic-child-id"
        profession="קלינאות תקשורת"
        privateChildProfile={{
          ...validPrivateProfile,
          age: null,
          sensory_status: "בתחום",
          motor_gross_status: " ",
          motor_fine_status: "דורש תמיכה",
        }}
        approvedGoals={[{
          id: "goal-1",
          description: "מטרה מאושרת",
          profession: "קלינאות תקשורת",
          status: "in_progress",
        }]}
        approvedGoalsReady
        onCompleteProfile={vi.fn()}
        onEditChildProfile={onEditChildProfile}
      />,
    );

    expect(screen.getByTestId("button-generate-annual-work-plan").hasAttribute("disabled")).toBe(true);
    expect(screen.getByTestId("annual-plan-profile-precheck").textContent)
      .toContain("צריך להשלים גיל תקין בפרופיל הילד/ה");
    expect(screen.getByTestId("annual-plan-profile-domain-counter").textContent)
      .toContain("הושלמו 2 מתוך 3 תחומי תפקוד נדרשים");
    fireEvent.click(screen.getByTestId("button-edit-child-profile-from-annual-plan"));
    expect(onEditChildProfile).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByTestId("button-generate-annual-work-plan"));
    expect(api.startAIGenerationJob).not.toHaveBeenCalled();
  });

  it("shows the private-plan block directly before generation and gives touch feedback", () => {
    render(
      <AnnualWorkPlanWorkspace
        childId="synthetic-child-id"
        profession="קלינאות תקשורת"
        privateChildProfile={{ ...validPrivateProfile, age: null, sensory_status: "" }}
        approvedGoals={[]}
        approvedGoalsReady
        onCompleteProfile={vi.fn()}
      />,
    );
    const button = screen.getByTestId("button-generate-annual-work-plan");
    const guidance = screen.getByTestId("annual-plan-blocked-guidance");
    expect(guidance.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const details = screen.getByTestId("annual-plan-profile-precheck");
    details.scrollIntoView = vi.fn();

    fireEvent.pointerDown(screen.getByTestId("annual-plan-generation-touch-target"), {
      pointerType: "touch",
    });

    expect(details.scrollIntoView).toHaveBeenCalledOnce();
    expect(api.showError).toHaveBeenCalledWith(expect.stringContaining("גיל תקין"));
    expect(details.getAttribute("data-highlighted")).toBe("true");
  });

  it("offers a direct refresh when the saved-plan query fails", () => {
    api.query.isError = true;
    api.query.isSuccess = false;
    render(
      <AnnualWorkPlanWorkspace
        childId="synthetic-child-id"
        onCompleteProfile={vi.fn()}
      />,
    );

    expect(screen.getByTestId("annual-plan-query-retry").textContent)
      .toContain("לא ניתן לטעון את מצב התוכנית");
    fireEvent.click(screen.getByTestId("button-refresh-annual-plan-state"));
    expect(api.query.refetch).toHaveBeenCalledOnce();
    expect(screen.getByTestId("button-generate-annual-work-plan").hasAttribute("disabled")).toBe(true);
  });

  it("reconciles a finished background job and unlocks generation without a window event", async () => {
    api.fetchAIGenerationJobStatus.mockResolvedValue({
      jobId: "annual-plan-job-1",
      status: "completed",
    });
    render(
      <AnnualWorkPlanWorkspace
        childId="synthetic-child-id"
        profession="קלינאות תקשורת"
        privateChildProfile={validPrivateProfile}
        approvedGoals={[{ id: "goal-1", description: "מטרה מאושרת", profession: "קלינאות תקשורת", status: "in_progress" }]}
        approvedGoalsReady
        onCompleteProfile={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId("button-generate-annual-work-plan"));
    await waitFor(() => {
      expect(api.fetchAIGenerationJobStatus).toHaveBeenCalledWith("annual-plan-job-1");
      expect(screen.getByTestId("button-generate-annual-work-plan").hasAttribute("disabled")).toBe(false);
    });
    expect(api.query.refetch).toHaveBeenCalled();
  });

  it("blocks when only functional domains are missing and reports the exact count", () => {
    render(
      <AnnualWorkPlanWorkspace
        childId="synthetic-child-id"
        profession="קלינאות תקשורת"
        privateChildProfile={{
          ...validPrivateProfile,
          sensory_status: "בתחום",
          motor_gross_status: "",
          motor_fine_status: "בתחום",
        }}
        approvedGoals={[{
          id: "goal-1",
          description: "מטרה מאושרת",
          profession: "קלינאות תקשורת",
          status: "in_progress",
        }]}
        approvedGoalsReady
        onCompleteProfile={vi.fn()}
      />,
    );

    expect(screen.getByTestId("button-generate-annual-work-plan").hasAttribute("disabled")).toBe(true);
    expect(screen.getByTestId("annual-plan-profile-precheck").textContent)
      .toContain("צריך להשלים לפחות שלושה תחומי תפקוד");
    expect(screen.getByTestId("annual-plan-profile-domain-counter").textContent)
      .toContain("הושלמו 2 מתוך 3 תחומי תפקוד נדרשים");
    expect(api.startAIGenerationJob).not.toHaveBeenCalled();
  });

  it("explains an invalid age without a domain counter when all domains are filled", () => {
    render(
      <AnnualWorkPlanWorkspace
        childId="synthetic-child-id"
        profession="קלינאות תקשורת"
        privateChildProfile={{
          ...validPrivateProfile,
          age: 121,
          sensory_status: "בתחום",
          motor_gross_status: "בתחום",
          motor_fine_status: "בתחום",
        }}
        approvedGoals={[{
          id: "goal-1",
          description: "מטרה מאושרת",
          profession: "קלינאות תקשורת",
          status: "in_progress",
        }]}
        approvedGoalsReady
        onCompleteProfile={vi.fn()}
      />,
    );

    expect(screen.getByTestId("annual-plan-profile-precheck").textContent)
      .toContain("צריך להשלים גיל תקין בפרופיל הילד/ה");
    expect(screen.queryByTestId("annual-plan-profile-domain-counter")).toBeNull();
    expect(screen.getByTestId("button-generate-annual-work-plan").hasAttribute("disabled")).toBe(true);
    expect(api.startAIGenerationJob).not.toHaveBeenCalled();
  });

  it("allows private generation when age and at least three trimmed domains are valid", async () => {
    render(
      <AnnualWorkPlanWorkspace
        childId="synthetic-child-id"
        profession="קלינאות תקשורת"
        privateChildProfile={{
          ...validPrivateProfile,
          sensory_status: " בתחום ",
          motor_gross_status: "מוכן",
          motor_fine_status: " ",
          social_status: "בתחום",
        }}
        approvedGoals={[{
          id: "goal-1",
          description: "מטרה מאושרת",
          profession: "קלינאות תקשורת",
          status: "in_progress",
        }]}
        approvedGoalsReady
        onCompleteProfile={vi.fn()}
      />,
    );

    expect(screen.queryByTestId("annual-plan-profile-precheck")).toBeNull();
    expect(screen.getByTestId("button-generate-annual-work-plan").hasAttribute("disabled")).toBe(false);
    fireEvent.click(screen.getByTestId("button-generate-annual-work-plan"));
    await waitFor(() => expect(api.startAIGenerationJob).toHaveBeenCalledWith({
      operation: "annual_work_plan",
      childId: "synthetic-child-id",
      input: {},
    }));
  });

  it("shows guidance for a missing active profession goal only after goals finish loading", () => {
    const onEditApprovedGoals = vi.fn();
    const view = render(
      <AnnualWorkPlanWorkspace
        childId="synthetic-child-id"
        profession="קלינאות תקשורת"
        privateChildProfile={validPrivateProfile}
        approvedGoals={[]}
        approvedGoalsReady
        onCompleteProfile={vi.fn()}
        onEditApprovedGoals={onEditApprovedGoals}
      />,
    );

    expect(screen.getByTestId("annual-plan-profile-precheck").textContent)
      .toContain("מטרה פעילה אחת המשויכת למקצוע הנוכחי");
    expect(screen.getByTestId("button-generate-annual-work-plan").hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByTestId("button-edit-approved-goals-from-annual-plan"));
    expect(onEditApprovedGoals).toHaveBeenCalledOnce();

    view.rerender(
      <AnnualWorkPlanWorkspace
        childId="synthetic-child-id"
        profession="קלינאות תקשורת"
        privateChildProfile={validPrivateProfile}
        approvedGoals={[]}
        approvedGoalsReady={false}
        onCompleteProfile={vi.fn()}
      />,
    );
    expect(screen.queryByTestId("annual-plan-profile-precheck")).toBeNull();
  });

  it("builds a safe client-side filename using the Israel date", () => {
    const afterIsraelMidnight = new Date("2026-11-27T22:30:00.000Z");
    expect(buildExportFilename("תוכנית עבודה שנתית", "  דנה / כהן: *בדיקה?  ", "docx", afterIsraelMidnight))
      .toBe("תוכנית עבודה שנתית - דנה כהן בדיקה - 28-11-2026.docx");
    expect(buildExportFilename("תוכנית עבודה שנתית", "  ", "docx", afterIsraelMidnight))
      .toBe("תוכנית עבודה שנתית - 28-11-2026.docx");
  });

  it("generates without an estimated session count and presents the plan inline", async () => {
    const props = {
      childId: "synthetic-child-id",
      childName: "שם מטופל סינתטי",
      profession: "קלינאות תקשורת",
      privateChildProfile: validPrivateProfile,
      approvedGoals: [{ id: "goal-1", description: "מטרה מאושרת", profession: "קלינאות תקשורת", status: "in_progress" as const }],
      approvedGoalsReady: true,
      onCompleteProfile: vi.fn(),
    };
    const view = render(
      <AnnualWorkPlanWorkspace
        {...props}
      />,
    );

    fireEvent.click(screen.getByTestId("button-generate-annual-work-plan"));
    await waitFor(() => expect(api.startAIGenerationJob).toHaveBeenCalledWith({
      operation: "annual_work_plan",
      childId: "synthetic-child-id",
      input: {},
    }));
    expect(screen.getByTestId("annual-plan-background-status")).toBeTruthy();
    api.query.data = {
      plan: {
        id: "stored-annual-plan",
        childId: props.childId,
        planJson: generatedPlan,
        updatedAt: "2026-11-28T10:00:00.000Z",
      },
    };
    view.rerender(<AnnualWorkPlanWorkspace {...props} />);
    await screen.findByTestId("annual-plan-result");

    expect(api.invokeApi).not.toHaveBeenCalled();
    expect(screen.getByText("רעיונות פשוטים לבית")).toBeTruthy();
    expect(screen.getByText("נשתמש בתמונות כדי לתמוך בהבנת מילים חדשות.")).toBeTruthy();
    expect(screen.getByTestId("annual-plan-session-breakdown")).toBeTruthy();
    expect(screen.getByTestId("annual-plan-staged-activity-bank")).toBeTruthy();
    expect(screen.getByTestId("annual-plan-classroom-activities")).toBeTruthy();
    expect(screen.getByText("דוגמה לתיווך ברגע האמת:")).toBeTruthy();
    expect(screen.getByText("קלינאות תקשורת · גיל הרך (5)")).toBeTruthy();
    expect(screen.queryByText(/נותרו .*הפקות היום/)).toBeNull();
    expect(screen.queryByText(/עד 5 הפקות לתיק/)).toBeNull();
    expect(screen.getAllByText("שלבים יחסיים")).toHaveLength(3);
    expect(screen.getByTestId("button-download-annual-work-plan")).toBeTruthy();
    expect(screen.getByTestId("annual-work-plan-workspace").querySelector("[role=dialog]")).toBeNull();
    await waitFor(() => expect(screen.queryByText("יוצרים תוכנית...")).toBeNull());
  });

  it("loads a saved plan on open and downloads it through the scoped endpoint", async () => {
    api.query.data = {
      plan: {
        id: "stored-plan",
        scope: "private",
        organizationId: null,
        childId: "synthetic-child-id",
        planJson: generatedPlan,
        updatedAt: "2026-11-27T10:00:00.000Z",
      },
    };
    api.downloadApiBlob.mockResolvedValue({ blob: new Blob(["docx"]), error: null });
    render(
      <AnnualWorkPlanWorkspace
        childId="synthetic-child-id"
        childName="שם מטופל סינתטי"
        profession="קלינאות תקשורת"
        onCompleteProfile={vi.fn()}
      />,
    );

    expect(await screen.findByTestId("annual-plan-result")).toBeTruthy();
    expect(screen.getByTestId("annual-plan-updated-at").textContent).toContain("27.11.2026");
    fireEvent.click(screen.getByTestId("button-download-annual-work-plan"));
    await waitFor(() => {
      expect(api.downloadApiBlob).toHaveBeenCalledWith(
        "annual-work-plans/private/synthetic-child-id/docx",
        { organizationId: undefined },
      );
    });
    expect(screen.getByTestId("annual-plan-existing-notice").textContent).toContain("התאמות אמצע שנה מתבצעות דרך רצף המפגשים המסתגל");
    expect(screen.queryByTestId("button-generate-annual-work-plan")).toBeNull();
    expect(screen.getByTestId("button-download-annual-work-plan")).toBeTruthy();
  });

  it("keeps goal editing available beside a saved plan download when approved goals exist", async () => {
    api.query.data = {
      plan: {
        id: "stored-plan",
        scope: "private",
        childId: "synthetic-child-id",
        planJson: generatedPlan,
        updatedAt: "2026-11-27T10:00:00.000Z",
      },
    };
    const onEditApprovedGoals = vi.fn();
    render(
      <AnnualWorkPlanWorkspace
        childId="synthetic-child-id"
        childName="שם מטופל סינתטי"
        profession="קלינאות תקשורת"
        privateChildProfile={validPrivateProfile}
        approvedGoals={[{
          id: "approved-goal",
          description: "מטרה קיימת",
          profession: "קלינאות תקשורת",
          status: "in_progress",
        }]}
        approvedGoalsReady
        onCompleteProfile={vi.fn()}
        onEditApprovedGoals={onEditApprovedGoals}
      />,
    );

    await screen.findByTestId("annual-plan-result");
    expect(screen.queryByTestId("annual-plan-profile-precheck")).toBeNull();
    const editGoals = screen.getByTestId("button-edit-approved-goals-near-download");
    expect(editGoals.textContent).toBe("עריכת מטרות");
    fireEvent.click(editGoals);
    expect(onEditApprovedGoals).toHaveBeenCalledOnce();
  });

  it("opens the annual-plan DOCX in the in-app preview on iOS PWA", async () => {
    api.query.data = {
      plan: {
        id: "stored-plan",
        scope: "private",
        organizationId: null,
        childId: "synthetic-child-id",
        planJson: generatedPlan,
        updatedAt: "2026-11-27T10:00:00.000Z",
      },
    };
    api.downloadApiBlob.mockResolvedValue({ blob: new Blob(["docx-content"]), error: null });
    convertToHtml.mockResolvedValue({ value: "<p>תצוגת תוכנית</p>", messages: [] });
    const onEditApprovedGoals = vi.fn();
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
    });
    Object.defineProperty(navigator, "platform", { configurable: true, value: "iPhone" });
    Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, value: 5 });
    Object.defineProperty(navigator, "standalone", { configurable: true, value: true });
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click");

    render(
      <DocxPreviewProvider>
        <AnnualWorkPlanWorkspace
          childId="synthetic-child-id"
          childName="שם מטופל סינתטי"
          profession="קלינאות תקשורת"
          onCompleteProfile={vi.fn()}
          onEditApprovedGoals={onEditApprovedGoals}
        />
      </DocxPreviewProvider>,
    );
    await screen.findByTestId("annual-plan-result");
    fireEvent.click(screen.getByTestId("button-download-annual-work-plan"));

    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(await screen.findByText("תצוגת תוכנית")).toBeTruthy();
    fireEvent.click(screen.getByTestId("button-docx-close-edit-goals"));
    expect(onEditApprovedGoals).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(anchorClick).not.toHaveBeenCalled();
    expect(api.downloadApiBlob).toHaveBeenCalledWith(
      "annual-work-plans/private/synthetic-child-id/docx",
      { organizationId: undefined },
    );
  });

  it("keeps annual-plan sections collapsed by default and supports individual and bulk toggling", async () => {
    api.query.data = {
      plan: {
        id: "stored-plan",
        scope: "private",
        childId: "synthetic-child-id",
        planJson: generatedPlan,
        updatedAt: "2026-11-27T10:00:00.000Z",
      },
    };
    render(
      <AnnualWorkPlanWorkspace
        childId="synthetic-child-id"
        profession="קלינאות תקשורת"
        onCompleteProfile={vi.fn()}
      />,
    );
    await screen.findByTestId("annual-plan-result");
    const sections = [...document.querySelectorAll<HTMLDetailsElement>("[data-annual-plan-section]")];
    expect(sections.length).toBeGreaterThan(5);
    expect(sections.every((section) => !section.open)).toBe(true);

    const overview = screen.getByTestId("annual-plan-overview-section") as HTMLDetailsElement;
    fireEvent.click(overview.querySelector("summary")!);
    await waitFor(() => expect(overview.open).toBe(true));
    expect(screen.getByText("התקדמות הדרגתית בשלוש תקופות שנתיות.")).toBeTruthy();

    const firstGoal = screen.getByTestId("annual-plan-goal-1") as HTMLDetailsElement;
    fireEvent.click(firstGoal.querySelector("summary")!);
    await waitFor(() => expect(firstGoal.open).toBe(true));
    fireEvent.click(firstGoal.querySelector("summary")!);
    await waitFor(() => expect(firstGoal.open).toBe(false));

    fireEvent.click(screen.getByTestId("button-toggle-annual-plan-sections"));
    await waitFor(() => {
      expect([...document.querySelectorAll<HTMLDetailsElement>("[data-annual-plan-section]")].every((section) => section.open)).toBe(true);
    });
    expect([...document.querySelectorAll<HTMLDetailsElement>("[data-annual-plan-subsection]")].every((section) => section.open)).toBe(true);
    expect(screen.getByTestId("button-toggle-annual-plan-sections").textContent).toContain("סגור הכל");

    fireEvent.click(screen.getByTestId("button-toggle-annual-plan-sections"));
    await waitFor(() => {
      expect([...document.querySelectorAll<HTMLDetailsElement>("[data-annual-plan-section]")].every((section) => !section.open)).toBe(true);
    });
    expect([...document.querySelectorAll<HTMLDetailsElement>("[data-annual-plan-subsection]")].every((section) => !section.open)).toBe(true);
  });

  it("temporarily reveals every annual-plan section for printing and restores the collapsed screen state", async () => {
    api.query.data = {
      plan: {
        id: "stored-plan",
        childId: "synthetic-child-id",
        planJson: generatedPlan,
        updatedAt: "2026-11-27T10:00:00.000Z",
      },
    };
    render(
      <AnnualWorkPlanWorkspace
        childId="synthetic-child-id"
        profession="קלינאות תקשורת"
        onCompleteProfile={vi.fn()}
      />,
    );
    await screen.findByTestId("annual-plan-result");
    const allDetails = () => [...screen.getByTestId("annual-plan-result").querySelectorAll<HTMLDetailsElement>("details")];
    expect(allDetails().every((detail) => !detail.open)).toBe(true);

    fireEvent(window, new Event("beforeprint"));
    expect(allDetails().every((detail) => detail.open)).toBe(true);
    fireEvent(window, new Event("afterprint"));
    expect(allDetails().every((detail) => !detail.open)).toBe(true);
  });

  it("starts full organization annual-plan AI generation with the organization scope", async () => {
    api.query.data = { plan: null };
    render(
      <AnnualWorkPlanWorkspace
        scope="organization"
        organizationId="org-fixture"
        childId="org-child-fixture"
        childName="שם מטופל ארגוני סינתטי"
        profession="ריפוי בעיסוק"
        ageBand="גיל 6"
        approvedGoals={[{ id: "org-goal-1", description: "מטרה מאושרת" }]}
        approvedGoalsReady
        organizationClinicalProfile={validOrganizationClinicalProfile}
        organizationChildAge={6}
        onCompleteProfile={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId("button-generate-annual-work-plan"));
    await waitFor(() => expect(api.startAIGenerationJob).toHaveBeenCalledWith({
      operation: "annual_work_plan",
      childId: "org-child-fixture",
      organizationId: "org-fixture",
      input: {},
    }));
    expect(api.queryCalls[0]).toMatchObject([
      "organization",
      "org-child-fixture",
      { request: { headers: { "x-organization-id": "org-fixture" } } },
    ]);
    expect(screen.getByTestId("annual-plan-background-status")).toBeTruthy();
    expect(screen.queryByTestId("annual-plan-result")).toBeNull();
    fireEvent(window, new CustomEvent("stepup:ai-job-completed", {
      detail: { jobId: "annual-plan-job-1", kind: "ready" },
    }));
    await waitFor(() => expect(api.query.refetch).toHaveBeenCalled());
  });

  it("hides organization AI generation behind the documenting-assignment capability", () => {
    render(
      <AnnualWorkPlanWorkspace
        scope="organization"
        organizationId="org-fixture"
        childId="org-child-fixture"
        profession="ריפוי בעיסוק"
        canGenerate={false}
        onCompleteProfile={vi.fn()}
      />,
    );
    expect(screen.getByTestId("button-generate-annual-work-plan").hasAttribute("disabled")).toBe(true);
    expect(screen.getByTestId("annual-plan-generation-read-only").textContent)
      .toContain("שיוך פעיל והרשאת תיעוד");
  });

  it("requires explicit confirmation before replacing an active basic organization draft", async () => {
    api.query.data = {
      plan: {
        id: "stored-org-basic-draft",
        scope: "organization",
        organizationId: "org-fixture",
        childId: "org-child-fixture",
        planJson: {
          profession: "ריפוי בעיסוק",
          ageBand: "גיל 6",
          supportSummary: [],
          sessionBreakdown: [],
          overview: "טיוטת בסיס הכוללת את המטרות המאושרות בלבד. יש להשלים פעילויות, אסטרטגיות ומדדי הצלחה לפני שימוש.",
          principles: [],
          goals: [{
            id: "goal-org-1",
            description: "מטרה ארגונית מאושרת",
            periods: [],
            practicalGuidance: {
              whatToDo: [],
              whatToAvoid: [],
              realTimeMediationExample: "",
              ifTooHard: "",
              ifTooEasy: "",
              recommendedMaterials: [],
            },
          }],
          parentRecommendations: [],
          classroomActivities: [],
        },
      },
    };
    render(
      <AnnualWorkPlanWorkspace
        scope="organization"
        organizationId="org-fixture"
        childId="org-child-fixture"
        profession="ריפוי בעיסוק"
        approvedGoals={[{ id: "org-goal-1", description: "מטרה מאושרת" }]}
        approvedGoalsReady
        organizationClinicalProfile={validOrganizationClinicalProfile}
        organizationChildAge={6}
        onCompleteProfile={vi.fn()}
      />,
    );
    await screen.findByTestId("annual-plan-draft-note");
    fireEvent.click(screen.getByTestId("button-generate-full-plan-from-basic-draft"));
    expect(screen.getByText("להפיק תוכנית מלאה במקום טיוטת הבסיס?")).toBeTruthy();
    expect(api.startAIGenerationJob).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("confirm-replace-basic-annual-plan"));
    await waitFor(() => expect(api.startAIGenerationJob).toHaveBeenCalledWith({
      operation: "annual_work_plan",
      childId: "org-child-fixture",
      organizationId: "org-fixture",
      input: { replaceBasicDraft: true },
    }));
    expect(screen.getByTestId("annual-plan-background-status").textContent).toContain("טיוטת הבסיס תישאר פעילה");
  });

  it("requires confirmation before exporting a partial plan", async () => {
    api.query.data = {
      plan: {
        id: "stored-org-basic-draft",
        scope: "organization",
        organizationId: "org-fixture",
        childId: "org-child-fixture",
        planJson: {
          profession: "ריפוי בעיסוק",
          ageBand: "גיל 6",
          supportSummary: [],
          sessionBreakdown: [],
          overview: "טיוטת בסיס הכוללת את המטרות המאושרות בלבד. יש להשלים פעילויות, אסטרטגיות ומדדי הצלחה לפני שימוש.",
          principles: [],
          goals: [{
            id: "goal-org-1",
            description: "מטרה ארגונית מאושרת",
            periods: [],
            practicalGuidance: {
              whatToDo: [],
              whatToAvoid: [],
              realTimeMediationExample: "",
              ifTooHard: "",
              ifTooEasy: "",
              recommendedMaterials: [],
            },
          }],
          parentRecommendations: [],
          classroomActivities: [],
        },
      },
    };
    api.downloadApiBlob.mockResolvedValue({ blob: new Blob(["docx"]), error: null });
    render(
      <AnnualWorkPlanWorkspace
        scope="organization"
        organizationId="org-fixture"
        childId="org-child-fixture"
        profession="ריפוי בעיסוק"
        onCompleteProfile={vi.fn()}
      />,
    );
    await screen.findByTestId("annual-plan-result");
    fireEvent.click(screen.getByTestId("button-download-annual-work-plan"));
    expect(screen.getByText("לייצא טיוטה חלקית?")).toBeTruthy();
    expect(api.downloadApiBlob).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("confirm-download-partial-annual-plan"));
    await waitFor(() => expect(api.downloadApiBlob).toHaveBeenCalledWith(
      "annual-work-plans/organization/org-child-fixture/docx",
      { organizationId: "org-fixture" },
    ));
  });

  it("blocks a second organization plan while keeping the active plan downloadable", async () => {
    api.query.data = {
      plan: {
        id: "stored-org-plan",
        scope: "organization",
        organizationId: "org-fixture",
        childId: "org-child-fixture",
        planJson: generatedPlan,
        updatedAt: "2026-11-27T10:00:00.000Z",
      },
    };
    api.downloadApiBlob.mockResolvedValue({ blob: new Blob(["docx"]), error: null });
    render(
      <AnnualWorkPlanWorkspace
        scope="organization"
        organizationId="org-fixture"
        childId="org-child-fixture"
        childName="שם מטופל ארגוני סינתטי"
        profession="ריפוי בעיסוק"
        ageBand="גיל 6"
        approvedGoals={[{ id: "goal-org-1", description: "מטרה ארגונית מאושרת" }]}
        onCompleteProfile={vi.fn()}
      />,
    );

    expect(await screen.findByTestId("annual-plan-result")).toBeTruthy();
    expect(screen.getByTestId("annual-plan-existing-notice").textContent)
      .toContain("התאמות אמצע שנה מתבצעות דרך רצף המפגשים המסתגל");
    expect(screen.queryByTestId("button-generate-annual-work-plan")).toBeNull();
    expect(screen.queryByTestId("input-annual-plan-estimated-sessions")).toBeNull();
    fireEvent.click(screen.getByTestId("button-download-annual-work-plan"));
    await waitFor(() => {
      expect(api.downloadApiBlob).toHaveBeenCalledWith(
        "annual-work-plans/organization/org-child-fixture/docx",
        { organizationId: "org-fixture" },
      );
    });
  });

  it("shows exact continuous ranges and per-goal allocation when a yearly estimate is entered", async () => {
    const props = {
      childId: "synthetic-child-id",
      profession: "קלינאות תקשורת",
      privateChildProfile: validPrivateProfile,
      approvedGoals: [{ id: "goal-1", description: "מטרה מאושרת", profession: "קלינאות תקשורת", status: "in_progress" as const }],
      approvedGoalsReady: true,
      onCompleteProfile: vi.fn(),
    };
    const view = render(
      <AnnualWorkPlanWorkspace
        {...props}
      />,
    );
    fireEvent.change(screen.getByTestId("input-annual-plan-estimated-sessions"), {
      target: { value: "20" },
    });
    fireEvent.click(screen.getByTestId("button-generate-annual-work-plan"));
    await waitFor(() => expect(api.startAIGenerationJob).toHaveBeenCalledWith({
      operation: "annual_work_plan",
      childId: props.childId,
      input: { estimatedSessions: 20 },
    }));
    api.query.data = {
      plan: {
        id: "stored-annual-plan",
        childId: props.childId,
        planJson: planWithTwentySessions(),
        updatedAt: "2026-11-28T10:00:00.000Z",
      },
    };
    view.rerender(<AnnualWorkPlanWorkspace {...props} />);
    await screen.findByTestId("annual-plan-result");

    expect(api.invokeApi).not.toHaveBeenCalled();
    expect(screen.getByText("מפגשים 1–7")).toBeTruthy();
    expect(screen.getByText("מפגשים 8–14")).toBeTruthy();
    expect(screen.getByText("מפגשים 15–20")).toBeTruthy();
    expect(screen.getByText("מפגשים 1–3")).toBeTruthy();
    expect(screen.getByText("חלוקה רציפה של 20 מפגשים, עם איזון בין המטרות.")).toBeTruthy();
    expect(screen.getByTestId("annual-plan-session-activities")).toBeTruthy();
    expect(screen.getByText("פעילות מגוונת ומותאמת למטרה במספר מפגש 20.")).toBeTruthy();
  });

  it("uses singular session wording and separates period goals with a middle dot", async () => {
    const props = {
      childId: "synthetic-child-id",
      profession: "קלינאות תקשורת",
      privateChildProfile: validPrivateProfile,
      approvedGoals: [{ id: "goal-1", description: "מטרה מאושרת", profession: "קלינאות תקשורת", status: "in_progress" as const }],
      approvedGoalsReady: true,
      onCompleteProfile: vi.fn(),
    };
    const view = render(
      <AnnualWorkPlanWorkspace
        {...props}
      />,
    );
    fireEvent.click(screen.getByTestId("button-generate-annual-work-plan"));
    await waitFor(() => expect(api.startAIGenerationJob).toHaveBeenCalledWith({
      operation: "annual_work_plan",
      childId: props.childId,
      input: {},
    }));
    api.query.data = {
      plan: {
        id: "stored-annual-plan",
        childId: props.childId,
        planJson: planWithOneSessionAndTwoGoals(),
        updatedAt: "2026-11-28T10:00:00.000Z",
      },
    };
    view.rerender(<AnnualWorkPlanWorkspace {...props} />);
    await screen.findByTestId("annual-plan-result");

    expect(screen.getByText("חלוקה רציפה של מפגש אחד, עם איזון בין המטרות.")).toBeTruthy();
    expect(screen.getAllByText("מפגש אחד (מס׳ 1)")).toHaveLength(2);
    expect(screen.getByText((_, element) =>
      element?.tagName === "P" &&
      element.textContent === "חלוקה לתקופה: מטרה ראשונה: מפגש אחד · מטרה שנייה: 0 מפגשים",
    )).toBeTruthy();
    expect(screen.getAllByText("מטרה ראשונה: מפגש אחד")).toHaveLength(1);
  });

  it("shows server errors without opening a popup", async () => {
    api.startAIGenerationJob.mockResolvedValue({
      ok: false,
      error: "לא נמצאה מטרה מאושרת",
    });
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    render(
      <AnnualWorkPlanWorkspace
        childId="synthetic-child-id"
        profession="קלינאות תקשורת"
        privateChildProfile={validPrivateProfile}
        approvedGoalsReady={false}
        onCompleteProfile={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId("button-generate-annual-work-plan"));
    expect((await screen.findByTestId("annual-plan-error")).textContent).toContain("לא נמצאה מטרה מאושרת");
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it("shows the specific safe profession-mismatch message for a failed background job", async () => {
    const openProfile = vi.fn();
    render(
      <AnnualWorkPlanWorkspace
        childId="synthetic-child-id"
        profession="ריפוי בעיסוק"
        scope="organization"
        organizationId="synthetic-organization-id"
        canGenerate
        approvedGoals={[{ id: "org-goal-1", description: "מטרה מאושרת" }]}
        approvedGoalsReady
        organizationClinicalProfile={validOrganizationClinicalProfile}
        organizationChildAge={6}
        onCompleteProfile={vi.fn()}
        onOpenOrgClinicalProfile={openProfile}
      />,
    );

    fireEvent.click(screen.getByTestId("button-generate-annual-work-plan"));
    await screen.findByTestId("annual-plan-background-status");
    fireEvent(
      window,
      new CustomEvent("stepup:ai-job-completed", {
        detail: {
          jobId: "annual-plan-job-1",
          kind: "error",
          errorCode: "profile_profession_mismatch",
        },
      }),
    );

    expect((await screen.findByTestId("annual-plan-error")).textContent).toBe(
      "פרופיל הילד/ה שמור תחת מקצוע שונה מהמקצוע בפרופיל האישי שלך. יש לפתוח את הפרופיל המקצועי שלי ולשמור אותו מחדש כדי ליישר את המקצוע.מעבר לפרופיל המקצועי שלי",
    );
    fireEvent.click(screen.getByTestId("button-open-org-clinical-profile-from-mismatch"));
    expect(openProfile).toHaveBeenCalledOnce();
  });

  it("shows a direct profile action when a saved profile profession mismatch is already known", () => {
    const openProfile = vi.fn();
    render(
      <AnnualWorkPlanWorkspace
        childId="synthetic-child-id"
        profession="ריפוי בעיסוק"
        scope="organization"
        organizationId="synthetic-organization-id"
        canGenerate
        professionMismatchDetected
        onCompleteProfile={vi.fn()}
        onOpenOrgClinicalProfile={openProfile}
      />,
    );

    expect(screen.getByTestId("annual-plan-profile-profession-mismatch").textContent)
      .toContain("הפרופיל המקצועי שלך נשמר בעבר תחת מקצוע אחר");
    fireEvent.click(screen.getByTestId("button-open-org-clinical-profile-for-mismatch"));
    expect(openProfile).toHaveBeenCalledOnce();
  });
});
