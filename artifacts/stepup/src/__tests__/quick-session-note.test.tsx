// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const {
  mockAuthGetUser,
  mockChildrenUpdate,
  mockFrom,
  mockSessionInsert,
  mockShowError,
  mockOnSuccess,
} = vi.hoisted(() => ({
  mockAuthGetUser: vi.fn(),
  mockChildrenUpdate: vi.fn(),
  mockFrom: vi.fn(),
  mockSessionInsert: vi.fn(),
  mockShowError: vi.fn(),
  mockOnSuccess: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: { getUser: mockAuthGetUser },
    from: mockFrom,
  },
}));

vi.mock("@/utils/toast", () => ({
  showError: mockShowError,
  showSuccess: vi.fn(),
}));

import QuickSessionLog from "@/components/QuickSessionLog";

const CHILD_ID = "quick-session-note-child";

function renderQuickSession() {
  return render(
    <QuickSessionLog
      childId={CHILD_ID}
      childName="ילד בדיקה"
      agreedGoals={[{ id: "goal-1", description: "יבקש עזרה בזמן פעילות" }]}
      onSuccess={mockOnSuccess}
      open
      onOpenChange={vi.fn()}
    />,
  );
}

describe("quick-session optional note", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthGetUser.mockResolvedValue({ data: { user: { id: "therapist-1" } }, error: null });
    mockSessionInsert.mockResolvedValue({ data: null, error: null });
    mockChildrenUpdate.mockReturnValue({
      eq: vi.fn(() => ({
        select: vi.fn(() => ({
          maybeSingle: vi.fn(async () => ({ data: { id: CHILD_ID }, error: null })),
        })),
      })),
    });
    mockFrom.mockImplementation((table: string) => {
      if (table === "sessions") return { insert: mockSessionInsert };
      if (table === "children") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(async () => ({ data: { yearly_goals: [] }, error: null })),
            })),
          })),
          update: mockChildrenUpdate,
        };
      }
      throw new Error(`unexpected table: ${table}`);
    });
    vi.stubGlobal("crypto", { randomUUID: () => "session-note-test" });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("keeps manual note entry available and saves the text with the session", async () => {
    renderQuickSession();
    expect(screen.queryByTestId("button-quick-session-voice")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /יבקש עזרה בזמן פעילות/ }));
    const note = screen.getByTestId("textarea-quick-session-note") as HTMLTextAreaElement;
    fireEvent.change(note, { target: { value: "הילד ביקש עזרה במהלך המשחק" } });
    fireEvent.click(screen.getByRole("button", { name: /שמור מפגש/ }));

    await waitFor(() => expect(mockSessionInsert).toHaveBeenCalledTimes(1));
    expect(mockSessionInsert.mock.calls[0][0].observations).toContain("הילד ביקש עזרה במהלך המשחק");
    expect(mockOnSuccess).toHaveBeenCalledTimes(1);
  });

  it("allows saving without filling the optional note", async () => {
    renderQuickSession();
    fireEvent.click(screen.getByRole("button", { name: /יבקש עזרה בזמן פעילות/ }));
    expect((screen.getByTestId("textarea-quick-session-note") as HTMLTextAreaElement).value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: /שמור מפגש/ }));

    await waitFor(() => expect(mockSessionInsert).toHaveBeenCalledTimes(1));
    expect(mockShowError).not.toHaveBeenCalled();
    expect(mockOnSuccess).toHaveBeenCalledTimes(1);
  });

  it("saves a quick session without a selected goal or an assessed rating", async () => {
    renderQuickSession();
    fireEvent.change(screen.getByTestId("textarea-quick-session-note"), {
      target: { value: "תיעוד קצר בלי בחירת מטרה." },
    });
    fireEvent.click(screen.getByRole("button", { name: /שמור מפגש/ }));

    await waitFor(() => expect(mockSessionInsert).toHaveBeenCalledTimes(1));
    expect(mockSessionInsert.mock.calls[0][0].observations).toBe("תיעוד קצר בלי בחירת מטרה.");
    expect(mockChildrenUpdate).not.toHaveBeenCalled();
    expect(mockShowError).not.toHaveBeenCalled();
  });
});
