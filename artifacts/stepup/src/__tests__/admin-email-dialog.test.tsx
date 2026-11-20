// @vitest-environment jsdom

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
describe("AdminEmailDialog", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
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
      if (body.action === "preview") {
        return {
          data: {
            eligible_count: 1,
            html: '<img src="https://stepupapp.co/favicon.png" alt="STEPUP logo"><a href="https://wa.me/972549397798">WhatsApp</a><a href="https://stepupapp.co/email-unsubscribe#token=preview">להסרה מרשימת העדכונים</a>',
          },
          error: null,
        };
      }
      if (body.action === "campaign_history") {
        return { data: { campaigns: [] }, error: null };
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

    fireEvent.click(screen.getByRole("checkbox", { name: /a@example\.com/ }));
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
        campaign_type: "direct",
        recipient_ids: ["recipient-a"],
        subject: "עדכון למטפלים",
        content: "זהו תוכן טקסטואלי.",
      });
    });
    expect(showSuccess).toHaveBeenCalledWith("האימייל נשלח בהצלחה ל־1 מטפלים.");
  });

  it("selects all visible search results without selecting hidden recipients", async () => {
    render(<AdminEmailDialog />);
    fireEvent.click(screen.getByRole("button", { name: "שליחת אימייל" }));
    await waitFor(() => expect(screen.getByText("מטפלת א")).toBeTruthy());

    fireEvent.change(screen.getByLabelText("נמענים"), {
      target: { value: "b@example.com" },
    });
    expect(screen.getByText("הסימון חל רק על הנמענים שמופיעים בתוצאות החיפוש.")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("checkbox", { name: "סמן את כל הנמענים המוצגים" }),
    );
    expect(screen.getByText("נבחרו 1")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("נמענים"), { target: { value: "" } });
    expect(screen.getByText("נבחרו 1")).toBeTruthy();
  });

  it("loads only opted-in recipients and marks the send as a marketing campaign", async () => {
    const optedInRecipient = recipients[0];
    invokeApi.mockImplementation(async (_route: string, body: { action: string }) => {
      if (body.action === "recipients") {
        return { data: { recipients }, error: null };
      }
      if (body.action === "marketing_recipients") {
        return { data: { recipients: [optedInRecipient], subscribed_count: 1 }, error: null };
      }
      if (body.action === "preview") {
        return {
          data: {
            eligible_count: 1,
            html: '<img src="https://stepupapp.co/favicon.png" alt="STEPUP logo"><a href="https://wa.me/972549397798">WhatsApp</a><a href="https://stepupapp.co/email-unsubscribe#token=preview">להסרה מרשימת העדכונים</a>',
          },
          error: null,
        };
      }
      return { data: { success: true, sent: 1, failed: 0, results: [] }, error: null };
    });

    render(<AdminEmailDialog />);
    fireEvent.click(screen.getByRole("button", { name: "שליחת אימייל" }));
    await waitFor(() => expect(screen.getByText("מטפלת א")).toBeTruthy());
    expect(screen.getByAltText("לוגו STEPUP").getAttribute("src")).toContain(
      "favicon.png",
    );
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: /שליחת עדכון שיווקי — רק למי שבחרו לקבל עדכונים/,
      }),
    );

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith("admin/email-messages", {
        action: "marketing_recipients",
      });
      expect(screen.getByText("מטפלת א")).toBeTruthy();
      expect(screen.queryByText("מטפל ב")).toBeNull();
    });
    expect((screen.getByLabelText("נושא") as HTMLInputElement).value).toBe(
      "עדכונים חדשים ב-STEPUP: תמיכה מלאה בתח״י, תל״א משותפת ותפקיד גננת",
    );
    expect(screen.getByTestId("admin-email-preview-frame")).toBeTruthy();

    fireEvent.click(
      screen.getByRole("checkbox", { name: "סמן את כל הנמענים המוצגים" }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("campaign-recipient-count").textContent).toContain(
        "יישלח ל־1 משתמשים",
      );
      expect(screen.getByTestId("admin-email-preview-frame").getAttribute("srcdoc")).toContain(
        "STEPUP logo",
      );
    });
    fireEvent.click(screen.getByRole("button", { name: "שליחת עדכון ל־1" }));
    expect(screen.getByText("לאשר שליחת עדכון שיווקי?")).toBeTruthy();
    expect(screen.getByText(/בדקו את התוכן ואת התצוגה המקדימה/)).toBeTruthy();
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: /בדקתי את הנוסח ואת רשימת הנמענים/,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "אישור ושליחה" }));

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith("admin/email-messages", expect.objectContaining({
        action: "send",
        campaign_type: "marketing",
        marketing_confirmed: true,
        recipient_ids: ["recipient-a"],
        campaign_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        subject: "עדכונים חדשים ב-STEPUP: תמיכה מלאה בתח״י, תל״א משותפת ותפקיד גננת",
        content: expect.stringContaining("תוכנית חינוכית יחידנית"),
      }));
    });
  });

  it("allows a single admin-only test email and includes the app logo in preview", async () => {
    render(<AdminEmailDialog />);
    fireEvent.click(screen.getByRole("button", { name: "שליחת אימייל" }));
    await waitFor(() => expect(screen.getByText("מטפלת א")).toBeTruthy());
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: /שליחת עדכון שיווקי — רק למי שבחרו לקבל עדכונים/,
      }),
    );

    await waitFor(() => expect(screen.getByTestId("eligible-marketing-count")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "שליחת מייל בדיקה אליי" }));

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith("admin/email-messages", {
        action: "send_test",
        subject: "עדכונים חדשים ב-STEPUP: תמיכה מלאה בתח״י, תל״א משותפת ותפקיד גננת",
        content: expect.stringContaining("תוכנית חינוכית יחידנית"),
      });
    });
  });

  it("shows provider failure reasons and retries only failed recipients", async () => {
    let sendAttempts = 0;
    invokeApi.mockImplementation(async (_route: string, body: { action: string }) => {
      if (body.action === "recipients") {
        return { data: { recipients }, error: null };
      }
      if (body.action === "send") {
        sendAttempts += 1;
        if (sendAttempts === 1) {
          return {
            data: {
              success: false,
              sent: 1,
              failed: 1,
              campaign_type: "direct",
              results: [
                { id: "recipient-a", full_name: "מטפלת א", email: "a@example.com", sent: true },
                {
                  id: "recipient-b",
                  full_name: "מטפל ב",
                  email: "b@example.com",
                  sent: false,
                  error: "rate_limited",
                },
              ],
            },
            error: null,
          };
        }
        return {
          data: {
            success: true,
            sent: 1,
            failed: 0,
            campaign_type: "direct",
            results: [
              { id: "recipient-b", full_name: "מטפל ב", email: "b@example.com", sent: true },
            ],
          },
          error: null,
        };
      }
      return {
        data: {
          success: true,
          sent: 1,
          failed: 0,
          results: [],
        },
        error: null,
      };
    });

    render(<AdminEmailDialog />);
    fireEvent.click(screen.getByRole("button", { name: "שליחת אימייל" }));
    await waitFor(() => expect(screen.getByText("מטפלת א")).toBeTruthy());
    fireEvent.click(
      screen.getByRole("checkbox", { name: "סמן את כל הנמענים המוצגים" }),
    );
    fireEvent.change(screen.getByLabelText("נושא"), { target: { value: "עדכון" } });
    fireEvent.change(screen.getByLabelText("תוכן האימייל"), { target: { value: "תוכן" } });
    fireEvent.click(screen.getByRole("button", { name: "שליחה ל־2" }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("מטפל ב");
      expect(screen.getByRole("alert").textContent).toContain(
        "ספק המייל הגביל זמנית את קצב השליחה",
      );
    });
    expect(showSuccess).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole("button", { name: "שליחה מחדש ל־1 שנכשלו בלבד" }),
    );
    await waitFor(() => {
      expect(invokeApi).toHaveBeenLastCalledWith("admin/email-messages", {
        action: "send",
        campaign_type: "direct",
        recipient_ids: ["recipient-b"],
        subject: "עדכון",
        content: "תוכן",
      });
      expect(showSuccess).toHaveBeenCalledWith(
        "השליחה הושלמה: נשלחו מחדש 1 אימיילים, ובסך הכול 2 מתוך 2.",
      );
    });
    expect(sendAttempts).toBe(2);
  });

  it("shows an editable AI draft and does not send until the admin applies it", async () => {
    render(<AdminEmailDialog />);
    fireEvent.click(screen.getByRole("button", { name: "שליחת אימייל" }));
    await waitFor(() => expect(screen.getByText("מטפלת א")).toBeTruthy());

    fireEvent.change(screen.getByLabelText("עזרה בניסוח עם AI"), {
      target: { value: "כתבו הודעה קצרה על שינוי בלוח הזמנים" },
    });
    fireEvent.click(screen.getByRole("button", { name: "יצירת טיוטה" }));

    await waitFor(() => expect(screen.getByText("טיוטה מוכנה לעריכה")).toBeTruthy());
    expect(invokeApi).toHaveBeenCalledWith("admin/email-messages", {
      action: "draft",
      prompt: "כתבו הודעה קצרה על שינוי בלוח הזמנים",
      language: "hebrew",
      tone: "professional",
    });
    expect((screen.getByLabelText("נושא") as HTMLInputElement).value).toBe(
      "ברוכים הבאים ל-STEPUP",
    );
    expect((screen.getByLabelText("תוכן האימייל") as HTMLTextAreaElement).value).toContain(
      "שמחים להזמין אתכם להשתמש ב-STEPUP",
    );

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

  it("previews the current subject and content without rendering message HTML", async () => {
    render(<AdminEmailDialog />);
    fireEvent.click(screen.getByRole("button", { name: "שליחת אימייל" }));
    await waitFor(() => expect(screen.getByText("מטפלת א")).toBeTruthy());

    const preview = screen.getByTestId("admin-email-preview");
    expect(within(preview).getByText("ברוכים הבאים ל-STEPUP")).toBeTruthy();
    expect(preview.textContent).toContain("לנהל את העבודה המקצועית בצורה מסודרת");
    expect(preview.textContent).toContain("STEPUP");
    expect(preview.textContent).not.toContain("StepUp");
    const banner = preview.querySelector("div[dir='rtl'][lang='he']");
    expect(banner?.getAttribute("style")).toContain("overflow-wrap: break-word");

    fireEvent.change(screen.getByLabelText("תוכן האימייל"), {
      target: { value: "1. סעיף ראשון" },
    });
    const sectionHeading = preview.querySelector("h3");
    expect(sectionHeading?.getAttribute("dir")).toBe("rtl");
    expect(sectionHeading?.style.textAlign).toBe("right");
    expect(sectionHeading?.textContent).toContain("1. סעיף ראשון");

    const unsafeContent = '<img src="x" onerror="alert(1)">טקסט בטוח';
    fireEvent.change(screen.getByLabelText("נושא"), {
      target: { value: "נושא מעודכן" },
    });
    fireEvent.change(screen.getByLabelText("תוכן האימייל"), {
      target: { value: unsafeContent },
    });

    expect(within(preview).getByText("נושא מעודכן")).toBeTruthy();
    expect(preview.textContent).toContain(unsafeContent);
    expect(preview.querySelector("img")?.getAttribute("src")).toContain("favicon.png");
    expect(preview.querySelector("script")).toBeNull();
  });

  it("does not load or show saved email templates", async () => {
    render(<AdminEmailDialog />);
    fireEvent.click(screen.getByRole("button", { name: "שליחת אימייל" }));

    await waitFor(() => expect(screen.getByText("מטפלת א")).toBeTruthy());
    expect(screen.queryByText("תבניות שמורות")).toBeNull();
    expect(invokeApi).not.toHaveBeenCalledWith("admin/email-messages", {
      action: "list_templates",
    });
  });

  it("shows prior campaign status and counters without recipient identifiers", async () => {
    invokeApi.mockImplementation(async (_route: string, body: { action: string }) => {
      if (body.action === "recipients") {
        return { data: { recipients }, error: null };
      }
      if (body.action === "campaign_history") {
        return {
          data: {
            campaigns: [
              {
                subject: "עדכון חשוב",
                status: "partial",
                recipient_count: 12,
                sent_count: 9,
                skipped_count: 1,
                failed_count: 2,
                failure_codes: {
                  provider_unavailable: 1,
                  rate_limited: 1,
                  possibly_sensitive_provider_message: 4,
                },
                created_at: "2026-11-20T10:00:00.000Z",
                updated_at: "2026-11-20T10:02:00.000Z",
              },
            ],
          },
          error: null,
        };
      }
      return { data: { campaigns: [] }, error: null };
    });

    render(<AdminEmailDialog />);
    fireEvent.click(screen.getByRole("button", { name: "שליחת אימייל" }));
    fireEvent.click(screen.getByRole("button", { name: "היסטוריית עדכונים" }));

    await waitFor(() => {
      expect(invokeApi).toHaveBeenCalledWith("admin/email-messages", {
        action: "campaign_history",
      });
      expect(screen.getByText("עדכון חשוב")).toBeTruthy();
      expect(screen.getByText("הושלם חלקית")).toBeTruthy();
      expect(screen.getByText("12")).toBeTruthy();
      expect(screen.getByText("9")).toBeTruthy();
      expect(
        within(screen.getByTestId("campaign-history-item")).getAllByText("1"),
      ).toHaveLength(3);
      expect(screen.getByText("2")).toBeTruthy();
      const failureSummary = screen.getByTestId("campaign-failure-summary");
      expect(failureSummary.textContent).toContain("שירות הדיוור לא זמין");
      expect(failureSummary.textContent).toContain("הגבלת קצב שליחה");
      expect(failureSummary.textContent).toContain("סיבות אחרות");
    });
    expect(screen.getByTestId("campaign-history-item").textContent).not.toContain(
      "recipient-a",
    );
    expect(screen.queryByLabelText("נושא")).toBeNull();
  });
});