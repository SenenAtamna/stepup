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
  trigger: React.ReactNode;
  onSaved?: () => Promise<void> | void;
};

type ConversationMethod = "" | "in_person" | "phone";

export function OrganizationParentConversationDialog({
  childId,
  childName,
  organizationId,
  canEdit,
  trigger,
  onSaved,
}: Props) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [date, setDate] = useState("");
  const [method, setMethod] = useState<ConversationMethod>("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    void invokeApi(`school-clinic/children/${childId}/parent-conversation`, {}, {
      method: "GET",
      organizationId,
    }).then((result) => {
      if (cancelled) return;
      if (result.error || result.data?.error) {
        setError(result.data?.error || result.error?.message || "לא ניתן לטעון את שיחת ההורים");
        setConversationId(null);
        setDate("");
        setMethod("");
        setNotes("");
      } else {
        const item = result.data?.conversation;
        setConversationId(item?.id || null);
        setDate(item?.conversationDate || "");
        setMethod(item?.method || "");
        setNotes(item?.notes || "");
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
    if (!canEdit || saving || loading) return;
    setSaving(true);
    setError(null);
    const result = await invokeApi(
      `school-clinic/children/${childId}/parent-conversation`,
      {
        conversationDate: date || null,
        method: method || null,
        notes: notes.trim() || null,
      },
      { method: "PUT", organizationId },
    );
    if (result.error || result.data?.error) {
      const message = result.data?.error || result.error?.message || "לא ניתן לשמור את שיחת ההורים";
      setError(message);
      showError(message);
      setSaving(false);
      return;
    }
    setConversationId(result.data?.conversation?.id || conversationId);
    setSaving(false);
    setOpen(false);
    await onSaved?.();
    showSuccess("שיחת ההורים נשמרה בתיק הארגוני");
  };

  const clear = async () => {
    if (!canEdit || saving || !conversationId) return;
    setSaving(true);
    setError(null);
    const result = await invokeApi(
      `school-clinic/children/${childId}/parent-conversation`,
      {},
      { method: "DELETE", organizationId },
    );
    if (result.error || result.data?.error) {
      const message = result.data?.error || result.error?.message || "לא ניתן למחוק את שיחת ההורים";
      setError(message);
      showError(message);
      setSaving(false);
      return;
    }
    setConversationId(null);
    setDate("");
    setMethod("");
    setNotes("");
    setSaving(false);
    setOpen(false);
    await onSaved?.();
    showSuccess("שיחת ההורים נמחקה מהתיק הארגוני");
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageSquareText className="h-5 w-5 text-primary" />
            שיחת הורים · {childName}
          </DialogTitle>
          <DialogDescription>
            נשמרת כרשומה ארגונית נפרדת, וזמינה רק לפי הרשאות התיק הארגוני.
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
            {!conversationId && !notes && (
              <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">עדיין לא תועדה שיחת הורים בתיק הזה.</p>
            )}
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
            {conversationId && canEdit && (
              <Button type="button" variant="outline" onClick={() => void clear()} disabled={saving}>
                מחיקת הרשומה
              </Button>
            )}
            {canEdit && (
              <Button type="button" variant="outline" onClick={() => void composeDraft()} disabled={loading || drafting || saving || !notes.trim()}>
                {drafting ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Sparkles className="ml-2 h-4 w-4" />}
                ניסוח טיוטה
              </Button>
            )}
          </div>
          {canEdit && (
            <Button type="button" onClick={() => void save()} disabled={loading || saving}>
              {saving && <Loader2 className="ml-2 h-4 w-4 animate-spin" />}
              שמירת שיחת הורים
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}