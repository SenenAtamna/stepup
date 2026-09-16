// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ParentConversationDialog from "@/components/ParentConversationDialog";
import { Child } from "@/lib/models";

const { fromMock, updateMock, eqMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  updateMock: vi.fn(),
  eqMock: vi.fn(),
}));
const invokeSmartContentMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase", () => ({
  supabase: { from: fromMock },
}));

vi.mock("@/utils/toast", () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/smartContent", () => ({
  invokeSmartContent: invokeSmartContentMock,
}));

const child = new Child({
  id: "parent-conversation-child",
  name: "מטופל בדיקה",
  age: 7,
  therapist_id: "parent-conversation-therapist",
  created_at: "2026-01-01T00:00:00.000Z",
  parent_conversation_date: "2026-09-12",
  parent_conversation_method: "in_person",
  parent_conversation_notes: "הוסכם על תרגול בבית.",
});

beforeEach(() => {
  fromMock.mockReturnValue({ update: updateMock });
  updateMock.mockReturnValue({ eq: eqMock });
  eqMock.mockResolvedValue({ error: null });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("parent conversation dialog", () => {
  it("loads existing values, allows changing the method, and saves dedicated fields", async () => {
    render(<ParentConversationDialog child={child} onSuccess={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "שיחת הורים" }));

    expect(screen.getByLabelText("תאריך שיחה")).toHaveProperty("value", "2026-09-12");
    expect(screen.getByLabelText("תוכן השיחה")).toHaveProperty(
      "value",
      "הוסכם על תרגול בבית.",
    );
    expect(screen.getByRole("radio", { name: "פרונטלי" }).getAttribute("data-state")).toBe(
      "checked",
    );

    fireEvent.click(screen.getByRole("radio", { name: "טלפוני" }));
    fireEvent.change(screen.getByLabelText("תוכן השיחה"), {
      target: { value: "סיכמנו על עדכון שבועי." },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמירת שיחה" }));

    await waitFor(() => expect(eqMock).toHaveBeenCalledWith("id", child.id));
    expect(updateMock).toHaveBeenCalledWith({
      parent_conversation_date: "2026-09-12",
      parent_conversation_method: "phone",
      parent_conversation_notes: "סיכמנו על עדכון שבועי.",
    });
  });

  it("clears an existing conversation without touching observation data", async () => {
    render(<ParentConversationDialog child={child} onSuccess={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "שיחת הורים" }));
    fireEvent.click(screen.getByRole("button", { name: "ניקוי תיעוד" }));

    await waitFor(() => expect(eqMock).toHaveBeenCalledWith("id", child.id));
    expect(updateMock).toHaveBeenCalledWith({
      parent_conversation_date: null,
      parent_conversation_method: null,
      parent_conversation_notes: null,
    });
    expect(updateMock.mock.calls[0][0]).not.toHaveProperty("initial_observation");
  });

  it("keeps the form open when saving fails", async () => {
    eqMock.mockResolvedValueOnce({ error: new Error("offline") });
    render(<ParentConversationDialog child={child} onSuccess={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "שיחת הורים" }));
    fireEvent.click(screen.getByRole("button", { name: "שמירת שיחה" }));

    await waitFor(() => expect(screen.getByLabelText("תוכן השיחה")).toBeTruthy());
    expect(screen.getByRole("button", { name: "ביטול" })).toBeTruthy();
  });

  it("polishes the parent conversation before saving", async () => {
    invokeSmartContentMock.mockResolvedValue({
      data: { data: { note: "נוסח מקצועי של שיחת ההורים." } },
      error: null,
    });
    render(<ParentConversationDialog child={child} onSuccess={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "שיחת הורים" }));
    fireEvent.click(screen.getByRole("button", { name: "סדר דיווח מקצועי" }));

    await waitFor(() =>
      expect(screen.getByLabelText("תוכן השיחה")).toHaveProperty(
        "value",
        "נוסח מקצועי של שיחת ההורים.",
      ),
    );
    expect(invokeSmartContentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "session_note_improvement",
        childId: child.id,
      }),
    );
    expect(screen.getByRole("button", { name: "סדר שוב" })).toBeTruthy();
  });
});