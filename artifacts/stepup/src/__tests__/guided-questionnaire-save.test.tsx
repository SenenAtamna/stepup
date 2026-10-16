// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import EditChildDialog from "@/components/EditChildDialog";
import { OrganizationClinicalProfileEditor } from "@/components/OrganizationClinicalProfileEditor";
import { Child } from "@/lib/models";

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
  const invokeApi = vi.fn(async () => ({ data: {}, error: null }));
  const showError = vi.fn();
  const showSuccess = vi.fn();
  return { eq, update, from, invokeApi, showError, showSuccess };
});

vi.mock("@/lib/supabase", () => ({ supabase: { from: mocks.from } }));
vi.mock("@/lib/apiClient", () => ({ invokeApi: mocks.invokeApi }));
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

beforeEach(() => {
  mocks.eq.mockClear();
  mocks.update.mockClear();
  mocks.from.mockClear();
  mocks.invokeApi.mockReset().mockResolvedValue({ data: {}, error: null });
  mocks.showError.mockClear();
  mocks.showSuccess.mockClear();
});

afterEach(() => {
  cleanup();
});

describe("guided questionnaire draft saving", () => {
  it("saves a private child profile before moving to the next domain", async () => {
    render(<EditChildDialog child={child} therapistProfession="ריפוי בעיסוק" onSuccess={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "מילוי פרופיל ילד" }));
    fireEvent.click(screen.getByTestId("guided-questionnaire-next"));

    await waitFor(() => expect(mocks.eq).toHaveBeenCalledWith("id", child.id));
    expect(mocks.from).toHaveBeenCalledWith("children");
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
      yearly_goals: [],
      schedule: [],
      strengths: "",
      adaptations: "",
    }));
    expect(screen.getByText("תחום 2 מתוך 10")).toBeTruthy();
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

    fireEvent.change(screen.getByTestId("input-organization-profile-diagnosis"), {
      target: { value: "אבחנה לבדיקה" },
    });
    fireEvent.click(screen.getByTestId("guided-questionnaire-next"));

    await waitFor(() => expect(mocks.invokeApi).toHaveBeenCalledTimes(1));
    expect(mocks.invokeApi).toHaveBeenCalledWith(
      "school-clinic/children/org-guided-save-child/professional-profile",
      expect.objectContaining({
        content: expect.objectContaining({ diagnosis: "אבחנה לבדיקה" }),
      }),
      { method: "PUT", organizationId: "org-guided-save" },
    );
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(screen.getByText("תחום 2 מתוך 10")).toBeTruthy();
  });
});
