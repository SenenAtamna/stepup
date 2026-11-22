"use client";

import React, { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CalendarPlus, Users, Briefcase, MessageSquare, Clock, Calendar, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/AuthProvider";
import { showSuccess, showError } from "@/utils/toast";
import ConfirmDeleteDialog from "@/components/ConfirmDeleteDialog";
import type { Child } from "@/lib/models";
import type { CalendarEvent } from "@/hooks/use-calendar-events";
import {
  decodeCalendarEventMetadata,
  encodeCalendarEventMetadata,
  normalizeCalendarEventDuration,
} from "@/lib/calendar-event-metadata";
import { findRecurringScheduleConflict, hebrewWeekday, localDateInput, minutesToTime } from "@/lib/therapist-work";

const eventTypes = [
  { value: "family", label: "שיחת משפחה", icon: Users },
  { value: "manager", label: "שיחה עם מנהלת", icon: Briefcase },
  { value: "staff", label: "ישיבת צוות", icon: MessageSquare },
  { value: "general", label: "אחר", icon: CalendarPlus },
];

type EventForm = {
  title: string;
  date: string;
  time: string;
  durationMinutes: number;
  type: string;
  childId: string;
  participants: string;
  note: string;
};

type Props = {
  onSuccess: () => void;
  children?: Child[];
  event?: CalendarEvent;
  trigger?: ReactNode;
};

function emptyForm(): EventForm {
  const now = new Date();
  return {
    title: "",
    date: localDateInput(now),
    time: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
    durationMinutes: 45,
    type: "general",
    childId: "",
    participants: "",
    note: "",
  };
}

const AddEventDialog = ({ onSuccess, children = [], event, trigger }: Props) => {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pendingConflict, setPendingConflict] = useState<string | null>(null);
  const [pendingPayload, setPendingPayload] = useState<Record<string, unknown> | null>(null);
  const [formData, setFormData] = useState<EventForm>(emptyForm);
  const editing = Boolean(event);

  const ownedChildren = useMemo(
    () => children.filter((child) => child.therapistId === user?.id && !child.organizationId),
    [children, user?.id],
  );

  useEffect(() => {
    if (!open) return;
    if (!event) {
      setFormData(emptyForm());
      return;
    }
    const metadata = decodeCalendarEventMetadata(event.description);
    const date = new Date(event.date);
    setFormData({
      title: event.title,
      date: localDateInput(date),
      time: `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`,
      durationMinutes: metadata.durationMinutes,
      type: event.type || "general",
      childId: metadata.childId || "",
      participants: metadata.participants.join(", "),
      note: metadata.note,
    });
    setPendingConflict(null);
    setPendingPayload(null);
  }, [open, event]);

  const completeMutation = () => {
    setPendingConflict(null);
    setPendingPayload(null);
    setOpen(false);
    setFormData(emptyForm());
    onSuccess();
  };

  const persistEvent = async (payload: Record<string, unknown>) => {
    if (!user) {
      showError("יש להתחבר מחדש כדי לשמור אירוע");
      return;
    }
    setLoading(true);
    try {
      if (event) {
        const { data, error } = await supabase
          .from("calendar_events")
          .update(payload)
          .eq("id", event.id)
          .eq("therapist_id", user.id)
          .select("id")
          .maybeSingle();
        if (error) throw error;
        if (!data) throw new Error("Event is not owned by the current therapist");
        showSuccess("האירוע עודכן");
      } else {
        const { error } = await supabase.from("calendar_events").insert([payload]);
        if (error) throw error;
        showSuccess("האירוע נוסף ליומן");
      }
      completeMutation();
    } catch (error) {
      console.error("[Calendar] one-off event save failed", error);
      showError("לא הצלחנו לשמור את האירוע. הנתונים הקיימים לא שונו.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      showError("יש להתחבר מחדש כדי להוסיף אירוע");
      return;
    }
    const durationMinutes = normalizeCalendarEventDuration(formData.durationMinutes);
    const start = new Date(`${formData.date}T${formData.time}`);
    if (!Number.isFinite(start.getTime())) {
      showError("יש לבחור תאריך ושעה תקינים");
      return;
    }
    const end = new Date(start.getTime() + durationMinutes * 60_000);
    if (end.getDate() !== start.getDate()) {
      showError("משך האירוע צריך להסתיים באותו יום");
      return;
    }
    const selectedChild = ownedChildren.find((child) => child.id === formData.childId);
    if (formData.childId && !selectedChild) {
      showError("אפשר לשייך אירוע רק לילד/ה שבבעלותך. לילד/ה משותף/ת יש לפנות לבעל/ת התיק.");
      return;
    }

    const payload = {
      therapist_id: user.id,
      title: formData.title.trim(),
      date: start.toISOString(),
      type: formData.type,
      description: encodeCalendarEventMetadata({
        durationMinutes,
        childId: selectedChild?.id || null,
        participants: formData.participants.split(",").map((value) => value.trim()).filter(Boolean),
        note: formData.note,
      }),
    };
    if (!payload.title) {
      showError("יש להזין כותרת לאירוע");
      return;
    }

    setLoading(true);
    try {
      const dayStart = new Date(start);
      dayStart.setHours(0, 0, 0, 0);
      const dayEnd = new Date(start);
      dayEnd.setHours(23, 59, 59, 999);
      const { data: existingEvents, error: eventsError } = await supabase
        .from("calendar_events")
        .select("id,title,date,description")
        .eq("therapist_id", user.id)
        .gte("date", dayStart.toISOString())
        .lte("date", dayEnd.toISOString());
      if (eventsError) throw eventsError;

      const conflict = (existingEvents || []).find((candidate) => {
        if (candidate.id === event?.id) return false;
        const candidateStart = new Date(candidate.date);
        const candidateEnd = new Date(
          candidateStart.getTime() + decodeCalendarEventMetadata(candidate.description).durationMinutes * 60_000,
        );
        return start < candidateEnd && end > candidateStart;
      });

      if (conflict) {
        setPendingConflict(`קיים אירוע "${conflict.title}" בזמן זה.`);
        setPendingPayload(payload);
        setLoading(false);
        return;
      }

      if (selectedChild) {
        const { data: childrenWithSchedules, error: childrenError } = await supabase
          .from("children")
          .select("id,name,schedule")
          .eq("therapist_id", user.id);
        if (childrenError) throw childrenError;
        const scheduleConflict = findRecurringScheduleConflict(
          childrenWithSchedules || [],
          {
            day: hebrewWeekday(start),
            startTime: formData.time,
            endTime: minutesToTime(start.getHours() * 60 + start.getMinutes() + durationMinutes),
          },
        );
        if (scheduleConflict) {
          setPendingConflict(`קיים טיפול חוזר של ${scheduleConflict.childName} בזמן זה.`);
          setPendingPayload(payload);
          setLoading(false);
          return;
        }
      } else {
        const { data: childrenWithSchedules, error: childrenError } = await supabase
          .from("children")
          .select("id,name,schedule")
          .eq("therapist_id", user.id);
        if (childrenError) throw childrenError;
        const scheduleConflict = findRecurringScheduleConflict(
          childrenWithSchedules || [],
          {
            day: hebrewWeekday(start),
            startTime: formData.time,
            endTime: minutesToTime(start.getHours() * 60 + start.getMinutes() + durationMinutes),
          },
        );
        if (scheduleConflict) {
          setPendingConflict(`קיים טיפול חוזר של ${scheduleConflict.childName} בזמן זה.`);
          setPendingPayload(payload);
          setLoading(false);
          return;
        }
      }
      await persistEvent(payload);
    } catch (error) {
      console.error("[Calendar] conflict check failed", error);
      showError("לא ניתן לבדוק חפיפות כרגע. האירוע לא נשמר; אפשר לנסות שוב.");
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!event || !user) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("calendar_events")
        .delete()
        .eq("id", event.id)
        .eq("therapist_id", user.id)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Event is not owned by the current therapist");
      showSuccess("האירוע נמחק");
      setDeleteOpen(false);
      completeMutation();
    } catch (error) {
      console.error("[Calendar] one-off event delete failed", error);
      showError("לא הצלחנו למחוק את האירוע. אפשר לנסות שוב.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          {trigger || (
            <Button type="button" className="min-h-11 w-full gap-2 rounded-xl shadow-lg shadow-primary/10 text-sm md:w-auto">
              <CalendarPlus className="h-4 w-4" />
              אירוע חדש
            </Button>
          )}
        </DialogTrigger>
        <DialogContent className="w-[calc(100vw_-_1rem)] max-w-lg max-h-[90dvh] overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-right text-xl font-bold">
              {editing ? "עריכת אירוע ביומן" : "הוספת אירוע ליומן"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label htmlFor="calendar-event-type">סוג האירוע</Label>
              <select
                id="calendar-event-type"
                value={formData.type}
                onChange={(e) => setFormData((current) => ({ ...current, type: e.target.value }))}
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm"
                data-testid="select-calendar-event-type"
              >
                {eventTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="calendar-event-title">כותרת האירוע</Label>
              <Input
                id="calendar-event-title"
                placeholder="למשל: שיחת עדכון"
                value={formData.title}
                onChange={(e) => setFormData((current) => ({ ...current, title: e.target.value }))}
                required
                className="h-11 text-base md:text-sm"
                data-testid="input-calendar-event-title"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="calendar-event-date" className="flex items-center gap-2">
                  <Calendar className="h-4 w-4" /> תאריך
                </Label>
                <Input
                  id="calendar-event-date"
                  type="date"
                  value={formData.date}
                  onChange={(e) => setFormData((current) => ({ ...current, date: e.target.value }))}
                  required
                  className="h-11 text-base md:text-sm"
                  data-testid="input-calendar-event-date"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="calendar-event-time" className="flex items-center gap-2">
                  <Clock className="h-4 w-4" /> שעה
                </Label>
                <Input
                  id="calendar-event-time"
                  type="time"
                  value={formData.time}
                  onChange={(e) => setFormData((current) => ({ ...current, time: e.target.value }))}
                  required
                  className="h-11 text-base md:text-sm"
                  data-testid="input-calendar-event-time"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="calendar-event-duration">משך בדקות</Label>
              <Input
                id="calendar-event-duration"
                type="number"
                min={5}
                max={480}
                step={5}
                value={formData.durationMinutes}
                onChange={(e) => setFormData((current) => ({
                  ...current,
                  durationMinutes: Number(e.target.value),
                }))}
                className="h-11 text-base md:text-sm"
                data-testid="input-calendar-event-duration"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="calendar-event-child">שיוך לילד/ה (אופציונלי)</Label>
              <select
                id="calendar-event-child"
                value={formData.childId}
                onChange={(e) => setFormData((current) => ({ ...current, childId: e.target.value }))}
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm"
                data-testid="select-calendar-event-child"
              >
                <option value="">ללא שיוך</option>
                {ownedChildren.map((child) => <option key={child.id} value={child.id}>{child.name}</option>)}
              </select>
              <p className="text-xs leading-5 text-slate-500">לשמירה על הרשאות, אפשר לבחור רק ילד/ה שהתיק שלו/ה בבעלותך.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="calendar-event-participants">משתתפים (שמות או תפקידים, מופרדים בפסיק)</Label>
              <Input
                id="calendar-event-participants"
                value={formData.participants}
                onChange={(e) => setFormData((current) => ({ ...current, participants: e.target.value }))}
                placeholder="למשל: הורה, מחנכת"
                className="h-11 text-base md:text-sm"
                data-testid="input-calendar-event-participants"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="calendar-event-note">הערה קצרה (אופציונלי)</Label>
              <Textarea
                id="calendar-event-note"
                value={formData.note}
                onChange={(e) => setFormData((current) => ({ ...current, note: e.target.value }))}
                className="min-h-20 text-base md:text-sm"
                data-testid="textarea-calendar-event-note"
              />
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button type="submit" className="min-h-11 flex-1 text-base" disabled={loading}>
                {loading ? "שומר..." : editing ? "שמור שינויים" : "שמור אירוע"}
              </Button>
              {editing && (
                <Button
                  type="button"
                  variant="destructive"
                  className="min-h-11 gap-2"
                  onClick={() => setDeleteOpen(true)}
                  disabled={loading}
                  data-testid="button-delete-calendar-event"
                >
                  <Trash2 className="h-4 w-4" /> מחק אירוע
                </Button>
              )}
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDeleteDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="למחוק את האירוע?"
        description="מחיקת האירוע תסיר אותו מהיומן שלך. תיעודי מפגש אינם נמחקים."
        confirmLabel="מחק אירוע"
        onConfirm={handleDelete}
      />
      <ConfirmDeleteDialog
        open={Boolean(pendingConflict)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setPendingConflict(null);
            setPendingPayload(null);
          }
        }}
        title="אירוע חופף"
        description={`${pendingConflict || ""} האם לשמור בכל זאת?`}
        confirmLabel="קבע בכל זאת"
        busyLabel="שומר..."
        onConfirm={async () => {
          if (pendingPayload) await persistEvent(pendingPayload);
        }}
      />
    </>
  );
};

export default AddEventDialog;
