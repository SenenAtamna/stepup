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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CalendarPlus, Clock, Pencil, Trash2, Users } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { Child, ScheduleItem } from "@/lib/models";
import {
  findCalendarEventConflict,
  findRecurringScheduleConflict,
  HEBREW_WEEKDAYS,
  isValidScheduleSlot,
  removeScheduleSlot,
  scheduleRange,
  timeToMinutes,
  upsertScheduleSlot,
  withStableScheduleOccurrenceId,
} from "@/lib/therapist-work";
import ConfirmDeleteDialog from "@/components/ConfirmDeleteDialog";
import { showError, showSuccess } from "@/utils/toast";
import { invalidateCalendarQueries } from "@/lib/calendar-query-cache";

interface RecurringScheduleDialogProps {
  children: Child[];
  onSuccess: () => void;
  child?: Child;
  scheduleIndex?: number;
  trigger?: React.ReactNode;
}

type FormData = {
  childId: string;
  day: string;
  startTime: string;
  endTime: string;
};

type PendingAction = {
  form: FormData;
  conflictText: string;
};

const DEFAULT_FORM: FormData = {
  childId: "",
  day: "ראשון",
  startTime: "09:00",
  endTime: "09:45",
};

function formFromProps(child?: Child, scheduleIndex?: number): FormData {
  const slot = child && scheduleIndex !== undefined ? child.schedule[scheduleIndex] : undefined;
  return {
    childId: child?.id || "",
    day: slot?.day || DEFAULT_FORM.day,
    startTime: slot?.startTime || DEFAULT_FORM.startTime,
    endTime: slot?.endTime || DEFAULT_FORM.endTime,
  };
}

const RecurringScheduleDialog = ({
  children,
  onSuccess,
  child,
  scheduleIndex,
  trigger,
}: RecurringScheduleDialogProps) => {
  const queryClient = useQueryClient();
  const isEditing = Boolean(child && scheduleIndex !== undefined);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<FormData>(() => formFromProps(child, scheduleIndex));
  const [validationError, setValidationError] = useState("");
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  useEffect(() => {
    if (open) {
      setFormData(formFromProps(child, scheduleIndex));
      setValidationError("");
      setPendingAction(null);
    }
  }, [open, child, scheduleIndex]);

  const persist = async (form: FormData) => {
    const currentChild = children.find((item) => item.id === form.childId);
    if (!currentChild) {
      showError("יש לבחור מטופל");
      setLoading(false);
      return;
    }

    setLoading(true);
    const scheduleSlot: ScheduleItem = {
      day: form.day,
      startTime: form.startTime,
      endTime: form.endTime,
    };
    const previousSlot = isEditing && child && scheduleIndex !== undefined
      ? child.schedule[scheduleIndex]
      : undefined;
    const nextSlot = withStableScheduleOccurrenceId(scheduleSlot, previousSlot);
    const nextSchedule = upsertScheduleSlot(
      currentChild.schedule,
      nextSlot,
      isEditing && child?.id === currentChild.id ? scheduleIndex : undefined,
    );

    const { error } = await supabase
      .from("children")
      .update({ schedule: nextSchedule })
      .eq("id", currentChild.id);

    if (error) {
      showError("שגיאה בשמירת מערכת השעות");
    } else {
      invalidateCalendarQueries(queryClient, { includeChildren: true });
      await queryClient.invalidateQueries({ queryKey: ["children"] });
      showSuccess(isEditing ? "הטיפול החוזר עודכן" : "הטיפול החוזר נוסף למערכת השעות");
      setPendingAction(null);
      setOpen(false);
      onSuccess();
    }
    setLoading(false);
  };

  const validateAndSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setValidationError("");
    const candidate: ScheduleItem = {
      day: formData.day,
      startTime: formData.startTime,
      endTime: formData.endTime,
    };
    const range = scheduleRange(candidate);
    if (!isValidScheduleSlot(candidate) || !range) {
      setValidationError("יש לבחור יום ושעות תקינים. שעת הסיום חייבת להיות אחרי שעת ההתחלה.");
      return;
    }
    if (range.end - range.start > 180) {
      setValidationError("משך טיפול לא יכול להיות ארוך משלוש שעות.");
      return;
    }
    if (timeToMinutes(formData.startTime) === null || timeToMinutes(formData.endTime) === null) {
      setValidationError("נא להזין שעות בפורמט תקין.");
      return;
    }

    setLoading(true);
    const { data: authData } = await supabase.auth.getUser();
    if (!authData.user) {
      setLoading(false);
      showError("יש להתחבר מחדש כדי לערוך את מערכת השעות");
      return;
    }

    try {
      const { data: currentChildren, error: childrenError } = await supabase
        .from("children")
        .select("id, name, schedule")
        .eq("therapist_id", authData.user.id);
      if (childrenError) throw childrenError;

      const scheduleChildren = (currentChildren || []) as Array<{
        id: string;
        name: string;
        schedule?: ScheduleItem[];
      }>;
      const recurringConflict = findRecurringScheduleConflict(
        scheduleChildren,
        candidate,
        isEditing && child && scheduleIndex !== undefined
          ? { childId: child.id, scheduleIndex }
          : undefined,
      );
      const { data: events, error: eventsError } = await supabase
        .from("calendar_events")
        .select("title, date")
        .eq("therapist_id", authData.user.id);
      if (eventsError) throw eventsError;
      const eventConflict = findCalendarEventConflict(events || [], candidate);
      const conflictText = recurringConflict
        ? `המשבצת חופפת לטיפול החוזר של ${recurringConflict.childName} (${recurringConflict.slot.startTime}–${recurringConflict.slot.endTime || "משך ברירת מחדל"})`
        : eventConflict
          ? `המשבצת חופפת לאירוע חד־פעמי${eventConflict.eventTitle ? ` "${eventConflict.eventTitle}"` : ""} (${eventConflict.slot.startTime})`
          : "";

      if (conflictText) {
        setPendingAction({ form: formData, conflictText });
        setLoading(false);
        return;
      }
    } catch (error) {
      console.warn("Recurring schedule conflict detection failed:", error);
      setLoading(false);
      showError("לא ניתן לבדוק חפיפות כרגע. נסי שוב.");
      return;
    }

    setLoading(false);
    await persist(formData);
  };

  const handleDelete = async () => {
    if (!child || scheduleIndex === undefined) return;
    setLoading(true);
    const nextSchedule = removeScheduleSlot(child.schedule, scheduleIndex);
    const { error } = await supabase
      .from("children")
      .update({ schedule: nextSchedule })
      .eq("id", child.id);
    if (error) {
      showError("שגיאה במחיקת הטיפול החוזר");
    } else {
      invalidateCalendarQueries(queryClient, { includeChildren: true });
      await queryClient.invalidateQueries({ queryKey: ["children"] });
      showSuccess("הטיפול החוזר נמחק");
      setDeleteOpen(false);
      setOpen(false);
      onSuccess();
    }
    setLoading(false);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          {trigger || (
            <Button className="min-h-11 gap-2 rounded-xl text-sm">
              <CalendarPlus className="h-4 w-4" />
              טיפול חוזר
            </Button>
          )}
        </DialogTrigger>
        <DialogContent className="w-[95vw] sm:max-w-[460px]" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-right text-xl font-bold">
              {isEditing ? "עריכת טיפול חוזר" : "הוספת טיפול חוזר"}
            </DialogTitle>
            <DialogDescription className="text-right text-xs md:text-sm">
              הטיפול יופיע בכל שבוע ביומן, בלי ליצור מפגש מתועד.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={validateAndSubmit} className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label>מטופל/ת</Label>
              <Select
                value={formData.childId}
                onValueChange={(value) => setFormData((current) => ({ ...current, childId: value }))}
                disabled={isEditing}
              >
                <SelectTrigger className="flex-row-reverse text-right">
                  <SelectValue placeholder="בחירת מטופל/ת" />
                </SelectTrigger>
                <SelectContent dir="rtl">
                  {children.map((item) => (
                    <SelectItem key={item.id} value={item.id} className="text-right">
                      <span className="flex items-center gap-2"><Users className="h-3.5 w-3.5" />{item.name}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>יום בשבוע</Label>
              <Select value={formData.day} onValueChange={(value) => setFormData((current) => ({ ...current, day: value }))}>
                <SelectTrigger className="flex-row-reverse text-right"><SelectValue /></SelectTrigger>
                <SelectContent dir="rtl">
                  {HEBREW_WEEKDAYS.map((day) => <SelectItem key={day} value={day} className="text-right">{day}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" />שעת התחלה</Label>
                <Input type="time" value={formData.startTime} onChange={(event) => setFormData((current) => ({ ...current, startTime: event.target.value }))} required />
              </div>
              <div className="space-y-2">
                <Label className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" />שעת סיום</Label>
                <Input type="time" value={formData.endTime} onChange={(event) => setFormData((current) => ({ ...current, endTime: event.target.value }))} required />
              </div>
            </div>
            {validationError && <p role="alert" className="rounded-lg bg-red-50 p-2 text-xs font-bold text-red-700">{validationError}</p>}
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button type="submit" className="h-11 flex-1 rounded-xl" disabled={loading || children.length === 0}>
                {loading ? "שומר..." : isEditing ? "שמור שינויים" : "הוסף למערכת השעות"}
              </Button>
              {isEditing && (
                <Button type="button" variant="outline" className="h-11 rounded-xl text-red-600 hover:text-red-700" onClick={() => setDeleteOpen(true)} disabled={loading}>
                  <Trash2 className="ml-2 h-4 w-4" />מחק
                </Button>
              )}
            </div>
            {children.length === 0 && <p className="text-center text-xs text-slate-500">יש להוסיף מטופל/ת לפני יצירת טיפול חוזר.</p>}
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDeleteDialog
        open={Boolean(pendingAction)}
        onOpenChange={(nextOpen) => { if (!nextOpen) setPendingAction(null); }}
        title="נמצאה חפיפה"
        description={`${pendingAction?.conflictText || ""}. האם לשמור את המשבצת בכל זאת?`}
        confirmLabel="שמור בכל זאת"
        busyLabel="שומר..."
        onConfirm={async () => {
          if (pendingAction) await persist(pendingAction.form);
        }}
      />
      <ConfirmDeleteDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="מחיקת טיפול חוזר"
        description="המשבצת תוסר ממערכת השעות, בלי למחוק מפגשים שכבר תועדו."
        onConfirm={handleDelete}
      />
    </>
  );
};

export default RecurringScheduleDialog;