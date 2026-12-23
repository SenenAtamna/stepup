import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, Bell, Check, ChevronLeft, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PwaInstallReminder } from "@/components/PwaInstallReminder";
import {
  useTherapistSystemMessages,
  type TherapistSystemMessage,
} from "@/hooks/use-therapist-system-messages";

interface SystemMessageBellProps {
  compact?: boolean;
}

function formatShortDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "מועד לא ידוע";
  return new Intl.DateTimeFormat("he-IL", { dateStyle: "medium" }).format(date);
}

export function SystemMessageBell({ compact = false }: SystemMessageBellProps) {
  const {
    userId,
    messages,
    unreadCount,
    loading,
    error,
    refetch,
    markAsRead,
    markingMessageId,
  } = useTherapistSystemMessages();
  const [open, setOpen] = useState(false);
  const [localReadState, setLocalReadState] = useState<{
    userId: string | null;
    ids: Set<string>;
  }>({ userId, ids: new Set() });
  const locallyReadIds =
    localReadState.userId === userId ? localReadState.ids : new Set<string>();
  const [markError, setMarkError] = useState(false);
  const navigate = useNavigate();
  const isRead = (message: TherapistSystemMessage) =>
    message.is_read || locallyReadIds.has(message.id);
  const visibleUnreadCount = Math.max(
    0,
    unreadCount - messages.filter((message) => locallyReadIds.has(message.id) && !message.is_read).length,
  );

  const markRead = async (message: TherapistSystemMessage) => {
    if (isRead(message)) return;
    setMarkError(false);
    setLocalReadState((current) => ({
      userId,
      ids: new Set(current.userId === userId ? current.ids : []).add(message.id),
    }));
    try {
      await markAsRead(message.id);
    } catch {
      setLocalReadState((current) => {
        if (current.userId !== userId) return current;
        const next = new Set(current.ids);
        next.delete(message.id);
        return { userId, ids: next };
      });
      setMarkError(true);
    }
  };

  const goToInbox = () => {
    setOpen(false);
    navigate("/messages");
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size={compact ? "icon" : "sm"}
          className={compact ? "relative h-10 w-10" : "relative h-10 w-full justify-start gap-2"}
          aria-label={visibleUnreadCount > 0 ? `הודעות מערכת, ${visibleUnreadCount} שלא נקראו` : "הודעות מערכת"}
          aria-haspopup="dialog"
          data-testid="button-system-message-bell"
        >
          <Bell className="h-4 w-4 text-primary" aria-hidden="true" />
          {!compact && <span>הודעות מערכת</span>}
          {visibleUnreadCount > 0 && (
            <span
              className="absolute left-1 top-1 min-w-4 rounded-full bg-rose-600 px-1 text-center text-[10px] font-bold leading-4 text-white"
              aria-label={`${visibleUnreadCount} הודעות שלא נקראו`}
              data-testid="badge-system-message-count"
            >
              {visibleUnreadCount > 9 ? "9+" : visibleUnreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={8}
        collisionPadding={16}
        className="w-[min(23rem,calc(100vw-1.5rem))] space-y-3 rounded-2xl border-slate-200 bg-white p-3 shadow-lg"
        dir="rtl"
        data-testid="popover-system-messages"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
          <div>
            <p className="text-sm font-bold text-slate-900">הודעות מערכת</p>
            <p className="text-xs text-slate-500">
              {visibleUnreadCount === 0 ? "אין הודעות חדשות" : `${visibleUnreadCount} הודעות שלא נקראו`}
            </p>
          </div>
          <Button type="button" variant="ghost" size="icon" className="h-11 w-11 min-h-[44px] min-w-[44px] shrink-0" onClick={() => setOpen(false)} aria-label="סגירת ההודעות" data-testid="button-close-system-messages">
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        {markError && (
          <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800" data-testid="status-bell-mark-error">
            לא הצלחנו לשמור את ההודעה כנקראה.
          </p>
        )}

        {loading ? (
          <div className="space-y-2 py-2" aria-label="טוען הודעות" data-testid="bell-state-loading">
            {[0, 1].map((item) => (
              <div key={item} className="animate-pulse space-y-2 rounded-xl bg-slate-50 p-3">
                <div className="h-4 w-2/3 rounded bg-slate-200" />
                <div className="h-3 w-full rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="py-3 text-center" data-testid="bell-state-error">
            <AlertCircle className="mx-auto h-6 w-6 text-rose-500" aria-hidden="true" />
            <p role="alert" className="mt-2 text-xs text-slate-600">{error}</p>
            <Button type="button" variant="outline" size="sm" className="mt-3 gap-1.5" onClick={() => void refetch()} data-testid="button-retry-bell">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              לנסות שוב
            </Button>
          </div>
        ) : messages.length === 0 ? (
          <p className="py-7 text-center text-sm text-slate-500" data-testid="bell-state-empty">אין הודעות כרגע</p>
        ) : (
          <div className="max-h-[min(22rem,55vh)] space-y-2 overflow-y-auto" data-testid="list-bell-messages">
            {messages.slice(0, 5).map((message) => {
              const read = isRead(message);
              return (
                <article
                  key={message.id}
                  className={`rounded-xl border p-3 ${
                    message.is_urgent
                      ? "border-amber-300 bg-amber-50"
                      : read
                        ? "border-slate-100 bg-white"
                        : "border-primary/20 bg-primary/[0.035]"
                  }`}
                  data-testid={`bell-message-${message.id}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="min-w-0 text-sm font-bold leading-5 text-slate-900">{message.title}</h3>
                    {message.is_urgent && <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900" data-testid={`bell-urgent-${message.id}`}>דחוף</span>}
                  </div>
                  <p className="mt-1 line-clamp-2 whitespace-pre-wrap break-words text-xs leading-5 text-slate-600" data-testid={`bell-content-${message.id}`}>
                    {message.content}
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <time className="text-[10px] text-slate-500" dateTime={message.created_at}>{formatShortDate(message.created_at)}</time>
                    {!read && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 gap-1 px-2 text-xs text-primary"
                        onClick={() => void markRead(message)}
                        disabled={markingMessageId === message.id}
                        aria-label={`סימון ההודעה ${message.title} כנקראה`}
                        data-testid={`button-bell-mark-read-${message.id}`}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        {markingMessageId === message.id ? "שומרת..." : "סימון כנקראה"}
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <PwaInstallReminder
          placement="system-message-bell"
          className="items-start"
        />

        <Button type="button" variant="outline" className="w-full justify-between gap-2" onClick={goToInbox} data-testid="button-open-message-inbox">
          <span>לכל ההודעות</span>
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </Button>
      </PopoverContent>
    </Popover>
  );
}

export default SystemMessageBell;
