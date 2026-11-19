import "@testing-library/jest-dom/vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fx = vi.hoisted(() => ({
  role: "manager" as "manager" | "member",
  ecoOn: true,
  profession: "ריפוי בעיסוק",
  team: [] as Array<Record<string, unknown>>,
  children: [] as Array<Record<string, unknown>>,
  getWorkspace: vi.fn(),
  setProfession: vi.fn(),
  createSession: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }) } } }));
vi.mock("@/components/EcologicalPanelMount", async () => {
  const { EcologicalPanel } = await import("@workspace/stepup-catalog/ecological-panel");
  const { ecoFixture, fixtureTransport } = await import("./test-fixtures/ecological");
  return {
    createClinicEcoTransport: () => ({ load: async () => ({ plans: [] }), download: async () => undefined }),
    EcologicalPanelMount: ({ organizationId, childId }: { organizationId: string; childId: string }) =>
      React.createElement(EcologicalPanel, { organizationId, childId, transport: fixtureTransport(ecoFixture({ manager: true })) }),
  };
});
vi.mock("@/lib/schoolClinicApi", () => ({
  getSchoolClinicWorkspace: fx.getWorkspace,
  setSchoolClinicMemberProfession: fx.setProfession,
  createSchoolClinicChild: vi.fn(), updateSchoolClinicChild: vi.fn(), createSchoolClinicGoal: vi.fn(),
  createSchoolClinicSession: fx.createSession, createSchoolClinicNote: vi.fn(), deleteSchoolClinicChild: vi.fn(),
  removeSchoolClinicMember: vi.fn(), requestOrganizationJoin: vi.fn(), reviewOrganizationJoinRequest: vi.fn(),
  listSchoolClinicReports: vi.fn(async () => ({ reports: [] })), listSchoolClinicParentConversations: vi.fn(async () => ({ conversations: [] })),
  setSchoolClinicOrganizationId: vi.fn(), SchoolClinicApiError: class extends Error {},
}));

import App from "./App";

const ws = () => ({
  organization: { id: "org-fixture", name: "גן בדיקה", type: "ארגון", connection_code: "FX1" },
  children: fx.children, team: fx.team, goals: [], sessions: [], notes: [], audit: [], agreedGoals: [],
  currentUserId: "mgr", currentUserProfession: fx.profession, currentUserRole: fx.role,
  capabilities: { organizationId: "org-fixture", verified: true, optional: { ecological_iep: fx.ecoOn } },
});

beforeEach(() => {
  fx.role = "manager"; fx.ecoOn = true; fx.profession = "ריפוי בעיסוק"; fx.children = [];
  fx.team = [
    { id: "mgr", name: "מנהלת הגן", role: "מנהל/ת ארגון", focus: "ריפוי בעיסוק", baseProfession: "ריפוי בעיסוק", organizationProfession: null, status: "פעיל", email: "m@x.test", initials: "מה" },
    { id: "tm-2", name: "מטפלת שתיים", role: "מטפל/ת", focus: "קלינאות תקשורת", baseProfession: "קלינאות תקשורת", organizationProfession: null, status: "פעיל", email: "t@x.test", initials: "מש" },
  ];
  fx.getWorkspace.mockReset().mockImplementation(async () => ws());
  fx.createSession.mockReset().mockResolvedValue({ ok: true });
  fx.setProfession.mockReset().mockImplementation(async (id: string, profession: string | null) => {
    fx.team = fx.team.map((m) => m.id === id ? { ...m, organizationProfession: profession, focus: profession ? "גננת" : m.baseProfession } : m);
    return { ok: true };
  });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => cleanup());

describe("organization teacher profession", () => {
  it("records an approved TACHI objective from the child session form", async () => {
    const tachiGoal = {
      id: "00000000-0000-4000-8000-000000000001",
      description: "תצטרף למשחק לאחר הזמנה אחת.",
      parentGoal: "תשתתף בפעילות קבוצתית.",
      profession: "ריפוי בעיסוק",
      successIndicator: "בארבע מתוך חמש הזדמנויות.",
      sourceLabel: "תח״י",
      sourceTrack: "tachi",
    };
    fx.children = [{
      id: "c1",
      name: "נועה כהן",
      age: 5,
      className: "גן חובה",
      status: "פעיל",
      activeTrack: "tachi",
      assignments: [{ id: "assignment-1", therapistId: "mgr", role: "מובילה", status: "פעילה", startDate: "2026-09-01" }],
      updated: "היום",
      goals: 0,
      progress: 0,
    }];
    fx.getWorkspace.mockImplementation(async () => ({
      ...ws(),
      goals: [{
        id: tachiGoal.id,
        childId: "c1",
        title: tachiGoal.description,
        category: tachiGoal.profession,
        progress: 0,
        ownerTherapistId: "mgr",
        shared: true,
        isActive: true,
        sourceTrack: tachiGoal.sourceTrack,
        sourceMetadata: {
          profession: tachiGoal.profession,
          successIndicator: tachiGoal.successIndicator,
          parentGoal: tachiGoal.parentGoal,
        },
      }],
    }));
    window.history.replaceState({}, "", "/org/org-fixture/children/c1");
    render(<App />);

    fireEvent.click(await screen.findByTestId("button-add-session"));
    const goalCheckbox = await screen.findByTestId(`checkbox-session-goal-${tachiGoal.id}`);
    fireEvent.click(goalCheckbox);
    fireEvent.change(screen.getByTestId("textarea-session-note"), {
      target: { value: "תועדה השתתפות במשחק." },
    });
    fireEvent.change(await screen.findByTestId(`select-session-goal-status-${tachiGoal.id}`), {
      target: { value: "achieved" },
    });
    fireEvent.click(screen.getByTestId("button-save-session"));

    await waitFor(() => expect(fx.createSession).toHaveBeenCalledTimes(1));
    expect(fx.createSession).toHaveBeenCalledWith("c1", expect.objectContaining({
      formData: {
        worked_goals: [{
          id: tachiGoal.id,
          description: tachiGoal.description,
          parent_goal: tachiGoal.parentGoal,
          status: "achieved",
          source_track: "tachi",
        }],
      },
    }));
  });

  it("manager sets self as גננת, sends PUT contract, refetches and confirms", async () => {
    window.history.replaceState({}, "", "/org/org-fixture/team");
    render(<App />);
    const select = await screen.findByTestId("select-member-profession-mgr");
    const before = fx.getWorkspace.mock.calls.length;
    fireEvent.change(select, { target: { value: "kindergarten_teacher" } });
    fireEvent.click(screen.getByTestId("button-save-member-profession-mgr"));
    await waitFor(() => expect(fx.setProfession).toHaveBeenCalledWith("mgr", "kindergarten_teacher"));
    await waitFor(() => expect(fx.getWorkspace.mock.calls.length).toBeGreaterThan(before));
    expect(await screen.findByTestId("status-member-profession-mgr")).toHaveTextContent("הפרופיל הפרטי לא השתנה");
    expect((screen.getByTestId("select-member-profession-mgr") as HTMLSelectElement).value).toBe("kindergarten_teacher");
    expect(fx.team.find((m) => m.id === "tm-2")?.focus).toBe("קלינאות תקשורת");
  });

  it("restoring sends null so profile profession comes back", async () => {
    fx.team[1] = { ...fx.team[1], focus: "גננת", organizationProfession: "kindergarten_teacher" };
    window.history.replaceState({}, "", "/org/org-fixture/team");
    render(<App />);
    fireEvent.change(await screen.findByTestId("select-member-profession-tm-2"), { target: { value: "" } });
    fireEvent.click(screen.getByTestId("button-save-member-profession-tm-2"));
    await waitFor(() => expect(fx.setProfession).toHaveBeenCalledWith("tm-2", null));
  });

  it("members see read-only profession", async () => {
    fx.role = "member";
    window.history.replaceState({}, "", "/org/org-fixture/team");
    render(<App />);
    expect(await screen.findByTestId("text-member-profession-tm-2")).toHaveTextContent("קלינאות תקשורת");
    expect(screen.queryByTestId("select-member-profession-tm-2")).toBeNull();
  });

  it("teacher shortcut mounts the ecological panel and switches to her profile tab", async () => {
    fx.profession = "גננת";
    fx.children = [{ id: "c1", name: "נועה כהן", age: 5, className: "גן", status: "פעיל", assignments: [], educationalSettingType: "special_ed_kindergarten", updated: "היום", goals: 0, progress: 0 }];
    window.history.replaceState({}, "", "/org/org-fixture/children/c1");
    render(<App />);
    const planTab = await screen.findByTestId("tab-eco-plan");
    fireEvent.click(planTab);
    expect(planTab).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByTestId("button-open-teacher-profile"));
    await waitFor(() => expect(screen.getByTestId("tab-eco-mine")).toHaveAttribute("aria-selected", "true"));
    expect(screen.getByTestId("tab-eco-mine")).toHaveTextContent("הפרופיל שלי · גננת");
    expect(screen.getByTestId("eco-my-profile")).not.toHaveAttribute("hidden");
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it("hides ecological and teacher entries when the capability is off", async () => {
    fx.profession = "גננת"; fx.ecoOn = false;
    fx.children = [{ id: "c1", name: "נועה כהן", age: 5, className: "גן", status: "פעיל", assignments: [], updated: "היום", goals: 0, progress: 0 }];
    window.history.replaceState({}, "", "/org/org-fixture/children/c1");
    render(<App />);
    await screen.findByText("נועה כהן", { selector: "h1" });
    expect(screen.queryByTestId("button-open-ecological-iep")).toBeNull();
    expect(screen.queryByTestId("button-open-teacher-profile")).toBeNull();
    expect(screen.queryByTestId("tab-eco-mine")).toBeNull();
  });
});
