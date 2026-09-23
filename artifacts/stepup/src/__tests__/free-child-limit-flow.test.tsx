// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AddChildDialog from "@/components/AddChildDialog";
import DashboardQuickActions from "@/components/DashboardQuickActions";
import { getFreeChildLimitMessage } from "@workspace/stepup-catalog";

const mocks = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  navigate: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

const ACCOUNT_LIMIT_ERROR = getFreeChildLimitMessage();

vi.mock("@/lib/apiClient", () => ({
  invokeApi: mocks.invokeApi,
}));

vi.mock("@/utils/toast", () => ({
  showError: mocks.showError,
  showSuccess: mocks.showSuccess,
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return { ...actual, useNavigate: () => mocks.navigate };
});

function renderDialog(onSuccess = vi.fn()) {
  return {
    onSuccess,
    ...render(
      <MemoryRouter>
        <AddChildDialog onSuccess={onSuccess} />
      </MemoryRouter>,
    ),
  };
}

async function createPatient(name: string) {
  fireEvent.click(screen.getByRole("button", { name: "הוספת מטופל חדש" }));
  const dialog = screen.getByRole("dialog");
  fireEvent.change(screen.getByLabelText("שם המטופל"), {
    target: { value: name },
  });
  fireEvent.change(screen.getByLabelText("גיל"), {
    target: { value: "7" },
  });
  fireEvent.click(screen.getByRole("button", { name: "שמור מטופל" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

describe("free-account patient limit flow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.invokeApi.mockImplementation(async (_route: string, body: { name: string }) => ({
      data: {
        child: { id: `child-${body.name}` },
      },
      error: null,
    }));
  });

  afterEach(() => {
    cleanup();
  });

  it("creates three patients, refreshes the list after each, then shows the fourth error", async () => {
    const onSuccess = vi.fn();
    renderDialog(onSuccess);

    await createPatient("מטופל 1");
    await createPatient("מטופל 2");
    await createPatient("מטופל 3");

    expect(onSuccess).toHaveBeenCalledTimes(3);
    expect(mocks.invokeApi).toHaveBeenCalledTimes(3);
    expect(mocks.navigate).toHaveBeenCalledTimes(3);

    mocks.invokeApi.mockResolvedValueOnce({
      data: null,
      error: new Error(ACCOUNT_LIMIT_ERROR),
    });
    fireEvent.click(screen.getByRole("button", { name: "הוספת מטופל חדש" }));
    fireEvent.change(screen.getByLabelText("שם המטופל"), {
      target: { value: "מטופל 4" },
    });
    fireEvent.change(screen.getByLabelText("גיל"), {
      target: { value: "7" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמור מטופל" }));

    await waitFor(() => {
      expect(mocks.showError).toHaveBeenCalledWith(ACCOUNT_LIMIT_ERROR);
    });
    expect(onSuccess).toHaveBeenCalledTimes(3);
    expect(mocks.navigate).toHaveBeenCalledTimes(3);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("disables creation after a refreshed three-patient list", () => {
    const onSuccess = vi.fn();
    render(
      <MemoryRouter>
        <AddChildDialog onSuccess={onSuccess} disabled />
      </MemoryRouter>,
    );

    const addButton = screen.getByRole("button", { name: "הוספת מטופל חדש" });
    expect((addButton as HTMLButtonElement).disabled).toBe(true);
  });

  it("can keep the therapist in the shortcut flow after creation", async () => {
    const onSuccess = vi.fn();
    render(
      <MemoryRouter>
        <AddChildDialog onSuccess={onSuccess} navigateOnSuccess={false} />
      </MemoryRouter>,
    );

    await createPatient("מטופל מתוך קיצור דרך");

    expect(onSuccess).toHaveBeenCalledWith("child-מטופל מתוך קיצור דרך");
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("keeps inline creation hidden in every empty shortcut after a limited-list refresh", () => {
    const renderLimitedShortcuts = () => {
      const onChildAdded = vi.fn();
      const view = render(
        <MemoryRouter>
          <DashboardQuickActions
            children={[]}
            childrenLoading
            addChildDisabled={false}
            onChildAdded={onChildAdded}
            onParentSummary={vi.fn()}
            onDocumentationSuccess={vi.fn()}
            onOpenChild={vi.fn()}
          />
        </MemoryRouter>,
      );

      view.rerender(
        <MemoryRouter>
          <DashboardQuickActions
            children={[]}
            childrenLoading={false}
            addChildDisabled
            onChildAdded={onChildAdded}
            onParentSummary={vi.fn()}
            onDocumentationSuccess={vi.fn()}
            onOpenChild={vi.fn()}
          />
        </MemoryRouter>,
      );
    };

    const assertPickerHasNoCreateAction = (openPicker: () => void) => {
      renderLimitedShortcuts();
      openPicker();
      expect(screen.getByTestId("empty-quick-action-children")).toBeTruthy();
      expect(screen.queryByTestId("button-quick-action-add-patient-empty")).toBeNull();
      cleanup();
    };

    assertPickerHasNoCreateAction(() => {
      fireEvent.click(screen.getByTestId("button-quick-action-iep"));
    });
    assertPickerHasNoCreateAction(() => {
      fireEvent.click(screen.getByTestId("button-quick-action-parent-summary"));
    });
    assertPickerHasNoCreateAction(() => {
      fireEvent.click(screen.getByTestId("button-quick-action-documentation"));
      fireEvent.click(screen.getByTestId("button-quick-document-type-session"));
    });

    expect(mocks.invokeApi).not.toHaveBeenCalled();
  });
});