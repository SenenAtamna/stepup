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
import { ClipboardPen, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { invokeSmartContent } from "@/lib/smartContent";
import { Child } from "@/lib/models";
import { showError, showSuccess } from "@/utils/toast";
import { AgreedGoalPicker } from "@/components/AgreedGoalPicker";
import { StudentDataPrivacyNotice } from "@/components/StudentDataPrivacyNotice";
import type { AgreedGoal } from "@/lib/agreed-goals";
import { formatWorkedGoalIds, parseWorkedGoalIds, stripWorkedGoalMarker } from "@/lib/goal-progress";

interface InitialObservationDialogProps {
  child: Child;
  onSuccess: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: React.ReactNode;
  hideTrigger?: boolean;
  agreedGoals?: readonly AgreedGoal[];
}

interface ObservationEntry {
  location: string;
  date: string;
  time: string;
  description: string;
  workedGoalIds: string[];
}

const emptyObservation = (): ObservationEntry => ({
  location: "",
  date: "",
  time: "",
  description: "",
  workedGoalIds: [],
});

const parseInitialObservations = (value: string): ObservationEntry[] => {
  const trimmed = value.trim();
  if (!trimmed) return [emptyObservation()];

  const sections = trimmed.split(/\n\s*\n(?=תצפית \d+:)/);
  if (sections.length > 1 || /^תצפית 1:/.test(trimmed)) {
    return sections.map((section) => {
      const body = section.replace(/^תצפית \d+:\s*/, "").trim();
      const descriptionMarker = "\nתיאור:\n";
      const descriptionStart = body.indexOf(descriptionMarker);
      const metadata =
        descriptionStart >= 0 ? body.slice(0, descriptionStart) : "";
      const storedDescription =
        descriptionStart >= 0
          ? body.slice(descriptionStart + descriptionMarker.length).trim()
          : body;
      const description = stripWorkedGoalMarker(storedDescription);
      const readField = (label: string) =>
        metadata.match(new RegExp(`(?:^|\\n)${label}:\\s*([^\\n]*)`))?.[1]?.trim() ||
        "";

      return {
        location: readField("מיקום"),
        date: readField("תאריך"),
        time: readField("שעה"),
        description,
        workedGoalIds: parseWorkedGoalIds(storedDescription),
      };
    });
  }

  // Keep older single-observation values editable without changing their text.
  return [{
    ...emptyObservation(),
    description: stripWorkedGoalMarker(value),
    workedGoalIds: parseWorkedGoalIds(value),
  }];
};

const InitialObservationDialog = ({
  child,
  onSuccess,
  open: controlledOpen,
  onOpenChange,
  trigger,
  hideTrigger = false,
  agreedGoals = [],
}: InitialObservationDialogProps) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const [observations, setObservations] = useState<ObservationEntry[]>([
    emptyObservation(),
  ]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [aiLoadingIndex, setAiLoadingIndex] = useState<number | null>(null);
  const [originalDescriptions, setOriginalDescriptions] = useState<Record<number, string>>({});
  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;

  useEffect(() => {
    if (open) {
      setObservations(parseInitialObservations(child.initialObservation || ""));
      setAiLoadingIndex(null);
      setOriginalDescriptions({});
      setSaveError(null);
    }
  }, [open, child.initialObservation]);

  const updateObservation = (
    index: number,
    field: "location" | "date" | "time" | "description",
    value: string,
  ) => {
    setObservations((current) =>
      current.map((observation, observationIndex) =>
        observationIndex === index
          ? { ...observation, [field]: value }
          : observation,
      ),
    );
  };

  const toggleWorkedGoal = (index: number, goalId: string) => {
    setObservations((current) => current.map((observation, observationIndex) => {
      if (observationIndex !== index) return observation;
      const workedGoalIds = observation.workedGoalIds.includes(goalId)
        ? observation.workedGoalIds.filter((id) => id !== goalId)
        : [...observation.workedGoalIds, goalId];
      return { ...observation, workedGoalIds };
    }));
  };

  const addObservation = () => {
    setObservations((current) => [...current, emptyObservation()]);
  };

  const removeObservation = (index: number) => {
    setObservations((current) => {
      if (current.length === 1) return [emptyObservation()];
      return current.filter((_, observationIndex) => observationIndex !== index);
    });
  };

  const handleComposeObservation = async (index: number) => {
    const observation = observations[index];
    const sourceDescription = originalDescriptions[index] ?? observation.description;
    if (!sourceDescription.trim()) {
      showError("מלא את תיאור התצפית לפני ניסוח הדיווח");
      return;
    }

    setAiLoadingIndex(index);
    try {
      const { data, error } = await invokeSmartContent({
        type: "session_note_improvement",
        childId: child.id,
        sessionDraft: {
          notes: sourceDescription,
          observationLocation: observation.location.trim() || undefined,
        },
      });

      if (error || !data?.data?.note) {
        showError(error?.message || "ניסוח הדיווח נכשל, אנא נסה שוב");
        return;
      }

      if (!(index in originalDescriptions)) {
        setOriginalDescriptions((current) => ({
          ...current,
          [index]: sourceDescription,
        }));
      }
      updateObservation(index, "description", data.data.note);
      showSuccess("התצפית סודרה בניסוח מקצועי — ניתן לערוך אותה לפני השמירה");
    } catch (error: any) {
      showError(error?.message || "ניסוח הדיווח נכשל");
    } finally {
      setAiLoadingIndex(null);
    }
  };

  const handleSave = async () => {
    setSaveError(null);
    setSaving(true);
    try {
      const filledObservations = observations
        .map((observation) => ({
          location: observation.location.trim(),
          date: observation.date.trim(),
          time: observation.time.trim(),
          description: observation.description.trim(),
          workedGoalIds: observation.workedGoalIds,
        }))
        .filter(
          (observation) =>
            observation.location ||
            observation.date ||
            observation.time ||
            observation.description ||
            observation.workedGoalIds.length > 0,
        );
      const serializedObservations = filledObservations
        .map((observation, index) =>
          [
              `תצפית ${index + 1}:`,
              `מיקום: ${observation.location}`,
              `תאריך: ${observation.date}`,
              `שעה: ${observation.time}`,
              "תיאור:",
              observation.description,
              formatWorkedGoalIds(observation.workedGoalIds),
            ].filter(Boolean).join("\n"),
        )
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
          ? "התצפיות נשמרו"
          : "התצפיות נמחקו",
      );
      setOpen(false);
      onSuccess();
    } catch (error) {
      console.error("[InitialObservationDialog] save failed:", error);
      const message = "שגיאה בשמירת התצפיות. בדוק את החיבור ונסה שוב.";
      setSaveError(message);
      showError(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {controlledOpen === undefined && !hideTrigger ? (
        <DialogTrigger asChild>
          {trigger || (
            <Button
              variant="outline"
              size="sm"
              className="gap-2 rounded-xl border-amber-200 text-amber-700 hover:bg-amber-50 text-xs md:text-sm"
            >
              <ClipboardPen className="w-4 h-4" />
              תצפיות
            </Button>
          )}
        </DialogTrigger>
      ) : null}
      <DialogContent className="w-[95vw] sm:max-w-[650px]" dir="rtl">
        <DialogHeader>
          <DialogTitle className="text-right flex items-center gap-2">
            <ClipboardPen className="w-5 h-5 text-amber-600" />
            תצפיות — {child.name}
          </DialogTitle>
          <DialogDescription className="text-right">
            תיעוד ידני קצר של מה שנצפה בתחילת העבודה. השדה אינו חובה, והוא
            יצורף לטופס הפרופיל בעת בניית התל״א.
          </DialogDescription>
        </DialogHeader>

        <StudentDataPrivacyNotice />

        <div className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <Label className="text-sm font-bold">
              תצפיות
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
                  <Label className="text-sm font-bold">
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
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label
                      htmlFor={`initial-observation-location-${index}`}
                      className="text-xs font-semibold text-slate-600"
                    >
                      מיקום
                    </Label>
                    <Input
                      id={`initial-observation-location-${index}`}
                      value={observation.location}
                      onChange={(event) =>
                        updateObservation(index, "location", event.target.value)
                      }
                      placeholder="לדוגמה: כיתה"
                      className="h-10 rounded-xl bg-white text-sm"
                      maxLength={200}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label
                      htmlFor={`initial-observation-date-${index}`}
                      className="text-xs font-semibold text-slate-600"
                    >
                      תאריך
                    </Label>
                    <Input
                      id={`initial-observation-date-${index}`}
                      type="date"
                      value={observation.date}
                      onChange={(event) =>
                        updateObservation(index, "date", event.target.value)
                      }
                      className="h-10 rounded-xl bg-white text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label
                      htmlFor={`initial-observation-time-${index}`}
                      className="text-xs font-semibold text-slate-600"
                    >
                      שעה
                    </Label>
                    <Input
                      id={`initial-observation-time-${index}`}
                      type="time"
                      value={observation.time}
                      onChange={(event) =>
                        updateObservation(index, "time", event.target.value)
                      }
                      className="h-10 rounded-xl bg-white text-sm"
                    />
                  </div>
                </div>
                <Label
                  htmlFor={`initial-observation-${index}`}
                  className="text-xs font-semibold text-slate-600"
                >
                  תיאור התצפית
                </Label>
                <Textarea
                  id={`initial-observation-${index}`}
                  value={observation.description}
                  onChange={(event) =>
                    updateObservation(index, "description", event.target.value)
                  }
                  placeholder="לדוגמה: בתחילת המפגש הילד בחר בפעילות מוכרת, יצר קשר עין לפרקי זמן קצרים והגיב היטב להדגמה..."
                  className="min-h-[150px] rounded-2xl bg-white text-sm leading-relaxed"
                  maxLength={5000}
                />
                <AgreedGoalPicker
                  goals={agreedGoals}
                  selectedIds={observation.workedGoalIds}
                  onToggle={(goalId) => toggleWorkedGoal(index, goalId)}
                  disabled={saving || aiLoadingIndex === index}
                  label="מטרות מוסכמות שנצפו או תורגלו"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleComposeObservation(index)}
                  disabled={
                    saving ||
                    aiLoadingIndex !== null ||
                    !(originalDescriptions[index] ?? observation.description).trim()
                  }
                  className="w-full gap-1.5 rounded-xl border-primary/30 text-primary hover:bg-primary/5 sm:w-auto"
                >
                  {aiLoadingIndex === index ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ClipboardPen className="h-4 w-4" />
                  )}
                  {aiLoadingIndex === index
                    ? "מסדר..."
                    : originalDescriptions[index] !== undefined
                      ? "סדר שוב"
                      : "סדר דיווח מקצועי"}
                </Button>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-slate-400">
            מומלץ לכתוב עובדות שנצפו בפועל, חוזקות, יוזמות ותנאים שעזרו
            להשתתפות.
          </p>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-between">
          {saveError && (
            <div
              role="alert"
              data-testid="dashboard-documentation-save-error"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800 sm:flex-1"
            >
              {saveError}
            </div>
          )}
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