// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AdminEmailManager } from "@/components/AdminEmailManager";

const mocks = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
  sendDraftResponses: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi: mocks.invokeApi }));
vi.mock("@/utils/toast", () => ({
  showError: mocks.showError,
  showSuccess: mocks.showSuccess,
}));

const draft = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  subject: "עדכון חדש ב-STEPUP",
  body: "שלום רב,\n\nעדכונים חדשים זמינים ב-STEPUP.",
  status: "draft",
  created_via: "cli",
  campaign_id: null,
  created_at: "2026-11-20T10:00:00.000Z",
  updated_at: "2026-11-20T10:00:00.000Z",
};
const sentDraft = {
  ...draft,
  id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  status: "sent",
  campaign_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  updated_at: "2026-11-21T20:30:45.662Z",
};
const pwaDraft = {
  ...draft,
  id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  subject: "StepUp על מסך הבית שלך בנייד — גישה מהירה בנגיעה אחת בין טיפולים",
  body: "StepUp על מסך הבית שלך בנייד\n\nהמדריך: https://stepupapp.co/install",
  template_key: "pwa_install_invite" as const,
};

const summary = {
  eligible_count: 3,
  eligible_total_count: 3,
  not_sent: {
    no_consent: 2,
    opted_out: 1,
    unverified: 1,
    duplicate: 0,
    invalid_address: 0,
    over_limit: 0,
  },
};
const eligibleRecipients = [
  { id: "11111111-1111-4111-8111-111111111111", full_name: "א.א.", email: "first@example.org" },
  { id: "22222222-2222-4222-8222-222222222222", full_name: "ב.ב.", email: "second@example.org" },
  { id: "33333333-3333-4333-8333-333333333333", full_name: "ג.ג.", email: "third@example.org" },
];
type DraftFixture = Omit<typeof draft, "campaign_id"> & {
  campaign_id: string | null;
  template_key?: "pwa_install_invite" | null;
  selected_recipient_count?: number | null;
};
let draftForApi: DraftFixture | null = draft;
let sentDraftsForApi: typeof sentDraft[] = [];

describe("AdminEmailManager", () => {
  beforeEach(() => {
    mocks.invokeApi.mockReset();
    mocks.showError.mockReset();
    mocks.showSuccess.mockReset();
    mocks.sendDraftResponses.length = 0;
    sessionStorage.clear();
    draftForApi = { ...draft };
    sentDraftsForApi = [];
    mocks.invokeApi.mockImplementation(async (_route: string, body: Record<string, unknown>) => {
      if (body.action === "drafts") {
        return { data: { drafts: draftForApi ? [draftForApi] : [] }, error: null };
      }
      if (body.action === "sent_drafts") {
        return { data: { sent_drafts: sentDraftsForApi }, error: null };
      }
      if (body.action === "marketing_summary") return { data: summary, error: null };
      if (body.action === "marketing_recipients") {
        return { data: { recipients: eligibleRecipients }, error: null };
      }
      if (body.action === "campaign_history") return { data: { campaigns: [] }, error: null };
      if (body.action === "update_draft") {
        const isPwaDraft = body.draft_id === pwaDraft.id;
        return {
          data: {
            draft: {
              ...(isPwaDraft ? pwaDraft : draft),
              subject: body.subject,
              body: body.body,
            },
          },
          error: null,
        };
      }
      if (body.action === "create_draft") {
        return { data: { draft: { ...draft, id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" } }, error: null };
      }
      if (body.action === "pwa_install_invite_draft") {
        draftForApi = { ...pwaDraft, campaign_id: null };
        return { data: { draft: { ...pwaDraft, campaign_id: null } }, error: null };
      }
      if (body.action === "reuse_sent_draft") {
        const copiedDraft = {
          ...sentDraft,
          id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
          status: "draft",
          campaign_id: null,
          created_via: "admin_ui",
        };
        draftForApi = copiedDraft;
        return { data: { draft: copiedDraft }, error: null };
      }
      if (body.action === "preview_draft") return { data: { html: "<html>preview</html>", eligible_count: 3 }, error: null };
      if (body.action === "send_draft") {
        const result = mocks.sendDraftResponses.shift() ?? {
          sent: 2,
          skipped: 1,
          failed: 0,
          failure_codes: {},
          draft_marked_sent: true,
        };
        if (result.draft_marked_sent === true) {
          draftForApi = null;
        } else if (result.draft_released_for_edit === true) {
          draftForApi = { ...draft, campaign_id: null };
        } else {
          draftForApi = {
            ...draft,
            campaign_id: String(body.campaign_id ?? draft.campaign_id),
          };
        }
        return {
          data: result,
          error: null,
        };
      }
      if (body.action === "archive_draft") return { data: { success: true }, error: null };
      return { data: null, error: new Error(`Unexpected action: ${String(body.action)}`) };
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows aggregate eligibility and keeps the individual list inside a selected draft", async () => {
    render(<AdminEmailManager onBack={vi.fn()} />);

    expect(await screen.findByText("סיכום זכאות לדיוור")).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByText("ללא הסכמה פעילה")).toBeTruthy();
    expect(screen.getByText("ביטלו הסכמה")).toBeTruthy();
    expect(screen.getByText("לא מאומתים או לא פעילים")).toBeTruthy();
    expect(
      screen.getByText(/נכללים בשליחה רק משתמשים פעילים ומאומתים שנתנו הסכמה מפורשת ופעילה/),
    ).toBeTruthy();
    expect(screen.getByText(/פרטי קשר יוצגו רק עבור הזכאים/)).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: `בחירת טיוטה ${draft.subject}` })).toBeTruthy();
    expect(screen.queryByText(/@/)).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: `בחירת טיוטה ${draft.subject}` }));
    expect(await screen.findByText("first@example.org")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /AI/i })).toBeNull();
  });

  it("loads a selected draft into the editor and saves its edits", async () => {
    render(<AdminEmailManager onBack={vi.fn()} />);
    const checkbox = await screen.findByRole("checkbox", { name: `בחירת טיוטה ${draft.subject}` });
    fireEvent.click(checkbox);

    const subjectInput = screen.getByRole("textbox", { name: "נושא העדכון" });
    fireEvent.change(subjectInput, { target: { value: "נושא מעודכן STEPUP" } });
    fireEvent.click(screen.getByRole("button", { name: "שמירת שינויים" }));

    await waitFor(() =>
      expect(mocks.invokeApi).toHaveBeenCalledWith(
        "admin/email-messages",
        expect.objectContaining({
          action: "update_draft",
          draft_id: draft.id,
          subject: "נושא מעודכן STEPUP",
        }),
      ),
    );
  });

  it("creates a draft without calling any AI endpoint", async () => {
    render(<AdminEmailManager onBack={vi.fn()} />);
    await screen.findByRole("checkbox", { name: `בחירת טיוטה ${draft.subject}` });
    fireEvent.click(screen.getByRole("button", { name: "טיוטה חדשה" }));
    fireEvent.change(screen.getByRole("textbox", { name: "נושא העדכון" }), {
      target: { value: "עדכון STEPUP" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "תוכן העדכון" }), {
      target: { value: "שלום רב,\n\nעדכון חדש ב-STEPUP." },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמירת טיוטה" }));

    await waitFor(() =>
      expect(mocks.invokeApi).toHaveBeenCalledWith(
        "admin/email-messages",
        expect.objectContaining({ action: "create_draft", subject: "עדכון STEPUP" }),
      ),
    );
    expect(mocks.invokeApi.mock.calls.some(([, body]) => body.action === "draft")).toBe(false);
  });

  it("creates, edits, saves, and previews the PWA invite template in the campaign manager", async () => {
    render(<AdminEmailManager onBack={vi.fn()} />);
    await screen.findByRole("checkbox", { name: `בחירת טיוטה ${draft.subject}` });
    fireEvent.click(screen.getByTestId("button-create-pwa-install-invite-draft"));

    expect(await screen.findByTestId("status-pwa-invite-template")).toBeTruthy();
    const subjectInput = screen.getByRole("textbox", { name: "נושא העדכון" });
    const bodyInput = screen.getByRole("textbox", { name: "תוכן העדכון" });
    expect(subjectInput).toHaveProperty("disabled", false);
    expect(bodyInput).toHaveProperty("disabled", false);
    expect(subjectInput).toHaveProperty("value", pwaDraft.subject);
    expect(bodyInput).toHaveProperty("value", pwaDraft.body);

    fireEvent.change(subjectInput, { target: { value: "הזמנת התקנה ל-STEPUP" } });
    fireEvent.change(bodyInput, {
      target: { value: "שלום רב,\n\nאפשר להתקין את STEPUP כאן: https://stepupapp.co/install" },
    });
    fireEvent.click(screen.getByRole("button", { name: "שמירת שינויים" }));
    await waitFor(() =>
      expect(mocks.invokeApi).toHaveBeenCalledWith(
        "admin/email-messages",
        expect.objectContaining({
          action: "update_draft",
          draft_id: pwaDraft.id,
          subject: "הזמנת התקנה ל-STEPUP",
        }),
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: "תצוגה מקדימה" }));
    await screen.findByTitle("תצוגה מקדימה של מייל STEPUP");

    expect(mocks.invokeApi).toHaveBeenCalledWith("admin/email-messages", {
      action: "pwa_install_invite_draft",
    });
    expect(mocks.invokeApi).toHaveBeenCalledWith(
      "admin/email-messages",
      expect.objectContaining({
        action: "preview_draft",
        email_template: "pwa_install_invite",
        subject: "הזמנת התקנה ל-STEPUP",
      }),
    );
  });

  it("sends the selected PWA template only after the admin reviews and confirms it", async () => {
    render(<AdminEmailManager onBack={vi.fn()} />);
    await screen.findByRole("checkbox", { name: `בחירת טיוטה ${draft.subject}` });
    fireEvent.click(screen.getByTestId("button-create-pwa-install-invite-draft"));
    await screen.findByTestId("status-pwa-invite-template");
    fireEvent.click(screen.getByRole("checkbox", {
      name: `בחירת ${eligibleRecipients[0].full_name}, ${eligibleRecipients[0].email}`,
    }));
    fireEvent.click(screen.getByRole("button", { name: "הכנת שליחה ל־נמען אחד" }));

    const sendButton = screen.getByRole("button", { name: "שליחת העדכון" });
    expect((sendButton as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", {
      name: "בדקתי את התוכן ואת סיכום הנמענים, ואני מאשר/ת את השליחה.",
    }));
    fireEvent.click(sendButton);

    await waitFor(() =>
      expect(mocks.invokeApi).toHaveBeenCalledWith(
        "admin/email-messages",
        expect.objectContaining({
          action: "send_draft",
          draft_id: pwaDraft.id,
          marketing_confirmed: true,
          recipient_ids: [eligibleRecipients[0].id],
          content: pwaDraft.body,
        }),
      ),
    );
  });

  it("copies a sent message into a fresh editable draft without reusing its audience", async () => {
    sentDraftsForApi = [{ ...sentDraft }];
    render(<AdminEmailManager onBack={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", {
      name: `הודעות שנשלחו שאפשר להשתמש בהן שוב (${sentDraftsForApi.length})`,
    }));
    fireEvent.click(screen.getByRole("button", { name: "העתקה לטיוטה חדשה" }));

    expect(await screen.findByRole("textbox", { name: "נושא העדכון" })).toHaveProperty(
      "value",
      sentDraft.subject,
    );
    expect(screen.getByRole("textbox", { name: "תוכן העדכון" })).toHaveProperty(
      "value",
      sentDraft.body,
    );
    expect(mocks.invokeApi).toHaveBeenCalledWith("admin/email-messages", {
      action: "reuse_sent_draft",
      draft_id: sentDraft.id,
    });
    expect(mocks.invokeApi).toHaveBeenCalledWith("admin/email-messages", {
      action: "sent_drafts",
    });
    expect(mocks.showSuccess).toHaveBeenCalledWith(
      "נוצרה טיוטה חדשה לעריכה. ההודעה שכבר נשלחה נשמרה בנפרד.",
    );
  });

  it("requires a separate confirmation and sends the selected draft through the consent-gated action", async () => {
    render(<AdminEmailManager onBack={vi.fn()} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: `בחירת טיוטה ${draft.subject}` }));
    fireEvent.click(screen.getByRole("checkbox", {
      name: `בחירת ${eligibleRecipients[0].full_name}, ${eligibleRecipients[0].email}`,
    }));
    fireEvent.click(screen.getByRole("button", { name: "הכנת שליחה ל־נמען אחד" }));

    const sendButton = screen.getByRole("button", { name: "שליחת העדכון" });
    expect((sendButton as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "בדקתי את התוכן ואת סיכום הנמענים, ואני מאשר/ת את השליחה." }));
    fireEvent.click(sendButton);

    await waitFor(() =>
      expect(mocks.invokeApi).toHaveBeenCalledWith(
        "admin/email-messages",
        expect.objectContaining({
          action: "send_draft",
          draft_id: draft.id,
          marketing_confirmed: true,
          recipient_ids: [eligibleRecipients[0].id],
        }),
      ),
    );
    const sendCall = mocks.invokeApi.mock.calls.find(([, body]) => body.action === "send_draft");
    expect(sendCall?.[1].recipient_ids).toEqual([eligibleRecipients[0].id]);
    expect(await screen.findByLabelText("סיכום השליחה האחרונה")).toBeTruthy();
    expect(screen.getByText("נשלחו")).toBeTruthy();
  });

  it("lets the admin select the exact eligible recipients and review them before sending", async () => {
    mocks.sendDraftResponses.push({
      sent: 1,
      skipped: 0,
      failed: 0,
      failure_codes: {},
      draft_marked_sent: true,
    });
    render(<AdminEmailManager onBack={vi.fn()} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: `בחירת טיוטה ${draft.subject}` }));
    const recipientCheckbox = screen.getByRole("checkbox", {
      name: `בחירת ${eligibleRecipients[1].full_name}, ${eligibleRecipients[1].email}`,
    });
    fireEvent.click(recipientCheckbox);
    expect(screen.getAllByText("second@example.org").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "הכנת שליחה ל־נמען אחד" }));
    expect(await screen.findByText("ההודעה תישלח רק לנמענים המפורטים כאן, לאחר בדיקה חוזרת של הסכמה פעילה:")).toBeTruthy();
    expect(screen.getAllByText("second@example.org").length).toBeGreaterThan(0);
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "בדקתי את התוכן ואת סיכום הנמענים, ואני מאשר/ת את השליחה.",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "שליחת העדכון" }));

    await waitFor(() =>
      expect(mocks.invokeApi).toHaveBeenCalledWith(
        "admin/email-messages",
        expect.objectContaining({
          action: "send_draft",
          draft_id: draft.id,
          recipient_ids: [eligibleRecipients[1].id],
          marketing_confirmed: true,
        }),
      ),
    );
  });

  it("selects only the recipients currently visible after search", async () => {
    render(<AdminEmailManager onBack={vi.fn()} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: `בחירת טיוטה ${draft.subject}` }));
    fireEvent.change(screen.getByRole("searchbox", { name: "חיפוש נמען לפי שם או כתובת מייל" }), {
      target: { value: "second@" },
    });
    fireEvent.click(screen.getByRole("button", { name: "סמן את כל המוצגים" }));

    expect((screen.getByRole("checkbox", {
      name: `בחירת ${eligibleRecipients[1].full_name}, ${eligibleRecipients[1].email}`,
    }) as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByRole("checkbox", {
      name: `בחירת ${eligibleRecipients[0].full_name}, ${eligibleRecipients[0].email}`,
    })).toBeNull();
    expect(screen.getByText("נבחרו 1 מתוך 3 זכאים")).toBeTruthy();
  });

  it("restores and locks the selected recipients for an existing campaign retry", async () => {
    draftForApi = {
      ...draft,
      campaign_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      selected_recipient_count: 1,
    };
    sessionStorage.setItem(
      `stepup-admin-email-selection:${draft.id}:${draftForApi.campaign_id}`,
      JSON.stringify([eligibleRecipients[0].id]),
    );
    render(<AdminEmailManager onBack={vi.fn()} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: `בחירת טיוטה ${draft.subject}` }));

    const recipientCheckbox = screen.getByRole("checkbox", {
      name: `בחירת ${eligibleRecipients[0].full_name}, ${eligibleRecipients[0].email}`,
    });
    expect((recipientCheckbox as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("group", { name: "בחירת נמענים" }) as HTMLFieldSetElement).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "הכנת שליחה ל־נמען אחד" })).toBeTruthy();
  });

  it("keeps a failed draft selected and retries it with the same campaign id", async () => {
    mocks.sendDraftResponses.push(
      {
        sent: 1,
        skipped: 0,
        failed: 1,
        processing: false,
        failure_codes: { provider_unavailable: 1 },
        draft_marked_sent: false,
      },
      {
        sent: 2,
        skipped: 0,
        failed: 0,
        processing: false,
        failure_codes: {},
        draft_marked_sent: true,
      },
    );
    render(<AdminEmailManager onBack={vi.fn()} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: `בחירת טיוטה ${draft.subject}` }));
    fireEvent.click(screen.getByRole("checkbox", {
      name: `בחירת ${eligibleRecipients[0].full_name}, ${eligibleRecipients[0].email}`,
    }));
    fireEvent.click(screen.getByRole("button", { name: "הכנת שליחה ל־נמען אחד" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "בדקתי את התוכן ואת סיכום הנמענים, ואני מאשר/ת את השליחה." }));
    fireEvent.click(screen.getByRole("button", { name: "שליחת העדכון" }));

    await screen.findByText(/השליחה לא הושלמה לכל הנמענים/);
    expect((screen.getByRole("textbox", { name: "נושא העדכון" }) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "הכנת שליחה ל־נמען אחד" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "הכנת שליחה ל־נמען אחד" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "בדקתי את התוכן ואת סיכום הנמענים, ואני מאשר/ת את השליחה." }));
    fireEvent.click(screen.getByRole("button", { name: "שליחת העדכון" }));
    await waitFor(() =>
      expect(mocks.invokeApi.mock.calls.filter(([, body]) => body.action === "send_draft")).toHaveLength(2),
    );

    const sendCalls = mocks.invokeApi.mock.calls
      .filter(([, body]) => body.action === "send_draft")
      .map(([, body]) => body.campaign_id);
    expect(sendCalls[0]).toBeTruthy();
    expect(sendCalls[1]).toBe(sendCalls[0]);
    await waitFor(() => expect(screen.queryByLabelText("סיכום השליחה האחרונה")).toBeTruthy());
  });

  it("renders a non-modal HTML preview from the admin API", async () => {
    render(<AdminEmailManager onBack={vi.fn()} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: `בחירת טיוטה ${draft.subject}` }));
    fireEvent.click(screen.getByRole("button", { name: "תצוגה מקדימה" }));

    expect(await screen.findByTitle("תצוגה מקדימה של מייל STEPUP")).toBeTruthy();
    expect(mocks.invokeApi).toHaveBeenCalledWith(
      "admin/email-messages",
      expect.objectContaining({ action: "preview_draft" }),
    );
  });
});
