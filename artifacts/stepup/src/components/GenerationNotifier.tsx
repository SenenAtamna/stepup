import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, Check, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/AuthProvider";
import {
  fetchGenerationNotifications,
  fetchMyGenerationJobs,
  markGenerationNotificationRead,
  retryGenerationJob,
} from "@/lib/smartContent";
import { showError, showSuccess } from "@/utils/toast";

interface GenerationNotifierProps {
  compact?: boolean;
}

export const GenerationNotifier = ({ compact = false }: GenerationNotifierProps) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<any[]>([]);
  const [activeCount, setActiveCount] = useState(0);
  const seenReady = useRef<Set<string>>(new Set());

  const refresh = async () => {
    if (!user) return;
    const [notes, jobs] = await Promise.all([
      fetchGenerationNotifications(false),
      fetchMyGenerationJobs(),
    ]);
    setItems(notes);
    setActiveCount(jobs.filter((j) => j.stage !== "done" && j.stage !== "error").length);
    for (const note of notes) {
      if (!note?.id || note.is_read || seenReady.current.has(note.id)) continue;
      seenReady.current.add(note.id);
      if (note.kind === "ready") {
        showSuccess(note.message || note.title);
      } else if (note.kind === "error") {
        showError(note.message || note.title);
      }
    }
  };

  useEffect(() => {
    if (!user) return;
    refresh();
    const iv = window.setInterval(refresh, 8000);
    return () => window.clearInterval(iv);
  }, [user]);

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
      showError(res.error || "שגיאה בניסיון חוזר");
      return;
    }
    showSuccess("היצירה רצה שוב ברקע מאותו מידע");
    if (note.id) await markGenerationNotificationRead(note.id);
    refresh();
  };

  return (
    <div className="relative">
      <Button
        variant="ghost"
        size={compact ? "icon" : "sm"}
        className={compact ? "h-10 w-10" : "h-10 gap-2"}
        onClick={() => setOpen((v) => !v)}
        aria-label="התראות יצירה"
      >
        {activeCount > 0 ? <Loader2 className="w-4 h-4 animate-spin text-primary" /> : <Bell className="w-4 h-4" />}
        {unread.length > 0 && (
          <span className="absolute top-1 left-1 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] leading-4">
            {unread.length}
          </span>
        )}
      </Button>
      {open && (
        <div className="absolute left-0 mt-2 w-80 max-w-[90vw] bg-white border border-slate-200 rounded-2xl shadow-xl z-50 p-3 space-y-2" dir="rtl">
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold">יצירות AI</p>
            <button type="button" onClick={() => setOpen(false)}>
              <X className="w-4 h-4 text-slate-400" />
            </button>
          </div>
          {activeCount > 0 && (
            <p className="text-xs text-primary">יש {activeCount} יצירות שרצות ברקע</p>
          )}
          {items.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">אין התראות יצירה</p>
          ) : (
            <div className="max-h-72 overflow-y-auto space-y-2">
              {items.slice(0, 12).map((note) => (
                <div
                  key={note.id}
                  className={`rounded-xl border p-2.5 space-y-2 ${note.is_read ? "border-slate-100" : "border-primary/20 bg-primary/5"}`}
                >
                  <p className="text-sm font-bold">{note.title}</p>
                  <p className="text-xs text-slate-500">{note.message}</p>
                  <div className="flex gap-2">
                    {note.href && (
                      <Button size="sm" className="h-8 text-xs gap-1" onClick={() => openResult(note)}>
                        <Check className="w-3 h-3" />
                        פתיחה
                      </Button>
                    )}
                    {note.kind === "error" && note.job_id && (
                      <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => retry(note)}>
                        נסה שוב מאותו מידע
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default GenerationNotifier;
