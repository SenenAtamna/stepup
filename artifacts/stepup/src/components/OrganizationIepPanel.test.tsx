// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  downloadApiBlob: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({
  invokeApi: mocks.invokeApi,
  downloadApiBlob: mocks.downloadApiBlob,
}));
vi.mock("@/utils/toast", () => ({
  showError: mocks.showError,
  showSuccess: mocks.showSuccess,
}));

import { OrganizationIepPanel } from "./OrganizationIepPanel";

const draft = {
  summary: "טיוטה לא שמורה",
  strengths_and_successes: "חוזקה שנצפתה",
  present_level: "רמה נוכחית",
  goals: [{
    description: "יבקש/תבקש עזרה בארבע מתוך חמש הזדמנויות",
    category: "תקשורת",
    indicators: "4 מתוך 5",
    strategies: "רמז חזותי",
    timeline: "עד אמצע שנה",
  }],
  recommendations: "המלצה לצוות",
  parent_recommendations: "המלצה להורים",
};

beforeEach(() => {
  cleanup();
  mocks.invokeApi.mockReset();
  mocks.downloadApiBlob.mockReset();
  mocks.showError.mockReset();
  mocks.showSuccess.mockReset();
  mocks.invokeApi.mockImplementation(async (route: string) => {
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
  it("loads a draft into editable fields and only persists it after the user saves", async () => {
    const onSaved = vi.fn();
    render(
      <OrganizationIepPanel
        childId="organization-child-1"
        organizationId="organization-1"
        ieps={[]}
        goalOptions={[]}
        defaultProfession="ריפוי בעיסוק"
        canManage
        onSaved={onSaved}
      />,
    );

    fireEvent.click(screen.getByTestId("button-edit-organization-iep"));
    fireEvent.change(screen.getByTestId("input-organization-iep-school-year"), {
      target: { value: "2026–2027" },
    });
    fireEvent.click(screen.getByTestId("button-open-organization-iep-ai"));
    fireEvent.click(screen.getByTestId("button-generate-organization-iep-ai"));

    await waitFor(() => {
      expect((screen.getByTestId("textarea-organization-iep-summary") as HTMLTextAreaElement).value)
        .toBe("טיוטה לא שמורה");
    }, { timeout: 4000 });
    expect(mocks.invokeApi).toHaveBeenCalledTimes(2);
    expect(mocks.invokeApi).toHaveBeenNthCalledWith(
      1,
      "school-clinic/children/organization-child-1/ieps/draft",
      {
        profession: "ריפוי בעיסוק",
        schoolYear: "2026–2027",
        period: "beginning",
        goalIds: [],
      },
      { organizationId: "organization-1" },
    );
    expect(mocks.invokeApi).toHaveBeenNthCalledWith(
      2,
      "school-clinic/iep-draft-jobs/draft-job-1",
      {},
      { method: "GET", organizationId: "organization-1" },
    );
    expect(onSaved).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("textarea-organization-iep-summary"), {
      target: { value: "טיוטה לאחר עריכת המטפל/ת" },
    });
    expect((screen.getByTestId("textarea-organization-iep-goal-description-0") as HTMLTextAreaElement).value)
      .toBe(draft.goals[0].description);
    expect(onSaved).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("button-save-organization-iep"));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(mocks.invokeApi).toHaveBeenLastCalledWith(
      "school-clinic/children/organization-child-1/ieps",
      {
        schoolYear: "2026–2027",
        period: "beginning",
        content: { ...draft, summary: "טיוטה לאחר עריכת המטפל/ת" },
      },
      { organizationId: "organization-1" },
    );
  });
});