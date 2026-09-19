// @vitest-environment jsdom

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { invokeApi, showSuccess } = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi }));
vi.mock("@/utils/toast", () => ({ showSuccess, showError: vi.fn() }));

import { AdminEmailDialog } from "@/components/AdminEmailDialog";

const recipients = [
  {
    id: "recipient-a",
    full_name: "מטפלת א",
    email: "a@example.com",
    profession: "ריפוי בעיסוק",
  },
  {
    id: "recipient-b",
    full_name: "מטפל ב",
    email: "b@example.com",
    profession: "קלינאות תקשורת",
  },
];
const templates = [
  {
    id: "template-a",
    name: "עדכון שבועי",
    subject: "נושא שמור",
    content: "תוכן שמור",
  },
];

describe("AdminEmailDialog", () => {
  beforeEach(() => {
    invokeApi.mockImplementation(async (_route: string, body: { action: string }) => {
      if (body.action === "recipients") {
        return { data: { recipients }, error: null };
      }
      if (body.action === "draft") {
        return {
          data: {
            draft: {
              subject: "עדכון שנוצר בעזרת AI",
              body: "שלום,\nזהו תוכן שהוצע לבדיקה.",
            },
          },
          error: null,
        };
      }
      if (body.action === "list_templates") {
        return { data: { templates }, error: null };
      }
      return {
        data: {
          success: true,
          sent: 1,
          failed: 0,
          results: [{ id: "recipient-a", full_name: "מטפלת א", email: "a@example.com", sent: true }],
        },
        error: null,
      };
    });
    showSuccess.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("loads individual therapists, sends only their ids, and confirms success", async () => {
    render(<AdminEmailDialog />);
    fireEvent.click(screen.getByRole("button", { name: "שליחת אימייל" }));

    await waitFor(() => {
      expect(screen.getByText("מטפלת א")).toBeTruthy();
      expect(screen.getByText("מטפל ב")).toBeTruthy();
    });

    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    fireEvent.change(screen.getByLabelText("נושא"), {
      target: { value: "עדכון למטפלים" },
    });
    fireEvent.change(screen.getByLabelText("תוכן האימייל"), {
      target: { value: "זהו תוכן טקסטואלי." },
    });
    fireEvent.click(screen.getByRole("button", { name: "שליחה ל־1" }));

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith("admin/email-messages", {
        action: "send",
        recipient_ids: ["recipient-a"],
        subject: "עדכון למטפלים",
        content: "זהו תוכן טקסטואלי.",
      });
    });
    expect(showSuccess).toHaveBeenCalledWith("האימייל נשלח בהצלחה ל־1 מטפלים.");
  });

  it("keeps the composer open and lists failed recipients after a partial send", async () => {
    invokeApi.mockImplementation(async (_route: string, body: { action: string }) => {
      if (body.action === "recipients") {
        return { data: { recipients }, error: null };
      }
      return {
        data: {
          success: false,
          sent: 1,
          failed: 1,
          results: [
            { id: "recipient-a", full_name: "מטפלת א", email: "a@example.com", sent: true },
            { id: "recipient-b", full_name: "מטפל ב", email: "b@example.com", sent: false },
          ],
        },
        error: null,
      };
    });

    render(<AdminEmailDialog />);
    fireEvent.click(screen.getByRole("button", { name: "שליחת אימייל" }));
    await waitFor(() => expect(screen.getByText("מטפלת א")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "בחר תוצאות" }));
    fireEvent.change(screen.getByLabelText("נושא"), { target: { value: "עדכון" } });
    fireEvent.change(screen.getByLabelText("תוכן האימייל"), { target: { value: "תוכן" } });
    fireEvent.click(screen.getByRole("button", { name: "שליחה ל־2" }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("מטפל ב");
    });
    expect(showSuccess).not.toHaveBeenCalled();
  });

  it("shows an editable AI draft and does not send until the admin applies it", async () => {
    render(<AdminEmailDialog />);
    fireEvent.click(screen.getByRole("button", { name: "שליחת אימייל" }));
    await waitFor(() => expect(screen.getByText("מטפלת א")).toBeTruthy());

    fireEvent.change(screen.getByLabelText("עזרה בניסוח עם AI"), {
      target: { value: "כתבו הודעה קצרה על שינוי בלוח הזמנים" },
    });
    fireEvent.click(screen.getByRole("button", { name: "יצירת טיוטה" }));

    await waitFor(() => expect(screen.getByText("טיוטה שנוצרה")).toBeTruthy());
    expect(invokeApi).toHaveBeenCalledWith("admin/email-messages", {
      action: "draft",
      prompt: "כתבו הודעה קצרה על שינוי בלוח הזמנים",
      language: "hebrew",
      tone: "professional",
    });
    expect((screen.getByLabelText("נושא") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("תוכן האימייל") as HTMLTextAreaElement).value).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "שימוש בטיוטה" }));
    expect((screen.getByLabelText("נושא") as HTMLInputElement).value).toBe(
      "עדכון שנוצר בעזרת AI",
    );
    expect((screen.getByLabelText("תוכן האימייל") as HTMLTextAreaElement).value).toBe(
      "שלום,\nזהו תוכן שהוצע לבדיקה.",
    );
    expect(invokeApi).not.toHaveBeenCalledWith("admin/email-messages", {
      action: "send",
      recipient_ids: expect.anything(),
      subject: expect.anything(),
      content: expect.anything(),
    });
  });

  it("sends the selected language and tone when creating a draft", async () => {
    render(<AdminEmailDialog />);
    fireEvent.click(screen.getByRole("button", { name: "שליחת אימייל" }));
    await waitFor(() => expect(screen.getByText("מטפלת א")).toBeTruthy());

    fireEvent.change(screen.getByLabelText("שפה"), { target: { value: "english" } });
    fireEvent.change(screen.getByLabelText("סגנון כתיבה"), {
      target: { value: "friendly" },
    });
    fireEvent.change(screen.getByLabelText("עזרה בניסוח עם AI"), {
      target: { value: "Write a short meeting update" },
    });
    fireEvent.click(screen.getByRole("button", { name: "יצירת טיוטה" }));

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith("admin/email-messages", {
        action: "draft",
        prompt: "Write a short meeting update",
        language: "english",
        tone: "friendly",
      });
    });
  });

  it("keeps Hebrew and professional as the default draft settings", async () => {
    render(<AdminEmailDialog />);
    fireEvent.click(screen.getByRole("button", { name: "שליחת אימייל" }));
    await waitFor(() => expect(screen.getByText("מטפלת א")).toBeTruthy());

    expect((screen.getByLabelText("שפה") as HTMLSelectElement).value).toBe("hebrew");
    expect((screen.getByLabelText("סגנון כתיבה") as HTMLSelectElement).value).toBe(
      "professional",
    );
  });

  it("fills editable fields from a template without sending an email", async () => {
    render(<AdminEmailDialog />);
    fireEvent.click(screen.getByRole("button", { name: "שליחת אימייל" }));
    await waitFor(() => expect(screen.getByRole("option", { name: "עדכון שבועי" })).toBeTruthy());

    fireEvent.change(screen.getByLabelText("תבניות שמורות"), {
      target: { value: "template-a" },
    });

    expect((screen.getByLabelText("נושא") as HTMLInputElement).value).toBe("נושא שמור");
    expect((screen.getByLabelText("תוכן האימייל") as HTMLTextAreaElement).value).toBe("תוכן שמור");
    expect(invokeApi).not.toHaveBeenCalledWith("admin/email-messages", {
      action: "send",
      recipient_ids: expect.anything(),
      subject: expect.anything(),
      content: expect.anything(),
    });
  });

  it("saves edits and deletes a selected template explicitly", async () => {
    vi.stubGlobal("confirm", vi.fn(() => true));
    render(<AdminEmailDialog />);
    fireEvent.click(screen.getByRole("button", { name: "שליחת אימייל" }));
    await waitFor(() => expect(screen.getByRole("option", { name: "עדכון שבועי" })).toBeTruthy());
    fireEvent.change(screen.getByLabelText("תבניות שמורות"), {
      target: { value: "template-a" },
    });
    fireEvent.click(screen.getByRole("button", { name: "עריכת תבנית" }));
    fireEvent.change(screen.getByLabelText("שם התבנית"), {
      target: { value: "עדכון שבועי חדש" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמירת שינויים" }));

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith("admin/email-messages", {
        action: "update_template",
        id: "template-a",
        name: "עדכון שבועי חדש",
        subject: "נושא שמור",
        content: "תוכן שמור",
      });
    });

    fireEvent.click(screen.getByRole("button", { name: "מחיקה" }));
    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith("admin/email-messages", {
        action: "delete_template",
        id: "template-a",
      });
    });
  });
});