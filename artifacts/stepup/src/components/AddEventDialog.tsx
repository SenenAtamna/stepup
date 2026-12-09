"use client";

import React, { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
import { invokeApi } from "@/lib/apiClient";
import { useAuth } from "@/components/AuthProvider";
import { showSuccess, showError } from "@/utils/toast";
import ConfirmDeleteDialog from "@/components/ConfirmDeleteDialog";
import type { CalendarChild } from "@/hooks/use-calendar-children";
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
const dateTypes = [
  { value: "follow_up", label: "מעקב" },
  { value: "committee", label: "ועדה" },
  { value: "reminder", label: "תזכורת" },
];
type CalendarEventMode = "meeting" | "date";
type CalendarDateCategory = "follow_up" | "committee" | "reminder";

type EventForm = {
  mode: CalendarEventMode;
  title: string;
  date: string;
  time: string;
  durationMinutes: number;
  type: string;
  childKey: string;
  participants: string;
  note: string;
};

const PENDING_INSERT_STORAGE_PREFIX = "stepup:calendar-insert:v1:";

type Props = {
  onSuccess: () => void;
  children?: CalendarChild[];
  event?: CalendarEvent;
  trigger?: ReactNode;
  hideTrigger?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  initialChildId?: string;
  initialChildType?: "private" | "organization";
  initialOrganizationId?: string;
  initialDate?: string;
  initialMode?: CalendarEventMode;
  initialDateType?: CalendarDateCategory;
  onOrganizationAccessDenied?: () => void;
};

function emptyForm(): EventForm {
  const now = new Date();
  return {
    mode: "meeting",
    title: "",
    date: localDateInput(now),
    time: "09:00",
    durationMinutes: 45,
    type: "general",
    childKey: "",
    participants: "",
    note: "",
  };
}

async function getOrCreatePendingInsert(signature: string) {
  const digest = await window.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(signature),
  );
  const fingerprint = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const storageKey = `${PENDING_INSERT_STORAGE_PREFIX}${fingerprint}`;
  const stored = window.localStorage.getItem(storageKey);
  if (stored) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(stored);
    } catch {
      parsed = null;
    }
    if (
      parsed &&
      typeof parsed === "object" &&
      "id" in parsed &&
      typeof parsed.id === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(parsed.id)
    ) {
      return { id: parsed.id, storageKey };
    }
    window.localStorage.removeItem(storageKey);
  }

  const id = window.crypto.randomUUID();
  window.localStorage.setItem(storageKey, JSON.stringify({ id }));
  return { id, storageKey };
}

const AddEventDialog = ({
  onSuccess,
  children = [],
  event,
  trigger,
  hideTrigger = false,
  open,
  onOpenChange,
  initialChildId,
  initialChildType = "private",
  initialOrganizationId,
  initialDate,
  initialMode = "meeting",
  initialDateType = "follow_up",
  onOrganizationAccessDenied,
}: Props) => {
  const { user } = useAuth();
  const [internalOpen, setInternalOpen] = useState(false);
  const dialogOpen = open ?? internalOpen;
  const setDialogOpen = (nextOpen: boolean) => {
    if (open === undefined) setInternalOpen(nextOpen);
    onOpenChange?.(nextOpen);
  };
  const [loading, setLoading] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pendingConflict, setPendingConflict] = useState<string | null>(null);
  const [pendingPayload, setPendingPayload] = useState<Record<string, unknown> | null>(null);
  const [pendingChangedInsert, setPendingChangedInsert] = useState<Record<string, unknown> | null>(null);
  const [formData, setFormData] = useState<EventForm>(emptyForm);
  const pendingInsert = useRef<{
    signature: string;
    id: string;
    uncertain: boolean;
    storageKey?: string;
  } | null>(null);
  const editing = Boolean(event);

  const selectableChildren = useMemo(
    () => children.filter((child) =>
      child.isOrganizationChild === true ||
      (child.therapistId === user?.id && !child.organizationId),
    ),
    [children, user?.id],
  );
  const selectedChildForForm = selectableChildren.find((child) => {
    const childKey = child.isOrganizationChild
      ? `organization:${child.organizationId}:${child.id}`
      : `private:${child.id}`;
    return childKey === formData.childKey;
  });

  useEffect(() => {
    if (!dialogOpen) return;
    if (!event) {
      const initial = emptyForm();
      const initialChildKey = initialChildId
        ? initialChildType === "organization" && initialOrganizationId
          ? `organization:${initialOrganizationId}:${initialChildId}`
          : `private:${initialChildId}`
        : "";
      setFormData({
        ...initial,
        mode: initialMode,
        type: initialMode === "date" ? initialDateType : "general",
        date: initialDate || initial.date,
        childKey: initialChildKey,
      });
      return;
    }
    const metadata = decodeCalendarEventMetadata(event.description);
    const date = new Date(event.date);
    setFormData({
      title: event.title,
      mode: metadata.eventMode,
      date: localDateInput(date),
      time: `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`,
      durationMinutes: metadata.durationMinutes,
      type: metadata.eventMode === "date"
        ? metadata.eventCategory || "follow_up"
        : event.type || "general",
      childKey: metadata.childId
        ? metadata.childType === "organization" && metadata.organizationId
          ? `organization:${metadata.organizationId}:${metadata.childId}`
          : `private:${metadata.childId}`
        : "",
      participants: metadata.participants.join(", "),
      note: metadata.note,
    });
    setPendingConflict(null);
    setPendingPayload(null);
  }, [dialogOpen, event, initialChildId, initialChildType, initialOrganizationId, initialDate, initialMode, initialDateType]);

  const completeMutation = () => {
    setPendingConflict(null);
    setPendingPayload(null);
    setDialogOpen(false);
    setFormData(emptyForm());
    if (pendingInsert.current?.storageKey) {
      try {
        window.localStorage.removeItem(pendingInsert.current.storageKey);
      } catch {
        // A stale retry key is harmless and can be reused only for this exact payload.
      }
    }
    pendingInsert.current = null;
    onSuccess();
  };

  const isOrganizationPermissionDenied = (error: unknown, payload: Record<string, unknown>) => {
    const metadata = decodeCalendarEventMetadata(
      typeof payload.description === "string" ? payload.description : null,
    );
    if (metadata.childType !== "organization") return false;

    const details = error && typeof error === "object"
      ? error as { code?: unknown; status?: unknown; statusCode?: unknown; message?: unknown }
      : {};
    const message = typeof details.message === "string" ? details.message : "";
    return details.code === "42501" ||
      details.status === 403 ||
      details.statusCode === 403 ||
      /row.level security|permission denied|not authorized|forbidden/i.test(message);
  };

  const isAmbiguousNetworkError = (error: unknown) => {
    if (!error || typeof error !== "object") return false;
    const details = error as {
      name?: unknown;
      status?: unknown;
      statusCode?: unknown;
      message?: unknown;
    };
    const status = typeof details.status === "number"
      ? details.status
      : typeof details.statusCode === "number"
        ? details.statusCode
        : undefined;
    const message = typeof details.message === "string" ? details.message : "";
    return details.name === "AbortError" ||
      status === 0 ||
      (status !== undefined && status >= 500) ||
      /network|fetch|timeout|timed out|connection|response was lost/i.test(message);
  };

  const eventMatchesPayload = (
    savedEvent: Record<string, unknown> | null,
    payload: Record<string, unknown>,
    eventId: string,
  ) => Boolean(
    savedEvent &&
    savedEvent.id === eventId &&
    savedEvent.therapist_id === user?.id &&
    Object.entries(payload).every(([key, value]) => {
      if (key === "date") {
        const savedTime = typeof savedEvent.date === "string" ? Date.parse(savedEvent.date) : NaN;
        const requestedTime = typeof value === "string" ? Date.parse(value) : NaN;
        return Number.isFinite(savedTime) && savedTime === requestedTime;
      }
      return savedEvent[key] === value;
    }),
  );

  const persistEvent = async (payload: Record<string, unknown>) => {
    if (!user) {
      showError("יש להתחבר מחדש כדי לשמור אירוע");
      return;
    }
    setLoading(true);
    try {
      const metadata = decodeCalendarEventMetadata(
        typeof payload.description === "string" ? payload.description : null,
      );
      if (metadata.childType === "organization") {
        if (!metadata.childId || !metadata.organizationId) {
          throw Object.assign(new Error("Organization calendar link is incomplete"), { status: 403 });
        }
        const access = await invokeApi("school-clinic/calendar-child-access", {
          organization_id: metadata.organizationId,
          child_id: metadata.childId,
        }, {
          method: "POST",
          organizationId: metadata.organizationId,
        });
        if (access.error) throw access.error;
        if (access.data?.allowed !== true) {
          throw Object.assign(new Error("Organization calendar access denied"), { status: 403 });
        }
      }

      if (event) {
        const { data, error } = await supabase
          .from("calendar_events")
          .update(payload)
          .eq("id", event.id)
          .eq("therapist_id", user.id)
          .select("id")
          .maybeSingle();
        if (error) {
          if (!isAmbiguousNetworkError(error)) throw error;
          const { data: savedEvent, error: lookupError } = await supabase
            .from("calendar_events")
            .select("id,therapist_id,title,date,type,description")
            .eq("id", event.id)
            .eq("therapist_id", user.id)
            .maybeSingle();
          if (lookupError || !eventMatchesPayload(savedEvent, payload, event.id)) throw error;
        } else if (!data) {
          throw new Error("Event is not owned by the current therapist");
        }
        showSuccess("האירוע עודכן");
      } else {
        const { error } = await supabase.from("calendar_events").insert([payload]);
        if (error) {
          const { data: savedEvent, error: lookupError } = await supabase
            .from("calendar_events")
            .select("id,therapist_id,title,date,type,description")
            .eq("id", payload.id)
            .eq("therapist_id", user.id)
            .maybeSingle();
          const alreadySaved = !lookupError && savedEvent && Object.entries(payload).every(
            ([key, value]) => savedEvent[key as keyof typeof savedEvent] === value,
          );
          if (!alreadySaved) {
            const pending = pendingInsert.current;
            if (pending && isAmbiguousNetworkError(error) && pending.id === payload.id) {
              pending.uncertain = true;
            }
            throw error;
          }
        }
        showSuccess("האירוע נוסף ליומן");
      }
      completeMutation();
    } catch (error) {
      console.error("[Calendar] one-off event save failed", error);
      if (isOrganizationPermissionDenied(error, payload)) {
        showError(
          "אין לך עוד הרשאה לשייך אירוע זה לתיק הארגוני. פרטי האירוע נשארו בטופס; אפשר להסיר את השיוך או לבחור תיק מורשה ולנסות שוב.",
        );
        onOrganizationAccessDenied?.();
      } else if (
        !event &&
        pendingInsert.current?.uncertain &&
        pendingInsert.current.id === payload.id
      ) {
        showError(
          "לא התקבל אישור לשמירה. ייתכן שהאירוע כבר נוסף ליומן. בדקו את היומן לפני שמירת פרטים אחרים.",
        );
      } else {
        showError("לא הצלחנו לשמור את האירוע. הנתונים הקיימים לא שונו.");
      }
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
    const isDateOnly = formData.mode === "date";
    const durationMinutes = isDateOnly ? 5 : normalizeCalendarEventDuration(formData.durationMinutes);
    const start = new Date(`${formData.date}T${isDateOnly ? "00:00" : formData.time}`);
    if (!Number.isFinite(start.getTime())) {
      showError("יש לבחור תאריך ושעה תקינים");
      return;
    }
    const end = new Date(start.getTime() + durationMinutes * 60_000);
    if (!isDateOnly && end.getDate() !== start.getDate()) {
      showError("משך האירוע צריך להסתיים באותו יום");
      return;
    }
    const selectedChild = selectedChildForForm;
    if (formData.childKey && !selectedChild) {
      showError("הילד/ה אינו/ה זמין/ה בהרשאות הנוכחיות. רעננו את היומן ובדקו את שיוך הארגון.");
      return;
    }
    if (selectedChild?.isOrganizationChild && !selectedChild.organizationId) {
      showError("חסר שיוך ארגון תקין לילד/ה. האירוע לא נשמר.");
      return;
    }
    if (
      selectedChild &&
      !selectedChild.isOrganizationChild &&
      selectedChild.therapistId !== user.id
    ) {
      showError("אין הרשאה לשייך את האירוע לתיק הפרטי שנבחר.");
      return;
    }

    const payload: Record<string, unknown> = {
      therapist_id: user.id,
      title: formData.title.trim(),
      date: start.toISOString(),
      type: isDateOnly ? "general" : formData.type,
      description: encodeCalendarEventMetadata({
        durationMinutes,
        eventMode: formData.mode,
        eventCategory: isDateOnly ? formData.type : null,
        childId: selectedChild?.id || null,
        childType: selectedChild?.isOrganizationChild ? "organization" : selectedChild ? "private" : null,
        organizationId: selectedChild?.isOrganizationChild ? selectedChild.organizationId || null : null,
        participants: formData.participants.split(",").map((value) => value.trim()).filter(Boolean),
        note: formData.note,
      }),
    };
    if (!payload.title) {
      showError("יש להזין כותרת לאירוע");
      return;
    }
    if (!event) {
      const signature = JSON.stringify(payload);
      if (
        pendingInsert.current?.uncertain &&
        pendingInsert.current.signature !== signature
      ) {
        setPendingChangedInsert(payload);
        return;
      }
      if (!pendingInsert.current || pendingInsert.current.signature !== signature) {
        let pending: Awaited<ReturnType<typeof getOrCreatePendingInsert>>;
        try {
          pending = await getOrCreatePendingInsert(signature);
        } catch (error) {
          console.error("[Calendar] could not prepare a persistent retry key", error);
          showError("לא ניתן להכין שמירה בטוחה בדפדפן כרגע. בדקו שהאחסון בדפדפן זמין ונסו שוב.");
          return;
        }
        pendingInsert.current = { signature, ...pending, uncertain: false };
      }
      payload.id = pendingInsert.current.id;
    }

    setLoading(true);
    try {
      if (isDateOnly) {
        await persistEvent(payload);
        return;
      }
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
        if (candidate.id === event?.id || candidate.id === payload.id) return false;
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
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        {!hideTrigger && (
          <DialogTrigger asChild>
            {trigger || (
              <Button type="button" className="min-h-11 w-full gap-2 rounded-xl shadow-lg shadow-primary/10 text-sm md:w-auto">
                <CalendarPlus className="h-4 w-4" />
                אירוע חדש
              </Button>
            )}
          </DialogTrigger>
        )}
        <DialogContent className="w-[calc(100vw_-_1rem)] max-w-lg max-h-[90dvh] overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-right text-xl font-bold">
              {editing ? "עריכת אירוע ביומן" : "הוספת אירוע ליומן"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label>מה להוסיף ליומן?</Label>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="סוג פריט ביומן">
                <Button
                  type="button"
                  variant={formData.mode === "meeting" ? "default" : "outline"}
                  className="min-h-11"
                  onClick={() => setFormData((current) => ({
                    ...current,
                    mode: "meeting",
                    type: eventTypes.some((type) => type.value === current.type) ? current.type : "general",
                  }))}
                  aria-pressed={formData.mode === "meeting"}
                  data-testid="button-calendar-event-mode-meeting"
                >
                  פגישה
                </Button>
                <Button
                  type="button"
                  variant={formData.mode === "date" ? "default" : "outline"}
                  className="min-h-11"
                  onClick={() => setFormData((current) => ({
                    ...current,
                    mode: "date",
                    type: dateTypes.some((type) => type.value === current.type) ? current.type : "follow_up",
                  }))}
                  aria-pressed={formData.mode === "date"}
                  data-testid="button-calendar-event-mode-date"
                >
                  מועד
                </Button>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="calendar-event-type">
                {formData.mode === "meeting" ? "סוג הפגישה" : "סוג המועד"}
              </Label>
              <select
                id="calendar-event-type"
                value={formData.type}
                onChange={(e) => setFormData((current) => ({ ...current, type: e.target.value }))}
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm"
                data-testid="select-calendar-event-type"
              >
                {(formData.mode === "meeting" ? eventTypes : dateTypes).map((type) => (
                  <option key={type.value} value={type.value}>{type.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="calendar-event-title">כותרת האירוע</Label>
              <Input
                id="calendar-event-title"
                placeholder={formData.mode === "meeting" ? "למשל: שיחת עדכון" : "למשל: ועדת מעקב"}
                value={formData.title}
                onChange={(e) => setFormData((current) => ({ ...current, title: e.target.value }))}
                required
                className="h-11 text-base md:text-sm"
                data-testid="input-calendar-event-title"
              />
            </div>
            <div className={`grid gap-3 ${formData.mode === "meeting" ? "grid-cols-2" : "grid-cols-1"}`}>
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
              {formData.mode === "meeting" && <div className="space-y-2">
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
              </div>}
            </div>
            {formData.mode === "meeting" && <div className="space-y-2">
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
            </div>}
            <div className="space-y-2">
              <Label htmlFor="calendar-event-child">שיוך לילד/ה (אופציונלי)</Label>
              <select
                id="calendar-event-child"
                value={formData.childKey}
                onChange={(e) => setFormData((current) => ({ ...current, childKey: e.target.value }))}
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm"
                data-testid="select-calendar-event-child"
              >
                <option value="">ללא שיוך</option>
                {selectableChildren.some((child) => !child.isOrganizationChild) && (
                  <optgroup label="תיקים פרטיים">
                    {selectableChildren.filter((child) => !child.isOrganizationChild).map((child) => (
                      <option key={`private:${child.id}`} value={`private:${child.id}`}>{child.name}</option>
                    ))}
                  </optgroup>
                )}
                {selectableChildren.some((child) => child.isOrganizationChild) && (
                  <optgroup label="ילדי הארגון — לפי ההרשאות שלך">
                    {selectableChildren.filter((child) => child.isOrganizationChild).map((child) => (
                      <option
                        key={`organization:${child.organizationId}:${child.id}`}
                        value={`organization:${child.organizationId}:${child.id}`}
                      >
                        {child.name}{child.organizationName ? ` · ${child.organizationName}` : ""}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              {formData.childKey && !selectableChildren.some((child) => {
                const key = child.isOrganizationChild
                  ? `organization:${child.organizationId}:${child.id}`
                  : `private:${child.id}`;
                return key === formData.childKey;
              }) && (
                <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
                  השיוך השמור אינו זמין בהרשאות הנוכחיות. אפשר לבחור ילד/ה מורשה/ית אחר/ת או להסיר את השיוך לפני שמירת האירוע.
                </p>
              )}
              <p className="text-xs leading-5 text-slate-500">
                ילדים בארגון מוצגים רק אם יש לך גישה אליהם. השיוך מציין את ההקשר לאירוע ביומן האישי ואינו משנה תיק או תיעוד ארגוני.
              </p>
              {selectedChildForForm?.isOrganizationChild && (
                <p className="inline-flex min-h-8 items-center rounded-full bg-blue-50 px-3 text-xs font-semibold text-blue-800" data-testid="badge-calendar-event-organization-child">
                  ילד/ה ארגוני/ת · {selectedChildForForm.organizationName || "הארגון שלך"}
                </p>
              )}
            </div>
            {formData.mode === "meeting" && <div className="space-y-2">
              <Label htmlFor="calendar-event-participants">משתתפים (שמות או תפקידים, מופרדים בפסיק)</Label>
              <Input
                id="calendar-event-participants"
                value={formData.participants}
                onChange={(e) => setFormData((current) => ({ ...current, participants: e.target.value }))}
                placeholder="למשל: הורה, מחנכת"
                className="h-11 text-base md:text-sm"
                data-testid="input-calendar-event-participants"
              />
            </div>}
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
      <ConfirmDeleteDialog
        open={Boolean(pendingChangedInsert)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPendingChangedInsert(null);
        }}
        title="ייתכן שהמועד הקודם כבר נשמר"
        description="הניסיון הקודם לא קיבל אישור, והפרטים הנוכחיים שונים ולא נשמרו. ייתכן שהמועד המקורי כבר נוסף ליומן. אם תמשיכו, ייווצר מועד נוסף עם הפרטים המעודכנים."
        confirmLabel="צור מועד נוסף"
        busyLabel="שומר..."
        onConfirm={async () => {
          if (!pendingChangedInsert) return;
          const signature = JSON.stringify(pendingChangedInsert);
          let pending: Awaited<ReturnType<typeof getOrCreatePendingInsert>>;
          try {
            pending = await getOrCreatePendingInsert(signature);
          } catch (error) {
            console.error("[Calendar] could not prepare a persistent retry key", error);
            showError("לא ניתן להכין שמירה בטוחה בדפדפן כרגע. בדקו שהאחסון בדפדפן זמין ונסו שוב.");
            return;
          }
          const payload = { ...pendingChangedInsert, id: pending.id };
          pendingInsert.current = { signature, ...pending, uncertain: false };
          setPendingChangedInsert(null);
          await persistEvent(payload);
        }}
      />
    </>
  );
};

export default AddEventDialog;
