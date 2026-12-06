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
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });
    invokeApi.mockResolvedValue({ data: { session: {} }, error: null });
  });

  afterEach(cleanup);

  it("records selected shared goals in the organization session payload", async () => {
    render(
      <OrganizationSessionForm
        childId="child-1"
        childName="נועה"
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
    fireEvent.click(screen.getByTestId("select-goal-status-goal-session-1"));
    fireEvent.click(await screen.findByRole("option", { name: "הושג" }));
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
      status: "achieved",
    }]);
    expect(await screen.findByTestId("organization-session-summary")).toBeTruthy();
    expect((screen.getByTestId("textarea-organization-parent-summary") as HTMLTextAreaElement).value).toContain("נועה");
    expect((screen.getByTestId("textarea-organization-team-summary") as HTMLTextAreaElement).value).toContain("הושג");
    expect(screen.getByTestId("button-copy-organization-parent-summary")).toBeTruthy();
    expect(screen.getByTestId("button-copy-organization-team-summary")).toBeTruthy();
  });

  it("keeps profession as the API type while saving an optional organization session context", async () => {
    render(
      <OrganizationSessionForm
        childId="child-1"
        childName="נועה"
        organizationId="organization-1"
        defaultProfession="ריפוי בעיסוק"
        iepGoals={[]}
        canRecord
        onSaved={vi.fn()}
      />,
    );

    const sessionType = screen.getByTestId("select-organization-session-type") as HTMLSelectElement;
    expect(sessionType.value).toBe("profession");
    fireEvent.change(sessionType, { target: { value: "team_meeting" } });
    fireEvent.change(screen.getByTestId("textarea-organization-session-note"), {
      target: { value: "תיאום פעולות להמשך." },
    });
    fireEvent.click(screen.getByTestId("button-save-organization-session"));

    await waitFor(() => expect(invokeApi).toHaveBeenCalledTimes(1));
    const payload = invokeApi.mock.calls[0][1];
    expect(payload.type).toBe("ריפוי בעיסוק");
    expect(payload.formData.answers.session_context).toBe("team_meeting");
    expect(payload.formData.fieldLabels.session_context).toBe("סוג המפגש");
  });

  it("sends the originating calendar meeting ID only with the saved session", async () => {
    const onSaved = vi.fn();
    render(
      <OrganizationSessionForm
        childId="child-1"
        childName="נועה"
        organizationId="organization-1"
        defaultProfession="ריפוי בעיסוק"
        iepGoals={[]}
        canRecord
        calendarEventId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
        onSaved={onSaved}
      />,
    );
    fireEvent.change(screen.getByTestId("textarea-organization-session-note"), {
      target: { value: "סיכום המפגש" },
    });
    fireEvent.click(screen.getByTestId("button-save-organization-session"));

    await waitFor(() => expect(invokeApi).toHaveBeenCalledTimes(1));
    expect(invokeApi.mock.calls[0][1].calendarEventId)
      .toBe("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("lets a kindergarten teacher set a goal status and shows editable updates after saving", async () => {
    render(
      <OrganizationSessionForm
        childId="child-1"
        childName="נועה"
        organizationId="organization-1"
        defaultProfession="גננת"
        iepGoals={[{
          id: "kindergarten-goal-1",
          description: "תשתתף בפעילות קבוצתית",
          profession: "גננת",
          environment: "מפגש קבוצתי",
          successIndicator: "ב־4 מתוך 5 מפגשים",
        }]}
        canRecord
        onSaved={vi.fn()}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: /סמן: תשתתף בפעילות קבוצתית/ }));
    expect(screen.getByTestId("select-goal-status-kindergarten-goal-1")).toBeTruthy();
    fireEvent.click(screen.getByTestId("select-goal-status-kindergarten-goal-1"));
    fireEvent.click(await screen.findByRole("option", { name: "בתהליך" }));
    fireEvent.change(screen.getByTestId("textarea-organization-session-note"), {
      target: { value: "הילדה השתתפה במשחק משותף." },
    });
    fireEvent.click(screen.getByTestId("button-save-organization-session"));

    await waitFor(() => expect(invokeApi).toHaveBeenCalledTimes(1));
    expect(invokeApi.mock.calls[0][1].formData.worked_goals).toEqual([{
      id: "kindergarten-goal-1",
      description: "תשתתף בפעילות קבוצתית",
      status: "in_progress",
    }]);
    expect(await screen.findByTestId("organization-session-summary")).toBeTruthy();
    expect((screen.getByTestId("textarea-organization-parent-summary") as HTMLTextAreaElement).value).toContain("תשתתף בפעילות קבוצתית");
    expect((screen.getByTestId("textarea-organization-team-summary") as HTMLTextAreaElement).value).toContain("הילדה השתתפה במשחק משותף.");
  });

  it("preselects a quick-record goal, shows last-session context, and adds a note with one tap", async () => {
    render(
      <OrganizationSessionForm
        childId="child-1"
        childName="נועה"
        organizationId="organization-1"
        defaultProfession="גננת"
        iepGoals={[{
          id: "quick-goal",
          description: "תשתתף בפעילות קבוצתית",
          profession: "גננת",
          environment: "מפגש קבוצתי",
        }]}
        canRecord
        initialSelectedGoalId="quick-goal"
        initialGoalStatus="in_progress"
        lastSessionContext={{
          goalDescription: "תבקש עזרה בזמן פעילות",
          status: "achieved",
          date: "2026-11-15",
        }}
        onSaved={vi.fn()}
      />,
    );

    expect(await screen.findByRole("button", { name: /הסר סימון: תשתתף בפעילות קבוצתית/ })).toBeTruthy();
    expect(screen.getByTestId("last-session-context-hint").textContent).toContain("תבקש עזרה בזמן פעילות");
    expect(screen.getByTestId("last-session-context-hint").textContent).toContain("הושג");
    fireEvent.click(screen.getByTestId("button-clinical-quick-tag-1"));
    expect((screen.getByTestId("textarea-organization-session-note") as HTMLTextAreaElement).value)
      .toBe("השתתפות פעילה במשימה");
  });

  it("links a TACHI short objective to its annual goal in a saved session", async () => {
    render(
      <OrganizationSessionForm
        childId="child-tachi"
        childName="נועה"
        organizationId="organization-1"
        defaultProfession="ריפוי בעיסוק"
        iepGoals={[{
          id: "tachi-plan-1-goal-annual-1-0-objective-0",
          description: "תבחר פעילות מתוך שתי אפשרויות",
          parentGoal: "תצטרף לפעילות קבוצתית",
          profession: "ריפוי בעיסוק",
          environment: "מסגרת הלמידה",
          successIndicator: "בארבע מתוך חמש הזדמנויות · עד דצמבר",
          sourceLabel: "תח״י",
        }]}
        canRecord
        onSaved={vi.fn()}
      />,
    );
    expect(await screen.findByText("מטרה שנתית: תצטרף לפעילות קבוצתית")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: /סמן: תבחר פעילות מתוך שתי אפשרויות/ }));
    fireEvent.change(screen.getByTestId("textarea-organization-session-note"), {
      target: { value: "תורגלה בחירה בין פעילויות." },
    });
    fireEvent.click(screen.getByTestId("button-save-organization-session"));

    await waitFor(() => expect(invokeApi).toHaveBeenCalledTimes(1));
    expect(invokeApi.mock.calls[0][1].formData.worked_goals).toEqual([{
      id: "tachi-plan-1-goal-annual-1-0-objective-0",
      description: "תבחר פעילות מתוך שתי אפשרויות",
      status: "in_progress",
      parent_goal: "תצטרף לפעילות קבוצתית",
    }]);
  });
});
