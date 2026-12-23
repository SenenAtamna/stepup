import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, CheckCheck, Loader2, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/components/AuthProvider";
import {
  fetchAIGenerationOverview,
  markAIGenerationJobRead,
  markAllAIGenerationJobsRead,
  retryAIGenerationJob,
} from "@/lib/smartContent";
import { formatAppDate } from "@/lib/utils";
import { getAIJobErrorMessage, isAIJobErrorRetryable } from "@/lib/aiJobErrorMessages";
import { showError, showSuccess } from "@/utils/toast";
import { toast } from "sonner";

interface GenerationNotifierProps {
  compact?: boolean;
}

const SEEN_TOAST_KEY = "stepup_gen_toast_seen";

function loadSeenToastIds(): Set<string> {
  try {
    const raw = sessionStorage.getItem(SEEN_TOAST_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

function persistSeenToastIds(ids: Set<string>) {
  try {
    sessionStorage.setItem(SEEN_TOAST_KEY, JSON.stringify([...ids].slice(-80)));
  } catch {
    // ignore storage errors
  }
}

function formatRelativeHe(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const diff = Date.now() - d.getTime();
  if (diff < 45_000) return "עכשיו";
  if (diff < 3600_000) return `לפני ${Math.max(1, Math.floor(diff / 60_000))} דק׳`;
  if (diff < 86400_000) return `לפני ${Math.max(1, Math.floor(diff / 3_600_000))} שע׳`;
  return formatAppDate(d);
}

export const GenerationNotifier = ({ compact = false }: GenerationNotifierProps) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<any[]>([]);
  const [activeCount, setActiveCount] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const openRef = useRef(false);
  const primed = useRef(false);
  const seenToasts = useRef<Set<string>>(loadSeenToastIds());

  const refresh = async () => {
    if (!user) return;
    const overview = await fetchAIGenerationOverview();
    const notes = overview.notifications;
    setItems(notes);
    setUnreadCount(overview.unreadCount);
    setActiveCount(overview.jobs.filter((j) =>
      j.status === "queued" || j.status === "running",
    ).length);

    // First poll only fills the bell. Historical unread errors must not dump
    // a stack of toasts every time the therapist opens the app.
    if (!primed.current) {
      primed.current = true;
      for (const note of notes) {
        if (note?.id) seenToasts.current.add(note.id);
      }
      persistSeenToastIds(seenToasts.current);
      return;
    }

    for (const note of notes) {
      if (!note?.id || note.isRead || seenToasts.current.has(note.id)) continue;
      const created = note.createdAt ? new Date(note.createdAt).getTime() : 0;
      if (created && Date.now() - created > 3 * 60 * 1000) continue;
      seenToasts.current.add(note.id);
      persistSeenToastIds(seenToasts.current);
      window.dispatchEvent(new CustomEvent("stepup:ai-job-completed", {
        detail: { jobId: note.jobId, kind: note.kind, errorCode: note.errorCode ?? null },
      }));
      const msg = note.kind === "error"
        ? getAIJobErrorMessage(note.errorCode) || note.message || "היצירה לא הושלמה. אפשר לנסות שוב מתוך התיק."
        : note.message || "היצירה מוכנה לצפייה.";
      if (note.kind === "ready" && !openRef.current) {
        void queryClient.invalidateQueries();
        toast.success(msg, {
          id: note.id,
          action: note.targetRoute
            ? { label: "לצפייה", onClick: () => void openResult(note) }
            : undefined,
        });
      } else if (note.kind === "error" && !openRef.current) {
        const canRetry = isAIJobErrorRetryable(note.retryable, note.errorCode, note.httpStatus);
        toast.error(msg, {
          id: note.id,
          action: canRetry && note.jobId
            ? { label: "נסה שוב", onClick: () => void retry(note) }
            : note.targetRoute
              ? { label: "פתיחה", onClick: () => void openResult(note) }
              : undefined,
        });
      }
      if (
        document.visibilityState === "hidden"
        && "Notification" in window
        && Notification.permission === "granted"
      ) {
        new Notification(note.kind === "ready" ? "תוכן מוכן ב-StepUp" : "עדכון מ-StepUp", {
          body: msg,
        });
      }
    }
  };

  useEffect(() => {
    if (!user) return;
    void refresh();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const onJobStarted = () => void refresh();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("stepup:ai-job-started", onJobStarted);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("stepup:ai-job-started", onJobStarted);
    };
  }, [user]);

  useEffect(() => {
    if (!user || activeCount === 0) return;
    const interval = window.setInterval(() => void refresh(), 4000);
    return () => window.clearInterval(interval);
  }, [user, activeCount]);

  if (!user) return null;

  const openResult = async (note: any) => {
    if (note.jobId) await markAIGenerationJobRead(note.jobId);
    setItems((prev) => prev.map((n) => (n.id === note.id ? { ...n, isRead: true } : n)));
    setUnreadCount((count) => Math.max(0, count - 1));
    setOpen(false);
    if (note.targetRoute) {
      for (const queryKey of [
        ["reports"],
        ["annual-work-plans"],
        ["adaptive-session-cycles"],
        ["session-preparations"],
      ]) {
        void queryClient.invalidateQueries({ queryKey });
      }
      navigate(note.targetRoute);
    }
  };

  const retry = async (note: any) => {
    if (!note.jobId) return;
    const res = await retryAIGenerationJob(note.jobId);
    if (!res.ok) {
      showError(res.error || "שגיאה בניסיון חוזר", { id: `retry-${note.id}` });
      return;
    }
    showSuccess("היצירה התחילה שוב ברקע.", { id: `retry-ok-${note.id}` });
    await markAIGenerationJobRead(note.jobId);
    void refresh();
  };

  const markAllRead = async () => {
    await markAllAIGenerationJobsRead();
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        openRef.current = nextOpen;
        setOpen(nextOpen);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size={compact ? "icon" : "sm"}
          className={compact ? "h-10 w-10 relative" : "relative h-10 w-full justify-start gap-2"}
          aria-label="תהליכי יצירה"
          title="תהליכי יצירה"
        >
          <Sparkles className="w-4 h-4 text-primary" />
          {activeCount > 0 && <Loader2 className="absolute top-1 right-1 h-3 w-3 animate-spin text-primary" />}
          {!compact && <span>תהליכי יצירה</span>}
          {unreadCount > 0 && (
            <span className="absolute top-1 left-1 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] leading-4 text-center">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={8}
        collisionPadding={16}
        className="w-[min(22rem,calc(100vw-1.5rem))] max-h-[min(28rem,calc(100vh-5rem))] overflow-y-auto p-3 space-y-2 rounded-2xl bg-white"
        dir="rtl"
      >
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-bold">תהליכי יצירה</p>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  className="text-[11px] text-slate-500 hover:text-primary flex items-center gap-1 px-1"
                  onClick={markAllRead}
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  סימון הכל כנקרא
                </button>
              )}
              <button type="button" onClick={() => setOpen(false)} aria-label="סגירה" className="inline-flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-md">
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
          </div>
          {activeCount > 0 && (
            <p className="text-xs text-primary bg-primary/5 rounded-xl px-2.5 py-1.5">
              {activeCount === 1
                ? "מסמך אחד נוצר ברקע — נעדכן כאן כשיהיה מוכן"
                : `יש ${activeCount} יצירות שרצות ברקע`}
            </p>
          )}
          {items.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">אין התראות כרגע</p>
          ) : (
            <div className="max-h-72 overflow-y-auto space-y-2">
              {items.slice(0, 12).map((note) => {
                const isError = note.kind === "error";
                const displayMessage = isError
                  ? getAIJobErrorMessage(note.errorCode) || note.message || "היצירה לא הושלמה. אפשר לנסות שוב מתוך התיק."
                  : note.message;
                const fallbackCompletion = !isError && note.usedFallback === true;
                const canRetry = Boolean(note.jobId) && (
                  fallbackCompletion
                  || (isError && isAIJobErrorRetryable(note.retryable, note.errorCode, note.httpStatus))
                );
                return (
                  <div
                    key={note.id}
                    className={`rounded-xl border p-2.5 space-y-2 ${
                      note.isRead
                        ? "border-slate-100"
                        : isError
                          ? "border-rose-200 bg-rose-50"
                          : "border-primary/20 bg-primary/5"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold leading-snug">{note.title}</p>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {formatRelativeHe(note.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed">{displayMessage}</p>
                    {fallbackCompletion && (
                      <p className="text-xs font-medium text-amber-800">
                        התוצאה היא טיוטת גיבוי מובנית, ולא יצירת AI מלאה.
                      </p>
                    )}
                    <div className="flex gap-2">
                      {note.targetRoute && (
                        <Button size="sm" className="h-8 text-xs gap-1" onClick={() => openResult(note)}>
                          <Check className="w-3 h-3" />
                          פתיחה
                        </Button>
                      )}
                      {canRetry && (
                        <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => retry(note)}>
                          {fallbackCompletion ? "נסה שוב ב-AI מלא" : "נסה שוב מאותו מידע"}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
      </PopoverContent>
    </Popover>
  );
};

export default GenerationNotifier;
