import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, Check, CheckCheck, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/AuthProvider";
import {
  fetchGenerationNotifications,
  fetchMyGenerationJobs,
  markGenerationNotificationRead,
  retryGenerationJob,
} from "@/lib/smartContent";
import { generationToastMessage } from "@/lib/generation-alerts";
import { formatAppDate } from "@/lib/utils";
import { showError, showSuccess } from "@/utils/toast";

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
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<any[]>([]);
  const [activeCount, setActiveCount] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);
  const primed = useRef(false);
  const seenToasts = useRef<Set<string>>(loadSeenToastIds());

  const refresh = async () => {
    if (!user) return;
    const [notes, jobs] = await Promise.all([
      fetchGenerationNotifications(false),
      fetchMyGenerationJobs(),
    ]);
    setItems(notes);
    setActiveCount(jobs.filter((j) => j.stage !== "done" && j.stage !== "error").length);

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
      if (!note?.id || note.is_read || seenToasts.current.has(note.id)) continue;
      const created = note.created_at ? new Date(note.created_at).getTime() : 0;
      if (created && Date.now() - created > 3 * 60 * 1000) continue;
      seenToasts.current.add(note.id);
      persistSeenToastIds(seenToasts.current);
      const msg = generationToastMessage(note);
      if (note.kind === "ready") {
        showSuccess(msg, { id: note.id });
      } else if (note.kind === "error") {
        showError(msg, { id: note.id });
      }
    }
  };

  useEffect(() => {
    if (!user) return;
    refresh();
    const iv = window.setInterval(refresh, 8000);
    return () => window.clearInterval(iv);
  }, [user]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!panelRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!user) return null;

  const unread = items.filter((n) => !n.is_read);

  const openResult = async (note: any) => {
    if (note.id) await markGenerationNotificationRead(note.id);
    setItems((prev) => prev.map((n) => (n.id === note.id ? { ...n, is_read: true } : n)));
    setOpen(false);
    if (note.href) navigate(note.href);
  };

  const retry = async (note: any) => {
    if (!note.job_id) return;
    const res = await retryGenerationJob(note.job_id);
    if (!res.ok) {
      showError(res.error || "שגיאה בניסיון חוזר", { id: `retry-${note.id}` });
      return;
    }
    showSuccess("היצירה רצה שוב ברקע מאותו מידע", { id: `retry-ok-${note.id}` });
    if (note.id) await markGenerationNotificationRead(note.id);
    refresh();
  };

  const markAllRead = async () => {
    const unreadNotes = items.filter((n) => n.id && !n.is_read);
    await Promise.all(unreadNotes.map((n) => markGenerationNotificationRead(n.id)));
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  return (
    <div className="relative" ref={panelRef}>
      <Button
        variant="ghost"
        size={compact ? "icon" : "sm"}
        className={compact ? "h-10 w-10 relative" : "relative h-10 w-full justify-start gap-2"}
        onClick={() => setOpen((v) => !v)}
        aria-label="התראות יצירה"
      >
        {activeCount > 0 ? (
          <Loader2 className="w-4 h-4 animate-spin text-primary" />
        ) : (
          <Bell className="w-4 h-4" />
        )}
        {!compact && <span>התראות</span>}
        {unread.length > 0 && (
          <span className="absolute top-1 left-1 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] leading-4 text-center">
            {unread.length > 9 ? "9+" : unread.length}
          </span>
        )}
      </Button>
      {open && (
        <div className="absolute left-0 mt-2 w-80 max-w-[90vw] bg-white border border-slate-200 rounded-2xl shadow-xl z-50 p-3 space-y-2" dir="rtl">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold">התראות יצירה</p>
            <div className="flex items-center gap-1">
              {unread.length > 0 && (
                <button
                  type="button"
                  className="text-[11px] text-slate-500 hover:text-primary flex items-center gap-1 px-1"
                  onClick={markAllRead}
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  סימון הכל כנקרא
                </button>
              )}
              <button type="button" onClick={() => setOpen(false)} aria-label="סגירה">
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
                return (
                  <div
                    key={note.id}
                    className={`rounded-xl border p-2.5 space-y-2 ${
                      note.is_read
                        ? "border-slate-100"
                        : isError
                          ? "border-rose-200 bg-rose-50"
                          : "border-primary/20 bg-primary/5"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold leading-snug">{note.title}</p>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {formatRelativeHe(note.created_at)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      {generationToastMessage(note)}
                    </p>
                    <div className="flex gap-2">
                      {note.href && (
                        <Button size="sm" className="h-8 text-xs gap-1" onClick={() => openResult(note)}>
                          <Check className="w-3 h-3" />
                          פתיחה
                        </Button>
                      )}
                      {isError && note.job_id && (
                        <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => retry(note)}>
                          נסה שוב מאותו מידע
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default GenerationNotifier;
