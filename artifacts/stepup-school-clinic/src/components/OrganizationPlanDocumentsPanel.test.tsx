import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  save: vi.fn(),
  download: vi.fn(),
}));

vi.mock("@/lib/schoolClinicApi", () => ({
  listOrganizationPlanDocuments: api.list,
  saveOrganizationPlanDocument: api.save,
  downloadOrganizationTachiDocx: api.download,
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

    const link = screen.getByTestId(`checkbox-overarching-goal-${goalId}`);
    fireEvent.click(link);
    expect(link).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: /שמירת טיוטה/ }));

    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    const input = api.save.mock.calls[0][1];
    expect(input.documentType).toBe("individual_discipline_tala");
    expect(input.content.repeatSections.discipline_goals[0].linkedGoalIds).toEqual([goalId]);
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
      initialEducationalSettingType="mainstream_personal_eligibility"
      onOpenEcological={vi.fn()}
    />);

    fireEvent.click(await screen.findByTestId("tab-tachi-plan"));
    expect(await screen.findByRole("button", { name: /תצוגה מקדימה/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /תצוגה מקדימה/ }));
    const preview = await screen.findByRole("dialog", { name: "תצוגה מקדימה" });
    expect(within(preview).getByText("תצטרף למשחק קצר.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "סגירת התצוגה" }));

    fireEvent.click(screen.getByRole("button", { name: /הורדת Word/ }));
    await waitFor(() => expect(api.download).toHaveBeenCalledWith("child-1", "tachi-1"));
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
