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
type DraftFixture = Omit<typeof draft, "campaign_id"> & {
  campaign_id: string | null;
  selected_recipient_count?: number | null;
};
let draftForApi: DraftFixture | null = draft;

describe("AdminEmailManager", () => {
  beforeEach(() => {
    mocks.invokeApi.mockReset();
    mocks.showError.mockReset();
    mocks.showSuccess.mockReset();
    mocks.sendDraftResponses.length = 0;
    draftForApi = { ...draft };
    mocks.invokeApi.mockImplementation(async (_route: string, body: Record<string, unknown>) => {
      if (body.action === "drafts") {
        return { data: { drafts: draftForApi ? [draftForApi] : [] }, error: null };
      }
      if (body.action === "marketing_summary") return { data: summary, error: null };
      if (body.action === "campaign_history") return { data: { campaigns: [] }, error: null };
      if (body.action === "update_draft") {
        return { data: { draft: { ...draft, subject: body.subject, body: body.body } }, error: null };
      }
      if (body.action === "create_draft") {
        return { data: { draft: { ...draft, id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" } }, error: null };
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

  it("shows only aggregate recipient eligibility and offers a checkbox draft list", async () => {
    render(<AdminEmailManager onBack={vi.fn()} />);

    expect(await screen.findByText("סיכום נמענים — ללא פרטים מזהים")).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByText("ללא הסכמה פעילה")).toBeTruthy();
    expect(screen.getByText("ביטלו הסכמה")).toBeTruthy();
    expect(screen.getByText("לא מאומתים או לא פעילים")).toBeTruthy();
    expect(
      screen.getByText(/נכללים בשליחה רק משתמשים פעילים ומאומתים שנתנו הסכמה מפורשת ופעילה/),
    ).toBeTruthy();
    expect(screen.getByText(/ללא כתובות או פרטים אישיים/)).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: `בחירת טיוטה ${draft.subject}` })).toBeTruthy();
    expect(screen.queryByText(/@/)).toBeNull();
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

  it("requires a separate confirmation and sends the selected draft through the consent-gated action", async () => {
    render(<AdminEmailManager onBack={vi.fn()} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: `בחירת טיוטה ${draft.subject}` }));
    fireEvent.click(screen.getByRole("button", { name: "הכנת שליחה ל־3 זכאים" }));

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
        }),
      ),
    );
    const sendCall = mocks.invokeApi.mock.calls.find(([, body]) => body.action === "send_draft");
    expect(sendCall?.[1]).not.toHaveProperty("recipient_ids");
    expect(await screen.findByLabelText("סיכום השליחה האחרונה")).toBeTruthy();
    expect(screen.getByText("נשלחו")).toBeTruthy();
  });

  it("lets the admin limit the audience without showing recipient identities", async () => {
    mocks.sendDraftResponses.push({
      sent: 1,
      skipped: 0,
      failed: 0,
      failure_codes: {},
      draft_marked_sent: true,
    });
    render(<AdminEmailManager onBack={vi.fn()} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: `בחירת טיוטה ${draft.subject}` }));
    fireEvent.click(screen.getByRole("radio", { name: "הגבלת כמות" }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "מספר נמענים" }), {
      target: { value: "1" },
    });

    expect(screen.getByText(/ניתן להגביל את הכמות בלי לחשוף שמות או כתובות/)).toBeTruthy();
    expect(screen.queryByText(/@/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "הכנת שליחה ל־1 זכאים" }));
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
          recipient_limit: 1,
          marketing_confirmed: true,
        }),
      ),
    );
  });

  it("restores and locks the audience count for an existing campaign retry", async () => {
    draftForApi = {
      ...draft,
      campaign_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      selected_recipient_count: 1,
    };
    render(<AdminEmailManager onBack={vi.fn()} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: `בחירת טיוטה ${draft.subject}` }));

    const quantityInput = screen.getByRole("spinbutton", { name: "מספר נמענים" });
    expect((quantityInput as HTMLInputElement).value).toBe("1");
    expect((quantityInput as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "הכנת שליחה ל־1 זכאים" })).toBeTruthy();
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
    fireEvent.click(screen.getByRole("button", { name: "הכנת שליחה ל־3 זכאים" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "בדקתי את התוכן ואת סיכום הנמענים, ואני מאשר/ת את השליחה." }));
    fireEvent.click(screen.getByRole("button", { name: "שליחת העדכון" }));

    await screen.findByText(/השליחה לא הושלמה לכל הנמענים/);
    expect((screen.getByRole("textbox", { name: "נושא העדכון" }) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "הכנת שליחה ל־3 זכאים" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "הכנת שליחה ל־3 זכאים" }));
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
