import React, { useEffect, useState } from "react";
import { Loader2, MessageSquareText, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { invokeApi } from "@/lib/apiClient";
import { showError, showSuccess } from "@/utils/toast";

type Props = {
  childId: string;
  childName: string;
  organizationId?: string;
  canEdit: boolean;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
  onSaved?: () => Promise<void> | void;
};

type ConversationMethod = "" | "in_person" | "phone";
type ParentConversation = {
  id: string;
  conversationDate: string | null;
  method: ConversationMethod | null;
  notes: string | null;
  authorName?: string | null;
  createdAt: string;
};

function conversationDateLabel(value?: string | null) {
  if (!value) return "תאריך לא צוין";
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.valueOf()) ? value : new Intl.DateTimeFormat("he-IL", { dateStyle: "medium" }).format(date);
}

export function OrganizationParentConversationDialog({
  childId,
  childName,
  organizationId,
  canEdit,
  trigger,
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
  onSaved,
}: Props) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (nextOpen: boolean) => {
    if (controlledOpen === undefined) setInternalOpen(nextOpen);
    onOpenChange?.(nextOpen);
  };
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conversations, setConversations] = useState<ParentConversation[]>([]);
  const [date, setDate] = useState("");
  const [method, setMethod] = useState<ConversationMethod>("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setConversations([]);
    setDate("");
    setMethod("");
    setNotes("");
    void invokeApi(`school-clinic/children/${childId}/parent-conversation`, {}, {
      method: "GET",
      organizationId,
    }).then((result) => {
      if (cancelled) return;
      if (result.error || result.data?.error) {
        setError(result.data?.error || result.error?.message || "לא ניתן לטעון את שיחת ההורים");
      } else {
        setConversations(Array.isArray(result.data?.conversations) ? result.data.conversations : []);
      }
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [open, childId, organizationId]);

  const composeDraft = async () => {
    if (!notes.trim() || drafting || !canEdit) return;
    setDrafting(true);
    setError(null);
    const result = await invokeApi(
      `school-clinic/children/${childId}/parent-conversation/draft`,
      { notes: notes.trim(), method: method || null },
      { organizationId },
    );
    if (result.error || result.data?.error || typeof result.data?.draft !== "string") {
      const message = result.data?.error || result.error?.message || "לא ניתן ליצור טיוטה";
      setError(message);
      showError(message);
    } else {
      setNotes(result.data.draft);
      showSuccess("טיוטת שיחת ההורים נוצרה");
    }
    setDrafting(false);
  };

  const save = async () => {
    if (!canEdit || saving || loading || (!date && !method && !notes.trim())) return;
    setSaving(true);
    setError(null);
    const result = await invokeApi(
      `school-clinic/children/${childId}/parent-conversation`,
      {
        conversationDate: date || null,
        method: method || null,
        notes: notes.trim() || null,
      },
      { method: "POST", organizationId },
    );
    if (result.error || result.data?.error) {
      const message = result.data?.error || result.error?.message || "לא ניתן לשמור את שיחת ההורים";
      setError(message);
      showError(message);
      setSaving(false);
      return;
    }
    setSaving(false);
    setOpen(false);
    await onSaved?.();
    showSuccess("השיחה נשמרה כהערך חדש בהיסטוריית התיק הארגוני");
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!hideTrigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageSquareText className="h-5 w-5 text-primary" />
            שיחת הורים · {childName}
          </DialogTitle>
          <DialogDescription>
            כל שיחה נשמרת כרשומה נפרדת בהיסטוריה הארגונית, בלי לשנות תיעוד קודם.
          </DialogDescription>
        </DialogHeader>
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />טוען שיחת הורים...
          </div>
        ) : (
          <div className="space-y-4">
            {!canEdit && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                צפייה בלבד. רק מטפל/ת עם שיוך פעיל יכול/ה לערוך או ליצור טיוטה.
              </div>
            )}
            {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
            <section className="space-y-2" aria-label="היסטוריית שיחות הורים">
              <h3 className="text-sm font-semibold text-slate-800">היסטוריית שיחות</h3>
              {conversations.length === 0 ? (
                <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">עדיין לא תועדה שיחת הורים בתיק הזה.</p>
              ) : (
                <div className="max-h-60 space-y-2 overflow-y-auto">
                  {conversations.map((conversation) => (
                    <article key={conversation.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3" data-testid={`organization-parent-conversation-${conversation.id}`}>
                      <p className="text-xs font-medium text-slate-600">
                        {conversationDateLabel(conversation.conversationDate)}
                        {conversation.method === "in_person" ? " · פגישה" : conversation.method === "phone" ? " · שיחת טלפון / וידאו" : ""}
                        {conversation.authorName ? ` · ${conversation.authorName}` : ""}
                      </p>
                      {conversation.notes && <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-800">{conversation.notes}</p>}
                    </article>
                  ))}
                </div>
              )}
            </section>
            <h3 className="border-t border-slate-100 pt-4 text-sm font-semibold text-slate-800">תיעוד שיחה חדשה</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="organization-parent-conversation-date">תאריך השיחה</Label>
                <Input
                  id="organization-parent-conversation-date"
                  type="date"
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                  disabled={!canEdit}
                  data-testid="input-organization-parent-conversation-date"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="organization-parent-conversation-method">אופן השיחה</Label>
                <select
                  id="organization-parent-conversation-method"
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={method}
                  onChange={(event) => setMethod(event.target.value as ConversationMethod)}
                  disabled={!canEdit}
                  data-testid="select-organization-parent-conversation-method"
                >
                  <option value="">לא צוין</option>
                  <option value="in_person">פגישה</option>
                  <option value="phone">שיחת טלפון / וידאו</option>
                </select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="organization-parent-conversation-notes">סיכום ותוכן השיחה</Label>
              <textarea
                id="organization-parent-conversation-notes"
                className="min-h-48 w-full rounded-md border border-input bg-background px-3 py-2 text-sm leading-6"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="תיעוד נקודות מרכזיות, החלטות והמשך טיפול"
                maxLength={5000}
                disabled={!canEdit}
                data-testid="textarea-organization-parent-conversation-notes"
              />
            </div>
          </div>
        )}
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <div className="flex flex-wrap gap-2">
            {canEdit && (
              <Button type="button" variant="outline" onClick={() => void composeDraft()} disabled={loading || drafting || saving || !notes.trim()}>
                {drafting ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Sparkles className="ml-2 h-4 w-4" />}
                ניסוח טיוטה
              </Button>
            )}
          </div>
          {canEdit && (
            <Button type="button" onClick={() => void save()} disabled={loading || saving || (!date && !method && !notes.trim())}>
              {saving && <Loader2 className="ml-2 h-4 w-4 animate-spin" />}
              שמירת שיחה חדשה
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}