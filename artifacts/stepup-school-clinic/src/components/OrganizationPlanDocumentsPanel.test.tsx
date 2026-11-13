import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  save: vi.fn(),
}));

vi.mock("@/lib/schoolClinicApi", () => ({
  listOrganizationPlanDocuments: api.list,
  saveOrganizationPlanDocument: api.save,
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
      organizationType: "school",
      tachiAvailable: true,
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
      isSchoolOrganization
      canCreate
      ecologicalAvailable
      onOpenEcological={vi.fn()}
    />);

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
});
