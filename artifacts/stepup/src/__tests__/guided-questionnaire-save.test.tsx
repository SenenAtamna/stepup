// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import EditChildDialog from "@/components/EditChildDialog";
import { OrganizationClinicalProfileEditor } from "@/components/OrganizationClinicalProfileEditor";
import { Child } from "@/lib/models";
import { getOrganizationProfessionFormConfig, getProfessionFormConfig } from "@/utils/profession-form-config";

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal("ResizeObserver", ResizeObserverMock);

const mocks = vi.hoisted(() => {
  const eq = vi.fn(async () => ({ error: null }));
  const update = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ update }));
  const invokeApi = vi.fn(async (_path?: string) => ({ data: {}, error: null }));
  const fetchGoalRecommendations = vi.fn(async () => ({ recommendations: [] }));
  const showError = vi.fn();
  const showSuccess = vi.fn();
  return { eq, update, from, invokeApi, fetchGoalRecommendations, showError, showSuccess };
});

vi.mock("@/lib/supabase", () => ({ supabase: { from: mocks.from } }));
vi.mock("@/lib/apiClient", () => ({ invokeApi: mocks.invokeApi }));
vi.mock("@/lib/smartContent", () => ({
  fetchGoalRecommendations: mocks.fetchGoalRecommendations,
}));
vi.mock("@/utils/toast", () => ({
  showError: mocks.showError,
  showSuccess: mocks.showSuccess,
}));

const child = new Child({
  id: "guided-save-child",
  name: "ילד בדיקת שמירת טיוטה",
  gender: "זכר",
  age: 7,
  diagnosis: "",
  therapist_id: "guided-save-therapist",
  created_at: "2026-01-01T00:00:00.000Z",
  yearly_goals: [],
  schedule: [],
});

function childWithFirstDomainAnswered() {
  const config = getProfessionFormConfig("ריפוי בעיסוק");
  const firstDomain = config.domains[0];
  const secondDomain = config.domains[1];
  const storageFields: Record<string, string> = {
    sensory: "sensory_status",
    motor_gross: "motor_gross_status",
    motor_fine: "motor_fine_status",
    social: "social_status",
    cognitive: "cognitive_status",
    adl: "adl_status",
  };
  const serializedAnswers = firstDomain.questions
    .map((question) => `[question:${question.id}] ${question.options[0]}`)
    .join("\n");

  return new Child({
    id: "guided-resume-child",
    name: "ילד בדיקת חידוש",
    gender: "זכר",
    age: 7,
    therapist_id: "guided-resume-therapist",
    created_at: "2026-01-01T00:00:00.000Z",
    yearly_goals: [],
    schedule: [],
    sensory_notes: `[stepup:selected-domains:v1] ${firstDomain.id},${secondDomain.id}`,
    [storageFields[firstDomain.questions[0].storageKey]]: serializedAnswers,
  });
}

function openPrivateQuestionnaire(
  domainCount = 1,
  profession = "ריפוי בעיסוק",
) {
  const domains = getProfessionFormConfig(profession).domains;
  fireEvent.click(screen.getByRole("button", { name: "מילוי פרופיל ילד" }));
  fireEvent.click(screen.getByTestId("edit-child-next-domains"));
  for (const domain of domains.slice(0, domainCount)) {
    const checkbox = screen.getByTestId(`edit-child-domain-toggle-${domain.id}`);
    if (checkbox.getAttribute("data-state") !== "checked") fireEvent.click(checkbox);
  }
  fireEvent.click(screen.getByTestId("edit-child-next-questionnaire"));
  return domains.slice(0, domainCount);
}

function openOrganizationQuestionnaire(
  domainCount = 1,
  profession = "ריפוי בעיסוק",
) {
  const domains = getOrganizationProfessionFormConfig(profession).domains;
  fireEvent.click(screen.getByTestId("organization-profile-next-domains"));
  for (const domain of domains.slice(0, domainCount)) {
    const checkbox = screen.getByTestId(`organization-profile-domain-${domain.id}`);
    if (checkbox.getAttribute("data-state") !== "checked") fireEvent.click(checkbox);
  }
  fireEvent.click(screen.getByTestId("organization-profile-next-questionnaire"));
  return domains.slice(0, domainCount);
}

beforeEach(() => {
  mocks.eq.mockClear();
  mocks.update.mockClear();
  mocks.from.mockClear();
  mocks.invokeApi.mockReset().mockResolvedValue({ data: {}, error: null });
  mocks.fetchGoalRecommendations.mockReset().mockResolvedValue({ recommendations: [] });
  mocks.showError.mockClear();
  mocks.showSuccess.mockClear();
});

afterEach(() => {
  cleanup();
});

describe("guided questionnaire draft saving", () => {
  it("keeps organization goal suggestions closed until the AI request resolves", async () => {
    let resolveRecommendations!: (value: {
      data: {
        recommendations: Array<{ id: string; description: string; category: string }>;
      };
      error: null;
    }) => void;
    mocks.invokeApi.mockImplementation(async (path = "") => {
      if (path.includes("/recommend-goals")) {
        return new Promise((resolve) => {
          resolveRecommendations = resolve;
        });
      }
      return { data: { profile: { id: "org-guided-profile" } }, error: null };
    });
    const domain = getOrganizationProfessionFormConfig("ריפוי בעיסוק").domains[0];
    const question = domain.questions[0];

    render(
      <OrganizationClinicalProfileEditor
        childId="org-gated-profile-child"
        currentUserId="org-gated-profile-therapist"
        currentUserProfession="ריפוי בעיסוק"
        canEdit
        profiles={[]}
        onSaved={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByTestId("textarea-organization-profile-background"), {
      target: { value: "הקשר יומיומי לצורך תכנון התמיכה" },
    });
    fireEvent.click(screen.getByTestId("organization-profile-next-domains"));
    fireEvent.click(screen.getByTestId(`organization-profile-domain-${domain.id}`));
    fireEvent.click(screen.getByTestId("organization-profile-next-questionnaire"));
    fireEvent.click(screen.getByTestId(`guided-question-option-${question.id}-0`));
    fireEvent.change(screen.getByTestId("organization-profile-strengths"), {
      target: { value: "משתתף בהתמדה בפעילויות מובנות" },
    });
    fireEvent.click(screen.getByTestId("button-save-organization-clinical-profile"));

    await waitFor(() => expect(mocks.invokeApi).toHaveBeenCalledWith(
      expect.stringContaining("/recommend-goals"),
      expect.anything(),
      expect.anything(),
    ));
    expect(screen.getByTestId(`guided-questionnaire-domain-${domain.id}`)).toBeTruthy();
    expect(screen.queryByTestId("organization-profile-goal-suggestions")).toBeNull();
    expect(screen.getByText("הפרופיל נשמר ונשלח לניתוח AI. מסך המטרות ייפתח לאחר קבלת התשובה."))
      .toBeTruthy();

    resolveRecommendations({
      data: {
        recommendations: [{
          id: "org-goal-1",
          description: "ישתתף בפעילות עם תיווך מותאם",
          category: "השתתפות",
        }],
      },
      error: null,
    });
    expect(await screen.findByTestId("organization-profile-goal-suggestions")).toBeTruthy();
    expect(screen.getByText("ישתתף בפעילות עם תיווך מותאם")).toBeTruthy();
  });

  it("ignores stale organization recommendations after a profile edit", async () => {
    const resolveRecommendations: Array<(value: {
      data: {
        recommendations: Array<{ id: string; description: string; category: string }>;
      };
      error: null;
    }) => void> = [];
    mocks.invokeApi.mockImplementation(async (path = "") => {
      if (path.includes("/recommend-goals")) {
        return new Promise((resolve) => {
          resolveRecommendations.push(resolve);
        });
      }
      return { data: { profile: { id: "org-stale-profile" } }, error: null };
    });
    const domain = getOrganizationProfessionFormConfig("ריפוי בעיסוק").domains[0];
    const question = domain.questions[0];

    render(
      <OrganizationClinicalProfileEditor
        childId="org-stale-profile-child"
        currentUserId="org-stale-profile-therapist"
        currentUserProfession="ריפוי בעיסוק"
        canEdit
        profiles={[]}
        onSaved={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByTestId("textarea-organization-profile-background"), {
      target: { value: "רקע נוכחי לתכנון" },
    });
    fireEvent.click(screen.getByTestId("organization-profile-next-domains"));
    fireEvent.click(screen.getByTestId(`organization-profile-domain-${domain.id}`));
    fireEvent.click(screen.getByTestId("organization-profile-next-questionnaire"));
    fireEvent.click(screen.getByTestId(`guided-question-option-${question.id}-0`));
    fireEvent.change(screen.getByTestId("organization-profile-strengths"), {
      target: { value: "חוזקה תפקודית נוכחית" },
    });
    fireEvent.click(screen.getByTestId("button-save-organization-clinical-profile"));
    await waitFor(() => expect(resolveRecommendations).toHaveLength(1));

    fireEvent.change(screen.getByTestId(`guided-domain-note-${domain.id}`), {
      target: { value: "הרחבה שנוספה לאחר השליחה הראשונה" },
    });
    fireEvent.click(screen.getByTestId("button-save-organization-clinical-profile"));
    await waitFor(() => expect(resolveRecommendations).toHaveLength(2));

    resolveRecommendations[0]({
      data: {
        recommendations: [{
          id: "stale-org-goal",
          description: "המלצה ישנה שיש להתעלם ממנה",
          category: "תחום",
        }],
      },
      error: null,
    });
    expect(screen.queryByTestId("organization-profile-goal-suggestions")).toBeNull();

    resolveRecommendations[1]({
      data: {
        recommendations: [{
          id: "current-org-goal",
          description: "המלצה עדכנית לפי ההרחבה",
          category: "תחום",
        }],
      },
      error: null,
    });
    expect(await screen.findByTestId("organization-profile-goal-suggestions")).toBeTruthy();
    expect(screen.getByText("המלצה עדכנית לפי ההרחבה")).toBeTruthy();
    expect(screen.queryByText("המלצה ישנה שיש להתעלם ממנה")).toBeNull();
  });

  it("reopens a private child profile at the first unfinished domain", async () => {
    const domains = getProfessionFormConfig("ריפוי בעיסוק").domains;
    render(
      <EditChildDialog
        child={childWithFirstDomainAnswered()}
        therapistProfession="ריפוי בעיסוק"
        onSuccess={vi.fn()}
      />,
    );

    openPrivateQuestionnaire(2);
    await waitFor(() => {
      expect(screen.getByTestId(`guided-questionnaire-domain-${domains[1].id}`)).toBeTruthy();
    });
    expect(screen.getByText("תחום 2 מתוך 2")).toBeTruthy();
  });

  it("navigates directly to a selected domain named in the incomplete-profile status", async () => {
    const domains = getProfessionFormConfig("ריפוי בעיסוק").domains;
    render(<EditChildDialog child={child} therapistProfession="ריפוי בעיסוק" onSuccess={vi.fn()} />);
    openPrivateQuestionnaire(2);

    fireEvent.click(screen.getByRole("button", {
      name: `מעבר לתחום ${domains[1].label}`,
    }));
    await waitFor(() => {
      expect(screen.getByTestId(`guided-questionnaire-domain-${domains[1].id}`)).toBeTruthy();
    });
  });

  it("reopens an organization profile at the first unfinished domain", async () => {
    const domains = getProfessionFormConfig("ריפוי בעיסוק").domains;
    const firstDomainAnswers = Object.fromEntries(
      domains[0].questions.map((question) => [question.id, [question.options[0]]]),
    );
    render(
      <OrganizationClinicalProfileEditor
        childId="org-guided-resume-child"
        currentUserId="org-guided-resume-therapist"
        currentUserProfession="ריפוי בעיסוק"
        canEdit
        profiles={[{
          id: "org-guided-resume-profile",
          childId: "org-guided-resume-child",
          therapistId: "org-guided-resume-therapist",
          therapistName: "מטפל/ת",
          profession: "ריפוי בעיסוק",
          content: {
            diagnosis: "",
            background: "",
            selectedDomainIds: [domains[0].id, domains[1].id],
            answers: firstDomainAnswers,
            notes: {},
            strengths: "",
            adaptations: "",
          },
          updatedAt: "2026-01-01T00:00:00.000Z",
          isComplete: false,
        }]}
        onSaved={vi.fn()}
      />,
    );

    openOrganizationQuestionnaire(2);
    await waitFor(() => {
      expect(screen.getByTestId(`guided-questionnaire-domain-${domains[1].id}`)).toBeTruthy();
    });
    expect(screen.getByText("תחום 2 מתוך 2")).toBeTruthy();
  });

  it("saves a private child profile before moving to the next domain", async () => {
    render(<EditChildDialog child={child} therapistProfession="ריפוי בעיסוק" onSuccess={vi.fn()} />);

    openPrivateQuestionnaire(2);
    fireEvent.click(screen.getByTestId("guided-questionnaire-next"));

    await waitFor(() => expect(mocks.eq).toHaveBeenCalledWith("id", child.id));
    expect(mocks.from).toHaveBeenCalledWith("children");
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
      age: 7,
      yearly_goals: [],
      schedule: [],
      strengths: "",
      adaptations: "",
    }));
    expect(screen.getByText("תחום 2 מתוך 2")).toBeTruthy();
    expect(screen.getByTestId("guided-questionnaire-announcement").textContent)
      .toContain("ההתקדמות נשמרה");
  });

  it("lets the therapist fill a missing child age and blocks blank age without saving", async () => {
    const childWithoutAge = new Child({
      id: "guided-save-missing-age",
      name: "ילד ללא גיל",
      gender: "זכר",
      age: undefined as unknown as number,
      therapist_id: "guided-save-therapist",
      created_at: "2026-01-01T00:00:00.000Z",
      yearly_goals: [],
      schedule: [],
    });
    render(
      <EditChildDialog
        child={childWithoutAge}
        therapistProfession="ריפוי בעיסוק"
        onSuccess={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "מילוי פרופיל ילד" }));
    const ageInput = screen.getByTestId("edit-child-age") as HTMLInputElement;
    expect(ageInput.value).toBe("");
    expect(ageInput.readOnly).toBe(false);
    expect(ageInput.getAttribute("step")).toBe("0.01");
    expect(screen.getByTestId("edit-child-age-error").textContent).toContain("חסר גיל");

    fireEvent.click(screen.getByTestId("edit-child-next-domains"));
    expect(await screen.findByTestId("edit-child-age-error")).toBeTruthy();
    expect(ageInput.getAttribute("aria-invalid")).toBe("true");
    expect(mocks.from).not.toHaveBeenCalled();

    fireEvent.change(ageInput, { target: { value: "6.5" } });
    expect(ageInput.value).toBe("6.5");
    expect(screen.queryByTestId("edit-child-age-error")).toBeNull();
  });

  it("autosaves private profile answers without waiting for domain navigation", async () => {
    render(<EditChildDialog child={child} therapistProfession="ריפוי בעיסוק" onSuccess={vi.fn()} />);
    const [domain] = openPrivateQuestionnaire();
    fireEvent.click(screen.getByTestId(`guided-question-option-${domain.questions[0].id}-0`));

    await waitFor(
      () => expect(mocks.eq).toHaveBeenCalledWith("id", child.id),
      { timeout: 3000 },
    );
    expect(screen.getByTestId("guided-questionnaire-autosave-status").textContent).toBe("נשמר אוטומטית");
  });

  it("announces when saving a private child profile fails", async () => {
    mocks.eq.mockRejectedValueOnce(new Error("save failed"));
    render(<EditChildDialog child={child} therapistProfession="ריפוי בעיסוק" onSuccess={vi.fn()} />);

    const domains = openPrivateQuestionnaire(2);
    fireEvent.click(screen.getByTestId("guided-questionnaire-next"));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("לא הצלחנו לשמור");
    });
    expect(screen.getByTestId(`guided-questionnaire-domain-${domains[0].id}`)).toBeTruthy();
    expect(screen.queryByTestId(`guided-questionnaire-domain-${domains[1].id}`)).toBeNull();
  });

  it("announces standalone private profile save success even when no goal suggestions are returned", async () => {
    render(<EditChildDialog child={child} therapistProfession="ריפוי בעיסוק" onSuccess={vi.fn()} />);
    const [domain] = openPrivateQuestionnaire();
    fireEvent.click(screen.getByTestId(`guided-question-option-${domain.questions[0].id}-0`));
    fireEvent.click(screen.getByTestId("edit-child-save-profile-goals"));

    await waitFor(() => expect(mocks.fetchGoalRecommendations).toHaveBeenCalledOnce());
    expect(mocks.showSuccess).toHaveBeenCalledWith("הפרופיל נשלח לניתוח AI. כעת אפשר לבדוק את הצעות המטרות.");
    expect(mocks.showSuccess).toHaveBeenCalledTimes(2);
    expect(mocks.showError).not.toHaveBeenCalled();
  });

  it("announces standalone private profile save failure", async () => {
    mocks.eq.mockRejectedValueOnce(new Error("save failed"));
    render(<EditChildDialog child={child} therapistProfession="ריפוי בעיסוק" onSuccess={vi.fn()} />);
    const [domain] = openPrivateQuestionnaire();
    fireEvent.click(screen.getByTestId(`guided-question-option-${domain.questions[0].id}-0`));
    fireEvent.click(screen.getByTestId("edit-child-save-profile-goals"));

    await waitFor(() => expect(mocks.showError).toHaveBeenCalledOnce());
    expect(mocks.showSuccess).not.toHaveBeenCalled();
    expect(mocks.fetchGoalRecommendations).not.toHaveBeenCalled();
  });

  it("saves blank clinical fields when skipping an unobserved private-profile domain", async () => {
    const domains = getProfessionFormConfig("ריפוי בעיסוק").domains;
    render(<EditChildDialog child={child} therapistProfession="ריפוי בעיסוק" onSuccess={vi.fn()} />);

    openPrivateQuestionnaire(2);
    fireEvent.click(screen.getByTestId("guided-questionnaire-next"));
    await waitFor(() =>
      expect(screen.getByTestId(`guided-questionnaire-domain-${domains[1].id}`)).toBeTruthy(),
    );
    fireEvent.click(screen.getByTestId("guided-questionnaire-previous"));
    await waitFor(() =>
      expect(screen.getByTestId(`guided-questionnaire-domain-${domains[0].id}`)).toBeTruthy(),
    );
    fireEvent.click(screen.getByTestId("guided-questionnaire-skip"));
    await waitFor(() => expect(mocks.eq).toHaveBeenCalledTimes(3));

    expect(screen.getByTestId(`guided-questionnaire-domain-${domains[1].id}`)).toBeTruthy();
    expect(mocks.update).toHaveBeenLastCalledWith(expect.objectContaining({
      sensory_status: "",
      motor_gross_status: "",
      motor_fine_status: "",
      social_status: "",
      cognitive_status: "",
      adl_status: "",
      sensory_notes: expect.stringContaining("[stepup:selected-domains:v1]"),
      motor_gross_notes: "",
      motor_fine_notes: "",
      social_notes: "",
      cognitive_notes: "",
      adl_notes: "",
    }));
  });

  it("saves an organization profile before moving to the next domain", async () => {
    const onSaved = vi.fn();
    render(
      <OrganizationClinicalProfileEditor
        childId="org-guided-save-child"
        organizationId="org-guided-save"
        currentUserId="org-guided-save-therapist"
        currentUserProfession="ריפוי בעיסוק"
        canEdit
        profiles={[]}
        onSaved={onSaved}
      />,
    );

    fireEvent.click(screen.getByTestId("organization-profile-diagnosis-status-in_evaluation"));
    fireEvent.change(screen.getByTestId("organization-profile-diagnosis-details"), {
      target: { value: "אבחנה לבדיקה" },
    });
    openOrganizationQuestionnaire(2);
    fireEvent.click(screen.getByTestId("guided-questionnaire-next"));

    await waitFor(() => expect(mocks.invokeApi).toHaveBeenCalledTimes(1));
    expect(mocks.invokeApi).toHaveBeenCalledWith(
      "school-clinic/children/org-guided-save-child/professional-profile",
      expect.objectContaining({
        content: expect.objectContaining({
          diagnosis: "אבחנה לבדיקה",
          diagnosisStatus: "in_evaluation",
        }),
      }),
      { method: "PUT", organizationId: "org-guided-save" },
    );
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByText("תחום 2 מתוך 2")).toBeTruthy();
    expect(screen.getByTestId("guided-questionnaire-announcement").textContent)
      .toContain("ההתקדמות נשמרה");
  });

  it("announces standalone organization profile save success", async () => {
    const onSaved = vi.fn();
    render(
      <OrganizationClinicalProfileEditor
        childId="org-standalone-save-child"
        organizationId="org-standalone-save"
        currentUserId="org-standalone-save-therapist"
        currentUserProfession="ריפוי בעיסוק"
        canEdit
        profiles={[]}
        onSaved={onSaved}
      />,
    );
    fireEvent.change(screen.getByTestId("textarea-organization-profile-background"), {
      target: { value: "רקע תפקודי לבדיקה" },
    });
    const [domain] = openOrganizationQuestionnaire();
    fireEvent.click(screen.getByTestId(`guided-question-option-${domain.questions[0].id}-0`));
    fireEvent.click(screen.getByTestId("button-save-organization-clinical-profile"));

    await waitFor(() => expect(mocks.showSuccess).toHaveBeenCalledOnce());
    expect(mocks.showSuccess).toHaveBeenCalledWith("הפרופיל המקצועי נשמר בתיק הארגוני");
    expect(mocks.showError).not.toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it("explains how to align a saved profile with the user's single profession", async () => {
    const onSaved = vi.fn();
    render(
      <OrganizationClinicalProfileEditor
        childId="org-profession-mismatch-child"
        organizationId="org-profession-mismatch"
        currentUserId="org-profession-mismatch-therapist"
        currentUserProfession="קלינאות תקשורת"
        canEdit
        profiles={[{
          id: "org-profile-saved-under-old-profession",
          childId: "org-profession-mismatch-child",
          therapistId: "org-profession-mismatch-therapist",
          therapistName: "מטפל/ת",
          profession: "ריפוי בעיסוק",
          content: {
            diagnosis: "",
            background: "הקשר מקצועי שנשמר בעבר",
            answers: {},
            notes: {},
            strengths: "",
            adaptations: "",
          },
          updatedAt: "2026-01-01T00:00:00.000Z",
          isComplete: false,
        }]}
        onSaved={onSaved}
      />,
    );

    expect(screen.getByTestId("organization-profile-profession-mismatch-guidance").textContent)
      .toContain("הפרופיל נשמר בעבר תחת מקצוע אחר");
    expect(screen.getByTestId("organization-profile-profession-mismatch-guidance").textContent)
      .toContain("לחיצה על שמירת הפרופיל תעדכן אותו למקצוע הנוכחי שלך");
    const [domain] = openOrganizationQuestionnaire(1, "קלינאות תקשורת");
    fireEvent.click(screen.getByTestId(`guided-question-option-${domain.questions[0].id}-0`));
    fireEvent.click(screen.getByTestId("button-save-organization-clinical-profile"));

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(mocks.invokeApi).toHaveBeenCalledWith(
      "school-clinic/children/org-profession-mismatch-child/professional-profile",
      expect.objectContaining({
        content: expect.objectContaining({ background: "הקשר מקצועי שנשמר בעבר" }),
      }),
      { method: "PUT", organizationId: "org-profession-mismatch" },
    );
  });

  it("saves a separate kindergarten-teacher organization profile without requesting clinical goal suggestions", async () => {
    const onSaved = vi.fn();
    render(
      <OrganizationClinicalProfileEditor
        childId="org-kindergarten-profile-child"
        organizationId="org-kindergarten-profile"
        currentUserId="org-kindergarten-teacher"
        currentUserProfession="ריפוי בעיסוק"
        organizationProfession="גננת"
        canEdit
        profiles={[]}
        onSaved={onSaved}
      />,
    );

    fireEvent.change(screen.getByTestId("textarea-organization-profile-background"), {
      target: { value: "משתתפת בשגרות הגן עם הכנה מראש" },
    });
    openOrganizationQuestionnaire(1, "גננת");
    expect(screen.getByText("שאלון תפקוד — גננת")).toBeTruthy();
    expect(screen.queryByTestId("organization-profile-diagnosis-editor")).toBeNull();
    expect(screen.getByText(/ההמלצות מבוססות על תחומי הגן והתפקוד/)).toBeTruthy();
    const question = getOrganizationProfessionFormConfig("גננת").domains[0].questions[0];
    fireEvent.click(screen.getByTestId(`guided-question-option-${question.id}-0`));
    fireEvent.click(screen.getByTestId("button-save-organization-clinical-profile"));

    await waitFor(() => expect(mocks.showSuccess).toHaveBeenCalledWith("הפרופיל המקצועי נשמר בתיק הארגוני"));
    expect(onSaved).toHaveBeenCalledOnce();
    expect(mocks.invokeApi).toHaveBeenCalledWith(
      "school-clinic/children/org-kindergarten-profile-child/professional-profile",
      expect.objectContaining({
        content: expect.objectContaining({
          background: "משתתפת בשגרות הגן עם הכנה מראש",
          answers: expect.objectContaining({
            kt_routine_participation: ["באופן עצמאי"],
          }),
        }),
      }),
      { method: "PUT", organizationId: "org-kindergarten-profile" },
    );
    expect(mocks.invokeApi).not.toHaveBeenCalledWith(
      "school-clinic/children/org-kindergarten-profile-child/ieps/recommend-goals",
      expect.anything(),
      expect.anything(),
    );
  });

  it("announces standalone organization profile save failure", async () => {
    mocks.invokeApi.mockResolvedValueOnce({
      data: { error: "לא ניתן לשמור את הפרופיל המקצועי" },
      error: null,
    });
    const onSaved = vi.fn();
    render(
      <OrganizationClinicalProfileEditor
        childId="org-standalone-fail-child"
        organizationId="org-standalone-fail"
        currentUserId="org-standalone-fail-therapist"
        currentUserProfession="ריפוי בעיסוק"
        canEdit
        profiles={[]}
        onSaved={onSaved}
      />,
    );
    fireEvent.click(screen.getByTestId("organization-profile-diagnosis-status-in_evaluation"));
    fireEvent.change(screen.getByTestId("organization-profile-diagnosis-details"), {
      target: { value: "אבחנה לבדיקה" },
    });
    fireEvent.change(screen.getByTestId("textarea-organization-profile-background"), {
      target: { value: "רקע תפקודי" },
    });
    const [domain] = openOrganizationQuestionnaire();
    fireEvent.click(screen.getByTestId(`guided-question-option-${domain.questions[0].id}-0`));
    fireEvent.click(screen.getByTestId("button-save-organization-clinical-profile"));

    await waitFor(() => expect(mocks.showError).toHaveBeenCalledOnce());
    expect(mocks.showSuccess).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("announces when saving an organization profile fails", async () => {
    mocks.invokeApi.mockRejectedValueOnce(new Error("save failed"));
    const domains = getProfessionFormConfig("ריפוי בעיסוק").domains;
    render(
      <OrganizationClinicalProfileEditor
        childId="org-guided-fail-child"
        organizationId="org-guided-fail"
        currentUserId="org-guided-fail-therapist"
        currentUserProfession="ריפוי בעיסוק"
        canEdit
        profiles={[]}
        onSaved={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId("organization-profile-diagnosis-status-in_evaluation"));
    fireEvent.change(screen.getByTestId("organization-profile-diagnosis-details"), {
      target: { value: "אבחנה לבדיקה" },
    });
    openOrganizationQuestionnaire(2);
    fireEvent.click(screen.getByTestId("guided-questionnaire-next"));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("לא הצלחנו לשמור");
    });
    expect(screen.getByTestId(`guided-questionnaire-domain-${domains[0].id}`)).toBeTruthy();
    expect(screen.queryByTestId(`guided-questionnaire-domain-${domains[1].id}`)).toBeNull();
  });

  it("autosaves organization profile answers without refreshing the workspace", async () => {
    const onSaved = vi.fn();
    render(
      <OrganizationClinicalProfileEditor
        childId="org-guided-autosave-child"
        organizationId="org-guided-autosave"
        currentUserId="org-guided-autosave-therapist"
        currentUserProfession="ריפוי בעיסוק"
        canEdit
        profiles={[]}
        onSaved={onSaved}
      />,
    );
    const [domain] = openOrganizationQuestionnaire();
    fireEvent.click(screen.getByTestId(`guided-question-option-${domain.questions[0].id}-0`));

    await waitFor(
      () => expect(mocks.invokeApi).toHaveBeenCalledWith(
        "school-clinic/children/org-guided-autosave-child/professional-profile",
        expect.anything(),
        { method: "PUT", organizationId: "org-guided-autosave" },
      ),
      { timeout: 3000 },
    );
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByTestId("guided-questionnaire-autosave-status").textContent).toBe("נשמר אוטומטית");
  });

  it("saves blank clinical answers when skipping an unobserved organization-profile domain", async () => {
    const domains = getProfessionFormConfig("ריפוי בעיסוק").domains;
    const onSaved = vi.fn();
    render(
      <OrganizationClinicalProfileEditor
        childId="org-guided-skip-child"
        organizationId="org-guided-skip"
        currentUserId="org-guided-skip-therapist"
        currentUserProfession="ריפוי בעיסוק"
        canEdit
        profiles={[]}
        onSaved={onSaved}
      />,
    );

    fireEvent.change(screen.getByTestId("textarea-organization-profile-background"), {
      target: { value: "הקשר שנמסר על ידי הצוות" },
    });
    openOrganizationQuestionnaire(2);
    fireEvent.click(screen.getByTestId("guided-questionnaire-next"));
    await waitFor(() =>
      expect(screen.getByTestId(`guided-questionnaire-domain-${domains[1].id}`)).toBeTruthy(),
    );
    fireEvent.click(screen.getByTestId("guided-questionnaire-previous"));
    await waitFor(() =>
      expect(screen.getByTestId(`guided-questionnaire-domain-${domains[0].id}`)).toBeTruthy(),
    );
    fireEvent.click(screen.getByTestId("guided-questionnaire-skip"));

    await waitFor(() => expect(mocks.invokeApi).toHaveBeenCalledTimes(3));
    expect(screen.getByTestId(`guided-questionnaire-domain-${domains[1].id}`)).toBeTruthy();
    expect(mocks.invokeApi).toHaveBeenLastCalledWith(
      "school-clinic/children/org-guided-skip-child/professional-profile",
      expect.objectContaining({
        content: expect.objectContaining({
          background: "הקשר שנמסר על ידי הצוות",
          answers: {},
          notes: {},
        }),
      }),
      { method: "PUT", organizationId: "org-guided-skip" },
    );
    expect(onSaved).not.toHaveBeenCalled();
  });
});
