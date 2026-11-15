// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { invokeApi, showError, showSuccess } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showError, showSuccess }));

import { OrganizationSessionForm } from "@/components/OrganizationSessionForm";

describe("organization session agreed goals", () => {
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
    invokeApi.mockResolvedValue({ data: { session: {} }, error: null });
  });

  afterEach(cleanup);

  it("records selected shared goals in the organization session payload", async () => {
    render(
      <OrganizationSessionForm
        childId="child-1"
        organizationId="organization-1"
        defaultProfession="ריפוי בעיסוק"
        iepGoals={[{
          id: "goal-session-1",
          description: "ישלים רצף של שלבי יצירה",
          profession: "ריפוי בעיסוק",
          environment: "סדנה ויצירה",
          successIndicator: "ב־3 מתוך 4 פעילויות",
        }]}
        canRecord
        onSaved={vi.fn()}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: /סמן: ישלים רצף של שלבי יצירה/ }));
    fireEvent.change(screen.getByTestId("textarea-organization-session-note"), {
      target: { value: "הילד השלים שלבי יצירה לאחר הדגמה." },
    });
    fireEvent.click(screen.getByTestId("button-save-organization-session"));

    await waitFor(() => expect(invokeApi).toHaveBeenCalledTimes(1));
    const [path, payload] = invokeApi.mock.calls[0];
    expect(path).toBe("school-clinic/children/child-1/sessions");
    expect(payload.formData.worked_goals).toEqual([{
      id: "goal-session-1",
      description: "ישלים רצף של שלבי יצירה",
      status: "in_progress",
    }]);
  });
});
