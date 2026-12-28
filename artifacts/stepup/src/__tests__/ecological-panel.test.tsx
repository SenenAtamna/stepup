// @vitest-environment jsdom

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EcologicalPanel } from "@workspace/stepup-catalog/ecological-panel";
import type { EcoTransport, EcoWorkspace } from "@workspace/stepup-catalog/ecological-types";
import { emptyEcoContext } from "@workspace/stepup-catalog/ecological-types";
import { duplicateGoalMeasurementIndexes } from "../../../../lib/stepup-catalog/src/ecological-output-guidance";
import { QuestionField } from "../../../../lib/stepup-catalog/src/ecological/QuestionField";

const questionnaire = {
  profession_key: "teacher", profession: "גננת", title: "שאלון גננת", version: 1,
  sections: [
    { section_id: "s1", section_title: "כללי", fields: [
      { id: "mood", label: "מצב רוח", type: "multi_select", required: true, options: ["רגוע", "נסער", "לא ידוע"], exclusive_options: ["לא ידוע"] },
      { id: "worked_goals", label: "מטרות שעבדו עליהן", type: "multi_select", required: false, dynamic_options: "goals",
        goal_progress_status: { label: "הערכת התקדמות ליעד", options: ["בתהליך", "הושג"] } },
    ] },
    { section_id: "env", section_title: "סביבות", repeat_for_environments: true, fields: [{ id: "part", label: "השתתפות", type: "text", required: false }] },
  ],
};

function workspace(over: Partial<EcoWorkspace> = {}): EcoWorkspace {
  return {
    manager: false, canContribute: true, profession: "גננת", currentUserId: "u1", organizationId: "o1",
    child: { name: "נועה", age: 5 }, questionnaire, domains: [{ id: "d1", label: "תקשורת" }],
    contributions: [], plans: [], environments: [{ id: "yard", label: "חצר" }], overarchingGoals: [], configVersion: 1, team: [], ...over,
  };
}

function transport(ws: EcoWorkspace): EcoTransport & { mutate: ReturnType<typeof vi.fn> } {
  return {
    load: vi.fn(async () => ws),
    mutate: vi.fn(async (_y: string, _p: string, input: any) => input.action === "draft"
      ? { expectedVersion: 0, content: { schemaVersion: 1, context: {} as any, goals: [], candidates: [{ id: "c1", profession: "גננת", domainId: "d1", domainLabel: "תקשורת", goal: "יוזמת פנייה לחבר", activity: "משחק תורות", materials: "קוביות", adaptations: ["תמיכה חזותית"], source: "catalog", ageMin: 4, ageMax: 6, evidenceContributionIds: ["k1"] }], sources: [], environments: ws.environments, child: ws.child, gaps: ["חסרה תצפית ריפוי בעיסוק"] } }
      : { ok: true }),
    download: vi.fn(async () => {}),
    sendDelivery: vi.fn(async (planId: string) => ({
      id: "delivery-fixture", planId, status: "sent", sentAt: "2026-11-13T00:00:00Z",
      expiresAt: "2026-11-20T00:00:00Z", attemptCount: 1,
    })),
    revokeDelivery: vi.fn(async (planId: string) => ({
      id: "delivery-fixture", planId, status: "revoked", sentAt: null,
      expiresAt: "2026-11-20T00:00:00Z", attemptCount: 1,
    })),
  } as any;
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("ecological questionnaire fields on mobile", () => {
  it("uses full-width tappable options and keeps blank notes collapsed", () => {
    const onChange = vi.fn();
    const onNoteChange = vi.fn();
    const { container } = render(
      <QuestionField
        field={{ id: "mood", label: "מצב רוח", type: "single_select", required: true, options: ["רגוע", "נסער"] }}
        value={undefined}
        note=""
        onChange={onChange}
        onNoteChange={onNoteChange}
        testPrefix="mobile"
      />,
    );
    const option = screen.getByTestId("option-mobile-mood-רגוע");
    expect(option.className).toContain("eco-chip");
    expect(option.closest('[role="radiogroup"]')?.className).toContain("eco-row");
    const note = screen.getByTestId("input-note-mobile-mood") as HTMLTextAreaElement;
    expect(note.disabled).toBe(true);
    expect(note.className).toContain("eco-optional-note-collapsed");
    fireEvent.click(screen.getByTestId("button-note-mobile-mood"));
    expect((screen.getByTestId("input-note-mobile-mood") as HTMLTextAreaElement).disabled).toBe(false);
    fireEvent.click(option);
    expect(onChange).toHaveBeenCalledWith("רגוע");
    expect(container.querySelector(".eco-optional-note")).toBeTruthy();
  });

  it("shows a non-blocking wording tip on overarching-goal fields", () => {
    const onChange = vi.fn();
    function GoalFieldHarness() {
      const [value, setValue] = React.useState("");
      return <QuestionField
        field={{
          id: "overarching_goal",
          label: "מטרת־על",
          type: "long_text",
          required: true,
          placeholder: "כיוון כללי בשם פעולה",
        }}
        value={value}
        note=""
        onChange={(nextValue) => {
          setValue(String(nextValue));
          onChange(nextValue);
        }}
        onNoteChange={vi.fn()}
        testPrefix="goal-tip"
      />;
    }
    render(<GoalFieldHarness />);

    const input = screen.getByTestId("input-goal-tip-overarching_goal");
    fireEvent.change(input, { target: { value: "התלמיד/ה יבצע/תבצע רצף פעולות" } });

    expect(screen.getByTestId("goal-wording-advisory")).toBeTruthy();
    expect(onChange).toHaveBeenCalledWith("התלמיד/ה יבצע/תבצע רצף פעולות");
  });
});

describe("EcologicalPanel", () => {
  it("clears initial loading when a newer focus refresh supersedes the first request", async () => {
    let resolveInitial!: (data: EcoWorkspace) => void;
    const ws = workspace({ manager: true, canContribute: false });
    const t = transport(ws);
    const load = vi.fn()
      .mockImplementationOnce(() => new Promise<EcoWorkspace>((resolve) => { resolveInitial = resolve; }))
      .mockResolvedValueOnce(ws);
    t.load = load;
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");

    render(<EcologicalPanel organizationId="o1" childId="c1" transport={t} />);
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    fireEvent.focus(window);
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));

    await screen.findByTestId("eco-plan-builder");
    expect(screen.queryByTestId("eco-loading")).toBeNull();
    resolveInitial(ws);
  });

  it("scrolls to the teacher profile after its delayed workspace load finishes", async () => {
    let resolveLoad!: (data: EcoWorkspace) => void;
    const ws = workspace();
    const t = transport(ws);
    t.load = vi.fn(() => new Promise<EcoWorkspace>((resolve) => { resolveLoad = resolve; }));
    const originalScrollDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
    const scrollSpy = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: scrollSpy,
    });

    try {
      render(<EcologicalPanel organizationId="o1" childId="c1" transport={t} />);
      await screen.findByTestId("eco-loading");
      await waitFor(() => expect(t.load).toHaveBeenCalled());

      window.dispatchEvent(new Event("stepup:eco-open-mine"));
      resolveLoad(ws);

      await waitFor(() => expect(scrollSpy).toHaveBeenCalledWith({ behavior: "smooth", block: "start" }));
      expect(screen.getByTestId("eco-my-profile").hidden).toBe(false);
    } finally {
      if (originalScrollDescriptor) {
        Object.defineProperty(HTMLElement.prototype, "scrollIntoView", originalScrollDescriptor);
      } else {
        Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
      }
    }
  });

  it("shows one ecological questionnaire section at a time with quick domain navigation", async () => {
    const ws = workspace();
    render(
      <EcologicalPanel userId="u1" organizationId="o1" childId="c1" transport={transport(ws)} />,
    );

    const stepper = await screen.findByTestId("eco-questionnaire-domain-stepper");
    expect(stepper.className).toContain("eco-domain-stepper");
    expect(screen.getByTestId("section-s1").getAttribute("data-mobile-inactive")).toBe("false");
    expect(screen.getByTestId("section-env").getAttribute("data-mobile-inactive")).toBe("true");
    fireEvent.click(screen.getByTestId("eco-questionnaire-next"));
    expect(screen.getByTestId("section-s1").getAttribute("data-mobile-inactive")).toBe("true");
    expect(screen.getByTestId("section-env").getAttribute("data-mobile-inactive")).toBe("false");
  });

  it("keeps failed progress text, retries once, refetches and shows the saved version attribution after remount", async () => {
    const ws = workspace({ canContribute: false, plans: [{
      id: "plan1", version: 2, status: "final", school_year: "2026", period: "beginning", author_name: "מנהלת", created_at: "2026-01-01",
      content: { schemaVersion: 1, configVersion: 0, context: emptyEcoContext(), sources: [], environments: [],
        child: { name: "ילד בדיקה", age: 5 }, gaps: [],
        goals: [{ candidateId: "g1", timeline: "", evaluation: "", objectives: [{ candidateId: "g2", timeline: "", evaluation: "" }] }],
        candidates: ["g1", "g2"].map((id) => ({ id, goal: id === "g1" ? "מטרת בדיקה" : "יעד בדיקה", profession: "teacher",
          domainId: "d1", domainLabel: "תקשורת", activity: "", materials: "", adaptations: [], source: "catalog", ageMin: 4, ageMax: 6, evidenceContributionIds: [] })),
      },
    }] });
    const t = transport(ws);
    // A network load returns a fresh object, not the same mutable fixture reference.
    (t.load as ReturnType<typeof vi.fn>).mockImplementation(async () => structuredClone(ws));
    t.mutate.mockRejectedValueOnce(new Error("temporary failure")).mockImplementationOnce(async (_y, _p, input) => {
      ws.progress = [{ id: input.entryId, organization_id: "o1", child_id: "c1", plan_id: input.planId, plan_version: 2,
        goal_index: input.goalIndex, objective_index: input.objectiveIndex, candidate_id: "g2",
        observed_on: input.observedOn, note: input.note, author_id: "u1", author_name: "מתעדת בדיקה", created_at: "2026-01-02" }];
      return { ok: true };
    });
    const before = JSON.stringify(ws.plans);
    const mount = () => render(<EcologicalPanel organizationId="o1" childId="c1" transport={t} />);
    const view = mount();
    fireEvent.click(await screen.findByTestId("button-view-plan-plan1"));
    fireEvent.change(screen.getByLabelText("מטרה או יעד"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("תאריך התצפית"), { target: { value: "2026-01-01" } });
    fireEvent.change(screen.getByLabelText("תיאור המעקב"), { target: { value: "תצפית נפרדת" } });
    fireEvent.click(screen.getByText("הוספת רישום מעקב"));
    await screen.findByRole("alert");
    expect((screen.getByLabelText("תיאור המעקב") as HTMLTextAreaElement).value).toBe("תצפית נפרדת");
    fireEvent.click(screen.getByText("הוספת רישום מעקב"));
    await screen.findByText("רישום המעקב נשמר.");
    expect(t.mutate.mock.calls[0][2]).toEqual(t.mutate.mock.calls[1][2]);
    expect(t.mutate.mock.calls[1][2]).toMatchObject({ action: "progress", planId: "plan1", goalIndex: 0, objectiveIndex: 0 });
    expect(screen.getByText("תצפית נפרדת")).toBeTruthy();
    expect(JSON.stringify(ws.plans)).toBe(before);
    view.unmount(); mount();
    fireEvent.click(await screen.findByTestId("button-view-plan-plan1"));
    expect(screen.getByText("תצפית נפרדת")).toBeTruthy();
    expect(screen.getByText(/מתעדת בדיקה/).textContent).toContain("גרסה 2");
  });
  it("lets a contributor edit only their own observation with exclusive options", async () => {
    const t = transport(workspace());
    render(<EcologicalPanel organizationId="o1" childId="c1" transport={t} />);
    await screen.findByTestId("eco-contribution-editor");
    expect(screen.queryByTestId("eco-plan-builder")).toBeNull();
    expect(screen.getByTestId("status-dynamic-q-worked_goals")).toBeTruthy();
    fireEvent.click(screen.getByTestId("option-q-mood-רגוע"));
    fireEvent.click(screen.getByTestId("option-q-mood-לא ידוע"));
    expect(screen.getByTestId("option-q-mood-רגוע").getAttribute("aria-checked")).toBe("false");
    fireEvent.click(screen.getByTestId("button-save-contribution"));
    await waitFor(() => expect(t.mutate).toHaveBeenCalled());
    const input = t.mutate.mock.calls[0][2];
    expect(input).toMatchObject({ action: "contribution", expectedVersion: 0 });
    expect(input.content.answers.mood).toEqual(["לא ידוע"]);
  });

  it("lets a contributor select approved goals and record their progress, while empty goals remain non-blocking", async () => {
    const plan = {
      id: "final-plan", version: 2, school_year: "2026-2027", period: "beginning",
      status: "final" as const, created_at: "2026-09-01T00:00:00Z", author_name: "מנהלת",
      content: {
        schemaVersion: 1 as const, configVersion: 1, context: emptyEcoContext(),
        goals: [{ candidateId: "goal-1", timeline: "השנה", evaluation: "הושג" }],
        candidates: [{
          id: "goal-1", profession: "kindergarten_teacher", domainId: "d1", domainLabel: "השתתפות",
          goal: "השתתפות בפעילות קבוצתית", activity: "משחק תורות", materials: "קוביות",
          adaptations: [], source: "approved", ageMin: 3, ageMax: 6, evidenceContributionIds: ["source-1"],
        }],
        sources: [], environments: [{ id: "yard", label: "חצר" }], child: { name: "נועה", age: 5 }, gaps: [],
      },
    };
    const t = transport(workspace({ plans: [plan] }));
    render(<EcologicalPanel organizationId="o1" childId="c1" transport={t} />);
    await screen.findByTestId("eco-contribution-editor");
    fireEvent.click(screen.getByTestId("option-q-worked_goals-goal-1"));
    fireEvent.change(screen.getByTestId("goal-progress-q-worked_goals-goal-1"), { target: { value: "בתהליך" } });
    fireEvent.click(screen.getByTestId("button-save-contribution"));
    await waitFor(() => expect(t.mutate).toHaveBeenCalled());
    expect(t.mutate.mock.calls[0][2].content).toMatchObject({
      answers: { worked_goals: ["goal-1"] },
      goalProgressStatuses: { "goal-1": "בתהליך" },
    });
  });

  it("blocks an ecological candidate until its approved objective and measure exist", async () => {
    const contribution = { id: "k1", organization_id: "o1", child_id: "c1", school_year: "2025-2026", period: "mid", author_id: "u2", author_name: "דנה", profession: "גננת", version: 2, created_at: "2025-01-01T10:00:00Z", content: { answers: { mood: ["רגוע"] }, notes: {}, environmentAnswers: {}, environmentNotes: {}, domainEvidence: { d1: "פנתה לחבר" } } };
    const t = transport(workspace({ manager: true, canContribute: false, contributions: [contribution] }));
    render(<EcologicalPanel organizationId="o1" childId="c1" transport={t} />);
    await screen.findByTestId("eco-plan-builder");
    const box = screen.getByTestId("checkbox-source-k1") as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect((screen.getByTestId("button-generate-draft") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(box);
    fireEvent.click(screen.getByTestId("button-generate-draft"));
    fireEvent.click(await screen.findByTestId("button-open-unified-goal-selection"));
    fireEvent.click(await screen.findByTestId("button-select-approved-goal-recommended-c1"));
    expect(screen.getByTestId("eco-gaps").textContent).toContain("חסרה תצפית");
    expect(screen.getByText(/אין למטרה יעד קצר מאושר/)).toBeTruthy();
    expect(screen.getByText(/אין למטרה מדד הצלחה מאושר/)).toBeTruthy();
    expect((screen.getByTestId("button-confirm-unified-goal-selection") as HTMLButtonElement).disabled).toBe(true);
    expect(t.mutate).toHaveBeenCalledTimes(1);
  });

  it("detects repeated success measures so they cannot be used for separate goals", () => {
    expect(duplicateGoalMeasurementIndexes([
      { evaluation: "משך השתתפות בפעילות" },
      { evaluation: "משך השתתפות בפעילות" },
      { evaluation: "ב־4 מתוך 5 הזדמנויות" },
    ])).toEqual([1]);
  });

  it("explains why draft creation is blocked until a saved observation exists and is selected", async () => {
    const t = transport(workspace({ manager: true, canContribute: false }));
    render(<EcologicalPanel organizationId="o1" childId="c1" transport={t} />);
    await screen.findByTestId("eco-plan-builder");
    expect(screen.getByTestId("eco-plan-criteria").textContent).toContain("מאגר ה־JSON המאושר בלבד");
    expect(screen.getByTestId("empty-contributions").textContent).toContain("למלא ולשמור תצפית");
    expect(screen.getByTestId("draft-disabled-reason").textContent).toContain("ישמרו תצפית");
    expect((screen.getByTestId("button-generate-draft") as HTMLButtonElement).disabled).toBe(true);
    expect(t.mutate).not.toHaveBeenCalled();
  });

  it("shows a readable error with retry when disabled", async () => {
    const err = Object.assign(new Error("HTTP 403"), { status: 403 });
    const t = { load: vi.fn().mockRejectedValueOnce(err).mockResolvedValue(workspace()), mutate: vi.fn(), download: vi.fn(),
      sendDelivery: vi.fn(), revokeDelivery: vi.fn() };
    render(<EcologicalPanel organizationId="o1" childId="c1" transport={t} />);
    expect((await screen.findByTestId("eco-load-error")).textContent).toContain("אין הרשאה");
    fireEvent.click(screen.getByTestId("button-eco-retry"));
    await screen.findByTestId("eco-contribution-editor");
  });

  it("clears unsaved editor state when the organization or child changes", async () => {
    const first = transport(workspace());
    const view = render(<EcologicalPanel organizationId="o1" childId="c1" transport={first} />);
    await screen.findByTestId("eco-contribution-editor");
    fireEvent.click(screen.getByRole("checkbox", { name: "רגוע" }));
    expect(screen.getByRole("checkbox", { name: "רגוע" }).getAttribute("aria-checked")).toBe("true");
    const second = transport(workspace({ organizationId: "o2", child: { name: "ילד אחר", age: 5 } }));
    view.rerender(<EcologicalPanel organizationId="o2" childId="c2" transport={second} />);
    await screen.findByTestId("eco-contribution-editor");
    expect(screen.getByRole("checkbox", { name: "רגוע" }).getAttribute("aria-checked")).toBe("false");
    expect(first.mutate).not.toHaveBeenCalled();
    expect(second.mutate).not.toHaveBeenCalled();
  });

  it("never adopts a newer contributor version while retaining old unsaved answers", async () => {
    const content = { answers: {}, notes: {}, domainEvidence: {}, environmentAnswers: {}, environmentNotes: {} };
    const saved = { id: "v1", author_id: "u1", author_name: "גננת", profession: "גננת", version: 1, content, created_at: "2026-11-12" } as any;
    const t = transport(workspace({ contributions: [saved] }));
    render(<EcologicalPanel organizationId="o1" childId="c1" transport={t} />);
    await screen.findByTestId("eco-contribution-editor");
    fireEvent.click(screen.getByRole("checkbox", { name: "רגוע" }));
    (t.load as any).mockResolvedValue(workspace({ contributions: [{ ...saved, id: "v2", version: 2 }] }));
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    fireEvent.focus(window);
    await screen.findByText("טעינת הגרסה העדכנית");
    fireEvent.click(screen.getByTestId("button-save-contribution"));
    await waitFor(() => expect(t.mutate).toHaveBeenCalledOnce());
    expect(t.mutate.mock.calls[0][2]).toMatchObject({ expectedVersion: 1 });
  });
});
