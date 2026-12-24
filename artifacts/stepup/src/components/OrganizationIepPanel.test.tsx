// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  downloadApiBlob: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
  startAIGenerationJob: vi.fn(),
  aiDrafts: [] as any[],
}));

vi.mock("@/lib/apiClient", () => ({
  invokeApi: mocks.invokeApi,
  downloadApiBlob: mocks.downloadApiBlob,
}));
vi.mock("@/utils/toast", () => ({
  showError: mocks.showError,
  showSuccess: mocks.showSuccess,
}));
vi.mock("@/lib/smartContent", () => ({
  startAIGenerationJob: mocks.startAIGenerationJob,
}));

import { OrganizationIepPanel } from "./OrganizationIepPanel";
import { getProfessionFormConfig } from "@/utils/profession-form-config";

const draft = {
  summary: "טיוטה לא שמורה",
  strengths_and_successes: "חוזקה שנצפתה",
  present_level: "רמה נוכחית",
  goals: [{
    description: "יבקש/תבקש עזרה בארבע מתוך חמש הזדמנויות",
  category: "motor_fine",
    indicators: "4 מתוך 5",
    strategies: "רמז חזותי",
    timeline: "עד אמצע שנה",
  }],
  recommendations: "המלצה לצוות",
  parent_recommendations: "המלצה להורים",
  sourceSummary: {
    observations: [{ id: "org-observation-1", date: "2026-09-10", location: "כיתה", excerpt: "נדרש תיווך במעבר" }],
    sessions: [{ id: "org-session-1", date: "2026-09-11", type: "ריפוי בעיסוק", excerpt: "תרגול מעבר" }],
    notes: [{ id: "org-note-1", date: "2026-09-12", excerpt: "שיפור במעברים" }],
    goals: [{ id: "org-goal-1", title: "יבקש עזרה במעבר", category: "עצמאות" }],
    suggestedGoals: [],
    priorPlan: { schoolYear: "2025–2026", period: "end" },
    professionalProfile: {
      id: "00000000-0000-4000-8000-000000000099",
      profession: "ריפוי בעיסוק",
    },
  },
};
const profile = {
  id: "00000000-0000-4000-8000-000000000099",
  childId: "organization-child-1",
  therapistId: "therapist-1",
  therapistName: "מטפלת מובילה",
  profession: "ריפוי בעיסוק",
  content: {
    diagnosis: "",
    background: "תפקוד במעברים",
    answers: { ot_transitions: ["מתקשה במעבר בין פעילויות"] },
    notes: {},
    strengths: "",
    adaptations: "",
  },
  updatedAt: "2026-09-20T10:00:00.000Z",
  isComplete: true,
};

beforeEach(() => {
  cleanup();
  mocks.invokeApi.mockReset();
  mocks.downloadApiBlob.mockReset();
  mocks.showError.mockReset();
  mocks.showSuccess.mockReset();
  mocks.startAIGenerationJob.mockReset();
  mocks.startAIGenerationJob.mockResolvedValue({ ok: true, jobId: "ai-job-1" });
  mocks.aiDrafts = [];
  mocks.invokeApi.mockImplementation(async (route: string) => {
    if (route.endsWith("/iep-ai-drafts")) {
      return { data: { drafts: mocks.aiDrafts }, error: null };
    }
    if (route.endsWith("/ieps/recommend-goals")) {
      return {
        data: {
          recommendations: [{
            id: "bank-1",
            description: "ישלים מעבר בין פעילויות בעזרת רמז חזותי",
            category: "sensory",
          }],
        },
        error: null,
      };
    }
    if (route.endsWith("/ieps/draft")) {
      return { data: { jobId: "draft-job-1" }, error: null };
    }
    if (route.includes("/iep-draft-jobs/")) {
      return { data: { stage: "done", draft }, error: null };
    }
    return { data: { iep: { id: "saved-iep" } }, error: null };
  });
});

describe("organization IEP AI draft editor", () => {
  it("blocks creation when a selected organizational profile has an unanswered domain", () => {
    const domains = getProfessionFormConfig("ריפוי בעיסוק").domains.slice(0, 2);
    const incompleteProfile = {
      ...profile,
      content: {
        ...profile.content,
        selectedDomainIds: domains.map((domain) => domain.id),
        background: "רקע קיים",
        answers: {
          [domains[0].questions[0].id]: [domains[0].questions[0].options[0]],
        },
        notes: {},
      },
    };
    render(
      <OrganizationIepPanel
        childId="organization-child-1"
        childAge={6}
        organizationId="organization-1"
        ieps={[]}
        goalOptions={[]}
        currentUserId="therapist-1"
        clinicalProfiles={[incompleteProfile]}
        canManage
        onSaved={vi.fn()}
      />,
    );

    expect((screen.getByTestId("button-edit-organization-iep") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("organization-iep-profile-completeness-guidance").textContent)
      .toContain(domains[1].label);
    expect(mocks.startAIGenerationJob).not.toHaveBeenCalled();
  });

  it("blocks AI drafts when the child age is missing", () => {
    render(
      <OrganizationIepPanel
        childId="organization-child-1"
        organizationId="organization-1"
        ieps={[{
          id: "current-iep",
          childId: "organization-child-1",
          schoolYear: "2026–2027",
          period: "תחילת שנה",
          isActive: true,
          content: {
            summary: "",
            strengths_and_successes: "",
            present_level: "",
            goals: [],
            recommendations: "",
            parent_recommendations: "",
          },
          createdAt: "2026-10-01",
        }]}
        goalOptions={[]}
        currentUserId="therapist-1"
        clinicalProfiles={[profile]}
        canManage
        onSaved={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId("button-edit-organization-iep"));
    fireEvent.click(screen.getByTestId("button-open-organization-iep-ai"));
    expect((screen.getByTestId("button-generate-organization-iep-ai") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("organization-iep-profile-completeness-guidance").textContent)
      .toContain("גיל תקין");
    expect(mocks.startAIGenerationJob).not.toHaveBeenCalled();
  });

  it("starts a detached job and keeps the saved result separate and inactive", async () => {
    const onSaved = vi.fn();
    render(
      <OrganizationIepPanel
        childId="organization-child-1"
        childAge={6}
        organizationId="organization-1"
        ieps={[]}
        goalOptions={[]}
        currentUserId="therapist-1"
        clinicalProfiles={[profile]}
        canManage
        onSaved={onSaved}
      />,
    );

    fireEvent.click(screen.getByTestId("button-edit-organization-iep"));
    fireEvent.click(screen.getByTestId("button-open-organization-iep-ai"));
    const recommendedGoal = await screen.findByTestId("checkbox-organization-iep-suggested-goal-bank-1") as HTMLInputElement;
    expect(recommendedGoal.checked).toBe(false);
    expect(screen.getByText(/עיבוד חושי/)).toBeTruthy();
    fireEvent.click(recommendedGoal);
    fireEvent.click(screen.getByTestId("button-generate-organization-iep-ai"));

    await waitFor(() => expect(mocks.startAIGenerationJob).toHaveBeenCalledTimes(1));
    expect(mocks.startAIGenerationJob).toHaveBeenCalledWith({
      operation: "organization_iep_draft",
      childId: "organization-child-1",
      organizationId: "organization-1",
      input: {
        profileId: profile.id,
        schoolYear: expect.any(String),
        period: "beginning",
        goalIds: [],
        suggestedGoalIds: ["bank-1"],
          suggestedGoalEdits: {},
      },
    });
    expect(mocks.showSuccess).toHaveBeenCalledWith(
      "הבקשה התקבלה. הטיוטה תישמר בנפרד ברקע, בלי לשנות את התוכנית הפעילה.",
    );
    expect((screen.getByTestId("textarea-organization-iep-summary") as HTMLTextAreaElement).value).toBe("");
    expect(onSaved).not.toHaveBeenCalled();

    mocks.aiDrafts = [{
      id: "stored-draft-1",
      sourceProfileId: profile.id,
      profession: profile.profession,
      schoolYear: "2026–2027",
      period: "beginning",
      content: draft,
      createdAt: "2026-09-20T10:00:00.000Z",
      isActive: false,
    }];
    window.dispatchEvent(new CustomEvent("stepup:ai-job-completed"));
    const savedDraft = await screen.findByTestId("organization-iep-ai-draft-stored-draft-1");
    expect(savedDraft.textContent).toContain("טיוטה לא שמורה");
    expect(screen.getByTestId("organization-iep-ai-drafts").textContent).toContain("לא פעילות");
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("keeps legacy manual editing and saving separate from AI draft results", async () => {
    const onSaved = vi.fn();
    render(
      <OrganizationIepPanel
        childId="organization-child-1"
        childAge={6}
        organizationId="organization-1"
        ieps={[]}
        goalOptions={[]}
        currentUserId="therapist-1"
        clinicalProfiles={[profile]}
        canManage
        onSaved={onSaved}
      />,
    );
    fireEvent.click(screen.getByTestId("button-edit-organization-iep"));
    fireEvent.change(screen.getByTestId("textarea-organization-iep-summary"), {
      target: { value: "תוכנית שנערכה ידנית" },
    });
    expect(onSaved).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("button-save-organization-iep"));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(mocks.invokeApi).toHaveBeenLastCalledWith(
      "school-clinic/children/organization-child-1/ieps",
      expect.objectContaining({
        schoolYear: expect.any(String),
        period: "beginning",
        content: expect.objectContaining({
          summary: "תוכנית שנערכה ידנית",
          goals: [],
        }),
      }),
      { organizationId: "organization-1" },
    );
    expect(mocks.invokeApi.mock.lastCall?.[1].content).not.toHaveProperty("sourceSummary");
  });

  it("shows saved profile provenance on the active plan and in plan history after reload", () => {
    const sourceProfile = {
      profileId: profile.id,
      therapistId: profile.therapistId,
      therapistName: profile.therapistName,
      profession: profile.profession,
    };
    const content = {
      summary: "תוכנית",
      strengths_and_successes: "",
      present_level: "",
      goals: [],
      recommendations: "",
      parent_recommendations: "",
    };
    render(
      <OrganizationIepPanel
        childId="organization-child-1"
        childAge={6}
        ieps={[
          {
            id: "current-iep",
            childId: "organization-child-1",
            schoolYear: "2026–2027",
            period: "תחילת שנה",
            isActive: true,
            content,
            createdAt: "2026-10-01",
            sourceProfile,
          },
          {
            id: "past-iep",
            childId: "organization-child-1",
            schoolYear: "2025–2026",
            period: "סוף שנה",
            isActive: false,
            content,
            createdAt: "2026-06-01",
            sourceProfile,
          },
        ]}
        goalOptions={[]}
        canManage={false}
        onSaved={vi.fn()}
      />,
    );

    expect(screen.getByTestId("organization-iep-saved-source-current-iep").textContent)
      .toContain("מטפלת מובילה · ריפוי בעיסוק");
    fireEvent.click(screen.getByTestId("button-toggle-organization-iep-history"));
    expect(screen.getByTestId("organization-iep-saved-source-past-iep").textContent)
      .toContain("מטפלת מובילה · ריפוי בעיסוק");
  });

  it("adds a final ecological goal to the personal editor only after explicit selection", async () => {
    const candidate = {
      id: "eco-ot-goal-1",
      profession: "occupational_therapist",
      domainId: "transitions",
      domainLabel: "עצמאות במעברים",
      goal: "ישלים מעבר בין פעילויות בעזרת רמז חזותי",
      activity: "הכנה חזותית",
      materials: "לוח חזותי",
      adaptations: ["הפחתת עומס"],
      source: "approved-json",
      ageMin: 3,
      ageMax: 9,
      evidenceContributionIds: [],
    };
    const shortObjective = {
      ...candidate,
      id: "eco-ot-short-objective",
      goal: "יתחיל במעבר לאחר הצגת רמז חזותי",
    };
    const onSaved = vi.fn();
    mocks.invokeApi.mockImplementation(async (route: string) => {
      if (route.endsWith("/ecological")) {
        return {
          data: {
            plans: [{
              id: "final-plan",
              version: 2,
              status: "final",
              school_year: "2026–2027",
              period: "beginning",
              content: {
                candidates: [candidate, shortObjective],
                environments: [{ id: "transitions", label: "מעברים" }],
                goals: [{
                  candidateId: candidate.id,
                  timeline: "עד אמצע השנה",
                  evaluation: "ב־4 מתוך 5 הזדמנויות",
                  environmentIds: ["transitions"],
                  overarchingGoalIds: [],
                  objectives: [{
                    candidateId: shortObjective.id,
                    timeline: "עד אמצע השנה",
                    evaluation: "",
                  }],
                }],
              },
            }],
          },
          error: null,
        };
      }
      return { data: { iep: { id: "saved-iep" } }, error: null };
    });
    render(
      <OrganizationIepPanel
        childId="organization-child-1"
        childAge={6}
        organizationId="organization-1"
        ieps={[]}
        goalOptions={[]}
        currentUserId="therapist-1"
        clinicalProfiles={[profile]}
        canManage
        onSaved={onSaved}
      />,
    );

    fireEvent.click(screen.getByTestId("button-edit-organization-iep"));
    fireEvent.click(await screen.findByTestId("button-check-shared-iep-goals"));
    const proposal = await screen.findByTestId("organization-iep-shared-goal-proposals");
    expect(proposal.textContent).toContain("ישלים מעבר בין פעילויות בעזרת רמז חזותי");
    expect(mocks.invokeApi).toHaveBeenCalledWith(
      "school-clinic/children/organization-child-1/ecological",
      {},
      {
        method: "GET",
        query: { schoolYear: "2026-2027", period: "beginning" },
        organizationId: "organization-1",
      },
    );
    expect((screen.getByTestId("textarea-organization-iep-goal-description-0") as HTMLTextAreaElement).value).toBe("");
    fireEvent.click(screen.getByTestId("button-add-shared-goal-proposal-final-plan:0"));
    await waitFor(() => expect(
      (screen.getByTestId("textarea-organization-iep-goal-description-0") as HTMLTextAreaElement).value,
    ).toBe("ישלים מעבר בין פעילויות בעזרת רמז חזותי"));
    expect(screen.getByTestId("organization-iep-goal-0").textContent).toContain(shortObjective.goal);
    expect(onSaved).not.toHaveBeenCalled();
    expect(mocks.showSuccess).toHaveBeenCalledWith("המטרה מהתוכנית האקולוגית נוספה לבדיקה בתל״א האישית.");
  });

  it("blocks an ecological goal proposal without a short objective or success measure", async () => {
    const candidate = {
      id: "eco-ot-incomplete-goal",
      profession: "occupational_therapist",
      domainId: "transitions",
      domainLabel: "עצמאות במעברים",
      goal: "ישלים מעבר בין פעילויות בעזרת רמז חזותי",
      activity: "הכנה חזותית",
      materials: "לוח חזותי",
      adaptations: ["הפחתת עומס"],
      source: "approved-json",
      ageMin: 3,
      ageMax: 9,
      evidenceContributionIds: [],
    };
    mocks.invokeApi.mockImplementation(async (route: string) => {
      if (route.endsWith("/ecological")) {
        return {
          data: {
            plans: [{
              id: "incomplete-plan",
              version: 1,
              status: "final",
              school_year: "2026–2027",
              period: "beginning",
              content: {
                candidates: [candidate],
                environments: [{ id: "transitions", label: "מעברים" }],
                goals: [{
                  candidateId: candidate.id,
                  timeline: "עד אמצע השנה",
                  evaluation: "",
                  environmentIds: ["transitions"],
                  overarchingGoalIds: [],
                  objectives: [],
                }],
              },
            }],
          },
          error: null,
        };
      }
      return { data: { iep: { id: "saved-iep" } }, error: null };
    });
    render(
      <OrganizationIepPanel
        childId="organization-child-1"
        childAge={6}
        organizationId="organization-1"
        ieps={[]}
        goalOptions={[]}
        currentUserId="therapist-1"
        clinicalProfiles={[profile]}
        canManage
        onSaved={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId("button-edit-organization-iep"));
    fireEvent.click(await screen.findByTestId("button-check-shared-iep-goals"));
    const button = await screen.findByTestId("button-add-shared-goal-proposal-incomplete-plan:0") as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByText(/לא ניתן להוסיף לפני שיש בתוכנית יעד קצר ומדד הצלחה/)).toBeTruthy();
    expect((screen.getByTestId("textarea-organization-iep-goal-description-0") as HTMLTextAreaElement).value).toBe("");
  });

  it("preserves existing individual goals when a shared-plan suggestion is added", async () => {
    const candidate = {
      id: "eco-ot-new-goal",
      profession: "occupational_therapist",
      domainId: "transitions",
      domainLabel: "עצמאות במעברים",
      goal: "ישלים מעבר בין פעילויות בעזרת רמז חזותי",
      activity: "הכנה חזותית",
      materials: "לוח חזותי",
      adaptations: [],
      source: "approved-json",
      ageMin: 3,
      ageMax: 9,
      evidenceContributionIds: [],
    };
    const shortObjective = { ...candidate, id: "eco-ot-new-objective", goal: "יתחיל במעבר לאחר הצגת רמז חזותי" };
    const speechCandidate = {
      ...candidate,
      id: "eco-speech-goal",
      profession: "speech_language_pathologist",
      goal: "יבקש להצטרף למשחק באמצעות משפט",
    };
    const savedIep = {
      id: "active-iep",
      childId: "organization-child-1",
      schoolYear: "2026–2027",
      period: "תחילת שנה",
      isActive: true,
      content: {
        summary: "תוכנית קיימת",
        strengths_and_successes: "חוזקה קיימת",
        present_level: "תפקוד קיים",
        goals: [{
          description: "מטרה קיימת שיש לשמור",
          category: "עצמאות",
          indicators: "ב־3 מתוך 4 הזדמנויות",
          strategies: "תיווך",
          timeline: "עד אמצע שנה",
        }],
        recommendations: "המלצה קיימת",
        parent_recommendations: "המלצה קיימת לבית",
      },
      createdAt: "2026-10-01",
    };
    mocks.invokeApi.mockImplementation(async (route: string) => {
      if (route.endsWith("/ecological")) {
        return {
          data: {
            plans: [{
              id: "final-plan",
              version: 1,
              status: "final",
              school_year: "2026–2027",
              period: "beginning",
              content: {
                candidates: [candidate, shortObjective, speechCandidate],
                environments: [{ id: "transitions", label: "מעברים" }],
                goals: [{
                  candidateId: candidate.id,
                  timeline: "עד אמצע השנה",
                  evaluation: "ב־4 מתוך 5 הזדמנויות",
                  environmentIds: ["transitions"],
                  overarchingGoalIds: [],
                  objectives: [{
                    candidateId: shortObjective.id,
                    timeline: "עד אמצע השנה",
                    evaluation: "",
                  }],
                }, {
                  candidateId: speechCandidate.id,
                  timeline: "עד אמצע השנה",
                  evaluation: "ב־3 מתוך 4 הזדמנויות",
                  environmentIds: ["transitions"],
                  overarchingGoalIds: [],
                  objectives: [{
                    candidateId: speechCandidate.id,
                    timeline: "עד אמצע השנה",
                    evaluation: "",
                  }],
                }],
              },
            }],
          },
          error: null,
        };
      }
      return { data: { iep: { id: "saved-iep" } }, error: null };
    });
    const onSaved = vi.fn();
    render(
      <OrganizationIepPanel
        childId="organization-child-1"
        childAge={6}
        organizationId="organization-1"
        ieps={[savedIep]}
        goalOptions={[]}
        currentUserId="therapist-1"
        clinicalProfiles={[profile]}
        canManage
        onSaved={onSaved}
      />,
    );

    fireEvent.click(screen.getByTestId("button-edit-organization-iep"));
    fireEvent.click(await screen.findByTestId("button-check-shared-iep-goals"));
    await screen.findByTestId("organization-iep-shared-goal-proposals");
    expect(screen.getByTestId("organization-iep-shared-goal-proposals").textContent).toContain(candidate.goal);
    expect(screen.getByTestId("organization-iep-shared-goal-proposals").textContent).not.toContain(speechCandidate.goal);
    fireEvent.click(await screen.findByTestId("button-add-shared-goal-proposal-final-plan:0"));

    expect((screen.getByTestId("textarea-organization-iep-goal-description-0") as HTMLTextAreaElement).value)
      .toBe("מטרה קיימת שיש לשמור");
    expect((screen.getByTestId("textarea-organization-iep-goal-description-1") as HTMLTextAreaElement).value)
      .toBe(candidate.goal);
    expect(onSaved).not.toHaveBeenCalled();
  });
});