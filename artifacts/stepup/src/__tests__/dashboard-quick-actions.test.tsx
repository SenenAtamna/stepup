// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import DashboardQuickActions from "@/components/DashboardQuickActions";
import { Child } from "@/lib/models";

vi.mock("@/components/AddChildDialog", () => ({
  default: ({ trigger }: { trigger: React.ReactNode }) => <>{trigger}</>,
}));

vi.mock("@/components/SessionDialog", () => ({
  default: ({ open, childName }: { open?: boolean; childName: string }) =>
    open ? <div data-testid="mock-session-dialog">מפגש עבור {childName}</div> : null,
}));

vi.mock("@/components/InitialObservationDialog", () => ({
  default: ({ open, child }: { open?: boolean; child: Child }) =>
    open ? <div data-testid="mock-observation-dialog">תצפית עבור {child.name}</div> : null,
}));

vi.mock("@/components/ParentConversationDialog", () => ({
  default: ({ open, child }: { open?: boolean; child: Child }) =>
    open ? <div data-testid="mock-parent-conversation-dialog">שיחה עבור {child.name}</div> : null,
}));

const child = new Child({
  id: "quick-actions-child",
  name: "מטופל בדיקה",
  age: 7,
  therapist_id: "quick-actions-therapist",
  created_at: "2026-01-01T00:00:00.000Z",
});

const renderActions = (overrides: Partial<React.ComponentProps<typeof DashboardQuickActions>> = {}) => {
  const onOpenChild = vi.fn();
  const onParentSummary = vi.fn();
  const view = render(
    <DashboardQuickActions
      children={[child]}
      onChildAdded={vi.fn()}
      onParentSummary={onParentSummary}
      onDocumentationSuccess={vi.fn()}
      onOpenChild={onOpenChild}
      {...overrides}
    />,
  );
  return { ...view, onOpenChild, onParentSummary };
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("dashboard quick actions", () => {
  it("shows four prominent, keyboard-available action controls", () => {
    renderActions();

    expect(screen.getByTestId("button-quick-action-add-patient").textContent).toContain(
      "פתיחת כרטיס חדש",
    );
    expect(screen.getByTestId("button-quick-action-iep").textContent).toContain("תל״א");
    expect(screen.getByTestId("button-quick-action-parent-summary").textContent).toContain(
      "סיכום להורים",
    );
    expect(screen.getByTestId("button-quick-action-documentation").textContent).toContain(
      "תיעוד",
    );
  });

  it("offers a new or existing תל״א after choosing a patient", () => {
    const { onOpenChild } = renderActions();

    fireEvent.click(screen.getByTestId("button-quick-action-iep"));
    fireEvent.click(screen.getByTestId(`button-quick-action-child-${child.id}`));

    expect(screen.getByTestId("button-quick-action-new-iep")).toBeTruthy();
    expect(screen.getByTestId("button-quick-action-existing-iep")).toBeTruthy();

    fireEvent.click(screen.getByTestId("button-quick-action-existing-iep"));
    expect(onOpenChild).toHaveBeenCalledWith(child.id, "?report=1");

    fireEvent.click(screen.getByTestId("button-quick-action-new-iep"));
    expect(onOpenChild).toHaveBeenCalledWith(child.id, "?action=iep");
  });

  it("asks for documentation type before patient and opens the existing flow", () => {
    renderActions();

    fireEvent.click(screen.getByTestId("button-quick-action-documentation"));
    expect(screen.getByTestId("button-quick-document-type-session")).toBeTruthy();
    expect(screen.queryByTestId("input-quick-action-child-search")).toBeNull();

    fireEvent.click(screen.getByTestId("button-quick-document-type-session"));
    expect(screen.getByTestId("input-quick-action-child-search")).toBeTruthy();
    fireEvent.click(screen.getByTestId(`button-quick-action-child-${child.id}`));

    expect(screen.getByTestId("mock-session-dialog").textContent).toContain("מטופל בדיקה");
  });

  it("sends the selected patient to the existing parent-summary flow", () => {
    const { onParentSummary } = renderActions();

    fireEvent.click(screen.getByTestId("button-quick-action-parent-summary"));
    fireEvent.click(screen.getByTestId(`button-quick-action-child-${child.id}`));

    expect(onParentSummary).toHaveBeenCalledWith(child.id);
  });

  it("shows a loading state while the patient list is being fetched", () => {
    renderActions({ children: [], childrenLoading: true });

    fireEvent.click(screen.getByTestId("button-quick-action-iep"));
    expect(screen.getByRole("status").textContent).toContain("טוען את רשימת המטופלים");
  });
});