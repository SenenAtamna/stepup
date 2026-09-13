import React, { useEffect, useState } from "react";
import { Loader2, MessageSquare, RefreshCw } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { showError } from "@/utils/toast";
import type { useSupportMessages } from "@/hooks/use-support-messages";

type SupportInboxState = ReturnType<typeof useSupportMessages>;

interface SupportInboxDialogProps {
  support: SupportInboxState;
}

const statusLabels = {
  open: "חדש",
  in_progress: "בטיפול",
  resolved: "טופל",
} as const;

export function SupportInboxDialog({ support }: SupportInboxDialogProps) {
  const [open, setOpen] = useState(false);
  const { messages, loading, error, refetch, unreadReplyCount, markMessageRead } = support;

  useEffect(() => {
    if (!open || loading) return;
    messages.forEach((message) => markMessageRead(message.id));
  }, [loading, markMessageRead, messages, open]);

  const handleRefresh = async () => {
    try {
      await refetch();
    } catch (refreshError) {
      showError(refreshError instanceof Error ? refreshError.message : "הרענון נכשל.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          className="w-full justify-start gap-3 text-sm md:text-base text-sky-700 hover:bg-sky-50 h-11 md:h-12"
          data-testid="button-support-inbox"
          aria-label={
            unreadReplyCount > 0
              ? `פניות ותשובות מהמנהל, ${unreadReplyCount} תשובות חדשות`
              : "פניות ותשובות מהמנהל"
          }
        >
          <MessageSquare className="w-5 h-5 shrink-0" />
          פניות ותשובות מהמנהל
          {unreadReplyCount > 0 && (
            <span
              className="mr-auto min-w-5 h-5 px-1 rounded-full bg-rose-500 text-white text-[10px] leading-5 text-center"
              aria-hidden="true"
            >
              {unreadReplyCount > 9 ? "9+" : unreadReplyCount}
            </span>
          )}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-right">פניות ותשובות מהמנהל</DialogTitle>
        </DialogHeader>
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-slate-500">
            כאן נשמרת ההיסטוריה של הפניות ששלחתם למנהל המערכת.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleRefresh()}
            disabled={loading}
          >
            <RefreshCw className={loading ? "w-4 h-4 animate-spin" : "w-4 h-4"} />
            רענון
          </Button>
        </div>

        {loading && messages.length === 0 ? (
          <div className="py-10 text-center">
            <Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" />
          </div>
        ) : error ? (
          <div className="rounded-lg border border-red-100 bg-red-50 p-4 text-sm text-red-700">
            <p>{error}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => void handleRefresh()}
            >
              נסו שוב
            </Button>
          </div>
        ) : messages.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            עדיין לא שלחתם פנייה למנהל המערכת.
          </div>
        ) : (
          <div className="max-h-[60vh] space-y-3 overflow-y-auto pl-1">
            {messages.map((message) => (
              <article
                key={message.id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-slate-900">{message.subject}</h3>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600">
                    {statusLabels[message.status]}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {message.created_at?.slice(0, 16).replace("T", " ") || ""}
                </p>
                <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700 whitespace-pre-wrap">
                  <div className="mb-1 text-xs font-semibold text-slate-500">הפנייה שלכם</div>
                  {message.content}
                </div>
                {(message.replies ?? []).map((reply) => (
                  <div
                    key={reply.id}
                    className="mt-3 rounded-lg border border-primary/10 bg-primary/5 p-3 text-sm text-slate-700 whitespace-pre-wrap"
                  >
                    <div className="mb-1 text-xs font-semibold text-primary">
                      {reply.admin?.full_name || "מנהל המערכת"} ·{" "}
                      {reply.created_at?.slice(0, 16).replace("T", " ") || ""}
                    </div>
                    {reply.content}
                  </div>
                ))}
                {(message.replies ?? []).length === 0 && (
                  <p className="mt-3 text-xs text-slate-400">טרם התקבלה תשובה.</p>
                )}
              </article>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}