// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyEcoContext, type EcoPlan } from "@workspace/stepup-catalog/ecological-types";
import { PlanHistory } from "../../../../lib/stepup-catalog/src/ecological/PlanHistory";
import { comparePlans } from "../../../../lib/stepup-catalog/src/ecological/plan-comparison";

function plan(id: string, version: number): EcoPlan {
  return { id, version, school_year: "2026", period: "beginning", status: "final",
    created_at: "2026-11-12", author_name: "צוות", content: {
      schemaVersion: 1, configVersion: 1, context: emptyEcoContext(), child: { name: "ילד בדיקה", age: 5 },
      candidates: [{ id: "g1", profession: "גננת", domainId: "d1", domainLabel: "תקשורת",
        goal: "מטרה שמורה", activity: "פעילות", materials: "חומרים", adaptations: [], source: "JSON",
        ageMin: 4, ageMax: 6, evidenceContributionIds: [] }],
      goals: [{ candidateId: "g1", timeline: "לפני", evaluation: "", objectives: [{ candidateId: "g1", timeline: "שבוע", evaluation: "" }] }],
      sources: [], environments: [], gaps: [],
    } };
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("saved ecological plan comparison", () => {
  it("diffs context, goals, objectives, and selected sources without changing snapshots", () => {
    const before = plan("old", 1);
    const after = plan("new", 2);
    after.content.context.parentRequests = "בקשה חדשה";
    before.content.context.team = "צוות קודם";
    after.content.goals[0].timeline = "אחרי";
    after.content.goals[0].objectives = [];
    after.content.goals.push({ candidateId: "new-goal", timeline: "", evaluation: "" });
    after.content.sources = [{ id: "s1", organization_id: "org", child_id: "child", school_year: "2026",
      period: "beginning", author_id: "u1", author_name: "תצפית חדשה", profession: "גננת", version: 1,
      created_at: "2026-11-12", content: { answers: {}, notes: {}, environmentAnswers: {}, environmentNotes: {}, domainEvidence: {} } }];
    const snapshots = JSON.stringify([before, after]);
    const rows = comparePlans(before.content, after.content);
    expect(rows.find((r) => r.key === "context:parentRequests")?.status).toBe("added");
    expect(rows.find((r) => r.key === "context:team")?.status).toBe("removed");
    expect(rows.find((r) => r.key === "goal:g1:0")?.status).toBe("changed");
    expect(rows.find((r) => r.key.includes(":objective:"))?.status).toBe("removed");
    expect(rows.find((r) => r.key === "goal:new-goal:0")?.status).toBe("added");
    expect(rows.find((r) => r.key === "source:s1")?.status).toBe("added");
    expect(comparePlans(after.content, before.content).find((r) => r.key === "source:s1")?.status).toBe("removed");
    expect(JSON.stringify([before, after])).toBe(snapshots);
  });

  it("detects objective edits and uses the saved candidate text rather than current knowledge", () => {
    const before = plan("old", 1), after = plan("new", 2);
    after.content.goals[0].objectives![0].evaluation = "מדד חדש";
    expect(comparePlans(before.content, after.content).find((r) => r.key.includes(":objective:"))?.status).toBe("changed");
    after.content.candidates[0].goal = "נוסח שמור אחר";
    const row = comparePlans(before.content, after.content).find((r) => r.key === "goal:g1:0");
    expect(row?.before).toContain("מטרה שמורה");
    expect(row?.after).toContain("נוסח שמור אחר");
  });

  it("compares read-only for viewers, filters changes, excludes other terms, and closes cleanly", () => {
    const before = plan("old", 1), after = plan("new", 2), otherTerm = plan("other", 3);
    otherTerm.period = "end";
    after.content.context.team = "צוות חדש";
    const reopen = vi.fn(), download = vi.fn();
    render(<PlanHistory plans={[before, after, otherTerm]} domains={[]} canReopen={false} onReopen={reopen} onDownload={download} onProgress={vi.fn(async () => {})}
      onSendDelivery={vi.fn(async () => ({ id: "", planId: "", status: "sent" as const, sentAt: null, expiresAt: "", attemptCount: 0 }))}
      onRevokeDelivery={vi.fn(async () => ({ id: "", planId: "", status: "revoked" as const, sentAt: null, expiresAt: "", attemptCount: 0 }))} />);
    fireEvent.click(screen.getByRole("button", { name: "השוואת גרסאות" }));
    expect(screen.getByTestId("eco-plan-comparison").textContent).toContain("צוות חדש");
    const scrollRegion = screen.getByRole("region", { name: "טבלת השוואה, ניתנת לגלילה אופקית" });
    expect(scrollRegion.getAttribute("tabindex")).toBe("0");
    expect(scrollRegion.getAttribute("aria-description")).toContain("חיצי ימין ושמאל");
    const target = screen.getByLabelText("גרסה להשוואה") as HTMLSelectElement;
    expect([...target.options].map((o) => o.value)).not.toContain("other");
    expect([...target.options].map((o) => o.value)).not.toContain("old");
    fireEvent.click(screen.getByRole("checkbox", { name: "הצגת שינויים בלבד" }));
    expect(document.querySelectorAll('tr[data-change="unchanged"]').length).toBe(0);
    expect(screen.queryByText("פתיחה לעריכה")).toBeNull();
    expect(reopen).not.toHaveBeenCalled(); expect(download).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "סגירת ההשוואה" }));
    expect(screen.queryByTestId("eco-plan-comparison")).toBeNull();
  });

  it("explains identical versions and disables comparison with fewer than two compatible versions", () => {
    const props = { domains: [], canReopen: false, onReopen: vi.fn(), onDownload: vi.fn(), onProgress: vi.fn(async () => {}),
      onSendDelivery: vi.fn(async () => ({ id: "", planId: "", status: "sent" as const, sentAt: null, expiresAt: "", attemptCount: 0 })),
      onRevokeDelivery: vi.fn(async () => ({ id: "", planId: "", status: "revoked" as const, sentAt: null, expiresAt: "", attemptCount: 0 })) };
    const view = render(<PlanHistory {...props} plans={[plan("old", 1)]} />);
    expect((screen.getByRole("button", { name: "השוואת גרסאות" }) as HTMLButtonElement).disabled).toBe(true);
    view.rerender(<PlanHistory {...props} plans={[plan("old", 1), plan("new", 2)]} />);
    fireEvent.click(screen.getByRole("button", { name: "השוואת גרסאות" }));
    expect(screen.getByRole("status").textContent).toContain("לא נמצאו שינויים");
    view.rerender(<PlanHistory {...props} plans={[plan("different-child", 1)]} />);
    expect(screen.queryByTestId("eco-plan-comparison")).toBeNull();
  });

  it("allows only the manager view to send or revoke a secure link for final plans", async () => {
    const saved = plan("final-plan", 1);
    const sendDelivery = vi.fn(async () => ({
      id: "delivery", planId: saved.id, status: "sent" as const, sentAt: "2026-11-13T00:00:00Z",
      expiresAt: "2026-11-20T00:00:00Z", attemptCount: 1,
    }));
    const revokeDelivery = vi.fn(async () => ({
      id: "delivery", planId: saved.id, status: "revoked" as const, sentAt: null,
      expiresAt: "2026-11-20T00:00:00Z", attemptCount: 1,
    }));
    vi.stubGlobal("confirm", vi.fn(() => true));
    const props = { plans: [saved], domains: [], onReopen: vi.fn(), onDownload: vi.fn(),
      onProgress: vi.fn(async () => {}), onSendDelivery: sendDelivery, onRevokeDelivery: revokeDelivery };

    const viewer = render(<PlanHistory {...props} canReopen={false} />);
    expect(screen.queryByTestId(`button-send-eco-link-${saved.id}`)).toBeNull();
    viewer.rerender(<PlanHistory {...props} canReopen />);

    fireEvent.click(screen.getByTestId(`button-send-eco-link-${saved.id}`));
    await waitFor(() => expect(screen.getByTestId(`status-eco-delivery-${saved.id}`).textContent).toContain("נשלח"));
    expect(sendDelivery).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByTestId(`button-revoke-eco-link-${saved.id}`));
    await waitFor(() => expect(screen.getByTestId(`status-eco-delivery-${saved.id}`).textContent).toContain("בוטל"));
    expect(revokeDelivery).toHaveBeenCalledOnce();
  });
});
