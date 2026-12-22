import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Archive,
  Clock3,
  Copy,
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
  template_key?: "pwa_install_invite" | null;
  status: "draft" | "sent";
  created_via: "admin_ui" | "cli";
  campaign_id: string | null;
  campaign_status?: string | null;
  scheduled_at?: string | null;
  selected_recipient_count?: number | null;
  created_at: string;
  updated_at: string;
};

type SentEmailDraft = Pick<CampaignDraft, "id" | "subject" | "updated_at">;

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

type EligibleRecipient = {
  id: string;
  full_name: string | null;
  email: string;
};

type CampaignHistoryItem = {
  subject: string;
  status: string;
  recipient_count: number;
  sent_count: number;
  skipped_count: number;
  failed_count: number;
  failure_codes: Record<string, number>;
  scheduled_at: string | null;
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
const MAX_RECIPIENTS = 100;
const ISRAEL_TIME_ZONE = "Asia/Jerusalem";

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

function recipientSelectionStorageKey(draftId: string, campaignId: string): string {
  return `stepup-admin-email-selection:${draftId}:${campaignId}`;
}

function scheduleAttemptStorageKey(draftId: string): string {
  return `stepup-admin-email-schedule-attempt:${draftId}`;
}

function getIsraelDateParts(date: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: ISRAEL_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
  };
}

function tomorrowAtNineIsraelLocalValue(now = new Date()): string {
  const today = getIsraelDateParts(now);
  const tomorrow = new Date(Date.UTC(today.year, today.month - 1, today.day + 1));
  return `${tomorrow.getUTCFullYear()}-${String(tomorrow.getUTCMonth() + 1).padStart(2, "0")}-${String(tomorrow.getUTCDate()).padStart(2, "0")}T09:00`;
}

function israelLocalDateTimeToUtc(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match;
  const targetAsUtc = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
  );
  let guess = targetAsUtc;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: ISRAEL_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(guess));
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    const representedAsUtc = Date.UTC(
      Number(values.year),
      Number(values.month) - 1,
      Number(values.day),
      Number(values.hour),
      Number(values.minute),
      Number(values.second),
    );
    guess += targetAsUtc - representedAsUtc;
  }
  return new Date(guess).toISOString();
}

function readRecipientSelection(draftId: string, campaignId: string): string[] | null {
  try {
    const saved = sessionStorage.getItem(recipientSelectionStorageKey(draftId, campaignId));
    if (!saved) return null;
    const parsed: unknown = JSON.parse(saved);
    return Array.isArray(parsed) &&
      parsed.length > 0 &&
      parsed.length <= MAX_RECIPIENTS &&
      parsed.every((id) => typeof id === "string")
      ? [...new Set(parsed)]
      : null;
  } catch {
    return null;
  }
}

function readScheduleAttempt(draftId: string): string | null {
  try {
    const value = sessionStorage.getItem(scheduleAttemptStorageKey(draftId));
    return value && /^[0-9a-f-]{36}$/i.test(value) ? value : null;
  } catch {
    return null;
  }
}

function saveScheduleAttempt(draftId: string, campaignId: string): void {
  try {
    sessionStorage.setItem(scheduleAttemptStorageKey(draftId), campaignId);
  } catch {
    // Scheduling remains protected by the server-side campaign idempotency key.
  }
}

function clearScheduleAttempt(draftId: string): void {
  try {
    sessionStorage.removeItem(scheduleAttemptStorageKey(draftId));
  } catch {
    // Best-effort cleanup only.
  }
}

function saveRecipientSelection(
  draftId: string,
  campaignId: string,
  recipientIds: string[],
): boolean {
  try {
    sessionStorage.setItem(
      recipientSelectionStorageKey(draftId, campaignId),
      JSON.stringify(recipientIds),
    );
    return true;
  } catch {
    return false;
  }
}

function clearRecipientSelection(draftId: string, campaignId: string): void {
  try {
    sessionStorage.removeItem(recipientSelectionStorageKey(draftId, campaignId));
  } catch {
    // Keep sending fail-closed if browser storage is unavailable.
  }
}

export function AdminEmailManager({ onBack }: AdminEmailManagerProps) {
  const [drafts, setDrafts] = useState<CampaignDraft[]>([]);
  const [sentDrafts, setSentDrafts] = useState<SentEmailDraft[]>([]);
  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(null);
  const [showSentDrafts, setShowSentDrafts] = useState(false);
  const [reusingDraftId, setReusingDraftId] = useState<string | null>(null);
  const [eligibleRecipients, setEligibleRecipients] = useState<EligibleRecipient[]>([]);
  const [selectedRecipientIds, setSelectedRecipientIds] = useState<string[]>([]);
  const [recipientSearch, setRecipientSearch] = useState("");
  const [selectionRecoveryMissing, setSelectionRecoveryMissing] = useState(false);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [summary, setSummary] = useState<MarketingSummary>(EMPTY_SUMMARY);
  const [history, setHistory] = useState<CampaignHistoryItem[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [previewHtml, setPreviewHtml] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [scheduleConfirmationOpen, setScheduleConfirmationOpen] = useState(false);
  const [scheduleConfirmed, setScheduleConfirmed] = useState(false);
  const [scheduleAt, setScheduleAt] = useState(() => tomorrowAtNineIsraelLocalValue());
  const [error, setError] = useState<string | null>(null);
  const [lastSend, setLastSend] = useState<SendSummary | null>(null);
  const scheduleCampaignIdRef = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [draftData, summaryData, recipientData, sentDraftData] = await Promise.all([
        requestAdminEmail({ action: "drafts" }),
        requestAdminEmail({ action: "marketing_summary" }),
        requestAdminEmail({ action: "marketing_recipients" }),
        requestAdminEmail({ action: "sent_drafts" }),
      ]);
      setDrafts(draftData?.drafts ?? []);
      setSentDrafts(sentDraftData?.sent_drafts ?? []);
      setSummary(summaryData ?? EMPTY_SUMMARY);
      setEligibleRecipients(recipientData?.recipients ?? []);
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
  const selectedDraftIsPwaInvite =
    selectedDraft?.template_key === "pwa_install_invite";
  const selectedRecipientCount = selectedRecipientIds.length;
  const selectedRecipientLabel =
    selectedRecipientCount === 1 ? "נמען אחד" : `${selectedRecipientCount} נמענים`;
  const selectedRecipientSet = new Set(selectedRecipientIds);
  const selectedRecipients = eligibleRecipients.filter((recipient) =>
    selectedRecipientSet.has(recipient.id),
  );
  const selectedRecipientsAreCurrent =
    selectedRecipientCount > 0 &&
    selectedRecipients.length === selectedRecipientCount &&
    selectedRecipientCount <= MAX_RECIPIENTS;
  const normalizedRecipientSearch = recipientSearch.trim().toLocaleLowerCase();
  const visibleRecipients = eligibleRecipients.filter((recipient) =>
    `${recipient.full_name ?? ""} ${recipient.email}`
      .toLocaleLowerCase()
      .includes(normalizedRecipientSearch),
  );
  const audienceSelectionLocked =
    Boolean(selectedDraft?.campaign_id) || sending || saving;
  const canSave = Boolean(subject.trim() && body.trim());
  const canSend = Boolean(
    selectedDraftId &&
      subject.trim() &&
      body.trim() &&
      selectedRecipientsAreCurrent &&
      !selectionRecoveryMissing &&
      selectedDraft?.campaign_status !== "scheduled" &&
      selectedDraft?.campaign_status !== "cancelled" &&
      !sending &&
      !scheduling &&
      !saving,
  );
  const selectedDraftHasEdits = Boolean(
    selectedDraft &&
      (subject !== selectedDraft.subject || body !== selectedDraft.body),
  );
  const scheduledAtUtc = israelLocalDateTimeToUtc(scheduleAt);
  const canSchedule = Boolean(
    selectedDraftId &&
      selectedDraft &&
      !selectedDraft.campaign_id &&
      subject.trim() &&
      body.trim() &&
      !selectedDraftHasEdits &&
      selectedRecipientsAreCurrent &&
      !selectionRecoveryMissing &&
      scheduledAtUtc &&
      !sending &&
      !scheduling &&
      !saving,
  );

  const selectDraft = (draft: CampaignDraft, checked: boolean) => {
    setLastSend(null);
    setPreviewHtml("");
    setConfirmationOpen(false);
    setConfirmed(false);
    setScheduleConfirmationOpen(false);
    setScheduleConfirmed(false);
    if (!checked) {
      setSelectedDraftId(null);
      setSelectedRecipientIds([]);
      setRecipientSearch("");
      setSelectionRecoveryMissing(false);
      setSubject("");
      setBody("");
      return;
    }
    setSelectedDraftId(draft.id);
    const savedSelection = draft.campaign_id
      ? readRecipientSelection(draft.id, draft.campaign_id)
      : null;
    setSelectedRecipientIds(savedSelection ?? []);
    setSelectionRecoveryMissing(Boolean(draft.campaign_id) && savedSelection === null);
    setRecipientSearch("");
    setSubject(draft.subject);
    setBody(draft.body);
    scheduleCampaignIdRef.current = readScheduleAttempt(draft.id);
  };

  const startNewDraft = () => {
    setSelectedDraftId(null);
    setSelectedRecipientIds([]);
    setRecipientSearch("");
    setSelectionRecoveryMissing(false);
    setSubject("");
    setBody("");
    setPreviewHtml("");
    setLastSend(null);
    setConfirmationOpen(false);
    setConfirmed(false);
    setScheduleConfirmationOpen(false);
    setScheduleConfirmed(false);
    scheduleCampaignIdRef.current = null;
  };

  const createAnnouncementDraft = async () => {
    setSaving(true);
    setError(null);
    try {
      const data = await requestAdminEmail({ action: "feature_announcement_draft" });
      const draft = data?.draft as CampaignDraft | undefined;
      if (!draft?.id) throw new Error("לא ניתן היה להכין טיוטת עדכון.");
      await refresh();
      selectDraft(draft, true);
      showSuccess("טיוטת העדכון נפתחה לבדיקה ולעריכה.");
    } catch (draftError) {
      setError(friendlyError(draftError, "הכנת טיוטת העדכון נכשלה."));
    } finally {
      setSaving(false);
    }
  };

  const createPwaInstallInviteDraft = async () => {
    setSaving(true);
    setError(null);
    try {
      const data = await requestAdminEmail({ action: "pwa_install_invite_draft" });
      const draft = data?.draft as CampaignDraft | undefined;
      if (!draft?.id || draft.template_key !== "pwa_install_invite") {
        throw new Error("לא ניתן היה להכין את תבנית ההזמנה.");
      }
      await refresh();
      selectDraft(draft, true);
      showSuccess("טיוטת הזמנת ההתקנה נפתחה לתצוגה ולאישור.");
    } catch (draftError) {
      setError(friendlyError(draftError, "הכנת תבנית ההזמנה נכשלה."));
    } finally {
      setSaving(false);
    }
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
      setSelectedRecipientIds([]);
      setRecipientSearch("");
      setSelectionRecoveryMissing(false);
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

  const reuseSentDraft = async (sentDraft: SentEmailDraft) => {
    const activeDraft = drafts.find((draft) => draft.id === selectedDraftId);
    const editorHasUnsavedChanges = activeDraft
      ? subject !== activeDraft.subject || body !== activeDraft.body
      : Boolean(subject.trim() || body.trim());
    setReusingDraftId(sentDraft.id);
    setError(null);
    try {
      const data = await requestAdminEmail({
        action: "reuse_sent_draft",
        draft_id: sentDraft.id,
      });
      const copiedDraft = data?.draft as CampaignDraft | undefined;
      if (!copiedDraft?.id || copiedDraft.status !== "draft") {
        throw new Error("לא ניתן היה ליצור עותק חדש של ההודעה.");
      }
      await refresh();
      if (!editorHasUnsavedChanges) {
        setSelectedDraftId(copiedDraft.id);
        setSelectedRecipientIds([]);
        setRecipientSearch("");
        setSelectionRecoveryMissing(false);
        setSubject(copiedDraft.subject);
        setBody(copiedDraft.body);
        setPreviewHtml("");
        setLastSend(null);
        setConfirmationOpen(false);
        setConfirmed(false);
        setShowSentDrafts(false);
      }
      showSuccess(
        editorHasUnsavedChanges
          ? "ההעתק נשמר כטיוטה חדשה. השינויים הנוכחיים נשארו פתוחים; הטיוטה החדשה מופיעה ברשימה."
          : "נוצרה טיוטה חדשה לעריכה. ההודעה שכבר נשלחה נשמרה בנפרד.",
      );
    } catch (reuseError) {
      setError(friendlyError(reuseError, "לא ניתן היה לשכפל את ההודעה שנשלחה."));
    } finally {
      setReusingDraftId(null);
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
        ...(selectedDraftIsPwaInvite
          ? { email_template: "pwa_install_invite" }
          : {}),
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

  const toggleRecipient = (recipientId: string, checked: boolean) => {
    setSelectedRecipientIds((current) =>
      checked
        ? current.includes(recipientId)
          ? current
          : [...current, recipientId]
        : current.filter((id) => id !== recipientId),
    );
    setConfirmationOpen(false);
    setConfirmed(false);
  };

  const selectVisibleRecipients = () => {
    setSelectedRecipientIds((current) => [
      ...new Set([...current, ...visibleRecipients.map((recipient) => recipient.id)]),
    ]);
    setConfirmationOpen(false);
    setConfirmed(false);
  };

  const sendSelectedDraft = async () => {
    if (!selectedDraftId || !canSend || !confirmed) return;
    setSending(true);
    setError(null);
    try {
      const campaignId =
        selectedDraft?.campaign_id ??
        createCampaignId();
      if (!saveRecipientSelection(selectedDraftId, campaignId, selectedRecipientIds)) {
        throw new Error("לא ניתן לשמור את בחירת הנמענים בדפדפן. לא נשלח מייל.");
      }
      const data = await requestAdminEmail({
        action: "send_draft",
        draft_id: selectedDraftId,
        campaign_id: campaignId,
        subject: subject.trim(),
        content: body.trim(),
        marketing_confirmed: true,
        recipient_ids: selectedRecipientIds,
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
        clearRecipientSelection(selectedDraftId, campaignId);
        setSelectedDraftId(null);
        setSelectedRecipientIds([]);
        setRecipientSearch("");
        setSelectionRecoveryMissing(false);
        setSubject("");
        setBody("");
      } else if (result.draft_released_for_edit) {
        clearRecipientSelection(selectedDraftId, campaignId);
        setSelectedRecipientIds([]);
        setSelectionRecoveryMissing(false);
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

  const scheduleSelectedDraft = async () => {
    if (!selectedDraftId || !canSchedule || !scheduleConfirmed || !scheduledAtUtc) {
      return;
    }
    setScheduling(true);
    setError(null);
    try {
      const campaignId =
        scheduleCampaignIdRef.current ??
        readScheduleAttempt(selectedDraftId) ??
        createCampaignId();
      scheduleCampaignIdRef.current = campaignId;
      saveScheduleAttempt(selectedDraftId, campaignId);
      if (!saveRecipientSelection(selectedDraftId, campaignId, selectedRecipientIds)) {
        throw new Error("לא ניתן לשמור את בחירת הנמענים בדפדפן. לא תוזמן שליחה.");
      }
      const result = await requestAdminEmail({
        action: "schedule_draft",
        draft_id: selectedDraftId,
        campaign_id: campaignId,
        scheduled_at: scheduledAtUtc,
        marketing_confirmed: true,
        recipient_ids: selectedRecipientIds,
      });
      setScheduleConfirmationOpen(false);
      setScheduleConfirmed(false);
      setSelectedRecipientIds([]);
      setSelectionRecoveryMissing(false);
      scheduleCampaignIdRef.current = null;
      clearScheduleAttempt(selectedDraftId);
      await refresh();
      await refreshHistory();
      showSuccess(
        `העדכון תוזמן ל-${new Intl.DateTimeFormat("he-IL", {
          timeZone: ISRAEL_TIME_ZONE,
          dateStyle: "short",
          timeStyle: "short",
        }).format(new Date(result?.scheduled_at ?? scheduledAtUtc))} לפי שעון ישראל.`,
      );
    } catch (scheduleError) {
      setError(friendlyError(scheduleError, "תזמון העדכון נכשל; לא נשלח מייל."));
    } finally {
      setScheduling(false);
    }
  };

  const cancelScheduledDraft = async () => {
    const campaignId = selectedDraft?.campaign_id;
    if (!campaignId || selectedDraft?.campaign_status !== "scheduled") return;
    setScheduling(true);
    setError(null);
    try {
      await requestAdminEmail({
        action: "cancel_scheduled_campaign",
        campaign_id: campaignId,
      });
      clearRecipientSelection(selectedDraftId ?? "", campaignId);
      if (selectedDraftId) clearScheduleAttempt(selectedDraftId);
      scheduleCampaignIdRef.current = null;
      setSelectedRecipientIds([]);
      setSelectionRecoveryMissing(false);
      await refresh();
      await refreshHistory();
      showSuccess("התזמון בוטל. הטיוטה זמינה שוב לעריכה.");
    } catch (cancelError) {
      setError(friendlyError(cancelError, "ביטול התזמון נכשל."));
    } finally {
      setScheduling(false);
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
                סיכום זכאות לדיוור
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
              נכללים. פרטי קשר יוצגו רק עבור הזכאים, כדי לאפשר בחירה מפורשת של הנמענים.
            </p>
            {summary.eligible_total_count > summary.eligible_count && (
              <p className="mt-2 text-xs text-amber-800">
                ניתן לבחור עד {summary.eligible_count} זכאים בקמפיין זה;{" "}
                {summary.eligible_total_count - summary.eligible_count} זכאים נוספים אינם מוצגים
                לבחירה.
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
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void createAnnouncementDraft()}
                    disabled={saving || loading}
                    className="gap-1"
                  >
                    <Send className="h-4 w-4" />
                    טיוטה: כ-10 דקות מפרופיל ילד לתוכנית שנתית
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void createPwaInstallInviteDraft()}
                    disabled={saving || loading}
                    className="gap-1"
                    data-testid="button-create-pwa-install-invite-draft"
                  >
                    <Send className="h-4 w-4" />
                    הזמנה: התקנת StepUp בנייד
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={startNewDraft} className="gap-1">
                    <Plus className="h-4 w-4" />
                    טיוטה חדשה
                  </Button>
                </div>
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
                            {draft.campaign_status === "scheduled" && draft.scheduled_at
                              ? `מתוזמנת ל-${new Intl.DateTimeFormat("he-IL", {
                                  timeZone: ISRAEL_TIME_ZONE,
                                  dateStyle: "short",
                                  timeStyle: "short",
                                }).format(new Date(draft.scheduled_at))}`
                              : `עודכנה ${new Date(draft.updated_at).toLocaleString("he-IL")}`}
                          </span>
                        </span>
                      </label>
                    ))
                  )}
                </CardContent>
              </Card>
              <div className="mt-3">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 w-full justify-between"
                  aria-expanded={showSentDrafts}
                  aria-controls="sent-email-drafts"
                  onClick={() => setShowSentDrafts((current) => !current)}
                >
                  <span>הודעות שנשלחו שאפשר להשתמש בהן שוב ({sentDrafts.length})</span>
                  <span aria-hidden="true">{showSentDrafts ? "−" : "+"}</span>
                </Button>
                {showSentDrafts && (
                  <Card id="sent-email-drafts" className="mt-2">
                    <CardContent className="space-y-2 p-3">
                      {sentDrafts.length === 0 ? (
                        <p className="rounded-lg border border-dashed p-4 text-center text-sm text-slate-500">
                          עדיין אין הודעות שנשלחו שאפשר לשכפל.
                        </p>
                      ) : (
                        sentDrafts.map((sentDraft) => (
                          <div
                            key={sentDraft.id}
                            className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0">
                              <p className="break-words text-sm font-semibold text-slate-900">
                                {sentDraft.subject}
                              </p>
                              <p className="mt-1 text-xs text-slate-500">
                                נשלחה {new Date(sentDraft.updated_at).toLocaleString("he-IL")}
                              </p>
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              className="min-h-11 shrink-0 gap-2"
                              disabled={Boolean(reusingDraftId) || saving || sending}
                              onClick={() => void reuseSentDraft(sentDraft)}
                            >
                              {reusingDraftId === sentDraft.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Copy className="h-4 w-4" />
                              )}
                              העתקה לטיוטה חדשה
                            </Button>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>
                )}
              </div>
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
                  {selectedDraftIsPwaInvite && (
                    <p
                      className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm leading-6 text-teal-950"
                      data-testid="status-pwa-invite-template"
                    >
                      זו תבנית קבועה להזמנת התקנה. התוכן והנושא נעולים כדי לשמור על העיצוב;
                      המערכת תוסיף קישור אישי להסרה לכל נמען.
                    </p>
                  )}
                  <label className="block space-y-1.5 text-sm font-medium text-slate-800">
                    נושא
                    <Input
                      value={subject}
                          disabled={Boolean(selectedDraft?.campaign_id) || selectedDraftIsPwaInvite}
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
                          disabled={Boolean(selectedDraft?.campaign_id) || selectedDraftIsPwaInvite}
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
                        בחירת נמענים
                      </legend>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <label className="relative flex-1">
                          <span className="sr-only">חיפוש נמען לפי שם או כתובת מייל</span>
                          <Input
                            type="search"
                            value={recipientSearch}
                            onChange={(event) => setRecipientSearch(event.target.value)}
                            className="min-h-11 text-base"
                            placeholder="חיפוש לפי שם או כתובת מייל"
                            aria-label="חיפוש נמען לפי שם או כתובת מייל"
                            disabled={audienceSelectionLocked}
                          />
                        </label>
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={selectVisibleRecipients}
                            disabled={audienceSelectionLocked || visibleRecipients.length === 0}
                          >
                            סמן את כל המוצגים
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setSelectedRecipientIds([]);
                              setConfirmationOpen(false);
                              setConfirmed(false);
                            }}
                            disabled={audienceSelectionLocked || selectedRecipientIds.length === 0}
                          >
                            נקה בחירה
                          </Button>
                        </div>
                      </div>
                      <p className="text-sm font-semibold text-slate-800">
                        נבחרו {selectedRecipientCount} מתוך {eligibleRecipients.length} זכאים
                      </p>
                      {eligibleRecipients.length === 0 ? (
                        <p className="rounded-md border border-dashed border-slate-300 p-4 text-center text-sm text-slate-600">
                          אין כרגע נמענים זכאים להצגה.
                        </p>
                      ) : visibleRecipients.length === 0 ? (
                        <p className="rounded-md border border-dashed border-slate-300 p-4 text-center text-sm text-slate-600">
                          לא נמצאו זכאים התואמים לחיפוש.
                        </p>
                      ) : (
                        <ul className="max-h-72 divide-y overflow-y-auto rounded-md border border-slate-200 bg-white">
                          {visibleRecipients.map((recipient) => (
                            <li key={recipient.id}>
                              <label className="flex min-h-12 cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-blue-50">
                                <input
                                  type="checkbox"
                                  className="mt-1 h-5 w-5 shrink-0 accent-blue-700"
                                  checked={selectedRecipientSet.has(recipient.id)}
                                  onChange={(event) =>
                                    toggleRecipient(recipient.id, event.target.checked)
                                  }
                                  aria-label={`בחירת ${recipient.full_name || "ללא שם"}, ${recipient.email}`}
                                />
                                <span className="min-w-0 flex-1">
                                  <span className="block break-words text-sm font-medium text-slate-900">
                                    {recipient.full_name || "ללא שם"}
                                  </span>
                                  <span className="block break-all text-xs text-slate-600" dir="ltr">
                                    {recipient.email}
                                  </span>
                                </span>
                              </label>
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="text-xs leading-5 text-slate-600">
                        הרשימה כוללת רק משתמשים פעילים ומאומתים עם הסכמה מפורשת פעילה. השרת בודק
                        שוב את ההסכמה לכל נמען ממש לפני השליחה.
                      </p>
                      {selectionRecoveryMissing && (
                        <p role="alert" className="text-sm leading-6 text-amber-900">
                          לא ניתן לשחזר את בחירת הנמענים של ניסיון השליחה הקודם בדפדפן הזה. לא ניתן
                          לשנות את הקהל או להמשיך לניסיון אחר מתוך הטיוטה, כדי למנוע שליחה כפולה.
                        </p>
                      )}
                      {selectedDraft?.campaign_id &&
                        !selectionRecoveryMissing &&
                        selectedRecipientIds.length > 0 &&
                        !selectedRecipientsAreCurrent && (
                        <p role="alert" className="text-sm text-amber-900">
                          חלק מהנמענים שנבחרו כבר אינם זכאים. השליחה חסומה כדי לשמור על ההסכמה ועל
                          מניעת כפילויות.
                        </p>
                      )}
                    </fieldset>
                  )}
                  <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                    <Button type="button" onClick={() => void saveDraft()} disabled={!canSave || saving || Boolean(selectedDraft?.campaign_id) || selectedDraftIsPwaInvite} className="gap-2">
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
                      {selectedDraft?.campaign_status === "scheduled" ? (
                        <div className="space-y-3 rounded-lg border border-indigo-200 bg-indigo-50 p-4">
                          <p className="text-sm leading-6 text-indigo-950">
                            העדכון מתוזמן ל-
                            {selectedDraft.scheduled_at
                              ? new Intl.DateTimeFormat("he-IL", {
                                  timeZone: ISRAEL_TIME_ZONE,
                                  dateStyle: "medium",
                                  timeStyle: "short",
                                }).format(new Date(selectedDraft.scheduled_at))
                              : "מועד שנשמר במערכת"}{" "}
                            לפי שעון ישראל. לפני השליחה תיבדק שוב ההסכמה של כל נמען.
                          </p>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => void cancelScheduledDraft()}
                            disabled={scheduling}
                            className="min-h-11 gap-2"
                          >
                            {scheduling ? <Loader2 className="h-4 w-4 animate-spin" /> : <Archive className="h-4 w-4" />}
                            ביטול התזמון
                          </Button>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div className="space-y-2 rounded-lg border border-blue-100 bg-blue-50 p-3">
                            <label className="block space-y-1.5 text-sm font-medium text-blue-950">
                              מועד שליחה לפי שעון ישראל
                              <Input
                                type="datetime-local"
                                value={scheduleAt}
                                onChange={(event) => {
                                  setScheduleAt(event.target.value);
                                  setScheduleConfirmationOpen(false);
                                  setScheduleConfirmed(false);
                                }}
                                disabled={Boolean(selectedDraft?.campaign_id) || scheduling}
                                className="min-h-11 bg-white text-base"
                                aria-label="מועד שליחת העדכון לפי שעון ישראל"
                              />
                            </label>
                            <p className="text-xs leading-5 text-blue-900">
                              ברירת המחדל היא מחר ב־09:00. אפשר לבחור עד 100 נמענים פעילים ומאומתים
                              שאישרו קבלת עדכונים. מי שיסיר הסכמה לפני השליחה ידולג.
                            </p>
                            {selectedDraftHasEdits && (
                              <p role="alert" className="text-sm text-amber-900">
                                שמרו את שינויי הטיוטה לפני תזמון.
                              </p>
                            )}
                          </div>
                          {!scheduleConfirmationOpen ? (
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => {
                                setError(null);
                                setScheduleConfirmationOpen(true);
                                setScheduleConfirmed(false);
                                setConfirmationOpen(false);
                                setConfirmed(false);
                              }}
                              disabled={!canSchedule}
                              className="min-h-12 w-full gap-2"
                              data-testid="prepare-schedule"
                            >
                              <Clock3 className="h-4 w-4" />
                              תזמון שליחה ל־{selectedRecipientLabel}
                            </Button>
                          ) : (
                            <div className="space-y-3 rounded-lg border border-indigo-300 bg-indigo-50 p-3">
                              <p className="text-sm leading-6 text-indigo-950">
                                העדכון יישלח פעם אחת ב-
                                {scheduledAtUtc
                                  ? new Intl.DateTimeFormat("he-IL", {
                                      timeZone: ISRAEL_TIME_ZONE,
                                      dateStyle: "medium",
                                      timeStyle: "short",
                                    }).format(new Date(scheduledAtUtc))
                                  : "מועד לא תקין"}{" "}
                                רק לנמענים שנבחרו כאן ושעדיין יהיו בעלי הסכמה פעילה בזמן השליחה:
                              </p>
                              <ul className="max-h-40 space-y-1 overflow-y-auto rounded-md border border-indigo-200 bg-white p-2 text-sm">
                                {selectedRecipients.map((recipient) => (
                                  <li key={recipient.id} className="break-words">
                                    <span className="font-medium">{recipient.full_name || "ללא שם"}</span>
                                    <span className="mx-1 text-slate-500">·</span>
                                    <span dir="ltr">{recipient.email}</span>
                                  </li>
                                ))}
                              </ul>
                              <p className="text-xs leading-5 text-indigo-900">
                                לכל הודעה יצורף קישור אישי להסרה מהרשימה וגם תמיכה בהסרה דרך ספק הדואר.
                              </p>
                              <label className="flex cursor-pointer items-start gap-3 text-sm leading-6 text-slate-800">
                                <input
                                  type="checkbox"
                                  checked={scheduleConfirmed}
                                  onChange={(event) => setScheduleConfirmed(event.target.checked)}
                                  className="mt-1 h-5 w-5 shrink-0 accent-indigo-700"
                                />
                                <span>בדקתי את התוכן ואת רשימת הנמענים, ואני מאשר/ת לתזמן את השליחה.</span>
                              </label>
                              <div className="flex flex-col gap-2 sm:flex-row">
                                <Button
                                  type="button"
                                  onClick={() => void scheduleSelectedDraft()}
                                  disabled={!scheduleConfirmed || !canSchedule}
                                  className="min-h-12 flex-1 gap-2"
                                  data-testid="confirm-schedule"
                                >
                                  {scheduling ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clock3 className="h-4 w-4" />}
                                  {scheduling ? "מתזמן..." : "אישור תזמון"}
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  onClick={() => {
                                    setScheduleConfirmationOpen(false);
                                    setScheduleConfirmed(false);
                                  }}
                                  disabled={scheduling}
                                >
                                  חזרה לעריכה
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                      {selectedDraft?.campaign_status !== "scheduled" && (!confirmationOpen ? (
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
                          הכנת שליחה ל־{selectedRecipientLabel}
                        </Button>
                      ) : (
                        <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
                          <p className="text-sm leading-6 text-amber-950">
                            ההודעה תישלח רק לנמענים המפורטים כאן, לאחר בדיקה חוזרת של הסכמה פעילה:
                          </p>
                          <ul className="max-h-40 space-y-1 overflow-y-auto rounded-md border border-amber-200 bg-white p-2 text-sm">
                            {selectedRecipients.map((recipient) => (
                              <li key={recipient.id} className="break-words">
                                <span className="font-medium">{recipient.full_name || "ללא שם"}</span>
                                <span className="mx-1 text-slate-500">·</span>
                                <span dir="ltr">{recipient.email}</span>
                              </li>
                            ))}
                          </ul>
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
                      ))}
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
                          {campaign.scheduled_at
                            ? `מועד תזמון: ${new Intl.DateTimeFormat("he-IL", {
                                timeZone: ISRAEL_TIME_ZONE,
                                dateStyle: "medium",
                                timeStyle: "short",
                              }).format(new Date(campaign.scheduled_at))}`
                            : new Date(campaign.created_at).toLocaleString("he-IL")}
                        </p>
                      </div>
                      <span className="w-fit rounded-full bg-slate-100 px-3 py-1 text-xs">
                        {{
                          scheduled: "מתוזמן",
                          processing: "בתהליך",
                          partial: "הושלם חלקית",
                          completed: "הושלם",
                          failed: "נכשל",
                          cancelled: "בוטל",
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
