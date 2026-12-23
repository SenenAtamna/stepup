import React, { useState } from "react";
import { AlertCircle, Bell, Check, Clock3, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  useTherapistSystemMessages,
  type TherapistSystemMessage,
} from "@/hooks/use-therapist-system-messages";
import { PwaInstallReminder } from "@/components/PwaInstallReminder";

function formatMessageDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "מועד לא ידוע";
  return new Intl.DateTimeFormat("he-IL", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default function SystemMessagesPage() {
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
  const [localReadState, setLocalReadState] = useState<{
    userId: string | null;
    ids: Set<string>;
  }>({ userId, ids: new Set() });
  const locallyReadIds =
    localReadState.userId === userId ? localReadState.ids : new Set<string>();
  const [markError, setMarkError] = useState(false);

  const isRead = (message: TherapistSystemMessage) =>
    message.is_read || locallyReadIds.has(message.id);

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

  const effectiveUnreadCount = Math.max(
    0,
    unreadCount - messages.filter((message) => locallyReadIds.has(message.id) && !message.is_read).length,
  );

  return (
    <main dir="rtl" className="mx-auto w-full max-w-5xl space-y-6 pb-8" data-testid="system-messages-page">
      <header className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white px-5 py-6 shadow-sm sm:px-7">
        <div className="absolute inset-y-0 right-0 w-1.5 bg-primary/70" aria-hidden="true" />
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Bell className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-semibold tracking-wide text-primary">עדכונים לצוות המטפל</p>
              <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">הודעות מערכת</h1>
              <p className="max-w-xl text-sm leading-6 text-slate-600">
                הודעות ועדכונים חשובים שמיועדים אלייך, במקום אחד.
              </p>
            </div>
          </div>
          {!loading && !error && (
            <div
              className="flex w-fit items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-700"
              data-testid="status-unread-count"
              aria-live="polite"
            >
              <span className={`h-2 w-2 rounded-full ${effectiveUnreadCount > 0 ? "bg-primary" : "bg-slate-300"}`} />
              <span>{effectiveUnreadCount === 0 ? "הכול נקרא" : `${effectiveUnreadCount} הודעות שלא נקראו`}</span>
            </div>
          )}
        </div>
      </header>

      {markError && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" data-testid="status-mark-error">
          לא הצלחנו לשמור את ההודעה כנקראה. אפשר לנסות שוב.
        </p>
      )}

      {loading ? (
        <section aria-label="טוען הודעות" className="space-y-3" data-testid="state-loading">
          {[0, 1, 2].map((item) => (
            <div key={item} className="animate-pulse rounded-2xl border border-slate-200 bg-white p-5">
              <div className="mb-4 h-4 w-28 rounded bg-slate-100" />
              <div className="mb-3 h-5 w-2/3 rounded bg-slate-100" />
              <div className="h-4 w-full rounded bg-slate-100" />
              <div className="mt-2 h-4 w-4/5 rounded bg-slate-100" />
            </div>
          ))}
        </section>
      ) : error ? (
        <section className="rounded-2xl border border-rose-200 bg-white p-7 text-center shadow-sm" data-testid="state-error">
          <AlertCircle className="mx-auto h-9 w-9 text-rose-500" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-bold text-slate-900">ההודעות לא נטענו</h2>
          <p role="alert" className="mt-1 text-sm text-slate-600">{error}</p>
          <Button type="button" onClick={() => void refetch()} className="mt-5 gap-2" data-testid="button-retry-messages">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            לנסות שוב
          </Button>
        </section>
      ) : messages.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center" data-testid="state-empty">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-500">
            <Bell className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900">אין הודעות כרגע</h2>
          <p className="mt-1 text-sm text-slate-600">כאן יופיעו הודעות מערכת ועדכונים חשובים.</p>
        </section>
      ) : (
        <section className="space-y-3" aria-label="רשימת הודעות" data-testid="list-system-messages">
          {messages.map((message) => {
            const read = isRead(message);
            const marking = markingMessageId === message.id;
            return (
              <article
                key={message.id}
                className={`relative overflow-hidden rounded-2xl border bg-white p-5 shadow-sm transition-colors sm:p-6 ${
                  message.is_urgent
                    ? "border-amber-300 bg-amber-50/40"
                    : read
                      ? "border-slate-200"
                      : "border-primary/25 bg-primary/[0.025]"
                }`}
                data-testid={`card-system-message-${message.id}`}
                aria-label={message.is_urgent ? `הודעה דחופה: ${message.title}` : message.title}
              >
                {message.is_urgent && (
                  <div className="absolute inset-y-0 right-0 w-1 bg-amber-500" aria-hidden="true" />
                )}
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {message.is_urgent && (
                        <span className="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900" data-testid={`badge-urgent-${message.id}`}>
                          הודעה דחופה
                        </span>
                      )}
                      {!read && (
                        <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary" data-testid={`badge-unread-${message.id}`}>
                          חדשה
                        </span>
                      )}
                    </div>
                    <div>
                      <h2 className="text-base font-bold leading-7 text-slate-900 sm:text-lg" data-testid={`text-message-title-${message.id}`}>
                        {message.title}
                      </h2>
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-7 text-slate-700" data-testid={`text-message-content-${message.id}`}>
                        {message.content}
                      </p>
                    </div>
                    <p className="flex items-center gap-1.5 text-xs text-slate-500" data-testid={`text-message-date-${message.id}`}>
                      <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                      {formatMessageDate(message.created_at)}
                    </p>
                  </div>
                  {!read ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0 gap-2 border-slate-300 bg-white"
                      onClick={() => void markRead(message)}
                      disabled={marking}
                      aria-label={`סימון ההודעה ${message.title} כנקראה`}
                      data-testid={`button-mark-read-${message.id}`}
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      {marking ? "שומרת..." : "סימון כנקראה"}
                    </Button>
                  ) : (
                    <span className="flex shrink-0 items-center gap-1.5 pt-1 text-xs text-slate-500" data-testid={`status-read-${message.id}`}>
                      <Check className="h-4 w-4" aria-hidden="true" />
                      נקראה
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}
      <PwaInstallReminder
        placement="system-messages-page"
        className="justify-between"
      />
    </main>
  );
}
