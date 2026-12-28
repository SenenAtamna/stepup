import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  save: vi.fn(),
  download: vi.fn(),
  loadShared: vi.fn(),
  downloadShared: vi.fn(),
  archive: vi.fn(),
  approve: vi.fn(),
}));

vi.mock("@/lib/schoolClinicApi", () => ({
  listOrganizationPlanDocuments: api.list,
  saveOrganizationPlanDocument: api.save,
  downloadOrganizationPlanDocx: api.download,
  getSchoolClinicChildTrackArchive: api.archive,
  approveOrganizationTachiPlan: api.approve,
}));

vi.mock("@/components/EcologicalPanelMount", () => ({
  createClinicEcoTransport: vi.fn(() => ({
    load: api.loadShared,
    download: api.downloadShared,
  })),
  EcologicalPanelMount: () => null,
}));

import { OrganizationPlanDocumentsPanel } from "./OrganizationPlanDocumentsPanel";

const goalId = "2de8d9f7-48ad-4c58-a8fd-3d2b6e8243da";
const overarchingDocument = {
  id: "goals-1",
  childId: "child-1",
  documentType: "child_overarching_goals" as const,
  schoolYear: "2026-2027",
  period: "beginning" as const,
  disciplineKey: null,
  authorId: "manager-1",
  authorName: "מנהלת",
  updatedBy: "manager-1",
  updatedByName: "מנהלת",
  content: {
    values: {},
    repeatSections: {
      overarching_goals: [{
        id: goalId,
        values: {
          goal_domain: "השתתפות ועצמאות",
          overarching_goal: "ישתתף בפעילויות היום",
          goal_status: "פעילה",
        },
      }],
    },
  },
  status: "submitted" as const,
  version: 1,
  updatedAt: "2026-11-13T00:00:00Z",
  canEdit: true,
};

describe("organization plan goal alignment", () => {
  beforeEach(() => {
    api.list.mockResolvedValue({
      documents: [overarchingDocument],
      professionKey: "speech_language_pathology",
      childSettings: [{
        childId: "child-1",
        schoolYear: "2026-2027",
        settingType: "special_ed_kindergarten",
        updatedAt: "2026-11-13T00:00:00Z",
      }],
    });
    api.save.mockResolvedValue({ document: { ...overarchingDocument, id: "individual-1" } });
    api.loadShared.mockResolvedValue({ plans: [] });
    api.downloadShared.mockResolvedValue(undefined);
    api.archive.mockResolvedValue({ activeTrack: "ecological_tala", documents: [], ecologicalPlans: [] });
    api.approve.mockResolvedValue({});
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("lets a therapist link a personal goal to an approved overarching goal", async () => {
    render(<OrganizationPlanDocumentsPanel
      childId="child-1"
      childName="נועה"
      profession="קלינאי תקשורת"
      currentUserId="therapist-1"
      isManager={false}
      canCreate
      ecologicalAvailable
      initialEducationalSettingType="special_ed_kindergarten"
      onOpenEcological={vi.fn()}
    />);

    expect(await screen.findByTestId("tab-ecological-plan")).toBeTruthy();
    expect(screen.queryByTestId("tab-tachi-plan")).toBeNull();
    await screen.findByTestId("tab-overarching-goals");
    fireEvent.click(screen.getByTestId("tab-individual-plan"));
    fireEvent.click(screen.getByTestId("button-new-plan-document"));
    fireEvent.click(screen.getByRole("button", { name: "הוספת מטרה" }));

    const goalField = screen.getByLabelText("מטרת־על מקצועית — כיוון כללי בשם פעולה");
    fireEvent.change(goalField, { target: { value: "התלמיד ישתתף במשחק משותף" } });
    expect(screen.getByTestId("goal-wording-advisory")).toHaveTextContent("מתאים בדרך כלל ליעד קצר");

    const link = screen.getByTestId(`checkbox-overarching-goal-${goalId}`);
    fireEvent.click(link);
    expect(link).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: /שמירת טיוטה/ }));

    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    const input = api.save.mock.calls[0][1];
    expect(input.documentType).toBe("individual_discipline_tala");
    expect(input.content.repeatSections.discipline_goals[0].linkedGoalIds).toEqual([goalId]);
    expect(input.content.repeatSections.discipline_goals[0].values.long_term_goal)
      .toBe("התלמיד ישתתף במשחק משותף");
  });

  it("shows only the primary plan selected by the child's educational setting", async () => {
    api.list.mockResolvedValue({
      documents: [],
      professionKey: "speech_language_pathology",
      childSettings: [{
        childId: "child-1",
        schoolYear: "2026-2027",
        settingType: "mainstream_personal_eligibility",
        updatedAt: "2026-11-13T00:00:00Z",
      }],
    });
    render(<OrganizationPlanDocumentsPanel
      childId="child-1"
      childName="נועה"
      profession="קלינאי תקשורת"
      currentUserId="therapist-1"
      isManager={false}
      canCreate
      ecologicalAvailable={false}
      initialEducationalSettingType="mainstream_personal_eligibility"
      onOpenEcological={vi.fn()}
    />);

    expect(await screen.findByTestId("tab-tachi-plan")).toBeTruthy();
    expect(screen.queryByTestId("tab-ecological-plan")).toBeNull();
    expect(screen.getByTestId("tab-individual-plan")).toBeTruthy();
  });

  it("builds the TAHI functional profile, imports existing records, and creates three nested objectives", async () => {
    api.list.mockResolvedValue({
      documents: [],
      teamContributions: [{
        id: "teacher-contribution-1",
        schoolYear: "2026-2027",
        period: "beginning",
        authorName: "הגננת",
        profession: "kindergarten_teacher",
        version: 2,
        createdAt: "2026-11-12T00:00:00Z",
        goalLabels: {},
        environmentLabels: {},
        content: {
          answers: { teacher_role_subtype: "גננת חינוך מיוחד", observed_successes: "משתתפת במפגש קבוצתי." },
          notes: {},
          environmentAnswers: { group_meeting: { participation_description: "השתתפה בפעילות עם ילדים נוספים." } },
          environmentNotes: {},
          domainEvidence: {},
        },
      }],
      professionKey: null,
      tachiAvailable: true,
      childSettings: [{
        childId: "child-1",
        schoolYear: "2026-2027",
        settingType: "mainstream_personal_eligibility",
        updatedAt: "2026-11-13T00:00:00Z",
      }],
    });
    render(<OrganizationPlanDocumentsPanel
      childId="child-1"
      childName="נועה"
      profession="גננת"
      currentUserId="teacher-1"
      isManager={false}
      canCreate
      ecologicalAvailable={false}
      activeTrack="tachi"
      teamMembers={[{ id: "00000000-0000-4000-8000-000000000001", name: "מחנכת", role: "גננת" }]}
      clinicalProfiles={[{
        profession: "ריפוי בעיסוק",
        therapistName: "מרפאה בעיסוק",
        updatedAt: "2026-11-12",
        content: {
          strengths: "מתמידה במשימה",
          answers: { participation: ["משתתפת בפעילות קבוצתית"] },
          notes: {},
        },
      }]}
      observations={[{
        location: "חצר",
        date: "2026-11-13",
        description: "ניגשה למשחק לאחר הזמנה.",
        createdAt: "2026-11-13T09:00:00Z",
      }]}
      sessions={[]}
      notes={[]}
      initialEducationalSettingType="mainstream_personal_eligibility"
      onOpenEcological={vi.fn()}
    />);

    fireEvent.click(await screen.findByTestId("tab-tachi-plan"));
    fireEvent.click(await screen.findByTestId("button-new-plan-document"));
    expect(screen.getByTestId("tachi-student-data-privacy-notice").textContent).toContain("ראשי תיבות או קוד מזהה בלבד");
    expect(screen.getByTestId("tachi-ai-transparency-disclaimer").textContent).toContain("אינו מחליף שיקול דעת פדגוגי או טיפולי");
    expect(screen.getAllByText("מוקדי כוח, חוזקות ומשאבים")).toHaveLength(6);
    expect(screen.getAllByText("מוקדים לחיזוק ותמיכה נדרשת")).toHaveLength(6);

    fireEvent.click(screen.getByTestId("tachi-evidence-import").querySelector("summary")!);
    expect(screen.getByText(/שאלון מקצועי/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /הוספת שאלון מקצועי/ }));
    const evidenceFields = screen.getAllByRole("textbox", { name: "מידע מתועד ששולב מתיק הילד" }) as HTMLTextAreaElement[];
    expect(evidenceFields[0].value).toContain("מתמידה במשימה");
    fireEvent.click(screen.getByRole("button", { name: /הוספת תרומת צוות/ }));
    expect(evidenceFields[0].value).toContain("גננת חינוך מיוחד");
    expect(evidenceFields[0].value).toContain("השתתפה בפעילות עם ילדים נוספים");

    fireEvent.click(screen.getByRole("button", { name: "הוספת מטרה שנתית" }));
    expect(screen.getAllByRole("textbox", { name: "יעד קצר טווח" })).toHaveLength(3);
    expect(screen.getAllByRole("textbox", { name: "אמת מידה להצלחה" })).toHaveLength(3);
  });

  it("previews a saved TACHI and downloads its Word document", async () => {
    api.list.mockResolvedValue({
      documents: [{
        id: "tachi-1",
        childId: "child-1",
        documentType: "tachi_inclusion_plan",
        schoolYear: "2026-2027",
        period: "beginning",
        disciplineKey: null,
        authorId: "manager-1",
        authorName: "מנהלת",
        updatedBy: "manager-1",
        updatedByName: "מנהלת",
        content: {
          values: {
            committee_reference_type: "ועדת זכאות ואפיון",
            student_strengths_and_interests: "משתתפת במשחק עם חברה.",
          },
          repeatSections: {
            tachi_goals: [{
              id: "goal-1",
              values: {
                goal_area: "חברתי והשתתפות בקבוצת השווים",
                annual_goal: "תצטרף למשחק קצר.",
              },
              objectives: [{
                id: "objective-1",
                values: { objective: "תצטרף למשחק לאחר הזמנה אחת." },
              }],
            }],
          },
        },
        status: "submitted",
        version: 1,
        updatedAt: "2026-11-13T00:00:00Z",
        canEdit: true,
      }],
      professionKey: null,
      childSettings: [{
        childId: "child-1",
        schoolYear: "2026-2027",
        settingType: "mainstream_personal_eligibility",
        updatedAt: "2026-11-13T00:00:00Z",
      }],
    });
    render(<OrganizationPlanDocumentsPanel
      childId="child-1"
      childName="נועה"
      profession="גננת"
      currentUserId="manager-1"
      isManager
      canCreate
      ecologicalAvailable={false}
      sessions={[{
        type: "מפגש",
        date: "2026-11-18",
        note: "נכנסה למשחק אחרי תיווך.",
        formData: {
          worked_goals: [{
            id: "40000000-0000-4000-8000-000000000001",
            description: "תצטרף למשחק לאחר הזמנה אחת.",
            parent_goal: "תצטרף למשחק קצר.",
            source_track: "tachi",
            status: "in_progress",
          }],
        },
      }]}
      initialEducationalSettingType="mainstream_personal_eligibility"
      onOpenEcological={vi.fn()}
    />);

    fireEvent.click(await screen.findByTestId("tab-tachi-plan"));
    expect(await screen.findByTestId("tachi-practice-summary")).toBeTruthy();
    expect(screen.getByText("תועדו 1 תרגולים · האחרון ב־2026-11-18 · בתהליך")).toBeTruthy();
    expect(screen.getAllByText("נכנסה למשחק אחרי תיווך.")).toHaveLength(2);
    expect(await screen.findByRole("button", { name: /תצוגה מקדימה/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /תצוגה מקדימה/ }));
    const preview = await screen.findByRole("dialog", { name: "תצוגה מקדימה" });
    expect(within(preview).getByText("תצטרף למשחק קצר.")).toBeTruthy();
    expect(within(preview).getByTestId("tachi-preview-privacy-notice").textContent).toContain("ללא שם מלא");
    expect(within(preview).getByTestId("tachi-preview-ai-disclaimer").textContent).toContain("אינם משמשים לאימון");
    fireEvent.click(screen.getByRole("button", { name: "סגירת התצוגה" }));

    const tachiGoals = await screen.findByTestId("plan-section-tachi_goals");
    const scrollGoals = vi.fn();
    tachiGoals.scrollIntoView = scrollGoals;
    fireEvent.click(screen.getByRole("button", { name: "חזרה למטרות ויעדים" }));
    expect(scrollGoals).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });

    fireEvent.click(screen.getByRole("button", { name: /הורדת Word/ }));
    await waitFor(() => expect(api.download).toHaveBeenCalledWith("child-1", "tachi-1"));
  });

  it("downloads a personal TALA Word file and returns to its goals section", async () => {
    const personalTala = {
      ...overarchingDocument,
      id: "personal-tala-1",
      documentType: "individual_discipline_tala" as const,
      disciplineKey: "speech_language_pathology",
      authorId: "therapist-1",
      authorName: "קלינאית תקשורת",
      content: {
        values: { discipline_role: "קלינאי/ת תקשורת" },
        repeatSections: {
          discipline_goals: [{
            id: "discipline-goal-1",
            values: { long_term_goal: "תשתתף בשיחה קבוצתית." },
          }],
        },
      },
    };
    api.list.mockResolvedValue({
      documents: [personalTala],
      professionKey: "speech_language_pathology",
      childSettings: [{
        childId: "child-1",
        schoolYear: "2026-2027",
        settingType: "mainstream_personal_eligibility",
        updatedAt: "2026-11-13T00:00:00Z",
      }],
    });
    render(<OrganizationPlanDocumentsPanel
      childId="child-1"
      childName="נועה"
      profession="קלינאי תקשורת"
      currentUserId="therapist-1"
      isManager={false}
      canCreate
      ecologicalAvailable={false}
      initialEducationalSettingType="mainstream_personal_eligibility"
      onOpenEcological={vi.fn()}
    />);

    const download = await screen.findByRole("button", { name: "הורדת Word" });
    const goals = await screen.findByTestId("plan-section-discipline_goals");
    const scrollGoals = vi.fn();
    goals.scrollIntoView = scrollGoals;
    fireEvent.click(screen.getByRole("button", { name: "חזרה למטרות ויעדים" }));
    expect(scrollGoals).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });
    fireEvent.click(download);
    await waitFor(() => expect(api.download).toHaveBeenCalledWith("child-1", "personal-tala-1"));
  });

  it("lets a manager approve a submitted TACHI without authoring it", async () => {
    api.list.mockResolvedValue({
      documents: [{
        id: "tachi-awaiting-approval",
        childId: "child-1",
        documentType: "tachi_inclusion_plan",
        schoolYear: "2026-2027",
        period: "beginning",
        disciplineKey: null,
        authorId: "teacher-1",
        authorName: "מחנכת",
        updatedBy: "teacher-1",
        updatedByName: "מחנכת",
        content: { values: {}, repeatSections: {} },
        status: "submitted",
        archivedAt: null,
        archivedFromTrack: null,
        institutionalApprovedBy: null,
        institutionalApprovedAt: null,
        version: 2,
        updatedAt: "2026-11-13T00:00:00Z",
        canEdit: false,
      }],
      professionKey: null,
      organizationType: "school",
      tachiAvailable: true,
      childSettings: [{
        childId: "child-1",
        schoolYear: "2026-2027",
        settingType: "mainstream_personal_eligibility",
        updatedAt: "2026-11-13T00:00:00Z",
      }],
    });
    render(<OrganizationPlanDocumentsPanel
      childId="child-1"
      childName="נועה"
      profession="מנהלת"
      currentUserId="manager-1"
      isManager
      canCreate
      ecologicalAvailable={false}
      activeTrack="tachi"
      initialEducationalSettingType="mainstream_personal_eligibility"
      onOpenEcological={vi.fn()}
    />);

    fireEvent.click(await screen.findByTestId("tab-tachi-plan"));
    const approve = await screen.findByTestId("button-approve-tachi");
    fireEvent.click(approve);
    await waitFor(() => expect(api.approve).toHaveBeenCalledWith("child-1", "tachi-awaiting-approval"));
    expect(screen.queryByRole("button", { name: /שמירת טיוטה/ })).toBeNull();
  });

  it("shows role sources, draft and demo labels, and direct downloads to managers", async () => {
    const now = new Date();
    const start = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
    const schoolYear = `${start}-${start + 1}`;
    const roleDocument = {
      ...overarchingDocument,
      id: "role-plan-1",
      documentType: "individual_discipline_tala" as const,
      schoolYear,
      period: "beginning" as const,
      disciplineKey: "speech_language_therapy",
      authorId: "therapist-1",
      authorName: "קלינאית הצוות",
      content: { values: {}, fictionalDemo: true },
      status: "draft" as const,
    };
    const sharedPlan = {
      id: "shared-plan-1",
      version: 2,
      school_year: schoolYear,
      period: "beginning",
      status: "final",
      created_at: "2026-11-13T00:00:00Z",
      author_name: "מנהלת",
      content: {
        sources: [{ author_name: "קלינאית הצוות", profession: "קלינאות תקשורת" }],
        fictionalDemo: true,
      },
    };
    api.list.mockResolvedValue({
      documents: [roleDocument],
      professionKey: "kindergarten_teacher",
      childSettings: [{
        childId: "child-1",
        schoolYear,
        settingType: "special_ed_kindergarten",
        updatedAt: "2026-11-13T00:00:00Z",
      }],
    });
    api.loadShared.mockResolvedValue({ plans: [sharedPlan] });
    render(<OrganizationPlanDocumentsPanel
      childId="child-1"
      childName="נועה"
      organizationId="organization-1"
      profession="גננת"
      currentUserId="manager-1"
      isManager
      canCreate
      ecologicalAvailable
      initialEducationalSettingType="special_ed_kindergarten"
      onOpenEcological={vi.fn()}
    />);

    expect(await screen.findByTestId("manager-role-plan-role-plan-1")).toBeTruthy();
    expect(screen.getByText(/מקור: קלינאות תקשורת/)).toBeTruthy();
    expect(within(screen.getByTestId("manager-role-plan-role-plan-1")).getByText("טיוטה")).toBeTruthy();
    expect(screen.getByTestId("manager-role-plan-demo-role-plan-1").textContent).toContain("דוגמה בדיונית");
    expect(await screen.findByTestId("manager-shared-plan-shared-plan-1")).toBeTruthy();
    expect(screen.getByText(/מקורות: קלינאית הצוות · קלינאות תקשורת/)).toBeTruthy();
    expect(screen.getByText("סופית ומאושרת")).toBeTruthy();
    expect(screen.getByTestId("manager-shared-plan-demo-shared-plan-1").textContent).toContain("דוגמה בדיונית");

    fireEvent.click(screen.getByTestId("button-download-manager-role-plan-role-plan-1"));
    await waitFor(() => expect(api.download).toHaveBeenCalledWith("child-1", "role-plan-1"));
    fireEvent.click(screen.getByTestId("button-download-manager-shared-plan-shared-plan-1"));
    await waitFor(() => expect(api.downloadShared).toHaveBeenCalledWith("shared-plan-1", schoolYear, "beginning"));
  });

  it("keeps the daycare primary plan blocked when its setting-specific JSON is missing", async () => {
    api.list.mockResolvedValue({
      documents: [],
      professionKey: null,
      childSettings: [{
        childId: "child-1",
        schoolYear: "2026-2027",
        settingType: "rehabilitative_daycare",
        updatedAt: "2026-11-13T00:00:00Z",
      }],
    });
    render(<OrganizationPlanDocumentsPanel
      childId="child-1"
      childName="נועה"
      profession=""
      currentUserId="manager-1"
      isManager
      canCreate
      ecologicalAvailable={false}
      initialEducationalSettingType="rehabilitative_daycare"
      onOpenEcological={vi.fn()}
    />);

    expect(await screen.findByText(/TATA_ECOLOGICAL/)).toBeTruthy();
    expect(screen.queryByTestId("tab-tachi-plan")).toBeNull();
    expect(screen.queryByTestId("tab-ecological-plan")).toBeNull();
    expect(screen.getByTestId("tab-individual-plan")).toBeTruthy();
  });

  it.each([
    ["special_ed_class_in_regular_school", "TALA_WITH_INCLUSION"],
    ["special_ed_school", "TALA"],
  ] as const)("keeps %s blocked without hiding a therapist's separate TALA", async (settingType, primaryDocumentType) => {
    api.list.mockResolvedValue({
      documents: [],
      professionKey: "speech_language_pathology",
      childSettings: [{
        childId: "child-1",
        schoolYear: "2026-2027",
        settingType,
        updatedAt: "2026-11-13T00:00:00Z",
      }],
    });
    render(<OrganizationPlanDocumentsPanel
      childId="child-1"
      childName="נועה"
      profession="קלינאי תקשורת"
      currentUserId="therapist-1"
      isManager={false}
      canCreate
      ecologicalAvailable={false}
      initialEducationalSettingType={settingType}
      onOpenEcological={vi.fn()}
    />);

    expect(await screen.findByText(new RegExp(primaryDocumentType))).toBeTruthy();
    expect(screen.queryByTestId("tab-tachi-plan")).toBeNull();
    expect(screen.queryByTestId("tab-ecological-plan")).toBeNull();
    expect(screen.getByTestId("tab-individual-plan")).toBeTruthy();
    expect(screen.getByTestId("button-new-plan-document")).toBeTruthy();
  });
});
