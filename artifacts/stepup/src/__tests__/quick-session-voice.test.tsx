// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const {
  mockAuthGetUser,
  mockChildrenUpdate,
  mockFrom,
  mockSessionInsert,
  mockShowError,
  mockShowSuccess,
  mockOnSuccess,
} = vi.hoisted(() => ({
  mockAuthGetUser: vi.fn(),
  mockChildrenUpdate: vi.fn(),
  mockFrom: vi.fn(),
  mockSessionInsert: vi.fn(),
  mockShowError: vi.fn(),
  mockShowSuccess: vi.fn(),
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
  showSuccess: mockShowSuccess,
}));

import QuickSessionLog from "@/components/QuickSessionLog";

const CHILD_ID = "voice-child";

class MockSpeechRecognition {
  static latest: MockSpeechRecognition | null = null;
  lang = "";
  continuous = false;
  interimResults = false;
  onstart?: () => void;
  onresult?: (event: { results: Array<Array<{ transcript: string }>> }) => void;
  onerror?: (event: { error: string }) => void;
  onend?: () => void;

  constructor() {
    MockSpeechRecognition.latest = this;
  }

  start() {
    this.onstart?.();
  }

  stop() {
    this.onend?.();
  }
}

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

describe("quick-session voice note", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    MockSpeechRecognition.latest = null;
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
    Object.defineProperty(window, "webkitSpeechRecognition", {
      configurable: true,
      value: MockSpeechRecognition,
    });
    vi.stubGlobal("crypto", { randomUUID: () => "session-voice-test" });
  });

  afterEach(() => {
    cleanup();
    delete (window as Window & { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
    vi.unstubAllGlobals();
  });

  it("shows recording feedback, transcribes Hebrew, and saves the text with the session", async () => {
    renderQuickSession();

    fireEvent.click(screen.getByRole("button", { name: /יבקש עזרה בזמן פעילות/ }));
    fireEvent.click(screen.getByTestId("button-quick-session-voice"));

    expect(await screen.findByTestId("status-voice-recording")).toBeTruthy();
    expect(MockSpeechRecognition.latest?.lang).toBe("he-IL");
    act(() => {
      MockSpeechRecognition.latest?.onresult?.({
        results: [[{ transcript: "ביקש עזרה במהלך המשחק" }]],
      });
    });
    expect((screen.getByTestId("textarea-quick-session-note") as HTMLTextAreaElement).value)
      .toBe("ביקש עזרה במהלך המשחק");

    fireEvent.click(screen.getByRole("button", { name: /מקליט, לחצו לעצירת ההקלטה/ }));
    fireEvent.click(screen.getByRole("button", { name: /שמור מפגש/ }));

    await waitFor(() => expect(mockSessionInsert).toHaveBeenCalledTimes(1));
    expect(mockSessionInsert.mock.calls[0][0].observations).toContain("ביקש עזרה במהלך המשחק");
    expect(mockOnSuccess).toHaveBeenCalledTimes(1);
  });

  it("explains denied microphone permission and keeps typing available", async () => {
    renderQuickSession();

    fireEvent.click(screen.getByTestId("button-quick-session-voice"));
    MockSpeechRecognition.latest?.onerror?.({ error: "not-allowed" });

    expect(mockShowError).toHaveBeenCalledWith(
      "לא ניתנה הרשאה למיקרופון. אפשר להקליד את ההערה במקום.",
    );
    const note = screen.getByTestId("textarea-quick-session-note") as HTMLTextAreaElement;
    fireEvent.change(note, { target: { value: "הקלדה אחרי דחיית הרשאה" } });
    expect(note.value).toBe("הקלדה אחרי דחיית הרשאה");
  });

  it("shows a Hebrew fallback when speech recognition is unsupported", () => {
    delete (window as Window & { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
    renderQuickSession();

    fireEvent.click(screen.getByTestId("button-quick-session-voice"));
    expect(mockShowError).toHaveBeenCalledWith(
      "הקלטה קולית אינה נתמכת בדפדפן זה. אפשר להקליד את ההערה.",
    );

    const note = screen.getByTestId("textarea-quick-session-note") as HTMLTextAreaElement;
    fireEvent.change(note, { target: { value: "אפשר להקליד רגיל" } });
    expect(note.value).toBe("אפשר להקליד רגיל");
  });
});
