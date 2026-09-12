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
import { ClipboardPen, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { Child } from "@/lib/models";
import { showError, showSuccess } from "@/utils/toast";

interface InitialObservationDialogProps {
  child: Child;
  onSuccess: () => void;
}

const parseInitialObservations = (value: string): string[] => {
  const trimmed = value.trim();
  if (!trimmed) return [""];

  const sections = trimmed.split(/\n\s*\n(?=תצפית \d+:)/);
  if (sections.length > 1 || /^תצפית 1:/.test(trimmed)) {
    const parsed = sections.map((section) =>
      section.replace(/^תצפית \d+:\s*/, "").trim(),
    );
    return parsed.length > 0 ? parsed : [""];
  }

  // Keep older single-observation values editable without changing their text.
  return [value];
};

const InitialObservationDialog = ({
  child,
  onSuccess,
}: InitialObservationDialogProps) => {
  const [open, setOpen] = useState(false);
  const [observations, setObservations] = useState<string[]>([""]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setObservations(parseInitialObservations(child.initialObservation || ""));
    }
  }, [open, child.initialObservation]);

  const updateObservation = (index: number, value: string) => {
    setObservations((current) =>
      current.map((observation, observationIndex) =>
        observationIndex === index ? value : observation,
      ),
    );
  };

  const addObservation = () => {
    setObservations((current) => [...current, ""]);
  };

  const removeObservation = (index: number) => {
    setObservations((current) => {
      if (current.length === 1) return [""];
      return current.filter((_, observationIndex) => observationIndex !== index);
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const filledObservations = observations
        .map((observation) => observation.trim())
        .filter(Boolean);
      const serializedObservations = filledObservations
        .map((observation, index) => `תצפית ${index + 1}:\n${observation}`)
        .join("\n\n");

      const { error } = await supabase
        .from("children")
        .update({
          initial_observation: serializedObservations || null,
        })
        .eq("id", child.id);

      if (error) throw error;
      showSuccess(
        serializedObservations
          ? "התצפיות הראשוניות נשמרו"
          : "התצפיות הראשוניות נמחקו",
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
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <Label className="text-sm font-bold">
              תצפיות ראשוניות
              <span className="mr-1 text-xs font-normal text-slate-400">
                (לא חובה)
              </span>
            </Label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addObservation}
              className="w-full gap-1.5 rounded-xl border-amber-200 text-amber-700 hover:bg-amber-50 sm:w-auto"
            >
              <Plus className="h-4 w-4" />
              הוספת תצפית
            </Button>
          </div>

          <div className="space-y-3">
            {observations.map((observation, index) => (
              <div
                key={index}
                className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <Label
                    htmlFor={`initial-observation-${index}`}
                    className="text-sm font-bold"
                  >
                    תצפית {index + 1}
                  </Label>
                  {observations.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`מחיקת תצפית ${index + 1}`}
                      onClick={() => removeObservation(index)}
                      className="h-8 w-8 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                <Textarea
                  id={`initial-observation-${index}`}
                  value={observation}
                  onChange={(event) =>
                    updateObservation(index, event.target.value)
                  }
                  placeholder="לדוגמה: בתחילת המפגש הילד בחר בפעילות מוכרת, יצר קשר עין לפרקי זמן קצרים והגיב היטב להדגמה..."
                  className="min-h-[150px] rounded-2xl bg-white text-sm leading-relaxed"
                  maxLength={5000}
                />
              </div>
            ))}
          </div>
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