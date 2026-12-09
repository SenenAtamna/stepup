// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import DashboardQuickActions from "@/components/DashboardQuickActions";
import { Child } from "@/lib/models";

vi.mock("@/components/AddChildDialog", () => ({
  default: ({
    trigger,
    onSuccess,
    navigateOnSuccess,
  }: {
    trigger: React.ReactNode;
    onSuccess?: (childId: string) => void | Promise<void>;
    navigateOnSuccess?: boolean;
  }) => (
    <>
      {trigger}
      {onSuccess && navigateOnSuccess === false ? (
        <button type="button" data-testid="mock-add-child-success" onClick={() => void onSuccess("new-quick-actions-child")}>
          mock add child
        </button>
      ) : null}
    </>
  ),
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

const addedChild = new Child({
  id: "new-quick-actions-child",
  name: "מטופל חדש",
  age: 6,
  therapist_id: "quick-actions-therapist",
  created_at: "2026-01-02T00:00:00.000Z",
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
      "עדכון הורים",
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
    const { onParentSummary } = renderActions({
      documentedSessionCounts: new Map([[child.id, 3]]),
    });

    fireEvent.click(screen.getByTestId("button-quick-action-parent-summary"));
    fireEvent.click(screen.getByTestId(`button-quick-action-child-${child.id}`));

    expect(onParentSummary).toHaveBeenCalledWith(child.id);
  });

  it("blocks parent summaries until a documented session exists", () => {
    renderActions({ documentedSessionCounts: new Map([[child.id, 0]]) });

    fireEvent.click(screen.getByTestId("button-quick-action-parent-summary"));

    expect(screen.getByTestId(`button-quick-action-child-${child.id}`).hasAttribute("disabled")).toBe(true);
    expect(screen.getByText(/נדרש מפגש מתועד/)).toBeTruthy();
  });

  it("resumes the parent-summary flow with a patient added from an empty picker", async () => {
    const onChildAdded = vi.fn();
    const onParentSummary = vi.fn();
    const { rerender } = renderActions({
      children: [],
      onChildAdded,
      onParentSummary,
    });

    fireEvent.click(screen.getByTestId("button-quick-action-parent-summary"));
    fireEvent.click(screen.getByTestId("button-quick-action-add-patient-empty"));
    fireEvent.click(screen.getByTestId("mock-add-child-success"));
    await waitFor(() => expect(onChildAdded).toHaveBeenCalledTimes(1));

    rerender(
      <DashboardQuickActions
        children={[addedChild]}
        onChildAdded={onChildAdded}
        onParentSummary={onParentSummary}
        onDocumentationSuccess={vi.fn()}
        onOpenChild={vi.fn()}
      />,
    );

    expect(onParentSummary).toHaveBeenCalledWith(addedChild.id);
  });

  it.each([
    {
      type: "session",
      typeButton: "button-quick-document-type-session",
      dialog: "mock-session-dialog",
      text: "מפגש עבור",
    },
    {
      type: "observation",
      typeButton: "button-quick-document-type-observation",
      dialog: "mock-observation-dialog",
      text: "תצפית עבור",
    },
    {
      type: "parent-conversation",
      typeButton: "button-quick-document-type-parent-conversation",
      dialog: "mock-parent-conversation-dialog",
      text: "שיחה עבור",
    },
  ])("resumes $type documentation with a patient added from an empty picker", async ({
    typeButton,
    dialog,
    text,
  }) => {
    const onChildAdded = vi.fn();
    const { rerender } = renderActions({
      children: [],
      onChildAdded,
    });

    fireEvent.click(screen.getByTestId("button-quick-action-documentation"));
    fireEvent.click(screen.getByTestId(typeButton));
    fireEvent.click(screen.getByTestId("button-quick-action-add-patient-empty"));
    fireEvent.click(screen.getByTestId("mock-add-child-success"));
    await waitFor(() => expect(onChildAdded).toHaveBeenCalledTimes(1));

    rerender(
      <DashboardQuickActions
        children={[addedChild]}
        onChildAdded={onChildAdded}
        onParentSummary={vi.fn()}
        onDocumentationSuccess={vi.fn()}
        onOpenChild={vi.fn()}
      />,
    );

    expect(screen.getByTestId(dialog).textContent).toContain(`${text} ${addedChild.name}`);
  });

  it("shows a loading state while the patient list is being fetched", () => {
    renderActions({ children: [], childrenLoading: true });

    fireEvent.click(screen.getByTestId("button-quick-action-iep"));
    expect(screen.getByRole("status").textContent).toContain("טוען את רשימת המטופלים");
  });

  it("keeps the picker open with a Hebrew recovery state and retries the patient list", async () => {
    const onRetryChildren = vi.fn();
    const { rerender } = renderActions({
      children: [],
      childrenError: new Error("temporary request failure"),
      onRetryChildren,
    });

    fireEvent.click(screen.getByTestId("button-quick-action-parent-summary"));

    expect(screen.getByTestId("error-quick-action-children").textContent).toContain(
      "לא הצלחנו לטעון את רשימת המטופלים",
    );
    fireEvent.click(screen.getByTestId("button-quick-action-retry-children"));
    expect(onRetryChildren).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("input-quick-action-child-search")).toBeTruthy();

    rerender(
      <DashboardQuickActions
        children={[child]}
        childrenError={undefined}
        onRetryChildren={onRetryChildren}
        onChildAdded={vi.fn()}
        onParentSummary={vi.fn()}
        onDocumentationSuccess={vi.fn()}
        onOpenChild={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId(`button-quick-action-child-${child.id}`)).toBeTruthy();
    });
    expect(screen.queryByTestId("error-quick-action-children")).toBeNull();
  });

  it("offers inline patient creation from an empty picker and resumes the תל״א shortcut", async () => {
    const onChildAdded = vi.fn();
    const { rerender, onOpenChild } = renderActions({
      children: [],
      onChildAdded,
    });

    fireEvent.click(screen.getByTestId("button-quick-action-iep"));
    expect(screen.getByTestId("empty-quick-action-children").textContent).toContain(
      "צריך להוסיף מטופל/ת",
    );
    fireEvent.click(screen.getByTestId("button-quick-action-add-patient-empty"));
    fireEvent.click(screen.getByTestId("mock-add-child-success"));
    await waitFor(() => expect(onChildAdded).toHaveBeenCalledTimes(1));

    rerender(
      <DashboardQuickActions
        children={[addedChild]}
        onChildAdded={onChildAdded}
        onParentSummary={vi.fn()}
        onDocumentationSuccess={vi.fn()}
        onOpenChild={onOpenChild}
      />,
    );

    expect(onChildAdded).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("button-quick-action-new-iep")).toBeTruthy();
    fireEvent.click(screen.getByTestId("button-quick-action-new-iep"));
    expect(onOpenChild).toHaveBeenCalledWith(addedChild.id, "?action=iep");
  });

  it("does not offer inline creation when the account limit is reached", () => {
    renderActions({ children: [], addChildDisabled: true });

    fireEvent.click(screen.getByTestId("button-quick-action-parent-summary"));
    expect(screen.getByTestId("empty-quick-action-children").textContent).toContain(
      "צריך להוסיף מטופל/ת",
    );
    expect(screen.queryByTestId("button-quick-action-add-patient-empty")).toBeNull();
  });

  it("keeps the dashboard add action and empty pickers aligned after a configured-limit refresh", () => {
    const configuredPatientLimit = 5;
    const refreshedChildren = Array.from({ length: configuredPatientLimit - 1 }, (_, index) =>
      new Child({
        id: `configured-limit-child-${index + 1}`,
        name: `מטופל מוגדר ${index + 1}`,
        age: 7,
        therapist_id: "quick-actions-therapist",
        created_at: `2026-01-${String(index + 3).padStart(2, "0")}T00:00:00.000Z`,
      }),
    );
    const { rerender } = renderActions({
      children: [],
      childrenLoading: true,
      addChildDisabled: false,
    });

    expect(
      (screen.getByTestId("button-quick-action-add-patient") as HTMLButtonElement).disabled,
    ).toBe(false);

    rerender(
      <DashboardQuickActions
        children={refreshedChildren}
        childrenLoading={false}
        addChildDisabled={refreshedChildren.length >= configuredPatientLimit}
        onChildAdded={vi.fn()}
        onParentSummary={vi.fn()}
        onDocumentationSuccess={vi.fn()}
        onOpenChild={vi.fn()}
      />,
    );

    expect(
      (screen.getByTestId("button-quick-action-add-patient") as HTMLButtonElement).disabled,
    ).toBe(false);

    const changedConfiguredPatientLimit = configuredPatientLimit - 1;
    rerender(
      <DashboardQuickActions
        children={refreshedChildren}
        childrenLoading={false}
        addChildDisabled={refreshedChildren.length >= changedConfiguredPatientLimit}
        onChildAdded={vi.fn()}
        onParentSummary={vi.fn()}
        onDocumentationSuccess={vi.fn()}
        onOpenChild={vi.fn()}
      />,
    );

    expect(
      (screen.getByTestId("button-quick-action-add-patient") as HTMLButtonElement).disabled,
    ).toBe(true);

    const openEmptyPicker = (openPicker: () => void) => {
      openPicker();
      fireEvent.change(screen.getByTestId("input-quick-action-child-search"), {
        target: { value: "מטופל שלא קיים" },
      });
      expect(screen.getByTestId("empty-quick-action-children")).toBeTruthy();
      expect(screen.queryByTestId("button-quick-action-add-patient-empty")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Close" }));
    };

    openEmptyPicker(() => {
      fireEvent.click(screen.getByTestId("button-quick-action-iep"));
    });
    openEmptyPicker(() => {
      fireEvent.click(screen.getByTestId("button-quick-action-parent-summary"));
    });
    openEmptyPicker(() => {
      fireEvent.click(screen.getByTestId("button-quick-action-documentation"));
      fireEvent.click(screen.getByTestId("button-quick-document-type-session"));
    });
  });
});