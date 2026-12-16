"use client";

import React, { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Loader2, MessageCircle, Save, Sparkles, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { invokeSmartContent } from "@/lib/smartContent";
import { Child, ParentConversationMethod } from "@/lib/models";
import { showError, showSuccess } from "@/utils/toast";

interface ParentConversationDialogProps {
  child: Child;
  onSuccess: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: React.ReactNode;
  hideTrigger?: boolean;
}

const ParentConversationDialog = ({
  child,
  onSuccess,
  open: controlledOpen,
  onOpenChange,
  trigger,
  hideTrigger = false,
}: ParentConversationDialogProps) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const [date, setDate] = useState("");
  const [method, setMethod] = useState<ParentConversationMethod | "">("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [originalNotes, setOriginalNotes] = useState<string | null>(null);
  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;

  useEffect(() => {
    if (!open) return;
    setDate(child.parentConversationDate || "");
    setMethod(child.parentConversationMethod || "");
    setNotes(child.parentConversationNotes || "");
    setAiLoading(false);
    setOriginalNotes(null);
    setSaveError(null);
  }, [
    open,
    child.parentConversationDate,
    child.parentConversationMethod,
    child.parentConversationNotes,
  ]);

  const handleComposeReport = async () => {
    const sourceNotes = originalNotes ?? notes;
    if (!sourceNotes.trim()) {
      showError("מלא את תוכן השיחה לפני ניסוח הדיווח");
      return;
    }

    setAiLoading(true);
    try {
      const methodLabel =
        method === "in_person"
          ? "פרונטלי"
          : method === "phone"
            ? "טלפוני"
            : undefined;
      const { data, error } = await invokeSmartContent({
        type: "session_note_improvement",
        childId: child.id,
        sessionDraft: {
          notes: sourceNotes,
          sessionFields: methodLabel ? { "אופן השיחה": methodLabel } : undefined,
        },
      });

      if (error || !data?.data?.note) {
        showError(error?.message || "ניסוח הדיווח נכשל, אנא נסה שוב");
        return;
      }

      if (originalNotes === null) setOriginalNotes(sourceNotes);
      setNotes(data.data.note);
      showSuccess("שיחת ההורים סודרה בניסוח מקצועי — ניתן לערוך אותה לפני השמירה");
    } catch (error: any) {
      showError(error?.message || "ניסוח הדיווח נכשל");
    } finally {
      setAiLoading(false);
    }
  };

  const save = async (
    values: {
      parent_conversation_date: string | null;
      parent_conversation_method: ParentConversationMethod | null;
      parent_conversation_notes: string | null;
    },
    successMessage: string,
  ) => {
    setSaveError(null);
    setSaving(true);
    try {
      const { error } = await supabase
        .from("children")
        .update(values)
        .eq("id", child.id);
      if (error) throw error;
      showSuccess(successMessage);
      setOpen(false);
      onSuccess();
    } catch (error) {
      console.error("[ParentConversationDialog] save failed:", error);
      const message = "שגיאה בשמירת שיחת ההורים. בדוק את החיבור ונסה שוב.";
      setSaveError(message);
      showError(message);
    } finally {
      setSaving(false);
    }
  };

  const handleSave = () =>
    save(
      {
        parent_conversation_date: date.trim() || null,
        parent_conversation_method: method || null,
        parent_conversation_notes: notes.trim() || null,
      },
      "שיחת ההורים נשמרה",
    );

  const handleClear = () =>
    save(
      {
        parent_conversation_date: null,
        parent_conversation_method: null,
        parent_conversation_notes: null,
      },
      "תיעוד שיחת ההורים נמחק",
    );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {controlledOpen === undefined && !hideTrigger ? (
        <DialogTrigger asChild>
          {trigger || (
            <Button
              variant="outline"
              size="sm"
              className="gap-2 rounded-xl border-primary/30 text-primary hover:bg-primary/5 text-xs md:text-sm"
            >
              <MessageCircle className="w-4 h-4" />
              שיחת הורים
            </Button>
          )}
        </DialogTrigger>
      ) : null}
      <DialogContent className="w-[95vw] sm:max-w-[600px]" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-right flex items-center gap-2">
            <MessageCircle className="w-5 h-5 text-primary" />
            שיחת הורים — {child.name}
          </DialogTitle>
          <DialogDescription className="text-right">
            תיעוד ייעודי של שיחת הורים, בנפרד מתצפיות ומתיעוד המפגשים.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="parent-conversation-date" className="text-sm font-bold">
              תאריך שיחה
            </Label>
            <Input
              id="parent-conversation-date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="h-10 rounded-xl bg-white text-sm"
            />
          </div>

          <div className="space-y-2">
            <Label className="text-sm font-bold">אופן השיחה</Label>
            <RadioGroup
              value={method}
              onValueChange={(value) => setMethod(value as ParentConversationMethod)}
              className="grid grid-cols-2 gap-2"
              dir="rtl"
            >
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 p-3">
                <RadioGroupItem value="in_person" id="parent-conversation-in-person" />
                <Label htmlFor="parent-conversation-in-person" className="cursor-pointer">
                  פרונטלי
                </Label>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 p-3">
                <RadioGroupItem value="phone" id="parent-conversation-phone" />
                <Label htmlFor="parent-conversation-phone" className="cursor-pointer">
                  טלפוני
                </Label>
              </div>
            </RadioGroup>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="parent-conversation-notes" className="text-sm font-bold">
              תוכן השיחה
            </Label>
            <Textarea
              id="parent-conversation-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="כתבו את עיקרי השיחה, מידע שנמסר והסכמות להמשך..."
              className="min-h-[160px] rounded-2xl bg-white text-sm leading-relaxed"
              maxLength={5000}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleComposeReport()}
              disabled={saving || aiLoading || !(originalNotes ?? notes).trim()}
              className="w-full gap-1.5 rounded-xl border-primary/30 text-primary hover:bg-primary/5 sm:w-auto"
            >
              {aiLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {aiLoading
                ? "מסדר..."
                : originalNotes !== null
                  ? "סדר שוב"
                  : "סדר דיווח מקצועי"}
            </Button>
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          {saveError && (
            <div
              role="alert"
              data-testid="dashboard-documentation-save-error"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800"
            >
              {saveError}
            </div>
          )}
          <Button
            variant="outline"
            onClick={handleClear}
            disabled={saving}
            className="gap-2 rounded-xl text-red-600 hover:bg-red-50 hover:text-red-700"
          >
            <Trash2 className="w-4 h-4" />
            ניקוי תיעוד
          </Button>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={saving}
              className="rounded-xl"
            >
              ביטול
            </Button>
            <Button onClick={() => void handleSave()} disabled={saving} className="gap-2 rounded-xl">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {saving ? "שומר..." : "שמירת שיחה"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ParentConversationDialog;