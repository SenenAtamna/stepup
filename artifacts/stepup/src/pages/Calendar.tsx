/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Clock, Users, ChevronRight, ChevronLeft, ChevronDown, ArrowRight, CalendarDays, Briefcase, MessageSquare, CalendarPlus, Pencil, Loader2, Lock, Link2, Unlink, FileText, Target, CalendarClock, List, Copy, Filter } from 'lucide-react';
import { useCalendarChildren } from '@/hooks/use-calendar-children';
import { useCalendarSessions, type CalendarSession } from '@/hooks/use-sessions';
import { useCalendarEvents, useCalendarTreatmentOccurrences } from '@/hooks/use-calendar-events';
import { useAuth } from '@/components/AuthProvider';
import { useTherapist } from '@/hooks/use-therapist';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { format, startOfWeek, addDays, isSameDay } from 'date-fns';
import { he } from 'date-fns/locale';
import AddEventDialog from '@/components/AddEventDialog';
import RecurringScheduleDialog from '@/components/RecurringScheduleDialog';
import SessionDialog from '@/components/SessionDialog';
import { CalendarParentSummaryDialog } from '@/components/CalendarParentSummaryDialog';
import { useQueryClient } from '@tanstack/react-query';
import type { CalendarAttendanceStatus, CalendarTreatmentOccurrence, Child, Session } from '@/lib/models';
import { supabase } from '@/lib/supabase';
import { showError, showSuccess } from '@/utils/toast';
import {
  CALENDAR_ATTENDANCE_LABELS,
  findLinkedSession,
  findOccurrenceForSchedule,
  occurrenceDateKey,
  isMissingDocumentationWarning,
} from '@/lib/calendar-occurrences';
import { decodeCalendarEventMetadata } from '@/lib/calendar-event-metadata';
import { organizationChildPath } from '@/lib/organization-paths';
import { calendarWindowForDate } from '@/lib/calendar-window';
import { invalidateCalendarQueries } from '@/lib/calendar-query-cache';
import { CalendarTimeGridSkeleton } from '@/components/CalendarTimeGridSkeleton';

function childCalendarKey(child: CalendarChildLike): string {
  return child.isOrganizationChild && child.organizationId
    ? `organization:${child.organizationId}:${child.id}`
    : `private:${child.id}`;
}

type CalendarChildLike = Pick<Child, "id" | "organizationId"> & {
  isOrganizationChild?: boolean;
};

function childFilterKey(event: { childId?: string; child?: CalendarChildLike }): string | null {
  if (!event.childId) return null;
  return event.child ? childCalendarKey(event.child) : `private:${event.childId}`;
}

function parseCalendarDate(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

type CalendarViewMode = "day" | "week" | "list";
type CalendarStatusFilter = "all" | CalendarAttendanceStatus | "missing" | "recorded" | "general";
const CALENDAR_EVENT_CATEGORY_LABELS: Record<string, string> = {
  family: "שיחת משפחה",
  manager: "שיחה עם מנהלת",
  staff: "ישיבת צוות",
  general: "אחר",
  follow_up: "מעקב",
  committee: "ועדה",
  reminder: "תזכורת",
};

const CalendarPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [requestedOrganizationId, setRequestedOrganizationId] = useState<string | undefined>(
    () => searchParams.get("organizationId") || undefined,
  );
  const [selectedDate, setSelectedDate] = useState(() => parseCalendarDate(searchParams.get("calendarDate")) || new Date());
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [calendarLegendOpen, setCalendarLegendOpen] = useState(
    () => typeof window === "undefined" || window.innerWidth >= 640,
  );
  const [calendarEventOpen, setCalendarEventOpen] = useState(false);
  const [calendarEventPrefill, setCalendarEventPrefill] = useState<{
    childId?: string;
    childType?: "private" | "organization";
    organizationId?: string;
    date?: string;
    mode: "meeting" | "date";
    dateType?: "follow_up" | "committee" | "reminder";
  } | null>(null);
  const calendarEventLaunchHandled = useRef(false);
  const [viewMode, setViewMode] = useState<CalendarViewMode>(() =>
    typeof window !== "undefined" && window.matchMedia?.("(max-width: 639px)").matches ? "day" : "week",
  );
  const [selectedChildId, setSelectedChildId] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState<CalendarStatusFilter>("all");
  const weekStart = startOfWeek(selectedDate, { weekStartsOn: 0 });
  const weekEnd = addDays(weekStart, 6);
  const calendarWindow = calendarWindowForDate(selectedDate);
  const [activeAppointment, setActiveAppointment] = useState<{
    child: Child;
    date: Date;
    time: string;
    occurrenceId: string;
    session?: Session;
  } | null>(null);
  const [busyOccurrenceId, setBusyOccurrenceId] = useState<string | null>(null);
  const [selectedSessionIds, setSelectedSessionIds] = useState<Record<string, string>>({});
  const navigate = useNavigate();
  const handleBackToDashboard = () => {
    const historyIndex: unknown = window.history.state?.idx;
    if (typeof historyIndex === "number" && historyIndex > 0) {
      navigate(-1);
      return;
    }
    navigate("/dashboard", { replace: true });
  };
  const queryClient = useQueryClient();
  const { user, loading: authLoading } = useAuth();
  const { therapist } = useTherapist();
  const organizationId = requestedOrganizationId || therapist?.organizationId || "";
  const {
    children = [],
    linkedCalendarEventIds = [],
    isLoading: childrenLoading,
    isError: childrenError,
    refetch: refetchChildren,
  } = useCalendarChildren(requestedOrganizationId);
  const {
    data: generalEvents = [],
    isLoading: eventsLoading,
    isFetching: eventsFetching,
    isError: eventsError,
    refetch: refetchEvents,
  } = useCalendarEvents(calendarWindow.startDate, calendarWindow.endDate, organizationId);
  const {
    data: windowSessions = [],
    isLoading: sessionsLoading,
    isFetching: sessionsFetching,
    isPlaceholderData: sessionsPlaceholder,
    isError: sessionsError,
    refetch: refetchSessions,
  } = useCalendarSessions(calendarWindow.startDate, calendarWindow.endDate, organizationId);
  const {
    data: occurrences = [],
    isLoading: occurrencesLoading,
    isFetching: occurrencesFetching,
    isPlaceholderData: occurrencesPlaceholder,
    isError: occurrencesError,
    refetch: refetchOccurrences,
  } = useCalendarTreatmentOccurrences(occurrenceDateKey(weekStart), occurrenceDateKey(weekEnd), organizationId);
  const sessions = useMemo(() => {
    const byId = new Map<string, CalendarSession>();
    for (const session of windowSessions) byId.set(session.id, session);
    for (const event of generalEvents) {
      for (const session of event.sessions || []) byId.set(session.id, session);
    }
    return [...byId.values()];
  }, [generalEvents, windowSessions]);
  const treatmentDataUnavailable =
    sessionsLoading || sessionsError || occurrencesLoading || occurrencesError ||
    sessionsPlaceholder || occurrencesPlaceholder;
  const calendarColdLoading = childrenLoading || eventsLoading || sessionsLoading || occurrencesLoading;
  const privateChildren = children.filter((child) => !child.isOrganizationChild);
  const selectedChild = selectedChildId === "all"
    ? null
    : children.find((child) => childCalendarKey(child) === selectedChildId) ?? null;
  const activeFilterCount =
    Number(selectedChildId !== "all") + Number(selectedStatus !== "all");

  useEffect(() => {
    if (selectedChildId === "all" || childrenLoading) return;
    if (!children.some((child) => childCalendarKey(child) === selectedChildId)) {
      setSelectedChildId("all");
    }
  }, [children, childrenLoading, selectedChildId]);

  useEffect(() => {
    if (calendarEventLaunchHandled.current || searchParams.get("calendarAction") !== "add") return;
    if (authLoading || !user || childrenLoading) return;
    const childId = searchParams.get("childId") || "";
    const childType = searchParams.get("childType") === "organization" ? "organization" : "private";
    const organizationId = searchParams.get("organizationId") || undefined;
    if (organizationId && organizationId !== requestedOrganizationId) {
      setRequestedOrganizationId(organizationId);
      return;
    }
    const child = children.find((item) =>
      item.id === childId &&
      (childType === "organization"
        ? item.isOrganizationChild === true && item.organizationId === organizationId
        : !item.isOrganizationChild && !item.organizationId),
    );
    calendarEventLaunchHandled.current = true;
    if (child) {
      const date = searchParams.get("calendarDate") || undefined;
      setCalendarEventPrefill({
        childId: child.id,
        childType,
        organizationId: childType === "organization" ? child.organizationId : undefined,
        date,
        mode: searchParams.get("calendarMode") === "date" ? "date" : "meeting",
        dateType: ["follow_up", "committee", "reminder"].includes(searchParams.get("calendarEventType") || "")
          ? searchParams.get("calendarEventType") as "follow_up" | "committee" | "reminder"
          : undefined,
      });
      setSelectedDate(parseCalendarDate(date || null) || new Date());
      setSelectedChildId(childCalendarKey(child));
      setCalendarEventOpen(true);
    } else {
      showError("לא ניתן לאמת הרשאת גישה ליומן עבור הילד/ה. לא נפתח טופס שיוך.");
    }
    const cleanedParams = new URLSearchParams(searchParams);
    ["calendarAction", "calendarMode", "calendarEventType", "childId", "childType", "organizationId", "calendarDate"]
      .forEach((key) => cleanedParams.delete(key));
    setSearchParams(cleanedParams, { replace: true });
  }, [authLoading, children, childrenLoading, requestedOrganizationId, searchParams, setSearchParams, user]);

  useEffect(() => {
    if (!authLoading && !user) navigate('/auth');
  }, [authLoading, user, navigate]);

  const daysOfWeek = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
  
  const invalidateCalendarData = () => {
    invalidateCalendarQueries(queryClient);
  };
  const invalidateCalendarEvents = () => {
    void queryClient.invalidateQueries({ queryKey: ["calendar_events"] });
  };

  const ensureOccurrence = async (
    child: Child,
    date: Date,
    slotId: string | undefined,
    startTime: string,
    endTime?: string,
  ): Promise<CalendarTreatmentOccurrence> => {
    if (!user) throw new Error("יש להתחבר מחדש כדי לשנות את היומן");
    if (!slotId) throw new Error("למשבצת זו חסר מזהה קבוע. יש לרענן את מערכת השעות ולנסות שוב.");
    const dateKey = occurrenceDateKey(date);
    const existing = occurrences.find((item) =>
      item.child_id === child.id &&
      item.schedule_slot_id === slotId &&
      item.occurrence_date === dateKey,
    );
    if (existing) return existing;

    const occurrenceData = {
      therapist_id: user.id,
      child_id: child.id,
      schedule_slot_id: slotId,
      occurrence_date: dateKey,
      start_time: startTime,
      end_time: endTime || null,
    };
    const { data, error } = await supabase
      .from("calendar_treatment_occurrences")
      .insert(occurrenceData)
      .select("*")
      .single();
    if (!error && data) return data as CalendarTreatmentOccurrence;
    // A concurrent click may have inserted the same dated occurrence first.
    if (error?.code === "23505") {
      const { data: raced, error: readError } = await supabase
        .from("calendar_treatment_occurrences")
        .select("*")
        .eq("therapist_id", user.id)
        .eq("child_id", child.id)
        .eq("schedule_slot_id", slotId)
        .eq("occurrence_date", dateKey)
        .maybeSingle();
      if (!readError && raced) return raced as CalendarTreatmentOccurrence;
    }
    throw error || new Error("לא ניתן ליצור מופע ביומן");
  };

  const getEventsForDate = (date: Date) => {
    const dayName = daysOfWeek[date.getDay()];
    const events: any[] = [];
    const dateKey = occurrenceDateKey(date);

    // A schedule entry stays a visual recurring definition. Dated state is
    // stored separately and never creates an empty clinical session.
     children.forEach(child => {
      child.schedule?.forEach((s, scheduleIndex) => {
        if (s.day === dayName) {
          const occurrence = findOccurrenceForSchedule(occurrences, child.id, s, date);
          const linkedSession = findLinkedSession(sessions, occurrence?.id);
          events.push({
            type: 'scheduled',
            time: s.startTime || "00:00",
            endTime: s.endTime,
            title: child.name,
            childId: child.id,
            scheduleIndex,
            slot: s,
            child,
            occurrence,
            linkedSession,
            attendanceStatus: occurrence?.attendance_status || 'scheduled',
            color: 'bg-blue-50 text-blue-700 border-blue-100',
            icon: Users
          });
        }
      });
    });

    // Keep persisted historical occurrences visible even after their weekly
    // schedule slot was edited or removed. They keep their original snapshot.
    occurrences.filter((occurrence) => occurrence.occurrence_date === dateKey).forEach((occurrence) => {
      if (events.some((event) => event.occurrence?.id === occurrence.id)) return;
      const child = children.find((item) => item.id === occurrence.child_id);
      if (!child) return;
      const linkedSession = findLinkedSession(sessions, occurrence.id);
      events.push({
        type: 'scheduled',
        time: occurrence.start_time,
        endTime: occurrence.end_time || undefined,
        title: child.name,
        childId: child.id,
        slot: {
          day: dayName,
          startTime: occurrence.start_time,
          endTime: occurrence.end_time || occurrence.start_time,
          occurrence_id: occurrence.schedule_slot_id,
        },
        child,
        occurrence,
        linkedSession,
        attendanceStatus: occurrence.attendance_status,
        historicalSnapshot: true,
        color: 'bg-blue-50 text-blue-700 border-blue-100',
        icon: Users,
      });
    });

    // Unlinked clinical history remains visible. Patient/date similarity is
    // deliberately not used to infer a relationship to a scheduled slot.
    sessions.forEach(session => {
      const sessionDate = new Date(session.date);
      if (!session.calendar_occurrence_id && !session.calendar_event_id && isSameDay(sessionDate, date)) {
        events.push({
          type: 'recorded',
          time: format(sessionDate, 'HH:mm'),
          title: session.children?.name || 'מפגש תועד',
          childId: session.child_id,
          child: children.find((item) => item.id === session.child_id),
          linkedSession: session,
          color: 'bg-green-50 text-green-700 border-green-100',
          icon: Users,
          isDone: true
        });
      }
    });

    // One-off non-clinical events remain separate from treatment occurrences.
    generalEvents.forEach(event => {
      const eventDate = new Date(event.date);
      if (isSameDay(eventDate, date)) {
        const metadata = decodeCalendarEventMetadata(event.description);
        const linkedChild = metadata.childId
          ? children.find((child) =>
              child.id === metadata.childId &&
              (metadata.childType === "organization"
                ? child.isOrganizationChild === true && child.organizationId === metadata.organizationId
                : !child.organizationId),
            )
          : undefined;
        const typeConfig: any = {
          family: { icon: Users, color: 'bg-purple-50 text-purple-700 border-purple-100' },
          manager: { icon: Briefcase, color: 'bg-amber-50 text-amber-700 border-amber-100' },
          staff: { icon: MessageSquare, color: 'bg-indigo-50 text-indigo-700 border-indigo-100' },
          follow_up: { icon: CalendarDays, color: 'bg-teal-50 text-teal-700 border-teal-100' },
          committee: { icon: Users, color: 'bg-violet-50 text-violet-700 border-violet-100' },
          reminder: { icon: CalendarClock, color: 'bg-orange-50 text-orange-700 border-orange-100' },
          general: { icon: CalendarPlus, color: 'bg-slate-50 text-slate-700 border-slate-100' }
        };
        const category = metadata.eventMode === "date"
          ? metadata.eventCategory || "general"
          : event.type;
        const config = typeConfig[category] || typeConfig.general;
        const linkedSession = sessions.find((session) => session.calendar_event_id === event.id);
        const hasLinkedOrganizationSession = linkedCalendarEventIds.includes(event.id);
        
        events.push({
          type: 'general',
          time: metadata.eventMode === "date" ? "כל היום" : format(eventDate, 'HH:mm'),
          title: event.title,
          childId: linkedChild?.id,
          child: linkedChild,
          childAssociationType: metadata.childType,
          childAssociationUnavailable: metadata.childType === "organization" && Boolean(metadata.childId && !linkedChild),
          participants: metadata.participants,
          note: metadata.note,
          durationMinutes: metadata.durationMinutes,
          eventMode: metadata.eventMode,
          eventCategory: category,
          eventRecord: event,
          eventId: event.id,
          linkedSession,
          hasLinkedSession: Boolean(linkedSession || hasLinkedOrganizationSession),
          color: config.color,
          icon: config.icon
        });
      }
    });

    return events.sort((a, b) => {
      const aTime = a.time === "כל היום" ? "00:00" : a.time;
      const bTime = b.time === "כל היום" ? "00:00" : b.time;
      return aTime.localeCompare(bTime);
    });
  };

  const filteredEventsForDate = (date: Date) => getEventsForDate(date).filter((event) => {
    if (selectedChildId !== "all" && !selectedChild) return false;
    if (selectedChildId !== "all" && childFilterKey(event) !== selectedChildId) return false;
    if (selectedStatus === "all") return true;
    if (selectedStatus === "missing") {
      return event.type === "scheduled" && isMissingDocumentationWarning(
        date,
        event.attendanceStatus as CalendarAttendanceStatus,
        Boolean(event.linkedSession),
        new Date(),
        event.time,
      );
    }
    if (selectedStatus === "recorded") {
      return Boolean(event.type === "recorded" || event.linkedSession || event.hasLinkedSession);
    }
    if (selectedStatus === "general") return event.type === "general";
    return event.type === "scheduled" && event.attendanceStatus === selectedStatus;
  });

  const markAttendance = async (event: any, status: CalendarAttendanceStatus, date: Date) => {
    if (!event.child || !event.slot || busyOccurrenceId) return;
    if (!user || event.child.therapistId !== user.id) {
      showError("אין הרשאת עדכון נוכחות לילד/ה משותף/ת. עדכנו דרך בעל/ת התיק.");
      return;
    }
    if (event.linkedSession && (status === "cancelled" || status === "no_show")) {
      showError("למפגש כבר קיים תיעוד. יש להסיר את הקישור לפני ביטול או סימון אי-הגעה.");
      return;
    }
    setBusyOccurrenceId(event.occurrence?.id || `${event.childId}-${date.toISOString()}-${event.time}`);
    try {
      const occurrence = event.occurrence || await ensureOccurrence(
        event.child,
        date,
        event.slot.occurrence_id,
        event.time,
        event.endTime,
      );
      const { error } = await supabase.rpc("set_calendar_treatment_attendance", {
        p_occurrence_id: occurrence.id,
        p_attendance_status: status,
      });
      if (error) throw error;
      showSuccess("מצב הטיפול עודכן");
      await refetchOccurrences();
    } catch (error) {
      console.error("[Calendar] attendance update failed", error);
      showError("לא הצלחנו לשמור את מצב הטיפול. אפשר לנסות שוב.");
    } finally {
      setBusyOccurrenceId(null);
    }
  };

  const openTreatmentEditor = async (event: any, date: Date) => {
    if (!event.child || !event.slot || busyOccurrenceId) return;
    if (!user || event.child.therapistId !== user.id) {
      showError("אין הרשאה ליצור מופע ביומן לילד/ה משותף/ת. אפשר לפתוח את התיק לצפייה.");
      return;
    }
    if (event.linkedSession?.is_locked) {
      showError("התיעוד נעול ואינו ניתן לעריכה מהיומן.");
      return;
    }
    const busyId = event.occurrence?.id || `${event.childId}-${date.toISOString()}-${event.time}`;
    setBusyOccurrenceId(busyId);
    try {
      const occurrence = event.occurrence || await ensureOccurrence(
        event.child,
        date,
        event.slot.occurrence_id,
        event.time,
        event.endTime,
      );
      let session = event.linkedSession as Session | undefined;
      if (session) {
        const { data, error } = await supabase
          .from("sessions")
          .select("*")
          .eq("id", session.id)
          .eq("child_id", event.child.id)
          .eq("therapist_id", user.id)
          .maybeSingle();
        if (error) throw error;
        if (!data) throw new Error("לא ניתן לטעון את התיעוד לעריכה");
        session = data as Session;
      }
      setActiveAppointment({
        child: event.child,
        date,
        time: event.time,
        occurrenceId: occurrence.id,
        session,
      });
      await refetchOccurrences();
    } catch (error) {
      console.error("[Calendar] could not prepare treatment editor", error);
      showError("לא הצלחנו לפתוח את התיעוד. אפשר לרענן ולנסות שוב.");
    } finally {
      setBusyOccurrenceId(null);
    }
  };

  const linkExistingSession = async (event: any, date: Date) => {
    const sessionId = selectedSessionIds[event.occurrence?.id || `${event.childId}-${date.toISOString()}-${event.time}`];
    if (!sessionId || !event.child || !event.slot || busyOccurrenceId) return;
    if (event.child.therapistId !== user?.id) {
      showError("רק בעל/ת התיק יכול/ה לקשר תיעוד למופע ביומן.");
      return;
    }
    const busyId = event.occurrence?.id || `${event.childId}-${date.toISOString()}-${event.time}`;
    setBusyOccurrenceId(busyId);
    try {
      const occurrence = event.occurrence || await ensureOccurrence(
        event.child,
        date,
        event.slot.occurrence_id,
        event.time,
        event.endTime,
      );
      const { error } = await supabase.rpc("link_calendar_treatment_session", {
        p_occurrence_id: occurrence.id,
        p_session_id: sessionId,
      });
      if (error) throw error;
      setSelectedSessionIds((current) => {
        const next = { ...current };
        delete next[busyId];
        return next;
      });
      showSuccess("התיעוד קושר לטיפול ביומן");
      invalidateCalendarData();
    } catch (error) {
      console.error("[Calendar] session link failed", error);
      showError("לא הצלחנו לקשר את התיעוד. הרשומה לא שונתה ואפשר לנסות שוב.");
    } finally {
      setBusyOccurrenceId(null);
    }
  };

  const openMeetingSessionDocumentation = (event: any, date: Date) => {
    const child = event.child as Child | undefined;
    if (!child || event.eventMode === "date" || !event.time || event.time === "כל היום") return;
    if (!child.isOrganizationChild && child.therapistId !== user?.id) {
      showError("אין לך הרשאה לתעד מפגש עבור הילד/ה הזה/ו.");
      return;
    }

    const params = new URLSearchParams({
      sessionAction: "add",
      sessionDate: occurrenceDateKey(date),
      sessionTime: event.time,
      calendarEventId: event.eventId,
    });
    const target = child.isOrganizationChild && child.organizationId
      ? organizationChildPath(child.organizationId, child.id)
      : `/child/${child.id}`;
    navigate(`${target}?${params.toString()}`);
  };

  const unlinkSession = async (event: any) => {
    if (!event.occurrence || busyOccurrenceId) return;
    if (event.child?.therapistId !== user?.id) {
      showError("רק בעל/ת התיק יכול/ה להסיר קישור למופע ביומן.");
      return;
    }
    setBusyOccurrenceId(event.occurrence.id);
    try {
      const { error } = await supabase.rpc("unlink_calendar_treatment_session", {
        p_occurrence_id: event.occurrence.id,
      });
      if (error) throw error;
      showSuccess("הקישור הוסר; תיעוד המפגש נשאר בתיק המטופל");
      invalidateCalendarData();
    } catch (error) {
      console.error("[Calendar] session unlink failed", error);
      showError("לא הצלחנו להסיר את הקישור. אפשר לנסות שוב.");
    } finally {
      setBusyOccurrenceId(null);
    }
  };

  const weekDays = Array.from({ length: 7 }).map((_, i) => addDays(weekStart, i));
  const visibleDates = viewMode === "day" ? [selectedDate] : weekDays;
  const visibleDays = visibleDates
    .map((day) => ({ day, events: filteredEventsForDate(day) }))
    .filter((entry) => viewMode !== "list" || entry.events.length > 0);
  const changeCalendarPeriod = (direction: -1 | 1) => {
    setSelectedDate(addDays(selectedDate, direction * (viewMode === "day" ? 1 : 7)));
  };
  const calendarRangeLabel = viewMode === "day"
    ? format(selectedDate, "EEEE, d MMMM", { locale: he })
    : `${format(weekDays[0], "d MMM", { locale: he })} – ${format(weekDays[6], "d MMM", { locale: he })}`;
  const openEventForDate = (date: Date) => {
    setCalendarEventPrefill({
      ...(selectedChild ? {
        childId: selectedChild.id,
        childType: selectedChild.isOrganizationChild ? "organization" : "private",
        organizationId: selectedChild.isOrganizationChild ? selectedChild.organizationId : undefined,
      } : {}),
      date: occurrenceDateKey(date),
      mode: "meeting",
    });
    setSelectedDate(date);
    setCalendarEventOpen(true);
  };

  return (
      <div className="min-w-0 space-y-4 md:space-y-6">
        <header className="flex min-w-0 flex-col gap-2 md:flex-row md:items-end md:justify-between md:gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-9 shrink-0 gap-1 rounded-lg px-2.5 text-xs"
                onClick={handleBackToDashboard}
                data-testid="button-calendar-back"
              >
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
                חזרה
              </Button>
              <h1 className="text-xl font-bold text-slate-900 md:text-2xl lg:text-3xl">יומן פגישות</h1>
            </div>
            <p className="hidden text-sm text-slate-500 sm:block">ניהול טיפולים, תיעוד ופגישות כלליות.</p>
          </div>
          <div className="grid w-full grid-cols-2 gap-2 md:w-auto">
            <AddEventDialog
              children={children}
              onSuccess={invalidateCalendarEvents}
              onOrganizationAccessDenied={() => void refetchChildren()}
              open={calendarEventOpen}
              onOpenChange={(nextOpen) => {
                setCalendarEventOpen(nextOpen);
                if (!nextOpen) setCalendarEventPrefill(null);
              }}
              initialChildId={calendarEventPrefill?.childId}
              initialChildType={calendarEventPrefill?.childType}
              initialOrganizationId={calendarEventPrefill?.organizationId}
              initialDate={calendarEventPrefill?.date}
              initialMode={calendarEventPrefill?.mode}
              initialDateType={calendarEventPrefill?.dateType}
              trigger={
                <Button
                  type="button"
                  className="min-h-11 w-full gap-2 rounded-xl text-sm font-bold"
                  data-testid="button-calendar-add-event"
                >
                  <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                  אירוע חדש
                </Button>
              }
            />
            <RecurringScheduleDialog
              children={privateChildren}
              onSuccess={() => void refetchChildren()}
              trigger={
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 w-full gap-2 rounded-xl border-slate-200 bg-white text-sm font-bold text-slate-700"
                  data-testid="button-calendar-recurring"
                >
                  <CalendarClock className="h-4 w-4" aria-hidden="true" />
                  טיפול חוזר
                </Button>
              }
            />
          </div>
        </header>

        <div className="flex w-full items-center justify-between gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm md:min-w-[330px]">
          <Button
            type="button"
            variant="ghost"
            className="h-11 min-w-11 px-2"
            onClick={() => changeCalendarPeriod(-1)}
            aria-label={viewMode === "day" ? "יום קודם" : "שבוע קודם"}
            data-testid="button-calendar-previous"
          >
            <ChevronRight className="w-4 h-4" />
          </Button>
          <span className="min-w-0 flex-1 px-2 text-center text-sm font-bold" data-testid="text-calendar-range">
            {calendarRangeLabel}
          </span>
          <Button
            type="button"
            variant="ghost"
            className="h-11 min-w-11 px-2"
            onClick={() => changeCalendarPeriod(1)}
            aria-label={viewMode === "day" ? "יום הבא" : "שבוע הבא"}
            data-testid="button-calendar-next"
          >
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11 shrink-0 border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-700 hover:bg-slate-100"
            onClick={() => setSelectedDate(new Date())}
            data-testid="button-calendar-today"
          >
            היום
          </Button>
        </div>

        <section className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm sm:grid-cols-[1fr_auto] sm:items-center" dir="rtl" aria-label="תצוגה וסינון היומן">
          <div className="flex min-w-0 items-center gap-2 sm:contents">
            <div className="grid min-w-0 flex-1 grid-cols-3 gap-1 sm:flex sm:flex-none sm:gap-2" role="group" aria-label="תצוגת יומן">
            {([
              ["day", "יום", CalendarDays],
              ["week", "שבוע", CalendarClock],
              ["list", "רשימה", List],
            ] as const).map(([mode, label, Icon]) => (
              <Button
                key={mode}
                type="button"
                variant="outline"
                className={`min-h-11 gap-1 px-2 text-sm font-bold sm:gap-2 ${
                  viewMode === mode
                    ? "border-sky-200 bg-sky-100 text-sky-900 hover:bg-sky-100"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
                aria-pressed={viewMode === mode}
                onClick={() => setViewMode(mode)}
                data-testid={`button-calendar-view-${mode}`}
              >
                <Icon className="h-4 w-4" />{label}
              </Button>
            ))}
            </div>
            <Button
              type="button"
              variant="outline"
              className={`min-h-11 shrink-0 gap-1.5 px-2 font-bold sm:hidden ${
                activeFilterCount > 0
                  ? "border-sky-200 bg-sky-50 text-sky-900"
                  : "border-slate-200 bg-white text-slate-700"
              }`}
              aria-expanded={filtersOpen}
              aria-controls="calendar-filter-panel"
              onClick={() => setFiltersOpen((open) => !open)}
              data-testid="button-calendar-filter-toggle"
            >
              <Filter className="h-4 w-4" aria-hidden="true" />
              סינון
              {activeFilterCount > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-sky-700 px-1 text-[10px] text-white" data-testid="calendar-active-filter-count">
                  {activeFilterCount}
                </span>
              )}
              <ChevronDown className={`h-4 w-4 transition-transform ${filtersOpen ? "rotate-180" : ""}`} aria-hidden="true" />
            </Button>
          </div>
          <div
            id="calendar-filter-panel"
            className={`${filtersOpen ? "grid" : "hidden"} grid-cols-2 gap-2 sm:grid sm:col-start-2 sm:row-start-1`}
            data-testid="calendar-filter-panel"
          >
            <label className="sr-only" htmlFor="calendar-filter-child">סינון לפי ילד או ילדה</label>
            <select
              id="calendar-filter-child"
              value={selectedChildId}
              onChange={(event) => setSelectedChildId(event.target.value)}
              className="h-11 min-w-0 rounded-md border border-input bg-background px-2 text-base md:text-sm"
              data-testid="select-calendar-filter-child"
            >
              <option value="all">כל המפגשים</option>
              {children.some((child) => !child.isOrganizationChild) && (
                <optgroup label="תיקים פרטיים ומשותפים">
                  {children.filter((child) => !child.isOrganizationChild).map((child) => (
                    <option key={`private:${child.id}`} value={`private:${child.id}`}>{child.name}</option>
                  ))}
                </optgroup>
              )}
              {children.some((child) => child.isOrganizationChild) && (
                <optgroup label="ילדי הארגון">
                  {children.filter((child) => child.isOrganizationChild).map((child) => (
                    <option
                      key={`organization:${child.organizationId}:${child.id}`}
                      value={childCalendarKey(child)}
                    >
                      {child.name}{child.organizationName ? ` · ${child.organizationName}` : ""}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            <label className="sr-only" htmlFor="calendar-filter-status">סינון לפי מצב</label>
            <select
              id="calendar-filter-status"
              value={selectedStatus}
              onChange={(event) => setSelectedStatus(event.target.value as CalendarStatusFilter)}
              className="h-11 min-w-0 rounded-md border border-input bg-background px-2 text-base md:text-sm"
              data-testid="select-calendar-filter-status"
            >
              <option value="all">כל המצבים</option>
              <option value="missing">טרם תועד</option>
              <option value="scheduled">מתוכנן</option>
              <option value="held">התקיים</option>
              <option value="cancelled">בוטל</option>
              <option value="no_show">לא הגיע</option>
              <option value="recorded">תועד</option>
              <option value="general">אירוע חד־פעמי</option>
            </select>
          </div>
        </section>
        {selectedChild && (
          <div
            className="flex flex-col gap-2 rounded-xl border border-primary/20 bg-primary/5 p-3 sm:flex-row sm:items-center sm:justify-between"
            dir="rtl"
            role="status"
            aria-live="polite"
            data-testid="status-calendar-child-filter-active"
          >
            <p className="min-w-0 text-sm font-semibold text-slate-800">
              מוצגים מפגשים של {selectedChild.name}
              {selectedChild.isOrganizationChild && (
                <span className="mr-2 rounded-full bg-violet-100 px-2 py-1 text-xs font-bold text-violet-800">
                  ילד/ה ארגוני/ת{selectedChild.organizationName ? ` · ${selectedChild.organizationName}` : ""}
                </span>
              )}
            </p>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 shrink-0 bg-white"
              onClick={() => setSelectedChildId("all")}
              data-testid="button-calendar-clear-child-filter"
            >
              הצג את כל המפגשים
            </Button>
          </div>
        )}

         {calendarColdLoading ? (
            <CalendarTimeGridSkeleton dates={visibleDates} />
         ) : childrenError ? (
           <Card className="border border-red-100 bg-red-50 shadow-none">
             <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
               <p className="font-bold text-red-700">לא הצלחנו לטעון את הילדים או את מערכת השעות.</p>
               <p className="text-xs text-red-600">ייתכן שהגישה לילדי הארגון השתנתה. אפשר לנסות שוב בלי לשנות נתונים.</p>
               <Button variant="outline" onClick={() => void refetchChildren()}>נסה שוב</Button>
             </CardContent>
           </Card>
         ) : (
           <>
            {(sessionsFetching || occurrencesFetching || eventsFetching) && (
              <p role="status" className="text-xs text-slate-500">טוען מצב נוכחות ותיעוד…</p>
            )}
            {(sessionsError || eventsError || occurrencesError) && (
              <Card className="border border-red-100 bg-red-50 shadow-none">
                <CardContent className="flex flex-col gap-2 p-3 text-sm text-red-700 sm:flex-row sm:items-center sm:justify-between">
                  <p>חלק מנתוני היומן לא נטענו. הנתונים הקיימים נשמרו; אפשר לנסות שוב.</p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (sessionsError) void refetchSessions();
                      if (eventsError) void refetchEvents();
                      if (occurrencesError) void refetchOccurrences();
                    }}
                  >
                    נסה שוב
                  </Button>
                </CardContent>
              </Card>
            )}
           {children.length === 0 && (
             <Card className="mb-3 border border-dashed border-slate-200 bg-white shadow-none">
               <CardContent className="flex flex-col items-center gap-2 py-6 text-center">
                 <Users className="h-6 w-6 text-slate-300" />
                 <p className="font-bold text-slate-700">אין עדיין מטופלים במערכת השעות</p>
                 <p className="text-xs text-slate-500">אחרי הוספת מטופל/ת אפשר להגדיר כאן טיפול חוזר שבועי.</p>
                 <Button variant="outline" size="sm" onClick={() => navigate('/dashboard')}>הוספת מטופל/ת</Button>
               </CardContent>
             </Card>
           )}
            <div
              className={`grid min-w-0 gap-3 md:gap-4 ${viewMode === "week" ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-7" : "grid-cols-1"}`}
              dir="rtl"
              data-testid={`calendar-view-${viewMode}`}
            >
              {visibleDays.map(({ day, events }, idx) => {
            const isToday = isSameDay(day, new Date());
            
            return (
               <Card key={`${occurrenceDateKey(day)}-${idx}`} className={`overflow-hidden border border-slate-200 shadow-sm transition-all ${isToday ? 'ring-2 ring-primary ring-inset' : ''}`}>
                {viewMode === "week" && (
                  <CardHeader className={`border-b p-2 text-center md:p-3 ${
                    isToday
                      ? "border-sky-200 bg-sky-100 text-sky-900"
                      : "border-slate-100 bg-slate-50 text-slate-700"
                  }`} data-testid="calendar-day-header">
                    <p className="text-[9px] font-bold uppercase opacity-80 md:text-[10px]">{daysOfWeek[day.getDay()]}</p>
                    <p className="text-lg font-black md:text-xl">{format(day, 'd')}</p>
                  </CardHeader>
                )}
                <CardContent className="p-1.5 md:p-2 space-y-1.5 md:space-y-2 min-h-[120px] md:min-h-[300px]">
                   {events.length > 0 ? (
                    events.map((event, eIdx) => (
                        <div
                        key={eIdx}
                          className={`min-h-11 break-words p-2.5 md:p-3 rounded-xl border text-xs transition-all ${event.color}`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-1 font-bold">
                            {event.eventMode === "date"
                              ? <CalendarDays className="w-2.5 h-2.5 md:w-3 md:h-3" />
                              : <Clock className="w-2.5 h-2.5 md:w-3 md:h-3" />}
                             {event.time}{event.endTime ? `–${event.endTime}` : ""}
                          </div>
                          <event.icon className="w-2.5 h-2.5 md:w-3 md:h-3 opacity-50" />
                        </div>
                         {event.type !== "general" && event.childId && event.child ? (
                           <button
                             type="button"
                              className="min-h-11 text-right font-bold leading-5 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                             aria-label={`פתיחת תיק המטופל/ת ${event.title}`}
                             onClick={() => navigate(
                               event.child.isOrganizationChild && event.child.organizationId
                                 ? organizationChildPath(event.child.organizationId, event.child.id)
                                 : `/child/${event.childId}`,
                             )}
                              data-testid={`button-calendar-open-child-${event.childId}`}
                           >
                             {event.child.name}
                           </button>
                         ) : (
                           <div className="font-bold leading-tight">{event.title}</div>
                         )}
                          {event.type === "general" && (
                            <div className="mt-1 space-y-1 text-[11px] text-current/80">
                               <p className="font-semibold">{CALENDAR_EVENT_CATEGORY_LABELS[event.eventCategory] || "אירוע"}</p>
                               {event.eventMode !== "date" && <p>משך: {event.durationMinutes || 45} דקות</p>}
                               {event.eventMode !== "date" && event.participants?.length > 0 && <p>משתתפים: {event.participants.join(" · ")}</p>}
                              {event.note && <p className="whitespace-pre-wrap">{event.note}</p>}
                              {event.child && (
                                <div className="flex flex-wrap items-center gap-2 rounded-lg bg-white/70 px-2 py-1.5">
                                  <span>משויך לתיק:</span>
                                  <button
                                    type="button"
                                    className="min-h-11 font-bold underline-offset-2 hover:underline"
                                    onClick={() => navigate(
                                      event.child.isOrganizationChild && event.child.organizationId
                                        ? organizationChildPath(event.child.organizationId, event.child.id)
                                        : `/child/${event.child.id}`,
                                    )}
                                    data-testid={`button-calendar-associated-child-${event.child.id}`}
                                  >
                                    {event.child.name}
                                  </button>
                                  {event.child.isOrganizationChild && (
                                    <span
                                      className="rounded-full border border-violet-200 bg-violet-50 px-2 py-1 text-[10px] font-bold text-violet-800"
                                      data-testid={`badge-calendar-organization-child-${event.child.id}`}
                                    >
                                      ילד/ה ארגוני/ת{event.child.organizationName ? ` · ${event.child.organizationName}` : ""}
                                    </span>
                                  )}
                                </div>
                              )}
                              {event.child && event.eventMode !== "date" && !event.hasLinkedSession && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="min-h-11 w-full gap-1 bg-white/80 px-2 text-xs"
                                  onClick={(clickEvent) => {
                                    clickEvent.stopPropagation();
                                    openMeetingSessionDocumentation(event, day);
                                  }}
                                  data-testid={`button-calendar-record-session-${event.eventId}`}
                                >
                                  <CalendarPlus className="h-4 w-4" /> תיעוד מפגש
                                </Button>
                              )}
                              {event.hasLinkedSession && event.child && (
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-green-200 bg-green-50 px-2 py-2 text-xs text-green-800" data-testid={`status-calendar-meeting-session-${event.eventId}`}>
                                  <span className="font-semibold">תיעוד המפגש נשמר בתיק</span>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    className="min-h-11 bg-white/80 px-2 text-xs"
                                    onClick={() => navigate(
                                      `${event.child.isOrganizationChild && event.child.organizationId
                                        ? `${organizationChildPath(event.child.organizationId, event.child.id)}?section=sessions`
                                        : `/child/${event.child.id}?section=sessions`}${event.linkedSession
                                          ? `&sessionId=${encodeURIComponent(event.linkedSession.id)}`
                                          : ""}`,
                                    )}
                                    data-testid={`button-calendar-open-meeting-session-${event.eventId}`}
                                  >
                                    {event.linkedSession ? "פתיחת התיעוד" : "פתיחת התיק"}
                                  </Button>
                                </div>
                              )}
                              {event.childAssociationUnavailable && (
                                <p
                                  role="status"
                                  className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-2 text-xs leading-5 text-amber-900"
                                  data-testid={`status-calendar-org-child-unavailable-${event.eventId}`}
                                >
                                  השיוך לתיק ארגוני אינו זמין בהרשאות הנוכחיות. האירוע נשאר ביומן האישי; רעננו או פנו למנהל/ת הארגון.
                                </p>
                              )}
                              {event.childId && (
                                <div className="mt-2 flex flex-wrap gap-1">
                                  {event.child?.isOrganizationChild && event.child.organizationId ? (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      className="min-h-11 w-full gap-1 bg-white/80 px-2 text-xs"
                                      onClick={() => navigate(organizationChildPath(event.child.organizationId, event.child.id))}
                                      data-testid={`button-calendar-organization-child-${event.child.id}`}
                                    >
                                      <Users className="h-4 w-4" /> פתיחת תיק ארגוני
                                    </Button>
                                  ) : (
                                    <>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        className="min-h-11 flex-1 gap-1 bg-white/80 px-2 text-xs"
                                        onClick={() => navigate(`/child/${event.childId}?section=sessions`)}
                                        data-testid={`button-calendar-goals-${event.childId}`}
                                      >
                                        <Target className="h-4 w-4" /> תיק ויעדים
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        className="min-h-11 flex-1 gap-1 bg-white/80 px-2 text-xs"
                                        onClick={() => navigate(`/child/${event.childId}?section=iep_summaries`)}
                                        data-testid={`button-calendar-documents-${event.childId}`}
                                      >
                                        <FileText className="h-4 w-4" /> תוכניות ו-DOCX
                                      </Button>
                                    </>
                                  )}
                                </div>
                              )}
                              {event.eventRecord && (
                                <AddEventDialog
                                  event={event.eventRecord}
                                  children={children}
                                  onSuccess={invalidateCalendarEvents}
                                  trigger={
                                    <Button
                                      type="button"
                                      variant="outline"
                                      className="mt-1 min-h-11 w-full gap-2 bg-white/80 text-xs"
                                      data-testid={`button-edit-calendar-event-${event.eventId}`}
                                    >
                                      <Pencil className="h-4 w-4" /> עריכת אירוע
                                    </Button>
                                  }
                                />
                              )}
                            </div>
                          )}
                         {event.type === 'scheduled' && event.child && (
                           <>
                            <div className="mt-2 space-y-1 border-t border-current/10 pt-2">
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <span className="font-semibold" aria-label={`מצב נוכחות: ${CALENDAR_ATTENDANCE_LABELS[event.attendanceStatus as CalendarAttendanceStatus]}`}>
                                  נוכחות: {CALENDAR_ATTENDANCE_LABELS[event.attendanceStatus as CalendarAttendanceStatus]}
                                </span>
                                {event.linkedSession ? (
                                  <span className="rounded-full bg-white/75 px-2 py-0.5 font-bold text-green-800" aria-label="תיעוד טיפול: תועד">
                                    ✓ תועד
                                  </span>
                                ) : event.attendanceStatus === "cancelled" || event.attendanceStatus === "no_show" ? (
                                  <span className="rounded-full bg-white/60 px-2 py-0.5 font-medium text-current/70">
                                    ללא צורך בתיעוד
                                  </span>
                                ) : (
                                  <span
                                    className="rounded-full bg-white/70 px-2 py-0.5 font-medium text-slate-600"
                                    aria-label="תיעוד טיפול: טרם תועד"
                                  >
                                    טרם תועד
                                  </span>
                                )}
            </div>
                              {isMissingDocumentationWarning(
                                day,
                                event.attendanceStatus as CalendarAttendanceStatus,
                                Boolean(event.linkedSession),
                                new Date(),
                                event.time,
                              ) && (
                                <div
                                  role="status"
                                  className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-2 text-xs font-bold text-amber-900"
                                  data-testid={`status-calendar-missing-documentation-${event.occurrence?.id || event.childId}`}
                                >
                                  {event.attendanceStatus === "held"
                                    ? "הטיפול סומן כהתקיים — התיעוד עדיין חסר"
                                    : "מועד הטיפול עבר — התיעוד עדיין חסר"}
                                </div>
                              )}
                              {event.child.therapistId !== user?.id && (
                                <div
                                  role="status"
                                  className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-2 text-xs leading-5 text-amber-900"
                                  data-testid={`status-calendar-shared-readonly-${event.childId}`}
                                >
                                  תיק משותף לצפייה: אין לך הרשאה לעדכן נוכחות או לקשר מופע ביומן. יש לפנות לבעל/ת התיק.
                                </div>
                              )}
                              {event.linkedSession && (
                                <p className="text-[9px] font-medium text-current/75">
                                  {event.linkedSession.is_locked
                                    ? "התיעוד נעול; אי אפשר לשנות את הנוכחות לביטול או אי-הגעה."
                                    : "כל עוד התיעוד מקושר, אי אפשר לסמן ביטול או אי-הגעה."}
                                </p>
                              )}
                              {!event.linkedSession && (event.attendanceStatus === "cancelled" || event.attendanceStatus === "no_show") && (
                                <p className="text-[9px] font-medium text-current/75">
                                  כדי לתעד או לקשר רשומה קיימת, עדכנו תחילה את הנוכחות למצב אחר.
                                </p>
                              )}
                              {event.historicalSnapshot && (
                                <p className="text-[9px] opacity-70">מופע קודם — נשמר לפי פרטי הטיפול המקוריים</p>
                              )}
                              <div className="flex items-center gap-1">
                                <span className="shrink-0 font-semibold">עדכון נוכחות</span>
                                <Select
                                  value={event.attendanceStatus}
                                  onValueChange={(value) => void markAttendance(event, value as CalendarAttendanceStatus, day)}
                                   disabled={Boolean(busyOccurrenceId) || treatmentDataUnavailable || !event.slot.occurrence_id || event.child.therapistId !== user?.id}
                                >
                                  <SelectTrigger
                                    aria-label={`עדכון נוכחות עבור ${event.title} בשעה ${event.time}`}
                                    className="h-11 min-w-0 flex-1 border-current/20 bg-white/75 px-2 text-xs text-slate-800"
                                    onClick={(clickEvent) => clickEvent.stopPropagation()}
                                  >
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent dir="rtl">
                                     {Object.entries(CALENDAR_ATTENDANCE_LABELS).map(([status, label]) => (
                                       <SelectItem
                                         key={status}
                                         value={status}
                                         disabled={Boolean(event.linkedSession) && (status === "cancelled" || status === "no_show")}
                                       >
                                         {label}
                                       </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              {!event.slot.occurrence_id && (
                                <p role="alert" className="text-[9px] text-red-700">לא ניתן לעדכן מופע זה לפני רענון מערכת השעות.</p>
                              )}
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-1">
                              {event.linkedSession ? (
                                <>
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    className="min-h-11 min-w-0 flex-1 gap-1 px-2 text-xs"
                                    disabled={Boolean(event.linkedSession.is_locked) || Boolean(busyOccurrenceId) || treatmentDataUnavailable || event.child.therapistId !== user?.id}
                                    onClick={(clickEvent) => {
                                      clickEvent.stopPropagation();
                                      void openTreatmentEditor(event, day);
                                    }}
                                  >
                                    {event.linkedSession.is_locked ? <Lock className="h-3 w-3" /> : <Pencil className="h-3 w-3" />}
                                    {event.linkedSession.is_locked ? "תיעוד נעול" : "עריכת תיעוד"}
                                  </Button>
                                  {event.linkedSession && (
                                    <CalendarParentSummaryDialog
                                      childName={event.child.name}
                                      sessionId={event.linkedSession.id}
                                      trigger={
                                        <Button
                                          type="button"
                                          variant="outline"
                                          className="min-h-11 flex-1 gap-1 px-2 text-xs"
                                          onClick={(clickEvent) => clickEvent.stopPropagation()}
                                          data-testid={`button-calendar-parent-summary-${event.occurrence?.id}`}
                                        >
                                          <Copy className="h-4 w-4" /> סיכום הורים
                                        </Button>
                                      }
                                    />
                                  )}
                                  {!event.linkedSession.is_locked && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      className="min-h-11 min-w-0 gap-1 px-2 text-xs text-current"
                                      onClick={(clickEvent) => {
                                        clickEvent.stopPropagation();
                                        void unlinkSession(event);
                                      }}
                                       disabled={Boolean(busyOccurrenceId) || treatmentDataUnavailable || event.child.therapistId !== user?.id}
                                    >
                                      <Unlink className="h-3 w-3" />הסר קישור
                                    </Button>
                                  )}
                                </>
                              ) : (
                                <>
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                     className="min-h-11 min-w-0 flex-1 gap-1 px-2 text-xs"
                                    onClick={(clickEvent) => {
                                      clickEvent.stopPropagation();
                                      void openTreatmentEditor(event, day);
                                    }}
                                     disabled={Boolean(busyOccurrenceId) || treatmentDataUnavailable || !event.slot.occurrence_id || event.attendanceStatus === "cancelled" || event.attendanceStatus === "no_show" || event.child.therapistId !== user?.id}
                                  >
                                    {busyOccurrenceId && busyOccurrenceId === event.occurrence?.id
                                      ? <Loader2 className="h-3 w-3 animate-spin" />
                                      : <CalendarPlus className="h-3 w-3" />}
                                    תיעוד טיפול
                                  </Button>
                                  {sessions.some((session) =>
                                    session.child_id === event.childId &&
                                    !session.is_locked &&
                                    !session.calendar_occurrence_id
                                  ) && (
                                    <div className="flex w-full items-center gap-1">
                                      <Select
                                        value={selectedSessionIds[event.occurrence?.id || `${event.childId}-${day.toISOString()}-${event.time}`] || ""}
                                        onValueChange={(sessionId) => setSelectedSessionIds((current) => ({
                                          ...current,
                                          [event.occurrence?.id || `${event.childId}-${day.toISOString()}-${event.time}`]: sessionId,
                                        }))}
                                        disabled={treatmentDataUnavailable || event.attendanceStatus === "cancelled" || event.attendanceStatus === "no_show" || event.child.therapistId !== user?.id}
                                      >
                                        <SelectTrigger
                                          aria-label={`בחירת תיעוד קיים עבור ${event.title} בשעה ${event.time}`}
                                          className="h-11 min-w-0 flex-1 border-current/20 bg-white/75 px-2 text-xs text-slate-800"
                                          onClick={(clickEvent) => clickEvent.stopPropagation()}
                                        >
                                          <SelectValue placeholder="קישור לתיעוד קיים" />
                                        </SelectTrigger>
                                        <SelectContent dir="rtl">
                                          {sessions.filter((session) =>
                                            session.child_id === event.childId &&
                                            !session.is_locked &&
                                            !session.calendar_occurrence_id
                                          ).map((session) => (
                                            <SelectItem key={session.id} value={session.id}>
                                              {format(new Date(session.date), "d.M.yy HH:mm")} · {session.worksheet_name || "תיעוד טיפול"}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="h-11 w-11 shrink-0 text-current"
                                        aria-label="קישור התיעוד שנבחר לטיפול"
                                        title="קישור התיעוד שנבחר לטיפול"
                                          disabled={!selectedSessionIds[event.occurrence?.id || `${event.childId}-${day.toISOString()}-${event.time}`] || Boolean(busyOccurrenceId) || treatmentDataUnavailable || event.attendanceStatus === "cancelled" || event.attendanceStatus === "no_show" || event.child.therapistId !== user?.id}
                                        onClick={(clickEvent) => {
                                          clickEvent.stopPropagation();
                                          void linkExistingSession(event, day);
                                        }}
                                      >
                                        <Link2 className="h-3.5 w-3.5" />
                                      </Button>
                                    </div>
                                  )}
                                </>
                              )}
                              {busyOccurrenceId && (busyOccurrenceId === event.occurrence?.id || busyOccurrenceId === `${event.childId}-${day.toISOString()}-${event.time}`) && (
                                <span role="status" className="w-full text-[9px]">שומר…</span>
                              )}
                            </div>
                            {event.type === "scheduled" && event.scheduleIndex !== undefined && !event.historicalSnapshot && (
                              <div className="mt-1 flex items-center gap-1 border-t border-current/10 pt-1">
                                <RecurringScheduleDialog
                                  children={privateChildren}
                                  child={event.child}
                                  scheduleIndex={event.scheduleIndex}
                                  onSuccess={() => void refetchChildren()}
                                  trigger={
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      className="min-h-11 min-w-0 flex-1 gap-1 px-1 text-xs text-current hover:bg-white/60"
                                      disabled={event.child.therapistId !== user?.id}
                                      onClick={(clickEvent) => clickEvent.stopPropagation()}
                                    >
                                      <Pencil className="h-3 w-3" />עריכת טיפול חוזר
                                    </Button>
                                  }
                                />
                              </div>
                            )}
                           </>
                          )}
                        {event.isDone && <div className="mt-1 text-[8px] md:text-[9px] font-bold opacity-70 flex items-center gap-1">✓ תועד</div>}
                         {event.type === "recorded" && (
                            <div className="mt-1 space-y-2">
                              <p className="text-[11px] font-bold opacity-75">תיעוד היסטורי · לא קושר למופע ביומן</p>
                              {event.linkedSession && (
                                <CalendarParentSummaryDialog
                                  childName={event.title}
                                  sessionId={event.linkedSession.id}
                                  trigger={
                                    <Button
                                      type="button"
                                      variant="outline"
                                      className="min-h-11 w-full gap-2 bg-white/80 text-xs"
                                      data-testid={`button-calendar-parent-summary-${event.linkedSession.id}`}
                                    >
                                      <Copy className="h-4 w-4" /> צפייה והעתקת סיכום הורים
                                    </Button>
                                  }
                                />
                              )}
                            </div>
                         )}
                          {event.childId && event.type !== "general" && event.child?.isOrganizationChild && event.child.organizationId && (
                            <div className="mt-2 border-t border-current/10 pt-2">
                              <Button
                                type="button"
                                variant="outline"
                                className="min-h-11 w-full gap-1 bg-white/80 px-1 text-xs"
                                onClick={() => navigate(organizationChildPath(event.child.organizationId, event.child.id))}
                                data-testid={`button-calendar-organization-child-${event.child.id}`}
                              >
                                <Users className="h-4 w-4" /> פתיחת תיק ארגוני
                              </Button>
                            </div>
                          )}
                          {event.childId && event.type !== "general" && !event.child?.isOrganizationChild && (
                            <div className="mt-2 grid grid-cols-2 gap-1 border-t border-current/10 pt-2">
                              <Button
                                type="button"
                                variant="outline"
                                className="min-h-11 gap-1 bg-white/80 px-1 text-xs"
                                onClick={() => navigate(`/child/${event.childId}?section=sessions`)}
                                data-testid={`button-calendar-goals-${event.childId}`}
                              >
                                <Target className="h-4 w-4" /> תיק ויעדים
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                className="min-h-11 gap-1 bg-white/80 px-1 text-xs"
                                onClick={() => navigate(`/child/${event.childId}?section=iep_summaries`)}
                                data-testid={`button-calendar-documents-${event.childId}`}
                              >
                                 <FileText className="h-4 w-4" /> תוכניות ו-DOCX
                              </Button>
                            </div>
                          )}
                      </div>
                    ))
                  ) : viewMode === "day" ? (
                    <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 px-4 py-8 text-center" data-testid="calendar-empty-day">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-sky-50 text-sky-700">
                        <CalendarDays className="h-6 w-6" aria-hidden="true" />
                      </div>
                      <div className="space-y-1">
                        <h2 className="text-base font-bold text-slate-800">אין פגישות ליום זה</h2>
                        <p className="text-sm text-slate-500">אפשר לקבוע פגישה חדשה לתאריך הזה.</p>
                      </div>
                      <Button
                        type="button"
                        className="min-h-11 gap-2 rounded-xl px-4 font-bold"
                        onClick={() => openEventForDate(day)}
                        data-testid="button-calendar-empty-create-event"
                      >
                        <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                        + קביעת פגישה
                      </Button>
                    </div>
                  ) : (
                    <div className="flex h-full items-center justify-center px-2 py-6 text-center text-[9px] italic text-slate-400 md:py-8 md:text-[10px]">
                      אין פגישות
                    </div>
                 )}
                </CardContent>
              </Card>
            );
          })}
        </div>
            {viewMode === "list" && visibleDays.length === 0 && (
              <Card className="border-dashed shadow-none">
                <CardContent className="py-8 text-center text-sm text-slate-500">
                  לא נמצאו אירועים בטווח ובסינון שנבחרו.
                </CardContent>
              </Card>
            )}
        </>
        )}

        <section className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4 lg:gap-6">
          <Card className="border border-slate-200 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="flex items-center gap-2 text-sm md:text-lg">
                <CalendarDays className="text-primary w-4 h-4 md:w-5 md:h-5" />
                מקרא אירועים
              </CardTitle>
              <Button
                type="button"
                variant="ghost"
                className="min-h-11 gap-1 px-2 text-sm font-bold text-slate-700"
                aria-expanded={calendarLegendOpen}
                aria-controls="calendar-legend-content"
                onClick={() => setCalendarLegendOpen((open) => !open)}
                data-testid="button-calendar-legend-toggle"
              >
                {calendarLegendOpen ? "הסתרה" : "הצגה"}
                <ChevronDown className={`h-4 w-4 transition-transform ${calendarLegendOpen ? "rotate-180" : ""}`} aria-hidden="true" />
              </Button>
            </CardHeader>
            {calendarLegendOpen && (
            <CardContent id="calendar-legend-content" className="grid grid-cols-2 gap-2" data-testid="calendar-legend-content">
               <div className="flex items-center gap-2 p-2 rounded-lg bg-blue-50 text-blue-700 text-[9px] md:text-[10px] font-bold">
                 <Users className="w-3 h-3" /> טיפול חוזר
              </div>
              <div className="flex items-center gap-2 p-2 rounded-lg bg-purple-50 text-purple-700 text-[9px] md:text-[10px] font-bold">
                <Users className="w-3 h-3" /> שיחת משפחה
              </div>
              <div className="flex items-center gap-2 p-2 rounded-lg bg-amber-50 text-amber-700 text-[9px] md:text-[10px] font-bold">
                <Briefcase className="w-3 h-3" /> שיחה עם מנהלת
              </div>
              <div className="flex items-center gap-2 p-2 rounded-lg bg-green-50 text-green-700 text-[9px] md:text-[10px] font-bold">
                <Users className="w-3 h-3" /> טיפול שתועד
              </div>
            </CardContent>
            )}
          </Card>

          <Card className="relative overflow-hidden border border-sky-100 bg-gradient-to-br from-white to-sky-50 text-slate-900 shadow-sm">
            <div className="absolute -mr-16 -mt-16 h-32 w-32 rounded-full bg-sky-100 blur-2xl right-0 top-0" />
            <CardContent className="p-4 md:p-6 lg:p-8 flex flex-col items-center justify-center text-center space-y-3 md:space-y-4 h-full relative z-10">
              <h3 className="text-base md:text-lg font-bold">היומן שלך מסונכרן</h3>
              <p className="text-slate-600 text-[10px] md:text-xs">כל שינוי בלו"ז המטופלים או הוספת אירוע כללי יופיעו כאן מיד, גם בנייד.</p>
              <Button variant="outline" size="sm" onClick={() => navigate('/dashboard')} className="h-9 rounded-xl border-sky-200 bg-white px-4 text-xs text-slate-700 hover:bg-sky-50 md:h-10 md:px-6 md:text-sm">
                חזרה למטופלים
              </Button>
            </CardContent>
          </Card>
        </section>
        <SessionDialog
          childId={activeAppointment?.child.id || ""}
          childName={activeAppointment?.child.name || ""}
          session={activeAppointment?.session}
          calendarOccurrenceId={activeAppointment?.occurrenceId}
          defaultDate={activeAppointment ? occurrenceDateKey(activeAppointment.date) : undefined}
          defaultTime={activeAppointment?.time}
          profession={therapist?.profession}
          open={Boolean(activeAppointment)}
          onOpenChange={(open) => {
            if (!open) setActiveAppointment(null);
          }}
          onSuccess={() => {
            invalidateCalendarData();
          }}
        />
      </div>
  );
};

export default CalendarPage;