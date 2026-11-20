import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Clock3,
  Loader2,
  Mail,
  RotateCw,
  Search,
  Sparkles,
  Users,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { invokeApi } from "@/lib/apiClient";
import { showSuccess } from "@/utils/toast";

type EmailRecipient = {
  id: string;
  full_name: string | null;
  email: string;
  profession: string | null;
};

type SendResult = {
  sent: number;
  failed: number;
  skipped?: number;
  campaign_id?: string;
  already_processed?: boolean;
  processing?: boolean;
  campaign_type?: "direct" | "marketing";
  subject?: string;
  content?: string;
  results: Array<{
    id: string;
    full_name: string | null;
    email: string;
    sent: boolean;
    skipped?: boolean;
    error?: string;
  }>;
};

type EmailDraft = {
  subject: string;
  body: string;
};

type CampaignPreview = {
  key: string;
  html: string;
  eligibleCount: number;
  loading: boolean;
  error: string | null;
};

type CampaignHistoryItem = {
  subject: string;
  status: "processing" | "partial" | "completed" | "failed" | string;
  recipient_count: number;
  sent_count: number;
  skipped_count: number;
  failed_count: number;
  failure_codes?: Record<string, number>;
  created_at: string;
  updated_at: string;
};

const CAMPAIGN_FAILURE_LABELS: Record<string, string> = {
  daily_quota_exceeded: "מכסת שליחה יומית",
  monthly_quota_exceeded: "מכסת שליחה חודשית",
  rate_limited: "הגבלת קצב שליחה",
  sender_domain_unverified: "דומיין השולח לא מאומת",
  sender_or_permission: "הרשאת שולח",
  request_rejected: "הבקשה נדחתה",
  provider_unavailable: "שירות הדיוור לא זמין",
  provider_rejected: "שירות הדיוור דחה את ההודעה",
  network_error: "תקלה בתקשורת",
  delivery_error: "תקלה בשליחה",
  campaign_result_persist_failed: "לא ניתן לשמור את תוצאת השליחה",
  other: "סיבות אחרות",
};

type PreviewContentBlock =
  | { type: "paragraph"; lines: string[] }
  | { type: "list"; items: string[] }
  | { type: "sectionHeading"; number: string; title: string };

const DEFAULT_AI_LANGUAGE = "hebrew";
const DEFAULT_AI_TONE = "professional";
const DEFAULT_EMAIL_SUBJECT = "ברוכים הבאים ל-STEPUP";
const DEFAULT_EMAIL_CONTENT = `שלום,

שמחים להזמין אתכם להשתמש ב-STEPUP — מערכת שמרכזת במקום אחד את העבודה המקצועית, התיעוד והתוכניות שלכם.

באפליקציה תוכלו:
• לנהל את העבודה המקצועית בצורה מסודרת
• ליצור ולערוך תוכניות ותיעוד
• לעבוד באופן פרטי או במסגרת ארגונית

נשמח לראותכם איתנו.

בברכה,
צוות STEPUP`;
const MARKETING_EMAIL_SUBJECT =
  "עדכונים חדשים ב-STEPUP: תמיכה מלאה בתח״י, תל״א משותפת ותפקיד גננת";
const MARKETING_EMAIL_CONTENT = `שלום רב,

שמחים לעדכן על סדרת שדרוגים ויכולות חדשות שעלו לאוויר במערכת STEPUP, שנועדו להקל על עבודת הצוות החינוכי והטיפולי ולהפוך את בניית התוכניות האישיות למדויקת ומהירה יותר:

1. תמיכה מלאה במסלול תח״י (תוכנית חינוכית יחידנית)
התאמנו את המערכת לעבודה במסגרות שילוב וחינוך רגיל:
• פרופיל תפקודי מאוחד וזיקה ברורה לתוכנית הלימודים הכיתתית.
• הגדרת מטרות SMART עם 3 יעדים מדידים לכל מטרה, לצד התאמות, שינויים, חלופות והנחיית סייעת.
• ייבוא קל ומהיר של תרומות ותצפיות שכבר מולאו על ידי הצוות ונתוני תרגול מהמאגר הפעיל.
• ייצוא מסמך Word (DOCX) רשמי, מסודר ומוכן לחתימה בהתאם לדרישות משרד החינוך.

2. תל״א ותל״א משותפת (אקולוגית)
שדרוג תהליך הבנייה המשותפת לצוותים רב-מקצועיים:
• שילוב מובנה של תרומות הצוות, ניהול יעדים במאגר הפעיל ותיעוד שוטף של מפגשים והתקדמות לאורך השנה.

3. הוספת תפקיד גננת (7 מקצועות במערכת)
הרחבנו את ההתאמה האישית במערכת ל-7 מקצועות:
• תמיכה ייעודית בתפקיד גננת עם הבחנה מותאמת בין גן רגיל, גן שילוב וחינוך מיוחד.
• שאלונים ותצפיות המותאמים לסביבת הגן ולמסגרת החינוכית, והשתלבות מלאה בתל״א ובתח״י.

מוזמנים להיכנס למערכת, להתנסות ביכולות החדשות ולשתף אותנו במשוב:
https://stepupapp.co

בברכה,
צוות STEPUP`;

function createCampaignUuid(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === "x" ? random : (random & 0x3) | 0x8).toString(16);
  });
}

async function campaignStorageFingerprint(value: string): Promise<string> {
  try {
    if (globalThis.crypto?.subtle) {
      const digest = await globalThis.crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(value),
      );
      return [...new Uint8Array(digest)]
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
    }
  } catch {
    // Keep retry recovery available when Web Crypto is blocked.
  }
  let hash = 0xcbf29ce484222325n;
  for (let index = 0; index < value.length; index += 1) {
    hash = BigInt.asUintN(
      64,
      (hash ^ BigInt(value.charCodeAt(index))) * 0x100000001b3n,
    );
  }
  return hash.toString(16).padStart(16, "0");
}

function recipientLabel(recipient: EmailRecipient): string {
  return recipient.full_name?.trim() || recipient.email;
}

function deliveryFailureLabel(error?: string): string {
  switch (error) {
    case "rate_limited":
      return "ספק המייל הגביל זמנית את קצב השליחה.";
    case "daily_quota_exceeded":
      return "מכסת השליחה היומית של ספק המייל הסתיימה.";
    case "monthly_quota_exceeded":
      return "מכסת השליחה החודשית של ספק המייל הסתיימה.";
    case "sender_domain_unverified":
      return "דומיין כתובת השולח אינו מאומת אצל ספק המייל.";
    case "sender_or_permission":
      return "ספק המייל דחה את כתובת השולח או את ההרשאה.";
    case "request_rejected":
      return "ספק המייל דחה את הבקשה; בדקו את כתובת הנמען או את תוכן ההודעה.";
    case "provider_unavailable":
      return "ספק המייל אינו זמין כרגע.";
    case "network_error":
      return "החיבור לספק המייל נכשל; בדקו את יומן השליחות לפני ניסיון חוזר.";
    case "delivery_error":
      return "אירעה שגיאה בזמן הכנת או שליחת ההודעה.";
    default:
      return "ספק המייל לא אישר את השליחה. אפשר לבדוק את יומן השליחות.";
  }
}

function previewContentBlocks(content: string): PreviewContentBlock[] {
  return content
    .replaceAll("\r\n", "\n")
    .split(/\n{2,}/)
    .map((block): PreviewContentBlock | null => {
      const lines = block
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      if (lines.length === 0) return null;

      if (lines.length === 1) {
        const heading = /^(\d{1,2}\.)\s+(.+)$/.exec(lines[0]);
        if (heading) {
          return {
            type: "sectionHeading",
            number: heading[1],
            title: heading[2],
          };
        }
      }

      if (lines.every((line) => /^[•*-]\s+/.test(line))) {
        return {
          type: "list",
          items: lines.map((line) => line.replace(/^[•*-]\s+/, "")),
        };
      }

      return { type: "paragraph", lines };
    })
    .filter((block): block is PreviewContentBlock => block !== null);
}

export function AdminEmailDialog() {
  const [open, setOpen] = useState(false);
  const [marketingMode, setMarketingMode] = useState(false);
  const [recipients, setRecipients] = useState<EmailRecipient[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [subject, setSubject] = useState(DEFAULT_EMAIL_SUBJECT);
  const [content, setContent] = useState(DEFAULT_EMAIL_CONTENT);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiLanguage, setAiLanguage] = useState(DEFAULT_AI_LANGUAGE);
  const [aiTone, setAiTone] = useState(DEFAULT_AI_TONE);
  const [aiDraft, setAiDraft] = useState<EmailDraft | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [loadingRecipients, setLoadingRecipients] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sendResult, setSendResult] = useState<SendResult | null>(null);
  const [campaignConfirmationOpen, setCampaignConfirmationOpen] = useState(false);
  const [campaignConfirmed, setCampaignConfirmed] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [campaignPreview, setCampaignPreview] = useState<CampaignPreview | null>(null);
  const [showCampaignHistory, setShowCampaignHistory] = useState(false);
  const [campaignHistory, setCampaignHistory] = useState<CampaignHistoryItem[]>([]);
  const [loadingCampaignHistory, setLoadingCampaignHistory] = useState(false);
  const [campaignHistoryError, setCampaignHistoryError] = useState<string | null>(null);
  const campaignIdRef = useRef<{
    key: string;
    id: string;
    storageKey: string;
  } | null>(null);
  const draftRequestRef = useRef(0);
  const recipientsRequestRef = useRef(0);
  const previewRequestRef = useRef(0);

  const resetForm = () => {
    draftRequestRef.current += 1;
    recipientsRequestRef.current += 1;
    previewRequestRef.current += 1;
    setMarketingMode(false);
    setSelectedIds(new Set());
    setSearch("");
    setSubject(DEFAULT_EMAIL_SUBJECT);
    setContent(DEFAULT_EMAIL_CONTENT);
    setAiPrompt("");
    setAiLanguage(DEFAULT_AI_LANGUAGE);
    setAiTone(DEFAULT_AI_TONE);
    setAiDraft(null);
    setDrafting(false);
    setAiError(null);
    setError(null);
    setSendResult(null);
    setCampaignConfirmationOpen(false);
    setCampaignConfirmed(false);
    setCampaignPreview(null);
    setShowCampaignHistory(false);
    campaignIdRef.current = null;
  };

  const loadRecipients = async (
    action: "recipients" | "marketing_recipients" = "recipients",
  ) => {
    const requestId = ++recipientsRequestRef.current;
    setLoadingRecipients(true);
    setRecipients([]);
    setError(null);
    const { data, error: apiError } = await invokeApi("admin/email-messages", {
      action,
    });
    if (requestId !== recipientsRequestRef.current) return;
    if (apiError) {
      setError(apiError.message || "לא ניתן לטעון את רשימת המטפלים.");
    } else {
      setRecipients(
        Array.isArray(data?.recipients) ? (data.recipients as EmailRecipient[]) : [],
      );
    }
    setLoadingRecipients(false);
  };

  const loadCampaignHistory = async () => {
    setLoadingCampaignHistory(true);
    setCampaignHistoryError(null);
    const { data, error: apiError } = await invokeApi("admin/email-messages", {
      action: "campaign_history",
    });
    if (apiError) {
      setCampaignHistoryError(apiError.message || "לא ניתן לטעון את היסטוריית העדכונים.");
      setCampaignHistory([]);
    } else {
      setCampaignHistory(
        Array.isArray(data?.campaigns)
          ? (data.campaigns as CampaignHistoryItem[])
          : [],
      );
    }
    setLoadingCampaignHistory(false);
  };

  useEffect(() => {
    if (open) {
      void loadRecipients("recipients");
    }
  }, [open]);

  const changeCampaignMode = async (enabled: boolean) => {
    setMarketingMode(enabled);
    setSelectedIds(new Set());
    setSearch("");
    setSendResult(null);
    setError(null);
    setSubject(enabled ? MARKETING_EMAIL_SUBJECT : DEFAULT_EMAIL_SUBJECT);
    setContent(enabled ? MARKETING_EMAIL_CONTENT : DEFAULT_EMAIL_CONTENT);
    setAiDraft(null);
    setAiPrompt("");
    await loadRecipients(enabled ? "marketing_recipients" : "recipients");
  };

  const filteredRecipients = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return recipients;
    return recipients.filter((recipient) =>
      [recipient.full_name, recipient.email, recipient.profession]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase().includes(query)),
    );
  }, [recipients, search]);

  const previewBlocks = useMemo(() => previewContentBlocks(content), [content]);
  const campaignPreviewKey = useMemo(
    () =>
      JSON.stringify({
        recipientIds: [...selectedIds].sort(),
        subject: subject.trim(),
        content: content.trim(),
      }),
    [selectedIds, subject, content],
  );

  useEffect(() => {
    setCampaignConfirmed(false);
  }, [campaignPreviewKey]);

  const getCampaignId = async () => {
    if (campaignIdRef.current?.key === campaignPreviewKey) {
      return campaignIdRef.current.id;
    }
    const fingerprint = await campaignStorageFingerprint(campaignPreviewKey);
    const storageKey = `stepup:admin-email-campaign:${fingerprint}`;
    let campaignId: string | null = null;
    try {
      const stored = window.sessionStorage.getItem(storageKey);
      if (stored && /^[0-9a-f-]{36}$/i.test(stored)) campaignId = stored;
    } catch {
      // Session storage can be disabled by browser privacy settings.
    }
    campaignId ??= createCampaignUuid();
    try {
      window.sessionStorage.setItem(storageKey, campaignId);
    } catch {
      // In-memory idempotency remains active if storage is unavailable.
    }
    campaignIdRef.current = { key: campaignPreviewKey, id: campaignId, storageKey };
    return campaignId;
  };

  const clearCampaignId = () => {
    if (!campaignIdRef.current) return;
    try {
      window.sessionStorage.removeItem(campaignIdRef.current.storageKey);
    } catch {
      // No further local cleanup is needed after completion.
    }
  };

  useEffect(() => {
    const requestId = ++previewRequestRef.current;
    if (!marketingMode) {
      setCampaignPreview(null);
      return;
    }
    if (selectedIds.size === 0 || !subject.trim() || !content.trim()) {
      setCampaignPreview({
        key: campaignPreviewKey,
        html: "",
        eligibleCount: 0,
        loading: false,
        error: null,
      });
      return;
    }

    setCampaignPreview({
      key: campaignPreviewKey,
      html: "",
      eligibleCount: 0,
      loading: true,
      error: null,
    });
    let active = true;
    const timeout = window.setTimeout(async () => {
      const { data, error: apiError } = await invokeApi("admin/email-messages", {
        action: "preview",
        campaign_type: "marketing",
        recipient_ids: [...selectedIds],
        subject: subject.trim(),
        content: content.trim(),
      });
      if (!active || requestId !== previewRequestRef.current) return;
      if (
        apiError ||
        typeof data?.html !== "string" ||
        typeof data?.eligible_count !== "number"
      ) {
        setCampaignPreview({
          key: campaignPreviewKey,
          html: "",
          eligibleCount: 0,
          loading: false,
          error:
            apiError?.message ||
            "לא ניתן להציג את האימייל הסופי. נסו לרענן את רשימת הנמענים.",
        });
        return;
      }
      setCampaignPreview({
        key: campaignPreviewKey,
        html: data.html,
        eligibleCount: data.eligible_count,
        loading: false,
        error: null,
      });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [marketingMode, selectedIds, subject, content, campaignPreviewKey]);

  const campaignPreviewIsCurrent =
    marketingMode &&
    campaignPreview?.key === campaignPreviewKey &&
    !campaignPreview.loading &&
    !campaignPreview.error &&
    campaignPreview.eligibleCount === selectedIds.size &&
    campaignPreview.eligibleCount > 0;

  const toggleRecipient = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setSendResult(null);
  };

  const toggleFilteredRecipients = () => {
    setSelectedIds((current) => {
      const next = new Set(current);
      const allSelected =
        filteredRecipients.length > 0 &&
        filteredRecipients.every((recipient) => next.has(recipient.id));
      filteredRecipients.forEach((recipient) => {
        if (allSelected) next.delete(recipient.id);
        else next.add(recipient.id);
      });
      return next;
    });
    setSendResult(null);
  };

  const generateDraft = async () => {
    const trimmedPrompt = aiPrompt.trim();
    if (!trimmedPrompt) {
      setAiError("יש לתאר איזו הודעה תרצו לנסח.");
      return;
    }

    const requestId = ++draftRequestRef.current;
    setDrafting(true);
    setAiDraft(null);
    setAiError(null);
    const { data, error: apiError } = await invokeApi("admin/email-messages", {
      action: "draft",
      prompt: trimmedPrompt,
      language: aiLanguage,
      tone: aiTone,
    });

    if (requestId !== draftRequestRef.current) return;
    setDrafting(false);
    if (apiError) {
      setAiError(apiError.message || "יצירת הטיוטה נכשלה. נסו שוב.");
      return;
    }

    const draft = data?.draft;
    if (
      !draft ||
      typeof draft.subject !== "string" ||
      typeof draft.body !== "string" ||
      !draft.subject.trim() ||
      !draft.body.trim()
    ) {
      setAiError("ה-AI החזיר טיוטה שאינה תקינה. נסו שוב.");
      return;
    }
    setAiDraft({ subject: draft.subject, body: draft.body });
  };

  const applyDraft = () => {
    if (!aiDraft) return;
    setSubject(aiDraft.subject);
    setContent(aiDraft.body);
    setAiDraft(null);
    setAiError(null);
  };

  const sendEmail = async (
    recipientIds: string[] = [...selectedIds],
    previousResult?: SendResult,
    marketingConfirmed = false,
  ) => {
    const trimmedSubject = previousResult?.subject ?? subject.trim();
    const trimmedContent = previousResult?.content ?? content.trim();
    const campaignType =
      previousResult?.campaign_type ?? (marketingMode ? "marketing" : "direct");
    const campaignId =
      campaignType === "marketing"
        ? previousResult?.campaign_id ?? (await getCampaignId())
        : undefined;
    if (recipientIds.length === 0) {
      setError("יש לבחור לפחות מטפל אחד.");
      return;
    }
    if (!trimmedSubject || !trimmedContent) {
      setError("יש למלא נושא ותוכן לפני השליחה.");
      return;
    }

    if (campaignType === "marketing" && !previousResult && !campaignPreviewIsCurrent) {
      setError("יש להמתין לאימות מספר הנמענים לפני השליחה.");
      return;
    }
    if (campaignType === "marketing" && !marketingConfirmed) {
      setError("יש לאשר במפורש את שליחת העדכון.");
      return;
    }

    setSending(true);
    setCampaignConfirmationOpen(false);
    setError(null);
    if (!previousResult) setSendResult(null);
    const { data, error: apiError } = await invokeApi("admin/email-messages", {
      action: "send",
      campaign_type: campaignType,
      ...(campaignType === "marketing"
        ? { marketing_confirmed: marketingConfirmed }
        : {}),
      ...(campaignId ? { campaign_id: campaignId } : {}),
      recipient_ids: recipientIds,
      subject: trimmedSubject,
      content: trimmedContent,
    });
    setSending(false);

    if (apiError) {
      setError(apiError.message || "שליחת האימייל נכשלה.");
      return;
    }

    const result = data as SendResult;
    if (result.already_processed) {
      showSuccess("הקמפיין הזה כבר טופל. לא נשלחה הודעה נוספת.");
      clearCampaignId();
      setOpen(false);
      resetForm();
      return;
    }
    const resultWithContext: SendResult = {
      ...result,
      campaign_type: campaignType,
      subject: trimmedSubject,
      content: trimmedContent,
    };
    if (previousResult) {
      const retryResults = new Map(result.results.map((recipient) => [recipient.id, recipient]));
      const mergedResults = previousResult.results.map(
        (recipient) => retryResults.get(recipient.id) ?? recipient,
      );
      const sent = mergedResults.filter((recipient) => recipient.sent).length;
      const failed = mergedResults.filter(
        (recipient) => !recipient.sent && !recipient.skipped,
      ).length;
      const mergedResult: SendResult = {
        ...previousResult,
        campaign_type: campaignType,
        subject: trimmedSubject,
        content: trimmedContent,
        sent,
        failed,
        results: mergedResults,
      };
      setSelectedIds(
        new Set(mergedResults.filter((recipient) => !recipient.sent).map((recipient) => recipient.id)),
      );
      if (failed > 0) {
        setSendResult(mergedResult);
        return;
      }
      showSuccess(
        `השליחה הושלמה: נשלחו מחדש ${result.sent} אימיילים, ובסך הכול ${sent} מתוך ${mergedResults.length}.`,
      );
      clearCampaignId();
      setOpen(false);
      resetForm();
      return;
    }
    if (result.failed > 0) {
      setSendResult(resultWithContext);
      setSelectedIds(
        new Set(result.results.filter((recipient) => !recipient.sent).map((recipient) => recipient.id)),
      );
      return;
    }

    showSuccess(
      campaignType === "marketing"
        ? `העדכון נשלח בהצלחה ל־${result.sent} משתמשים שנרשמו.`
        : `האימייל נשלח בהצלחה ל־${result.sent} מטפלים.`,
    );
    if (campaignType === "marketing") clearCampaignId();
    setOpen(false);
    resetForm();
  };

  const retryFailedRecipients = () => {
    if (!sendResult || sendResult.failed === 0) return;
    const failedIds = sendResult.results
      .filter((recipient) => !recipient.sent && !recipient.skipped)
      .map((recipient) => recipient.id);
    const retryIds =
      sendResult.campaign_type === "marketing"
        ? sendResult.results.map((recipient) => recipient.id)
        : failedIds;
    void sendEmail(
      retryIds,
      sendResult,
      sendResult.campaign_type === "marketing",
    );
  };

  const sendTestEmail = async () => {
    if (!subject.trim() || !content.trim()) {
      setError("יש למלא נושא ותוכן לפני שליחת מייל בדיקה.");
      return;
    }
    setSendingTest(true);
    setError(null);
    const { error: apiError } = await invokeApi("admin/email-messages", {
      action: "send_test",
      subject: subject.trim(),
      content: content.trim(),
    });
    setSendingTest(false);
    if (apiError) {
      setError(apiError.message || "שליחת מייל הבדיקה נכשלה.");
      return;
    }
    showSuccess("מייל בדיקה נשלח לכתובת המאומתת של המנהל המחובר.");
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sendResult?.failed) {
      setError("כדי למנוע שליחה כפולה, השתמשו באפשרות השליחה מחדש לנכשלים בלבד.");
      return;
    }
    if (selectedIds.size === 0) {
      setError("יש לבחור לפחות מטפל אחד.");
      return;
    }
    if (!subject.trim() || !content.trim()) {
      setError("יש למלא נושא ותוכן לפני השליחה.");
      return;
    }
    setError(null);
    if (marketingMode) {
      if (!campaignPreviewIsCurrent) {
        setError("יש להמתין לאימות מספר הנמענים לפני השליחה.");
        return;
      }
      setCampaignConfirmed(false);
      setCampaignConfirmationOpen(true);
      return;
    }
    void sendEmail();
  };

  return (
    <>
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen && !sending) resetForm();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-2 h-10 text-sm">
          <Mail className="w-4 h-4" />
          שליחת אימייל
        </Button>
      </DialogTrigger>
      <DialogContent
        className="w-[calc(100vw-1rem)] max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-1rem)] overflow-y-auto overscroll-contain p-3 sm:w-full sm:max-w-2xl sm:max-h-[90vh] sm:p-6"
        dir="rtl"
      >
        <DialogHeader className="pr-8 sm:pr-0">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <DialogTitle className="text-right">
              {showCampaignHistory ? "היסטוריית עדכונים" : "שליחת אימייל למטפלים"}
            </DialogTitle>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full gap-2 sm:w-auto"
              onClick={() => {
                const nextShowHistory = !showCampaignHistory;
                setShowCampaignHistory(nextShowHistory);
                if (nextShowHistory) void loadCampaignHistory();
              }}
            >
              {showCampaignHistory ? (
                <>
                  <Mail className="h-4 w-4" />
                  חזרה לשליחת אימייל
                </>
              ) : (
                <>
                  <Clock3 className="h-4 w-4" />
                  היסטוריית עדכונים
                </>
              )}
            </Button>
          </div>
        </DialogHeader>

        {showCampaignHistory ? (
          <section className="mt-2 space-y-3" aria-label="היסטוריית עדכונים">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-slate-600">
                מוצגים עד 100 עדכונים קודמים. פרטי נמענים אינם מוצגים.
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void loadCampaignHistory()}
                disabled={loadingCampaignHistory}
                aria-label="רענון היסטוריית העדכונים"
              >
                <RotateCw className={`h-4 w-4 ${loadingCampaignHistory ? "animate-spin" : ""}`} />
              </Button>
            </div>
            {loadingCampaignHistory ? (
              <div className="flex items-center justify-center gap-2 rounded-lg border py-10 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                טוען היסטוריה...
              </div>
            ) : campaignHistoryError ? (
              <div role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {campaignHistoryError}
              </div>
            ) : campaignHistory.length === 0 ? (
              <div className="rounded-lg border border-dashed px-4 py-10 text-center text-sm text-slate-500">
                עדיין לא נשלחו עדכונים שיווקיים.
              </div>
            ) : (
              <div className="space-y-3">
                {campaignHistory.map((campaign, index) => (
                  <article
                    key={`${campaign.created_at}-${index}`}
                    className="rounded-lg border border-slate-200 bg-white p-3 sm:p-4"
                    data-testid="campaign-history-item"
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <h3 className="break-words text-sm font-semibold text-slate-900">
                          {campaign.subject || "עדכון ללא נושא"}
                        </h3>
                        <p className="mt-1 text-xs text-slate-500">
                          {new Date(campaign.created_at).toLocaleString("he-IL")}
                        </p>
                      </div>
                      <span className="w-fit rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                        {{
                          processing: "בתהליך",
                          partial: "הושלם חלקית",
                          completed: "הושלם",
                          failed: "נכשל",
                        }[campaign.status] ?? "לא ידוע"}
                      </span>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                      <div className="rounded-md bg-slate-50 p-2">
                        <dt className="text-slate-500">נמענים</dt>
                        <dd className="mt-1 font-semibold text-slate-800">{campaign.recipient_count}</dd>
                      </div>
                      <div className="rounded-md bg-emerald-50 p-2">
                        <dt className="text-emerald-700">נשלחו</dt>
                        <dd className="mt-1 font-semibold text-emerald-900">{campaign.sent_count}</dd>
                      </div>
                      <div className="rounded-md bg-amber-50 p-2">
                        <dt className="text-amber-700">דולגו</dt>
                        <dd className="mt-1 font-semibold text-amber-900">{campaign.skipped_count}</dd>
                      </div>
                      <div className="rounded-md bg-red-50 p-2">
                        <dt className="text-red-700">נכשלו</dt>
                        <dd className="mt-1 font-semibold text-red-900">{campaign.failed_count}</dd>
                      </div>
                    </dl>
                    {Object.entries(campaign.failure_codes ?? {}).length > 0 && (
                      <section
                        className="mt-3 border-t border-slate-100 pt-3"
                        aria-label="סיבות כשל מצרפיות"
                        data-testid="campaign-failure-summary"
                      >
                        <h4 className="text-xs font-medium text-slate-600">
                          סיבות כשל
                        </h4>
                        <ul className="mt-2 flex flex-wrap gap-2">
                          {Object.entries(campaign.failure_codes ?? {}).map(
                            ([code, count]) => (
                              <li
                                key={code}
                                className="rounded-md bg-red-50 px-2.5 py-1.5 text-xs text-red-800"
                              >
                                {CAMPAIGN_FAILURE_LABELS[code] ?? "סיבות אחרות"}:{" "}
                                <span className="font-semibold">{count}</span>
                              </li>
                            ),
                          )}
                        </ul>
                      </section>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : (
        <form onSubmit={handleSubmit} className="mt-1 space-y-4 sm:mt-2">
          <section
            className={`space-y-2 rounded-lg border p-3 ${
              marketingMode
                ? "border-teal-300 bg-teal-50"
                : "border-slate-200 bg-slate-50"
            }`}
          >
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={marketingMode}
                onChange={(event) => void changeCampaignMode(event.target.checked)}
                disabled={loadingRecipients || sending}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary"
              />
              <span>
                <span className="block text-sm font-semibold text-slate-800">
                  שליחת עדכון שיווקי — רק למי שבחרו לקבל עדכונים
                </span>
                <span className="mt-1 block text-xs leading-5 text-slate-600">
                  במצב זה יוצגו רק משתמשים שנרשמו במפורש. האימייל יכלול קישור להסרה.
                  משתמשים קיימים אינם נרשמים אוטומטית.
                </span>
              </span>
            </label>
            {marketingMode ? (
              <p className="border-t border-teal-200 pt-2 text-xs font-medium text-teal-900">
                יוצגו רק נמענים פעילים, מאומתים ובעלי הסכמה תקפה. הנמענים המוצגים למטה הם
                היחידים שאפשר לבחור לעדכון הזה.
              </p>
            ) : null}
          </section>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="admin-email-recipients">
                {marketingMode ? "נמענים שנרשמו לעדכונים" : "נמענים"}
              </Label>
              <span className="text-xs text-slate-500" aria-live="polite">
                נבחרו {selectedIds.size}
              </span>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search className="absolute right-3 top-2.5 w-4 h-4 text-slate-400" />
                  <Input
                    id="admin-email-recipients"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="חיפוש לפי שם, אימייל או מקצוע"
                    className="bg-white pr-9 text-base sm:text-sm"
                    disabled={loadingRecipients || sending}
                  />
                </div>
                <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2 text-sm font-medium text-slate-700 hover:bg-white">
                  <input
                    type="checkbox"
                    aria-label="סמן את כל הנמענים המוצגים"
                    checked={
                      filteredRecipients.length > 0 &&
                      filteredRecipients.every((recipient) => selectedIds.has(recipient.id))
                    }
                    onChange={toggleFilteredRecipients}
                    disabled={loadingRecipients || sending || filteredRecipients.length === 0}
                    className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary"
                  />
                  <span>סמן את כל הנמענים המוצגים</span>
                </label>
              </div>
              {search.trim() ? (
                <p className="text-xs text-slate-500">
                  הסימון חל רק על הנמענים שמופיעים בתוצאות החיפוש.
                </p>
              ) : null}

              <div className="max-h-44 overflow-y-auto rounded-md border border-slate-200 bg-white sm:max-h-56">
                {loadingRecipients ? (
                  <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    טוען את רשימת המטפלים...
                  </div>
                ) : filteredRecipients.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 py-8 text-sm text-slate-500">
                    <Users className="w-5 h-5 text-slate-300" />
                    {recipients.length === 0
                      ? marketingMode
                        ? "עדיין אין משתמשים שבחרו לקבל עדכונים במייל."
                        : "אין מטפלים עם כתובת אימייל זמינה."
                      : "לא נמצאו מטפלים התואמים לחיפוש."}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {filteredRecipients.map((recipient) => {
                      const checked = selectedIds.has(recipient.id);
                      return (
                        <label
                          key={recipient.id}
                          className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-slate-50"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRecipient(recipient.id)}
                            disabled={sending}
                            className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-slate-800">
                              {recipientLabel(recipient)}
                            </span>
                            <span className="block truncate text-xs text-slate-500" dir="ltr">
                              {recipient.email}
                              {recipient.profession ? ` · ${recipient.profession}` : ""}
                            </span>
                          </span>
                          {checked && <Check className="w-4 h-4 text-primary shrink-0" />}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
              {marketingMode && !loadingRecipients ? (
                <p className="text-xs text-slate-600" data-testid="eligible-marketing-count">
                  נמענים זכאים לאחר סינון: {recipients.length}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-3 rounded-lg border border-violet-200 bg-violet-50/60 p-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-violet-600" />
              <Label htmlFor="admin-email-ai-prompt">עזרה בניסוח עם AI</Label>
            </div>
            <Textarea
              id="admin-email-ai-prompt"
              value={aiPrompt}
              onChange={(event) => {
                setAiPrompt(event.target.value);
                setAiError(null);
              }}
              maxLength={4_000}
              rows={3}
              disabled={sending || drafting}
              placeholder="לדוגמה: כתבו הודעה מסודרת ומכבדת על שינוי בשעת הישיבה השבועית, כולל מה השתנה ומה צריך לעשות"
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="admin-email-ai-language">שפה</Label>
                <select
                  id="admin-email-ai-language"
                  value={aiLanguage}
                  onChange={(event) => setAiLanguage(event.target.value)}
                  disabled={sending || drafting}
                  className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-base text-slate-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm"
                >
                  <option value="hebrew">עברית</option>
                  <option value="english">אנגלית</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="admin-email-ai-tone">סגנון כתיבה</Label>
                <select
                  id="admin-email-ai-tone"
                  value={aiTone}
                  onChange={(event) => setAiTone(event.target.value)}
                  disabled={sending || drafting}
                  className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-base text-slate-800 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm"
                >
                  <option value="professional">מקצועי</option>
                  <option value="friendly">ידידותי</option>
                  <option value="concise">תמציתי</option>
                </select>
              </div>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-violet-800">
                ה-AI ייצור טיוטה בלבד. אפשר לערוך אותה לפני השליחה.
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => void generateDraft()}
                disabled={sending || drafting || !aiPrompt.trim()}
                className="w-full shrink-0 gap-2 border-violet-300 bg-white text-violet-700 hover:bg-violet-100 sm:w-auto"
              >
                {drafting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    מנסח טיוטה...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    יצירת טיוטה
                  </>
                )}
              </Button>
            </div>
            {aiError && (
              <div role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
                {aiError}
              </div>
            )}
            {aiDraft && (
              <div className="rounded-md border border-violet-200 bg-white p-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-semibold text-violet-700">טיוטה מוכנה לעריכה</p>
                  <span className="text-[11px] text-slate-500">נושא + גוף הודעה מסודר</span>
                </div>
                <div className="mt-2 rounded-md bg-slate-50 p-3">
                  <p className="text-xs font-medium text-slate-500">נושא</p>
                  <p className="mt-1 text-sm font-semibold text-slate-800">{aiDraft.subject}</p>
                  <p
                    className="mt-3 max-h-40 overflow-y-auto whitespace-pre-wrap text-sm leading-6 text-slate-700"
                    dir="auto"
                  >
                    {aiDraft.body}
                  </p>
                </div>
                <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setAiDraft(null)}
                    disabled={drafting || sending}
                  >
                    התעלמות
                  </Button>
                  <Button
                    type="button"
                    onClick={applyDraft}
                    disabled={drafting || sending}
                  >
                    שימוש בטיוטה
                  </Button>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="admin-email-subject">נושא</Label>
            <Input
              id="admin-email-subject"
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              maxLength={120}
              required
              disabled={sending}
              className="text-base sm:text-sm"
              dir="auto"
              placeholder="נושא האימייל"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="admin-email-content">תוכן האימייל</Label>
            <Textarea
              id="admin-email-content"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              maxLength={10_000}
              rows={7}
              required
              disabled={sending}
              className="text-base leading-6 sm:text-sm"
              dir="auto"
              placeholder="כתבו כאן הודעה מסודרת: פתיחה, גוף ההודעה, פרטים חשובים וסיום"
            />
            <p className="text-xs text-slate-500">
              העיצוב הקבוע כולל RTL, לוגו STEPUP וכפתור כניסה. אפשר לערוך כאן רק את הנושא והתוכן;
              שורות ריקות ונקודות יישמרו בגוף האימייל.
              {marketingMode ? " קישור ההסרה וקישור WhatsApp לתמיכה יצורפו אוטומטית." : ""}
            </p>
          </div>

          <section className="space-y-2" aria-labelledby="admin-email-preview-title">
            <div className="flex items-center justify-between gap-2">
              <Label id="admin-email-preview-title">תצוגה מקדימה</Label>
              <span className="text-xs text-slate-500">כך האימייל ייראה לנמענים</span>
            </div>
            {marketingMode ? (
              <div className="space-y-3">
                <div className="rounded-2xl border border-slate-200 bg-[#eef4f7] p-3 shadow-sm sm:p-4">
                  <iframe
                    title="תצוגה מקדימה של האימייל השיווקי"
                    data-testid="admin-email-preview-frame"
                    srcDoc={campaignPreview?.html || "<!doctype html><html><body></body></html>"}
                    sandbox=""
                    className="h-[480px] w-full rounded-xl border-0 bg-white sm:h-[560px]"
                  />
                </div>
                <p className="text-xs text-slate-500">
                  קישור ההסרה בתצוגה הוא להמחשה בלבד; בעת השליחה ייווצר קישור אישי לכל נמען.
                </p>
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void sendTestEmail()}
                    disabled={sending || sendingTest || !subject.trim() || !content.trim()}
                    className="w-full sm:w-auto"
                  >
                    {sendingTest ? "שולח מייל בדיקה..." : "שליחת מייל בדיקה אליי"}
                  </Button>
                  <span className="text-xs text-slate-500">
                    הבדיקה תישלח לכתובת המאומתת של המנהל המחובר בלבד.
                  </span>
                </div>
                <div
                  data-testid="campaign-recipient-count"
                  aria-live="polite"
                  className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm font-semibold text-teal-900"
                >
                  {campaignPreview?.loading || campaignPreview?.key !== campaignPreviewKey
                    ? "בודק את מספר הנמענים שנרשמו לעדכונים..."
                    : campaignPreview.error
                      ? campaignPreview.error
                      : `האימייל יישלח ל־${campaignPreview.eligibleCount} משתמשים שנרשמו לעדכונים.`}
                </div>
              </div>
            ) : (
            <div
              data-testid="admin-email-preview"
              className="border border-slate-200 bg-[#eef4f7] p-3 shadow-sm sm:p-4"
              dir="rtl"
            >
              <div className="mx-auto max-w-[620px] overflow-hidden rounded-2xl">
                <div
                  className="px-5 py-6 text-right sm:px-8"
                  dir="rtl"
                  lang="he"
                  style={{
                    backgroundColor: "#102a43",
                    borderRadius: "16px 16px 0 0",
                    direction: "rtl",
                    textAlign: "right",
                    overflowWrap: "break-word",
                  }}
                >
                  <div className="flex items-center gap-3">
                    <img
                      src={`${import.meta.env.BASE_URL}favicon.png`}
                      alt="לוגו STEPUP"
                      width={48}
                      height={48}
                      className="h-12 w-12 rounded-xl"
                    />
                    <div
                      className="text-sm font-bold"
                      style={{ color: "#55d6c2", letterSpacing: "1px" }}
                    >
                      STEPUP
                    </div>
                  </div>
                  <div
                    dir="rtl"
                    lang="he"
                    className="mt-2 max-w-full break-words text-right text-xl font-bold leading-snug text-white sm:text-2xl"
                    style={{
                      direction: "rtl",
                      textAlign: "right",
                      whiteSpace: "normal",
                      overflowWrap: "break-word",
                    }}
                  >
                    כלים שעוזרים להתקדם
                  </div>
                </div>
                <div className="bg-white px-5 pb-6 pt-8 text-right sm:px-8 sm:pb-7">
                  <h2
                    className="mb-6 text-2xl font-bold leading-tight"
                    style={{ color: "#102a43" }}
                  >
                    {subject}
                  </h2>
                  <div className="text-base" style={{ color: "#334e68" }}>
                    {previewBlocks.map((block, blockIndex) =>
                      block.type === "sectionHeading" ? (
                        <h3
                          key={`heading-${blockIndex}`}
                          dir="rtl"
                          lang="he"
                          className="mb-[14px] text-right text-lg font-bold leading-relaxed"
                          style={{ color: "#102a43", direction: "rtl", textAlign: "right" }}
                        >
                          <bdi dir="ltr">{block.number}</bdi>{" "}
                          <span dir="rtl">{block.title}</span>
                        </h3>
                      ) : block.type === "list" ? (
                        <ul
                          key={`list-${blockIndex}`}
                          className="mb-[18px] list-disc space-y-2 pr-[22px]"
                        >
                          {block.items.map((item, itemIndex) => (
                            <li key={`item-${blockIndex}-${itemIndex}`}>{item}</li>
                          ))}
                        </ul>
                      ) : (
                        <p
                          key={`paragraph-${blockIndex}`}
                          className="mb-[18px] leading-relaxed"
                        >
                          {block.lines.map((line, lineIndex) => (
                            <React.Fragment key={`line-${blockIndex}-${lineIndex}`}>
                              {line}
                              {lineIndex < block.lines.length - 1 && <br />}
                            </React.Fragment>
                          ))}
                        </p>
                      ),
                    )}
                  </div>
                  <div className="my-7 mb-[26px]">
                    <a
                      href="https://stepupapp.co"
                      onClick={(event) => event.preventDefault()}
                      className="inline-block rounded-[10px] px-7 py-3.5 text-base font-bold text-white no-underline"
                      style={{ backgroundColor: "#13b8a6" }}
                      >
                      כניסה ל-STEPUP
                    </a>
                  </div>
                  <p className="text-[13px] leading-relaxed" style={{ color: "#627d98" }}>
                    הכפתור יוביל אתכם לאפליקציית STEPUP. אם לא ביקשתם לקבל את ההודעה, אפשר
                    להתעלם ממנה.
                  </p>
                </div>
                <div
                  className="px-5 py-[18px] text-center text-xs"
                  style={{
                    backgroundColor: "#f7fafc",
                    borderRadius: "0 0 16px 16px",
                    color: "#829ab1",
                  }}
                >
                  STEPUP · מערכת עבודה מקצועית למטפלים
                </div>
              </div>
            </div>
            )}
          </section>

          {error && (
            <div role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          {sendResult && sendResult.failed > 0 && (
            <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-semibold">
                נשלחו {sendResult.sent} מתוך{" "}
                {sendResult.sent + sendResult.failed + (sendResult.skipped ?? 0)} אימיילים.
              </p>
              <p className="mt-1">השליחה נכשלה עבור המשתמשים הבאים:</p>
              <ul className="mt-1 list-disc pr-5">
                {sendResult.results
                  .filter((recipient) => !recipient.sent)
                  .map((recipient) => (
                    <li key={recipient.id}>
                      <span className="font-medium">
                        {recipient.full_name?.trim() || recipient.email}
                      </span>
                      <span className="block text-xs text-amber-800">
                        {deliveryFailureLabel(recipient.error)}
                      </span>
                    </li>
                  ))}
              </ul>
              <p className="mt-2 text-xs">
                ניסיון חוזר ישלח רק לנכשלים, עם אותו נושא ותוכן. הנמענים שכבר נשלח אליהם לא יישלחו שוב.
              </p>
              <Button
                type="button"
                size="sm"
                className="mt-3"
                onClick={retryFailedRecipients}
                disabled={sending}
              >
                {sending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin ml-2" />
                    שולח לנכשלים בלבד...
                  </>
                ) : (
                  `שליחה מחדש ל־${sendResult.failed} שנכשלו בלבד`
                )}
              </Button>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={sending}
              className="w-full sm:w-auto"
            >
              ביטול
            </Button>
            <Button
              type="submit"
              disabled={
                sending ||
                loadingRecipients ||
                selectedIds.size === 0 ||
                Boolean(sendResult?.failed) ||
                (marketingMode && !campaignPreviewIsCurrent)
              }
              className="w-full sm:w-auto"
            >
              {sending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin ml-2" />
                  שולח...
                </>
              ) : (
                <>
                  <Mail className="w-4 h-4 ml-2" />
                  {marketingMode
                    ? `שליחת עדכון ל־${selectedIds.size || "נרשמים"}`
                    : `שליחה ל־${selectedIds.size || "מטפלים"}`}
                </>
              )}
            </Button>
          </div>
        </form>
        )}
      </DialogContent>
    </Dialog>
    <AlertDialog
      open={campaignConfirmationOpen}
      onOpenChange={setCampaignConfirmationOpen}
    >
      <AlertDialogContent dir="rtl">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-right">לאשר שליחת עדכון שיווקי?</AlertDialogTitle>
          <AlertDialogDescription className="text-right">
            האימייל „{subject.trim()}” יישלח ל־{campaignPreview?.eligibleCount ?? 0} משתמשים
            שנרשמו לקבלת עדכונים. בדקו את התוכן ואת התצוגה המקדימה לפני האישור.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 text-sm leading-6">
          <input
            type="checkbox"
            checked={campaignConfirmed}
            onChange={(event) => setCampaignConfirmed(event.target.checked)}
            disabled={sending}
            className="mt-1 h-4 w-4 shrink-0"
          />
          <span>
            בדקתי את הנוסח ואת רשימת הנמענים. אני מאשר/ת שליחה רק למשתמשים שנרשמו לקבלת
            עדכונים.
          </span>
        </label>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={sending}>חזרה לעריכה</AlertDialogCancel>
          <AlertDialogAction
            onClick={(event) => {
              event.preventDefault();
              void sendEmail([...selectedIds], undefined, true);
            }}
            disabled={sending || !campaignPreviewIsCurrent || !campaignConfirmed}
          >
            {sending ? "שולח..." : "אישור ושליחה"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
}