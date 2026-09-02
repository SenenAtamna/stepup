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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ClipboardPen, Loader2, Save } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { Child } from "@/lib/models";
import { showError, showSuccess } from "@/utils/toast";

interface InitialObservationDialogProps {
  child: Child;
  onSuccess: () => void;
}

const InitialObservationDialog = ({
  child,
  onSuccess,
}: InitialObservationDialogProps) => {
  const [open, setOpen] = useState(false);
  const [observation, setObservation] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setObservation(child.initialObservation || "");
  }, [open, child.initialObservation]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const { error } = await supabase
        .from("children")
        .update({
          initial_observation: observation.trim() || null,
        })
        .eq("id", child.id);

      if (error) throw error;
      showSuccess(
        observation.trim()
          ? "התצפית הראשונית נשמרה"
          : "התצפית הראשונית נמחקה",
      );
      setOpen(false);
      onSuccess();
    } catch (error) {
      console.error("[InitialObservationDialog] save failed:", error);
      showError("שגיאה בשמירת התצפית הראשונית");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="gap-2 rounded-xl border-amber-200 text-amber-700 hover:bg-amber-50 text-xs md:text-sm"
        >
          <ClipboardPen className="w-4 h-4" />
          תצפית ראשונית
        </Button>
      </DialogTrigger>
      <DialogContent className="w-[95vw] sm:max-w-[650px]" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-right flex items-center gap-2">
            <ClipboardPen className="w-5 h-5 text-amber-600" />
            תצפית ראשונית — {child.name}
          </DialogTitle>
          <DialogDescription className="text-right">
            תיעוד ידני קצר של מה שנצפה בתחילת העבודה. השדה אינו חובה, והוא
            יצורף לטופס הפרופיל בעת בניית התל״א.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <Label htmlFor="initial-observation" className="text-sm font-bold">
            תיאור התצפית
            <span className="mr-1 text-xs font-normal text-slate-400">
              (לא חובה)
            </span>
          </Label>
          <Textarea
            id="initial-observation"
            value={observation}
            onChange={(event) => setObservation(event.target.value)}
            placeholder="לדוגמה: בתחילת המפגש הילד בחר בפעילות מוכרת, יצר קשר עין לפרקי זמן קצרים והגיב היטב להדגמה..."
            className="min-h-[180px] rounded-2xl bg-slate-50 text-sm leading-relaxed"
            maxLength={5000}
          />
          <p className="text-[11px] text-slate-400">
            מומלץ לכתוב עובדות שנצפו בפועל, חוזקות, יוזמות ותנאים שעזרו
            להשתתפות.
          </p>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-between">
          <Button
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={saving}
            className="rounded-xl"
          >
            ביטול
          </Button>
          <Button
            onClick={() => void handleSave()}
            disabled={saving}
            className="gap-2 rounded-xl"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            {saving ? "שומר..." : "שמירת תצפית"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default InitialObservationDialog;