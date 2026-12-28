// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryRouter, Link, RouterProvider } from "react-router-dom";
import { EcologicalPanel } from "@workspace/stepup-catalog/ecological-panel";
import { EcologicalLeaveGuard } from "../components/EcologicalLeaveGuard";
import { ecoFixture, ecoFixtureTransport } from "./fixtures/ecological-unsaved";

afterEach(cleanup);
function mount() {
  const t = ecoFixtureTransport();
  t.mutate = vi.fn(t.mutate); t.load = vi.fn(t.load);
  const router = createMemoryRouter([
    { path: "/edit", element: <><Link to="/away">יציאה</Link><EcologicalPanel userId="fixture-user" organizationId="fixture-org" childId="fixture-child" transport={t}
      guardBridge={(guard) => <EcologicalLeaveGuard guard={guard} />} /></> },
    { path: "/away", element: <p>היעד</p> },
  ], { initialEntries: ["/away", "/edit"] });
  render(<RouterProvider router={router} />);
  return { t, router };
}
async function edit() {
  fireEvent.click(await screen.findByTestId("button-section-note-toggle-notes"));
  const note = await screen.findByTestId("input-section-note-notes");
  fireEvent.change(note, { target: { value: "טקסט שטרם נשמר" } });
  return note as HTMLTextAreaElement;
}
function period() { fireEvent.change(screen.getByLabelText("תקופה"), { target: { value: "end" } }); }
async function choice(name: string) { fireEvent.click(await screen.findByRole("button", { name })); }
function unload() { const event = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; }
async function generate() {
  await screen.findByTestId("tab-eco-plan");
  fireEvent.click(screen.getByTestId("tab-eco-plan"));
  fireEvent.click(screen.getByTestId("checkbox-source-source1"));
  fireEvent.click(screen.getByTestId("button-generate-draft"));
  await screen.findByTestId("button-save-plan-draft");
}
async function addApprovedGoal() {
  fireEvent.click(await screen.findByTestId("button-open-unified-goal-selection"));
  fireEvent.click(await screen.findByTestId("button-select-approved-goal-recommended-candidate1"));
  fireEvent.change(screen.getByTestId("select-goal-environment"), { target: { value: "yard" } });
  fireEvent.click(await screen.findByTestId("checkbox-unified-objective-candidate1-0"));
  const confirm = screen.getByTestId("button-confirm-unified-goal-selection") as HTMLButtonElement;
  expect(confirm.disabled).toBe(false);
  fireEvent.click(confirm);
  await screen.findByTestId("goal-row-0");
}

describe("ecological unsaved changes", () => {
  it("queues the requested year and cancels without changing it", async () => {
    mount(); await edit();
    const select = screen.getByLabelText("שנת לימודים") as HTMLSelectElement;
    const old = select.value, next = [...select.options].find((o) => o.value !== old)!.value;
    fireEvent.change(select, { target: { value: next } });
    await choice("להישאר בעריכה"); expect(select.value).toBe(old);
    fireEvent.change(select, { target: { value: next } });
    await choice("ויתור על השינויים והמשך");
    await waitFor(() => expect(select.value).toBe(next));
  });

  it("does not leave when objectives are incomplete or sources changed", async () => {
    const { t } = mount(); await generate();
    await addApprovedGoal();
    fireEvent.click(screen.getByTestId("button-add-objective-0"));
    period(); await choice("שמירה והמשך");
    await waitFor(() => expect(screen.getByRole("alertdialog").textContent).toContain("יש ליצור טיוטה"));
    expect(t.mutate).toHaveBeenCalledTimes(1);
    await choice("להישאר בעריכה");
    fireEvent.change(screen.getByTestId("select-objective-0-1"), { target: { value: "objective1" } });
    fireEvent.click(screen.getByTestId("tab-step-sources"));
    fireEvent.click(screen.getByTestId("checkbox-source-source1"));
    period(); await choice("שמירה והמשך");
    await waitFor(() => expect(screen.getByRole("alertdialog").textContent).toContain("יש ליצור טיוטה"));
    expect(t.mutate).toHaveBeenCalledTimes(1);
  });

  it("keeps plan edits made during saving, then saves the next version as draft", async () => {
    const { t } = mount(); await generate();
    await addApprovedGoal();
    const timeline = screen.getByTestId("input-goal-timeline-0") as HTMLInputElement;
    let resolve!: (value: { ok: true }) => void;
    vi.mocked(t.mutate).mockImplementationOnce(() => new Promise((r) => { resolve = r; }));
    period(); await choice("שמירה והמשך");
    fireEvent.change(timeline, { target: { value: "שינוי חדש" } });
    await act(async () => resolve({ ok: true }));
    await waitFor(() => expect(screen.getByRole("alertdialog").textContent).toContain("נוספו שינויים"));
    expect(timeline.value).toBe("שינוי חדש");
    await choice("שמירה והמשך");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(vi.mocked(t.mutate).mock.calls.at(-1)?.[2]).toMatchObject({ expectedVersion: 2, status: "draft", goals: [{ timeline: "שינוי חדש" }] });
  });

  it("keeps a plan draft saved when refreshing its history fails", async () => {
    const { t } = mount(); await generate();
    vi.mocked(t.load).mockRejectedValue(new Error("רענון נכשל"));
    fireEvent.click(screen.getByTestId("button-save-plan-draft"));
    await screen.findByTestId("error-eco-refresh");
    await waitFor(() => expect(unload()).toBe(false));
    fireEvent.click(screen.getByText("יציאה")); await screen.findByText("היעד");
    expect(t.mutate).toHaveBeenCalledTimes(2);
  });
  it("keeps context on Stay and discards only to the queued period", async () => {
    const { t } = mount(); const note = await edit();
    const original = (screen.getByLabelText("תקופה") as HTMLSelectElement).value;
    period(); await choice("להישאר בעריכה");
    expect(note.value).toBe("טקסט שטרם נשמר");
    expect((screen.getByLabelText("תקופה") as HTMLSelectElement).value).toBe(original);
    period(); await choice("ויתור על השינויים והמשך");
    await waitFor(() => expect((screen.getByLabelText("תקופה") as HTMLSelectElement).value).toBe("end"));
    expect((await screen.findByTestId("input-section-note-notes") as HTMLTextAreaElement).value).toBe("");
    expect(t.mutate).not.toHaveBeenCalled(); expect(unload()).toBe(false);
  });

  it("saves before leaving by link, without finalizing", async () => {
    const { t, router } = mount(); await edit();
    fireEvent.click(screen.getByText("יציאה")); await choice("שמירה והמשך");
    await screen.findByText("היעד");
    expect(router.state.location.pathname).toBe("/away");
    expect(t.mutate).toHaveBeenCalledWith(expect.any(String), expect.any(String), expect.objectContaining({ action: "contribution", expectedVersion: 0 }));
    expect(unload()).toBe(false);
  });

  it("blocks backward and forward programmatic history and resets on Stay", async () => {
    const { router } = mount(); await edit();
    await act(async () => { await router.navigate(-1); });
    await choice("להישאר בעריכה");
    expect(router.state.location.pathname).toBe("/edit");
    await act(async () => { await router.navigate(-1); });
    await choice("ויתור על השינויים והמשך");
    await screen.findByText("היעד");
    await act(async () => { await router.navigate(1); });
    await screen.findByTestId("eco-contribution-editor");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it.each(["השמירה נכשלה", "קיימת גרסה חדשה. יש לטעון את הגרסה העדכנית"])("retains text after failure: %s", async (message) => {
    const { t } = mount(); const note = await edit();
    vi.mocked(t.mutate).mockRejectedValueOnce(new Error(message));
    period(); await choice("שמירה והמשך");
    await waitFor(() => expect(screen.getByRole("alertdialog").textContent).toContain(message));
    expect(note.value).toBe("טקסט שטרם נשמר"); expect(unload()).toBe(true);
    await choice("להישאר בעריכה");
    expect(note.value).toBe("טקסט שטרם נשמר");
  });

  it("does not acknowledge newer edits or duplicate an in-flight save", async () => {
    const { t } = mount(); const note = await edit();
    let resolve!: (value: { ok: true }) => void;
    vi.mocked(t.mutate).mockImplementationOnce(() => new Promise((r) => { resolve = r; }));
    period(); await choice("שמירה והמשך");
    fireEvent.change(note, { target: { value: "תוספת בזמן שמירה" } });
    expect((screen.getByRole("button", { name: "שומר..." }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => resolve({ ok: true }));
    await waitFor(() => expect(screen.getByRole("alertdialog").textContent).toContain("נוספו שינויים"));
    expect(note.value).toBe("תוספת בזמן שמירה"); expect(t.mutate).toHaveBeenCalledTimes(1);
    await choice("שמירה והמשך");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(vi.mocked(t.mutate).mock.calls[1][2]).toMatchObject({ expectedVersion: 1, content: { notes: { notes: "תוספת בזמן שמירה" } } });
  });

  it("protects both hidden editors and explains a plan that cannot yet be saved", async () => {
    const { t } = mount(); await edit();
    fireEvent.click(screen.getByTestId("tab-eco-plan"));
    fireEvent.click(screen.getByTestId("checkbox-source-source1"));
    fireEvent.click(screen.getByTestId("tab-eco-history"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    period(); await choice("שמירה והמשך");
    await waitFor(() => expect(screen.getByRole("alertdialog").textContent).toContain("יש ליצור טיוטה"));
    expect(t.mutate).toHaveBeenCalledTimes(1);
    await choice("להישאר בעריכה");
    fireEvent.click(screen.getByTestId("tab-eco-plan"));
    fireEvent.click(screen.getByTestId("button-generate-draft"));
    await screen.findByTestId("button-save-plan-draft");
    fireEvent.click(screen.getByTestId("tab-eco-history"));
    period(); await choice("שמירה והמשך");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(vi.mocked(t.mutate).mock.calls.at(-1)?.[2]).toMatchObject({ action: "plan", status: "draft" });
    expect(t.mutate).toHaveBeenCalledTimes(3);
  });

  it("saves and reopens an approved age-three goal with its objective", async () => {
    const ws = ecoFixture();
    ws.child.age = 3;
    ws.plans = [];
    const t = ecoFixtureTransport();
    const initialMutate = t.mutate;
    let draftContent: any;
    t.load = async () => structuredClone(ws);
    t.mutate = vi.fn(async (_year, _period, input) => {
      if (input.action === "draft") {
        const draft = await initialMutate(_year, _period, input) as any;
        draftContent = {
          ...draft.content,
          child: ws.child,
          sources: ws.contributions,
        };
        return { ...draft, content: draftContent };
      }
      if (input.action === "plan") {
        ws.plans = [{
          id: "age-three-plan",
          version: 1,
          status: "draft",
          school_year: "2026-2027",
          period: "beginning",
          author_name: "צוות בדיקה",
          created_at: "2026-11-18T10:00:00.000Z",
          content: {
            ...draftContent,
            context: input.context,
            goals: input.goals,
          },
        }] as any;
      }
      return { ok: true };
    }) as any;

    render(<EcologicalPanel userId="fixture-user" organizationId="fixture-org" childId="fixture-child" transport={t} />);
    await generate();
    await addApprovedGoal();
    fireEvent.click(screen.getByTestId("button-save-plan-draft"));
    await screen.findByTestId("status-plan");
    await waitFor(() => expect(t.mutate).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      expect.objectContaining({ action: "plan", status: "draft" }),
    ));

    fireEvent.click(screen.getByTestId("tab-eco-history"));
    const returnToGoals = await screen.findByTestId("button-reopen-plan-age-three-plan");
    expect(returnToGoals.textContent).toBe("חזרה למטרות ויעדים");
    fireEvent.click(returnToGoals);
    await screen.findByTestId("goal-row-0");
    expect((screen.getByTestId("select-objective-0-0") as HTMLSelectElement).value).toBe("objective1");
    expect(screen.getByTestId("goal-row-0").textContent).toContain("ישתתף במשחק משותף בחצר");
  });

  it("queues history reopening without discarding the unrelated contribution", async () => {
    mount(); const note = await edit();
    fireEvent.click(screen.getByTestId("tab-eco-plan"));
    fireEvent.click(screen.getByTestId("checkbox-source-source1"));
    fireEvent.click(screen.getByTestId("tab-eco-history"));
    fireEvent.click(screen.getByTestId("button-reopen-plan-plan1"));
    await choice("להישאר בעריכה");
    expect(screen.getByTestId("eco-plan-history")).toBeTruthy();
    fireEvent.click(screen.getByTestId("button-reopen-plan-plan1"));
    await choice("ויתור על השינויים והמשך");
    await screen.findByText("עריכה מחדש של גרסה 1");
    expect(note.value).toBe("טקסט שטרם נשמר"); expect(unload()).toBe(true);
  });

  it("treats a successful write followed by refresh failure as saved", async () => {
    const { t } = mount(); await edit();
    vi.mocked(t.load).mockRejectedValue(new Error("רענון נכשל"));
    fireEvent.click(screen.getByTestId("button-save-contribution"));
    await screen.findByTestId("status-contribution-saved");
    expect(screen.getByTestId("error-eco-refresh")).toBeTruthy();
    expect(unload()).toBe(false);
    fireEvent.click(screen.getByText("יציאה")); await screen.findByText("היעד");
    expect(t.mutate).toHaveBeenCalledTimes(1);
  });

  it("cleans warnings when reverted, and clears private state on user/context replacement", async () => {
    const t = ecoFixtureTransport();
    const panel = (userId: string, childId: string) => <EcologicalPanel userId={userId} organizationId="fixture-org" childId={childId} transport={t} />;
    const view = render(panel("a", "one")); const note = await edit();
    expect(unload()).toBe(true);
    fireEvent.change(note, { target: { value: "" } }); expect(unload()).toBe(false);
    await edit(); view.rerender(panel("b", "two"));
    expect((await screen.findByTestId("input-section-note-notes") as HTMLTextAreaElement).value).toBe("");
    expect(unload()).toBe(false);
  });

  it("fails closed when access is revoked", async () => {
    const { t } = mount(); await edit();
    vi.mocked(t.load).mockRejectedValue(Object.assign(new Error("אין הרשאה"), { status: 403 }));
    fireEvent.focus(window);
    await screen.findByTestId("eco-load-error");
    expect(screen.queryByTestId("eco-contribution-editor")).toBeNull();
    await waitFor(() => expect(unload()).toBe(false));
  });
});
