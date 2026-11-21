import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Archive,
  Clock3,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Send,
  Eye,
  UsersRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { invokeApi } from "@/lib/apiClient";
import { showSuccess } from "@/utils/toast";

type CampaignDraft = {
  id: string;
  subject: string;
  body: string;
  status: "draft";
  created_via: "admin_ui" | "cli";
  campaign_id: string | null;
  selected_recipient_count?: number | null;
  created_at: string;
  updated_at: string;
};

type MarketingSummary = {
  eligible_count: number;
  eligible_total_count: number;
  not_sent: {
    no_consent: number;
    opted_out: number;
    unverified: number;
    duplicate: number;
    invalid_address: number;
    over_limit: number;
  };
};

type CampaignHistoryItem = {
  subject: string;
  status: string;
  recipient_count: number;
  sent_count: number;
  skipped_count: number;
  failed_count: number;
  failure_codes: Record<string, number>;
  created_at: string;
};

type SendSummary = {
  sent: number;
  skipped: number;
  failed: number;
  processing?: boolean;
  failure_codes?: Record<string, number>;
  skipped_reasons?: Record<string, number>;
  draft_marked_sent?: boolean;
  draft_released_for_edit?: boolean;
};

type AdminEmailManagerProps = {
  onBack: () => void;
};

const EMPTY_SUMMARY: MarketingSummary = {
  eligible_count: 0,
  eligible_total_count: 0,
  not_sent: {
    no_consent: 0,
    opted_out: 0,
    unverified: 0,
    duplicate: 0,
    invalid_address: 0,
    over_limit: 0,
  },
};

const failureLabels: Record<string, string> = {
  provider_unavailable: "שירות הדיוור לא זמין",
  rate_limited: "השליחה הוגבלה זמנית",
  invalid_recipient: "כתובת לא תקינה",
  network_error: "תקלה בחיבור",
  delivery_error: "תקלה בשליחה",
  not_eligible: "ההסכמה אינה פעילה",
  in_progress: "שליחה קודמת עדיין בתהליך",
};

function friendlyError(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

async function requestAdminEmail(body: Record<string, unknown>) {
  const { data, error } = await invokeApi("admin/email-messages", body);
  if (error) throw error;
  return data;
}

function countCard(label: string, count: number, tone = "slate") {
  const colors: Record<string, string> = {
    slate: "bg-slate-50 text-slate-900",
    green: "bg-emerald-50 text-emerald-900",
    amber: "bg-amber-50 text-amber-900",
    rose: "bg-rose-50 text-rose-900",
    blue: "bg-blue-50 text-blue-900",
  };
  return (
    <div key={label} className={`rounded-lg p-3 ${colors[tone] ?? colors.slate}`}>
      <dt className="text-xs leading-5 opacity-80">{label}</dt>
      <dd className="mt-1 text-xl font-bold tabular-nums">{count}</dd>
    </div>
  );
}

function createCampaignId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined") {
    crypto.getRandomValues(bytes);
  } else {
    bytes.forEach((_, index) => {
      bytes[index] = Math.floor(Math.random() * 256);
    });
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

export function AdminEmailManager({ onBack }: AdminEmailManagerProps) {
  const [drafts, setDrafts] = useState<CampaignDraft[]>([]);
  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(null);
  const [recipientLimit, setRecipientLimit] = useState<number | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [summary, setSummary] = useState<MarketingSummary>(EMPTY_SUMMARY);
  const [history, setHistory] = useState<CampaignHistoryItem[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [previewHtml, setPreviewHtml] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSend, setLastSend] = useState<SendSummary | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [draftData, summaryData] = await Promise.all([
        requestAdminEmail({ action: "drafts" }),
        requestAdminEmail({ action: "marketing_summary" }),
      ]);
      setDrafts(draftData?.drafts ?? []);
      setSummary(summaryData ?? EMPTY_SUMMARY);
    } catch (loadError) {
      setError(friendlyError(loadError, "לא ניתן לטעון את נתוני הדיוור."));
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await requestAdminEmail({ action: "campaign_history" });
      setHistory(data?.campaigns ?? []);
    } catch (loadError) {
      setError(friendlyError(loadError, "לא ניתן לטעון את היסטוריית השליחות."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const selectedDraft = drafts.find((draft) => draft.id === selectedDraftId) ?? null;
  const selectedRecipientCount = recipientLimit ?? summary.eligible_count;
  const recipientLimitIsValid =
    Number.isInteger(selectedRecipientCount) &&
    selectedRecipientCount > 0 &&
    selectedRecipientCount <= summary.eligible_count;
  const audienceSelectionLocked =
    Boolean(selectedDraft?.campaign_id) || sending || saving;
  const canSave = Boolean(subject.trim() && body.trim());
  const canSend = Boolean(
    selectedDraftId &&
      subject.trim() &&
      body.trim() &&
      recipientLimitIsValid &&
      !sending &&
      !saving,
  );

  const selectDraft = (draft: CampaignDraft, checked: boolean) => {
    setLastSend(null);
    setPreviewHtml("");
    setConfirmationOpen(false);
    setConfirmed(false);
    if (!checked) {
      setSelectedDraftId(null);
      setRecipientLimit(null);
      setSubject("");
      setBody("");
      return;
    }
    setSelectedDraftId(draft.id);
    setRecipientLimit(
      draft.campaign_id && Number.isInteger(draft.selected_recipient_count)
        ? Number(draft.selected_recipient_count)
        : null,
    );
    setSubject(draft.subject);
    setBody(draft.body);
  };

  const startNewDraft = () => {
    setSelectedDraftId(null);
    setRecipientLimit(null);
    setSubject("");
    setBody("");
    setPreviewHtml("");
    setLastSend(null);
    setConfirmationOpen(false);
    setConfirmed(false);
  };

  const saveDraft = async () => {
    if (!subject.trim() || !body.trim()) {
      setError("יש למלא נושא ותוכן לפני שמירת הטיוטה.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const data = await requestAdminEmail({
        action: selectedDraftId ? "update_draft" : "create_draft",
        ...(selectedDraftId ? { draft_id: selectedDraftId } : {}),
        subject: subject.trim(),
        body: body.trim(),
      });
      const savedDraft = data?.draft as CampaignDraft | undefined;
      if (!savedDraft?.id) throw new Error("השרת לא החזיר טיוטה שמורה.");
      setSelectedDraftId(savedDraft.id);
      await refresh();
      showSuccess("הטיוטה נשמרה.");
    } catch (saveError) {
      setError(friendlyError(saveError, "שמירת הטיוטה נכשלה."));
    } finally {
      setSaving(false);
    }
  };

  const archiveDraft = async () => {
    if (!selectedDraftId) return;
    setSaving(true);
    setError(null);
    try {
      await requestAdminEmail({
        action: "archive_draft",
        draft_id: selectedDraftId,
      });
      setSelectedDraftId(null);
      setRecipientLimit(null);
      setSubject("");
      setBody("");
      setPreviewHtml("");
      await refresh();
      showSuccess("הטיוטה הועברה לארכיון.");
    } catch (archiveError) {
      setError(friendlyError(archiveError, "העברת הטיוטה לארכיון נכשלה."));
    } finally {
      setSaving(false);
    }
  };

  const loadPreview = async () => {
    if (!subject.trim() || !body.trim()) {
      setError("יש למלא נושא ותוכן לפני הצגת התצוגה המקדימה.");
      return;
    }
    setLoadingPreview(true);
    setError(null);
    try {
      const data = await requestAdminEmail({
        action: "preview_draft",
        subject: subject.trim(),
        content: body.trim(),
      });
      setPreviewHtml(typeof data?.html === "string" ? data.html : "");
      if (typeof data?.eligible_count === "number") {
        setSummary((current) => ({
          ...current,
          eligible_count: data.eligible_count,
        }));
      }
    } catch (previewError) {
      setError(friendlyError(previewError, "יצירת התצוגה המקדימה נכשלה."));
    } finally {
      setLoadingPreview(false);
    }
  };

  const sendSelectedDraft = async () => {
    if (!selectedDraftId || !canSend || !confirmed) return;
    setSending(true);
    setError(null);
    try {
      const campaignId =
        selectedDraft?.campaign_id ??
        createCampaignId();
      const data = await requestAdminEmail({
        action: "send_draft",
        draft_id: selectedDraftId,
        campaign_id: campaignId,
        subject: subject.trim(),
        content: body.trim(),
        marketing_confirmed: true,
        ...(recipientLimit !== null ? { recipient_limit: recipientLimit } : {}),
      });
      const result: SendSummary = {
        sent: Number(data?.sent ?? 0),
        skipped: Number(data?.skipped ?? 0),
        failed: Number(data?.failed ?? 0),
        processing: data?.processing === true,
        failure_codes: data?.failure_codes ?? {},
        skipped_reasons: data?.skipped_reasons ?? {},
        draft_marked_sent: data?.draft_marked_sent,
        draft_released_for_edit: data?.draft_released_for_edit,
      };
      setLastSend(result);
      setConfirmationOpen(false);
      setConfirmed(false);
      if (result.draft_marked_sent) {
        setSelectedDraftId(null);
        setRecipientLimit(null);
        setSubject("");
        setBody("");
      }
      await refresh();
      showSuccess(
        result.draft_marked_sent
          ? "העדכון נשלח לנמענים הזכאים."
          : result.draft_released_for_edit
            ? "לא נשלח מייל; הטיוטה נשארה זמינה לעריכה."
            : result.failed > 0 || result.skipped > 0 || result.processing
          ? "ניסיון השליחה הסתיים; הפרטים מוצגים כאן ללא פרטי נמענים."
          : "הטיוטה נשארה פתוחה כי לא הושלמה שליחה.",
      );
    } catch (sendError) {
      setError(friendlyError(sendError, "שליחת העדכון נכשלה."));
    } finally {
      setSending(false);
    }
  };

  const toggleHistory = async () => {
    const next = !showHistory;
    setShowHistory(next);
    if (next) await refreshHistory();
    else await refresh();
  };

  return (
    <main className="mx-auto min-h-screen w-full max-w-5xl space-y-5 bg-slate-50 px-3 py-4 sm:px-6 sm:py-6" dir="rtl">
      <header className="sticky top-0 z-10 -mx-3 flex items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-3 py-3 backdrop-blur sm:static sm:mx-0 sm:rounded-xl sm:border sm:px-5">
        <div className="min-w-0">
          <h1 className="truncate text-lg font-bold text-slate-900 sm:text-2xl">
            ניהול עדכונים במייל
          </h1>
          <p className="mt-1 text-xs text-slate-600 sm:text-sm">
            נשלח רק למשתמשים פעילים שאישרו במפורש קבלת עדכונים.
          </p>
        </div>
        <Button type="button" variant="outline" onClick={onBack} className="shrink-0 gap-2">
          <ArrowRight className="h-4 w-4" />
          <span className="hidden sm:inline">חזרה להודעות</span>
          <span className="sm:hidden">חזרה</span>
        </Button>
      </header>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={showHistory ? "outline" : "default"}
          onClick={() => void toggleHistory()}
          className="gap-2"
        >
          <Clock3 className="h-4 w-4" />
          {showHistory ? "חזרה לטיוטות" : "היסטוריית שליחות"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => (showHistory ? void refreshHistory() : void refresh())}
          disabled={loading}
          aria-label="רענון נתוני המייל"
          className="gap-2"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          רענון
        </Button>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {!showHistory ? (
        <>
          <section aria-labelledby="recipient-summary-heading">
            <div className="mb-2 flex items-center gap-2">
              <UsersRound className="h-5 w-5 text-blue-700" />
              <h2 id="recipient-summary-heading" className="font-semibold text-slate-900">
                סיכום נמענים — ללא פרטים מזהים
              </h2>
            </div>
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {countCard("זכאים לשליחה", summary.eligible_count, "green")}
              {countCard("ללא הסכמה פעילה", summary.not_sent.no_consent, "amber")}
              {countCard("ביטלו הסכמה", summary.not_sent.opted_out, "amber")}
              {countCard("לא מאומתים או לא פעילים", summary.not_sent.unverified, "rose")}
              {countCard("כתובות כפולות", summary.not_sent.duplicate, "rose")}
              {countCard("כתובות בדיקה או לא תקינות", summary.not_sent.invalid_address, "slate")}
              {countCard("מעבר למגבלת השליחה", summary.not_sent.over_limit, "slate")}
            </dl>
            <p className="mt-3 rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm leading-6 text-blue-950">
              נכללים בשליחה רק משתמשים פעילים ומאומתים שנתנו הסכמה מפורשת ופעילה לעדכונים במייל.
              משתמשים ללא הסכמה פעילה, מי שביטלו הסכמה, וחשבונות לא מאומתים או לא פעילים אינם
              נכללים. מוצגות כאן ספירות מצרפיות בלבד — ללא כתובות או פרטים אישיים.
            </p>
            {summary.eligible_total_count > summary.eligible_count && (
              <p className="mt-2 text-xs text-amber-800">
                השליחה מוגבלת ל־{summary.eligible_count} נמענים בכל קמפיין; יתר הזכאים מוצגים בנפרד.
              </p>
            )}
          </section>

          {lastSend && (
            <section
              aria-label="סיכום השליחה האחרונה"
              className="rounded-xl border border-emerald-200 bg-emerald-50 p-4"
              data-testid="last-send-summary"
            >
              <h2 className="font-semibold text-emerald-950">סיכום ניסיון השליחה האחרון</h2>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                {countCard("נשלחו", lastSend.sent, "green")}
                {countCard("דולגו", lastSend.skipped, "amber")}
                {countCard("נכשלו", lastSend.failed, "rose")}
              </dl>
              {Object.entries(lastSend.failure_codes ?? {}).length > 0 && (
                <ul className="mt-3 space-y-1 text-sm text-emerald-950">
                  {Object.entries(lastSend.failure_codes ?? {}).map(([code, count]) => (
                    <li key={code}>
                      {failureLabels[code] ?? "סיבה אחרת"}: {count}
                    </li>
                  ))}
                </ul>
              )}
              {Object.entries(lastSend.skipped_reasons ?? {}).length > 0 && (
                <ul className="mt-3 space-y-1 text-sm text-amber-900">
                  {Object.entries(lastSend.skipped_reasons ?? {}).map(([code, count]) => (
                    <li key={code}>
                      לא נשלחו — {failureLabels[code] ?? "סיבה אחרת"}: {count}
                    </li>
                  ))}
                </ul>
              )}
              {lastSend.draft_marked_sent === false && (
                <p
                  role={lastSend.draft_released_for_edit ? "status" : "alert"}
                  className="mt-3 text-sm font-medium text-amber-900"
                >
                  {lastSend.draft_released_for_edit
                    ? "לא נשלח מייל. הטיוטה שוחררה לעריכה; שליחה עתידית תיפתח כניסיון חדש."
                    : lastSend.processing
                      ? "ניסיון השליחה עדיין בתהליך. הטיוטה נשארת משויכת לאותו קמפיין; המשיכו רק מאותה טיוטה."
                      : "השליחה לא הושלמה לכל הנמענים. הטיוטה נשארת משויכת לאותו קמפיין; אפשר לנסות שוב מאותה טיוטה, בלי ליצור קמפיין חדש."}
                </p>
              )}
            </section>
          )}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
            <section aria-labelledby="draft-list-heading">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 id="draft-list-heading" className="font-semibold text-slate-900">
                  טיוטות ממתינות
                </h2>
                <Button type="button" size="sm" variant="outline" onClick={startNewDraft} className="gap-1">
                  <Plus className="h-4 w-4" />
                  טיוטה חדשה
                </Button>
              </div>
              <Card>
                <CardContent className="space-y-2 p-3">
                  {loading ? (
                    <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      טוען טיוטות...
                    </div>
                  ) : drafts.length === 0 ? (
                    <p className="rounded-lg border border-dashed p-6 text-center text-sm text-slate-500">
                      אין טיוטות ממתינות. אפשר ליצור טיוטה כאן או להוסיף אותה בכלי הפיקוד.
                    </p>
                  ) : (
                    drafts.map((draft) => (
                      <label
                        key={draft.id}
                        className={`flex min-h-14 cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
                          selectedDraftId === draft.id
                            ? "border-blue-500 bg-blue-50"
                            : "border-slate-200 bg-white hover:bg-slate-50"
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="mt-1 h-5 w-5 shrink-0 accent-blue-700"
                          checked={selectedDraftId === draft.id}
                          onChange={(event) => selectDraft(draft, event.target.checked)}
                          aria-label={`בחירת טיוטה ${draft.subject}`}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-sm font-semibold text-slate-900">
                            {draft.subject}
                          </span>
                          <span className="mt-1 block text-xs text-slate-500">
                            {draft.created_via === "cli" ? "נוצרה מחוץ לאפליקציה" : "נוצרה בממשק"} ·{" "}
                            עודכנה {new Date(draft.updated_at).toLocaleString("he-IL")}
                          </span>
                        </span>
                      </label>
                    ))
                  )}
                </CardContent>
              </Card>
            </section>

            <section aria-labelledby="draft-editor-heading">
              <h2 id="draft-editor-heading" className="mb-2 font-semibold text-slate-900">
                {selectedDraftId ? "עריכת טיוטה" : "יצירת טיוטה"}
              </h2>
              <Card>
                <CardContent className="space-y-4 p-4">
                      {selectedDraft?.campaign_id && (
                        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm leading-6 text-amber-950">
                          הטיוטה משויכת לניסיון שליחה קודם. התוכן נעול כדי למנוע שליחה כפולה; אפשר
                          להמשיך רק את אותו ניסיון.
                        </p>
                      )}
                  <label className="block space-y-1.5 text-sm font-medium text-slate-800">
                    נושא
                    <Input
                      value={subject}
                          disabled={Boolean(selectedDraft?.campaign_id)}
                      onChange={(event) => {
                        setSubject(event.target.value);
                        setPreviewHtml("");
                      }}
                      maxLength={120}
                      dir="rtl"
                      className="text-base"
                      aria-label="נושא העדכון"
                    />
                  </label>
                  <label className="block space-y-1.5 text-sm font-medium text-slate-800">
                    תוכן ההודעה
                    <Textarea
                      value={body}
                          disabled={Boolean(selectedDraft?.campaign_id)}
                      onChange={(event) => {
                        setBody(event.target.value);
                        setPreviewHtml("");
                      }}
                      maxLength={10_000}
                      rows={12}
                      dir="rtl"
                      className="min-h-56 resize-y text-base leading-7"
                      placeholder={"שלום רב,\n\nכתבו כאן את עדכון STEPUP..."}
                      aria-label="תוכן העדכון"
                    />
                  </label>
                  <p className="text-xs leading-5 text-slate-500">
                    הטיוטה תיבדק לפני שליחה. יש להשתמש בשם STEPUP באותיות גדולות, והמערכת תוסיף
                    קישור אישי להסרה בסוף כל הודעה.
                  </p>
                  {selectedDraftId && (
                    <fieldset
                      className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3"
                      disabled={audienceSelectionLocked}
                    >
                      <legend className="px-1 text-sm font-semibold text-slate-900">
                        בחירת קהל השליחה
                      </legend>
                      <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm leading-6 text-slate-800">
                        <input
                          type="radio"
                          name="recipient-selection"
                          checked={recipientLimit === null}
                          onChange={() => {
                            setRecipientLimit(null);
                            setConfirmationOpen(false);
                            setConfirmed(false);
                          }}
                          className="mt-1 h-5 w-5 shrink-0 accent-blue-700"
                          aria-label="כל הזכאים"
                          disabled={audienceSelectionLocked}
                        />
                        <span>כל הזכאים לשליחה ({summary.eligible_count})</span>
                      </label>
                      <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm leading-6 text-slate-800">
                        <input
                          type="radio"
                          name="recipient-selection"
                          checked={recipientLimit !== null}
                          onChange={() => {
                            setRecipientLimit(Math.min(10, summary.eligible_count || 1));
                            setConfirmationOpen(false);
                            setConfirmed(false);
                          }}
                          className="mt-1 h-5 w-5 shrink-0 accent-blue-700"
                          aria-label="הגבלת כמות"
                          disabled={audienceSelectionLocked}
                        />
                        <span>הגבלת הכמות</span>
                      </label>
                      {recipientLimit !== null && (
                        <label className="block max-w-xs space-y-1.5 text-sm font-medium text-slate-800">
                          מספר נמענים
                          <Input
                            type="number"
                            min={1}
                            max={summary.eligible_count}
                            step={1}
                            value={recipientLimit || ""}
                            onChange={(event) => {
                              const value = event.target.value;
                              setRecipientLimit(value === "" ? 0 : Number(value));
                              setConfirmationOpen(false);
                              setConfirmed(false);
                            }}
                            className="min-h-11 text-base"
                            aria-label="מספר נמענים"
                            disabled={audienceSelectionLocked}
                          />
                        </label>
                      )}
                      <p className="text-xs leading-5 text-slate-600">
                        ניתן להגביל את הכמות בלי לחשוף שמות או כתובות. השרת בוחר את תת-הקבוצה רק
                        מתוך זכאים שאומתה עבורם הסכמה פעילה.
                      </p>
                      {selectedDraft?.campaign_id && !recipientLimitIsValid && (
                        <p role="alert" className="text-sm text-amber-900">
                          מספר הזכאים הפעילים השתנה מאז ניסיון השליחה. רעננו ובדקו את הקהל לפני
                          ניסיון נוסף.
                        </p>
                      )}
                    </fieldset>
                  )}
                  <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                    <Button type="button" onClick={() => void saveDraft()} disabled={!canSave || saving || Boolean(selectedDraft?.campaign_id)} className="gap-2">
                      {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                      {selectedDraftId ? "שמירת שינויים" : "שמירת טיוטה"}
                    </Button>
                    <Button type="button" variant="outline" onClick={() => void loadPreview()} disabled={!canSave || loadingPreview} className="gap-2">
                      {loadingPreview ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
                      תצוגה מקדימה
                    </Button>
                    {selectedDraftId && (
                      <Button type="button" variant="outline" onClick={() => void archiveDraft()} disabled={saving || sending || Boolean(selectedDraft?.campaign_id)} className="gap-2">
                        <Archive className="h-4 w-4" />
                        העברה לארכיון
                      </Button>
                    )}
                  </div>

                  {previewHtml && (
                    <section className="space-y-2" aria-label="תצוגה מקדימה של המייל">
                      <h3 className="text-sm font-semibold text-slate-800">תצוגה מקדימה</h3>
                      <iframe
                        title="תצוגה מקדימה של מייל STEPUP"
                        srcDoc={previewHtml}
                        sandbox=""
                        className="h-[28rem] w-full rounded-lg border border-slate-200 bg-white"
                      />
                    </section>
                  )}

                  {selectedDraftId && (
                    <div className="border-t border-slate-200 pt-4">
                      {!confirmationOpen ? (
                        <Button
                          type="button"
                          onClick={() => {
                            if (selectedDraftId !== selectedDraft?.id) return;
                            setError(null);
                            setConfirmationOpen(true);
                          }}
                          disabled={!canSend}
                          className="min-h-12 w-full gap-2"
                          data-testid="prepare-send"
                        >
                          <Send className="h-4 w-4" />
                          הכנת שליחה ל־{selectedRecipientCount} זכאים
                        </Button>
                      ) : (
                        <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
                          <p className="text-sm leading-6 text-amber-950">
                            ההודעה תישלח רק למשתמשים עם הסכמה פעילה. לפני האישור, בדקו את הנושא,
                            התוכן ואת בחירת הקהל: {selectedRecipientCount} זכאים.
                          </p>
                          <label className="flex cursor-pointer items-start gap-3 text-sm leading-6 text-slate-800">
                            <input
                              type="checkbox"
                              checked={confirmed}
                              onChange={(event) => setConfirmed(event.target.checked)}
                              className="mt-1 h-5 w-5 shrink-0 accent-blue-700"
                            />
                            <span>בדקתי את התוכן ואת סיכום הנמענים, ואני מאשר/ת את השליחה.</span>
                          </label>
                          <div className="flex flex-col gap-2 sm:flex-row">
                            <Button
                              type="button"
                              onClick={() => void sendSelectedDraft()}
                              disabled={!confirmed || !canSend}
                              className="min-h-12 flex-1 gap-2"
                              data-testid="confirm-send"
                            >
                              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                              {sending ? "שולח..." : "שליחת העדכון"}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => {
                                setConfirmationOpen(false);
                                setConfirmed(false);
                              }}
                              disabled={sending}
                            >
                              חזרה לעריכה
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </section>
          </div>
        </>
      ) : (
        <section aria-label="היסטוריית שליחות">
          {loading ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border bg-white py-12 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              טוען היסטוריה...
            </div>
          ) : history.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center text-sm text-slate-500">
                עדיין אין שליחות קודמות.
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {history.map((campaign, index) => (
                <Card key={`${campaign.created_at}-${index}`}>
                  <CardContent className="space-y-3 p-4">
                    <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                      <div>
                        <h2 className="break-words font-semibold text-slate-900">
                          {campaign.subject || "עדכון ללא נושא"}
                        </h2>
                        <p className="mt-1 text-xs text-slate-500">
                          {new Date(campaign.created_at).toLocaleString("he-IL")}
                        </p>
                      </div>
                      <span className="w-fit rounded-full bg-slate-100 px-3 py-1 text-xs">
                        {{
                          processing: "בתהליך",
                          partial: "הושלם חלקית",
                          completed: "הושלם",
                          failed: "נכשל",
                        }[campaign.status] ?? "לא ידוע"}
                      </span>
                    </div>
                    <dl className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
                      {countCard("נמענים", campaign.recipient_count)}
                      {countCard("נשלחו", campaign.sent_count, "green")}
                      {countCard("דולגו", campaign.skipped_count, "amber")}
                      {countCard("נכשלו", campaign.failed_count, "rose")}
                    </dl>
                    {Object.entries(campaign.failure_codes ?? {}).length > 0 && (
                      <ul className="space-y-1 border-t pt-3 text-sm text-slate-700">
                        {Object.entries(campaign.failure_codes).map(([code, count]) => (
                          <li key={code}>
                            {failureLabels[code] ?? "סיבה אחרת"}: {count}
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
