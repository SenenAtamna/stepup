// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SystemMessagesPage from "@/pages/SystemMessagesPage";
import { SystemMessageBell } from "@/components/SystemMessageBell";
import { useTherapistSystemMessages } from "@/hooks/use-therapist-system-messages";

vi.mock("@/hooks/use-therapist-system-messages", () => ({
  useTherapistSystemMessages: vi.fn(),
}));

const mockMarkAsRead = vi.fn();
const mockRefetch = vi.fn();
const sampleMessage = {
  id: "msg-01",
  title: "עדכון חשוב לצוות",
  content: "יש לעדכן את תוכנית העבודה לקראת הפגישה הקרובה.",
  target_type: "all",
  target_id: null,
  is_urgent: true,
  created_at: "2025-02-10T09:30:00.000Z",
  is_read: false,
};

function setHook(values: Partial<ReturnType<typeof useTherapistSystemMessages>> = {}) {
  vi.mocked(useTherapistSystemMessages).mockReturnValue({
    userId: "therapist-test",
    messages: [sampleMessage],
    unreadCount: 1,
    loading: false,
    error: null,
    refetch: mockRefetch,
    markAsRead: mockMarkAsRead,
    markingMessageId: null,
    ...values,
  });
}

describe("הודעות מערכת למטפלות", () => {
  const originalMatchMedia = Object.getOwnPropertyDescriptor(window, "matchMedia");
  afterEach(() => {
    cleanup();
    if (originalMatchMedia) {
      Object.defineProperty(window, "matchMedia", originalMatchMedia);
    } else {
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: undefined,
      });
    }
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockMarkAsRead.mockResolvedValue(undefined);
    setHook();
  });

  it("מציג הודעה דחופה ומסמן אותה כנקראה עם משוב מיידי", async () => {
    render(<SystemMessagesPage />);
    const pageReminder = screen.getByTestId("pwa-reminder-system-messages-page");
    expect(pageReminder.textContent).toContain(
      "כדי להקל על העבודה שלכם ובלי לחפש את StepUp בכל פעם מחדש",
    );
    expect(pageReminder.textContent).toContain(
      "הוסיפו את האפליקציה למסך הבית בנייד",
    );
    expect(screen.getByTestId("badge-urgent-msg-01").textContent).toContain("הודעה דחופה");
    expect(screen.getByTestId("text-message-content-msg-01").textContent).toContain("תוכנית העבודה");

    fireEvent.click(screen.getByTestId("button-mark-read-msg-01"));
    expect(screen.getByTestId("status-read-msg-01").textContent).toContain("נקראה");
    expect(mockMarkAsRead).toHaveBeenCalledWith("msg-01");
    await waitFor(() => expect(screen.getByTestId("status-unread-count").textContent).toContain("הכול נקרא"));
  });

  it("מציג מצב שגיאה ומאפשר ניסיון טעינה מחדש", () => {
    setHook({ error: "לא ניתן לטעון את הודעות המערכת כרגע. אפשר לנסות שוב." });
    render(<SystemMessagesPage />);
    fireEvent.click(screen.getByTestId("button-retry-messages"));
    expect(mockRefetch).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("state-error")).toBeTruthy();
  });

  it("מציג את מונה ההודעות בפעמון ומאפשר סימון כנקראה", async () => {
    render(
      <MemoryRouter>
        <SystemMessageBell compact />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("badge-system-message-count").textContent).toContain("1");
    fireEvent.click(screen.getByTestId("button-system-message-bell"));
    const bellReminder = await screen.findByTestId("pwa-reminder-system-message-bell");
    expect(bellReminder.textContent).toContain(
      "כדי להקל על העבודה שלכם ובלי לחפש את StepUp בכל פעם מחדש",
    );
    fireEvent.click(await screen.findByTestId("button-bell-mark-read-msg-01"));
    expect(mockMarkAsRead).toHaveBeenCalledWith("msg-01");
    await waitFor(() => expect(screen.queryByTestId("button-bell-mark-read-msg-01")).toBeNull());
  });

  it("מציג מצב ריק בתיבת ההודעות", () => {
    setHook({ messages: [], unreadCount: 0 });
    render(
      <MemoryRouter>
        <SystemMessageBell />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByTestId("button-system-message-bell"));
    expect(screen.getByTestId("bell-state-empty").textContent).toContain("אין הודעות כרגע");
    expect(screen.getByTestId("pwa-reminder-system-message-bell")).toBeTruthy();
  });

  it("מסתיר את התזכורת במסכי ההודעות כשהאפליקציה במצב standalone", () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn(() => ({ matches: true })),
    });
    render(<SystemMessagesPage />);
    expect(screen.queryByTestId("pwa-reminder-system-messages-page")).toBeNull();

    cleanup();
    render(
      <MemoryRouter>
        <SystemMessageBell compact />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByTestId("button-system-message-bell"));
    expect(screen.queryByTestId("pwa-reminder-system-message-bell")).toBeNull();
  });
});
