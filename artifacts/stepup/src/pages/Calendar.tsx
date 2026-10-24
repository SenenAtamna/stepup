/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Clock, Users, ChevronRight, ChevronLeft, CalendarDays, Briefcase, MessageSquare, CalendarPlus, Pencil, Loader2, Lock, Link2, Unlink } from 'lucide-react';
import { useChildren } from '@/hooks/use-children';
import { useTherapistSessions } from '@/hooks/use-sessions';
import { useCalendarEvents, useCalendarTreatmentOccurrences } from '@/hooks/use-calendar-events';
import { useAuth } from '@/components/AuthProvider';
import { useTherapist } from '@/hooks/use-therapist';
import { useNavigate } from 'react-router-dom';
import { format, startOfWeek, addDays, isSameDay } from 'date-fns';
import { he } from 'date-fns/locale';
import AddEventDialog from '@/components/AddEventDialog';
import RecurringScheduleDialog from '@/components/RecurringScheduleDialog';
import SessionDialog from '@/components/SessionDialog';
import { useQueryClient } from '@tanstack/react-query';
import type { CalendarAttendanceStatus, CalendarTreatmentOccurrence, Child, Session } from '@/lib/models';
import { supabase } from '@/lib/supabase';
import { showError, showSuccess } from '@/utils/toast';
import {
  CALENDAR_ATTENDANCE_LABELS,
  findLinkedSession,
  findOccurrenceForSchedule,
  occurrenceDateKey,
} from '@/lib/calendar-occurrences';

const CalendarPage = () => {
  const [selectedDate, setSelectedDate] = useState(new Date());
  const weekStart = startOfWeek(selectedDate, { weekStartsOn: 0 });
  const weekEnd = addDays(weekStart, 6);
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
  const queryClient = useQueryClient();
  const { user, loading: authLoading } = useAuth();
  const { therapist } = useTherapist();
  const {
    data: children = [],
    isLoading: childrenLoading,
    isError: childrenError,
    refetch: refetchChildren,
  } = useChildren();
  const {
    data: sessions = [],
    isLoading: sessionsLoading,
    isError: sessionsError,
    refetch: refetchSessions,
  } = useTherapistSessions();
  const {
    data: generalEvents = [],
    isError: eventsError,
    refetch: refetchEvents,
  } = useCalendarEvents();
  const {
    data: occurrences = [],
    isLoading: occurrencesLoading,
    isError: occurrencesError,
    refetch: refetchOccurrences,
  } = useCalendarTreatmentOccurrences(occurrenceDateKey(weekStart), occurrenceDateKey(weekEnd));
  const treatmentDataUnavailable =
    sessionsLoading || sessionsError || occurrencesLoading || occurrencesError;

  useEffect(() => {
    if (!authLoading && !user) navigate('/auth');
  }, [authLoading, user, navigate]);

  const daysOfWeek = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
  
  const invalidateCalendarData = () => {
    void queryClient.invalidateQueries({ queryKey: ["sessions"] });
    void queryClient.invalidateQueries({ queryKey: ["calendar-treatment-occurrences"] });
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
      if (!session.calendar_occurrence_id && isSameDay(sessionDate, date)) {
        events.push({
          type: 'recorded',
          time: format(sessionDate, 'HH:mm'),
          title: session.children?.name || 'מפגש תועד',
          childId: session.child_id,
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
        const typeConfig: any = {
          family: { icon: Users, color: 'bg-purple-50 text-purple-700 border-purple-100' },
          manager: { icon: Briefcase, color: 'bg-amber-50 text-amber-700 border-amber-100' },
          staff: { icon: MessageSquare, color: 'bg-indigo-50 text-indigo-700 border-indigo-100' },
          general: { icon: CalendarPlus, color: 'bg-slate-50 text-slate-700 border-slate-100' }
        };
        const config = typeConfig[event.type] || typeConfig.general;
        
        events.push({
          type: 'general',
          time: format(eventDate, 'HH:mm'),
          title: event.title,
          color: config.color,
          icon: config.icon
        });
      }
    });

    return events.sort((a, b) => a.time.localeCompare(b.time));
  };

  const markAttendance = async (event: any, status: CalendarAttendanceStatus, date: Date) => {
    if (!event.child || !event.slot || busyOccurrenceId) return;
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
      setActiveAppointment({
        child: event.child,
        date,
        time: event.time,
        occurrenceId: occurrence.id,
        session: event.linkedSession,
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

  const unlinkSession = async (event: any) => {
    if (!event.occurrence || busyOccurrenceId) return;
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

  return (
      <div className="min-w-0 space-y-6 md:space-y-8">
        <header className="flex min-w-0 flex-col md:flex-row md:items-center justify-between gap-3 md:gap-4">
          <div className="min-w-0">
            <h1 className="text-xl md:text-2xl lg:text-3xl font-bold text-slate-900">יומן פגישות</h1>
            <p className="text-slate-500 text-xs md:text-sm">ניהול לו"ז טיפולים ופגישות כלליות.</p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 md:w-auto">
            <div className="flex-1 md:flex-none">
              <RecurringScheduleDialog
                children={children}
                onSuccess={() => {
                  void refetchChildren();
                }}
              />
            </div>
            <div className="flex-1 md:flex-none">
              <AddEventDialog onSuccess={() => refetchEvents()} />
            </div>
            <div className="flex shrink-0 items-center gap-1 bg-white p-1 rounded-xl shadow-sm border border-slate-100">
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setSelectedDate(addDays(selectedDate, -7))} aria-label="שבוע קודם">
                <ChevronRight className="w-4 h-4" />
              </Button>
              <span className="text-[10px] md:text-xs font-bold px-2 min-w-[80px] md:min-w-[100px] text-center">
                {format(weekDays[0], 'd MMM', { locale: he })}
              </span>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setSelectedDate(addDays(selectedDate, 7))} aria-label="שבוע הבא">
                <ChevronLeft className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </header>

         {childrenLoading ? (
           <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 md:gap-4" aria-label="טוען מערכת שעות">
             {weekDays.map((day) => (
               <Card key={day.toISOString()} className="border-none shadow-sm">
                 <CardHeader className="h-[72px] animate-pulse bg-slate-100 p-3" />
                 <CardContent className="min-h-[120px] animate-pulse bg-white p-2 md:min-h-[300px]" />
               </Card>
             ))}
           </div>
         ) : childrenError ? (
           <Card className="border border-red-100 bg-red-50 shadow-none">
             <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
               <p className="font-bold text-red-700">לא הצלחנו לטעון את מערכת השעות.</p>
               <p className="text-xs text-red-600">אפשר לנסות שוב בלי לשנות את הנתונים שכבר נשמרו.</p>
               <Button variant="outline" onClick={() => void refetchChildren()}>נסה שוב</Button>
             </CardContent>
           </Card>
         ) : (
           <>
            {(sessionsLoading || occurrencesLoading) && (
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
           <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 md:gap-4" dir="rtl">
             {weekDays.map((day, idx) => {
            const events = getEventsForDate(day);
            const isToday = isSameDay(day, new Date());
            
            return (
              <Card key={idx} className={`border-none shadow-sm overflow-hidden transition-all ${isToday ? 'ring-2 ring-primary ring-inset' : ''}`}>
                <CardHeader className={`p-2 md:p-3 text-center ${isToday ? 'bg-primary text-white' : 'bg-slate-50'}`}>
                  <p className="text-[9px] md:text-[10px] font-bold opacity-80 uppercase">{daysOfWeek[day.getDay()]}</p>
                  <p className="text-lg md:text-xl font-black">{format(day, 'd')}</p>
                </CardHeader>
                <CardContent className="p-1.5 md:p-2 space-y-1.5 md:space-y-2 min-h-[120px] md:min-h-[300px]">
                  {events.length > 0 ? (
                    events.map((event, eIdx) => (
                        <div
                        key={eIdx}
                         className={`min-h-11 break-words p-2 md:p-2.5 rounded-xl border text-[10px] md:text-[11px] transition-all ${event.color}`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-1 font-bold">
                            <Clock className="w-2.5 h-2.5 md:w-3 md:h-3" />
                             {event.time}{event.endTime ? `–${event.endTime}` : ""}
                          </div>
                          <event.icon className="w-2.5 h-2.5 md:w-3 md:h-3 opacity-50" />
                        </div>
                         {event.childId ? (
                           <button
                             type="button"
                             className="text-right font-bold leading-tight underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                             aria-label={`פתיחת תיק המטופל/ת ${event.title}`}
                             onClick={() => navigate(`/child/${event.childId}`)}
                           >
                             {event.title}
                           </button>
                         ) : (
                           <div className="font-bold leading-tight">{event.title}</div>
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
                                   disabled={Boolean(busyOccurrenceId) || treatmentDataUnavailable || !event.slot.occurrence_id}
                                >
                                  <SelectTrigger
                                    aria-label={`עדכון נוכחות עבור ${event.title} בשעה ${event.time}`}
                                    className="h-8 min-w-0 flex-1 border-current/20 bg-white/75 px-2 text-[10px] text-slate-800"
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
                                    className="h-8 min-w-0 flex-1 gap-1 px-2 text-[10px]"
                                    disabled={Boolean(event.linkedSession.is_locked) || Boolean(busyOccurrenceId) || treatmentDataUnavailable}
                                    onClick={(clickEvent) => {
                                      clickEvent.stopPropagation();
                                      void openTreatmentEditor(event, day);
                                    }}
                                  >
                                    {event.linkedSession.is_locked ? <Lock className="h-3 w-3" /> : <Pencil className="h-3 w-3" />}
                                    {event.linkedSession.is_locked ? "תיעוד נעול" : "עריכת תיעוד"}
                                  </Button>
                                  {!event.linkedSession.is_locked && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      className="h-8 min-w-0 gap-1 px-2 text-[10px] text-current"
                                      onClick={(clickEvent) => {
                                        clickEvent.stopPropagation();
                                        void unlinkSession(event);
                                      }}
                                       disabled={Boolean(busyOccurrenceId) || treatmentDataUnavailable}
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
                                    className="h-8 min-w-0 flex-1 gap-1 px-2 text-[10px]"
                                    onClick={(clickEvent) => {
                                      clickEvent.stopPropagation();
                                      void openTreatmentEditor(event, day);
                                    }}
                                    disabled={Boolean(busyOccurrenceId) || treatmentDataUnavailable || !event.slot.occurrence_id || event.attendanceStatus === "cancelled" || event.attendanceStatus === "no_show"}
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
                                        disabled={treatmentDataUnavailable || event.attendanceStatus === "cancelled" || event.attendanceStatus === "no_show"}
                                      >
                                        <SelectTrigger
                                          aria-label={`בחירת תיעוד קיים עבור ${event.title} בשעה ${event.time}`}
                                          className="h-8 min-w-0 flex-1 border-current/20 bg-white/75 px-2 text-[9px] text-slate-800"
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
                                              {format(new Date(session.date), "d.M.yy HH:mm")} · {session.observations?.slice(0, 45) || "תיעוד ללא תקציר"}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 shrink-0 text-current"
                                        aria-label="קישור התיעוד שנבחר לטיפול"
                                        title="קישור התיעוד שנבחר לטיפול"
                                         disabled={!selectedSessionIds[event.occurrence?.id || `${event.childId}-${day.toISOString()}-${event.time}`] || Boolean(busyOccurrenceId) || treatmentDataUnavailable || event.attendanceStatus === "cancelled" || event.attendanceStatus === "no_show"}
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
                                  children={children}
                                  child={event.child}
                                  scheduleIndex={event.scheduleIndex}
                                  onSuccess={() => void refetchChildren()}
                                  trigger={
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      className="h-7 min-w-0 flex-1 gap-1 px-1 text-[9px] text-current hover:bg-white/60"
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
                           <div className="mt-1 text-[9px] font-bold opacity-75">תיעוד היסטורי · לא קושר למופע ביומן</div>
                         )}
                      </div>
                    ))
                  ) : (
                    <div className="h-full flex items-center justify-center text-[9px] md:text-[10px] text-slate-300 italic text-center px-2 py-6 md:py-8">
                      אין פגישות
                   </div>
                 )}
                </CardContent>
              </Card>
            );
          })}
        </div>
        </>
        )}

        <section className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4 lg:gap-6">
          <Card className="border-none shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm md:text-lg flex items-center gap-2">
                <CalendarDays className="text-primary w-4 h-4 md:w-5 md:h-5" />
                מקרא אירועים
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2">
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
          </Card>

          <Card className="border-none shadow-sm bg-slate-900 text-white overflow-hidden relative">
            <div className="absolute top-0 right-0 w-32 h-32 bg-primary/20 rounded-full -mr-16 -mt-16 blur-2xl" />
            <CardContent className="p-4 md:p-6 lg:p-8 flex flex-col items-center justify-center text-center space-y-3 md:space-y-4 h-full relative z-10">
              <h3 className="text-base md:text-lg font-bold">היומן שלך מסונכרן</h3>
              <p className="text-slate-400 text-[10px] md:text-xs">כל שינוי בלו"ז המטופלים או הוספת אירוע כללי יופיעו כאן מיד, גם בנייד.</p>
              <Button variant="secondary" size="sm" onClick={() => navigate('/dashboard')} className="rounded-xl h-9 md:h-10 px-4 md:px-6 text-xs md:text-sm">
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
            setActiveAppointment(null);
          }}
        />
      </div>
  );
};

export default CalendarPage;