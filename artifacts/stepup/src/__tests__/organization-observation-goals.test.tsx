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

import { OrganizationObservationDialog } from "@/components/OrganizationObservationDialog";

describe("organization observation agreed goals", () => {
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
    invokeApi.mockResolvedValue({ data: { observations: [] }, error: null });
  });

  afterEach(cleanup);

  it("saves selected agreed goal IDs with a team observation", async () => {
    render(
      <OrganizationObservationDialog
        childId="child-1"
        organizationId="organization-1"
        currentUserId="therapist-1"
        observations={[]}
        agreedGoals={[{
          id: "goal-org-1",
          description: "ישתתף במשחק משותף",
          profession: "גננת",
          environment: "משחק חופשי",
        }]}
        canAdd
        onSaved={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "הוספת תצפית" }));
    fireEvent.change(screen.getByLabelText("תיאור"), {
      target: { value: "נכנס למשחק לאחר הדגמה." },
    });
    fireEvent.click(await screen.findByRole("button", { name: /סמן: ישתתף במשחק משותף/ }));
    fireEvent.click(screen.getByRole("button", { name: "שמירת תצפיות" }));

    await waitFor(() => expect(invokeApi).toHaveBeenCalledTimes(1));
    expect(invokeApi).toHaveBeenCalledWith(
      "school-clinic/children/child-1/observations",
      {
        observations: [expect.objectContaining({
          description: expect.stringContaining("**מטרות שנעבדו:** goal-org-1"),
        })],
      },
      { organizationId: "organization-1" },
    );
  });
});
