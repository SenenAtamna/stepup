import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/AuthProvider";
import type { CalendarTreatmentOccurrence } from "@/lib/models";
import { calendarWindowForDate } from "@/lib/calendar-window";
import type { CalendarSession } from "@/hooks/use-sessions";

const CALENDAR_EVENTS_SELECT =
  "id,therapist_id,title,type,date,description,sessions!sessions_calendar_event_id_fkey(id,child_id,date,is_locked,created_at,calendar_occurrence_id,calendar_event_id,worksheet_name,children!inner(name))";
const CALENDAR_OCCURRENCES_SELECT =
  "id,therapist_id,child_id,schedule_slot_id,occurrence_date,start_time,end_time,attendance_status";

export interface CalendarEvent {
  id: string;
  therapist_id: string;
  title: string;
  type: string;
  date: string;
  description?: string | null;
  created_at?: string;
  sessions?: CalendarSession[];
}

export function calendarEventsQueryOptions(
  userId: string,
  startDate: string,
  endDate: string,
  organizationId = "",
) {
  const windowKey = `${startDate}:${endDate}`;
  return queryOptions({
    queryKey: ["calendar_events", userId, organizationId, windowKey],
    queryFn: async () => {
      const start = new Date(`${startDate}T00:00:00`);
      const end = new Date(`${endDate}T00:00:00`);
      end.setDate(end.getDate() + 1);
      const { data, error } = await supabase
        .from("calendar_events")
        .select(CALENDAR_EVENTS_SELECT)
        .eq("therapist_id", userId)
        .gte("date", start.toISOString())
        .lt("date", end.toISOString())
        .order("date", { ascending: true });
      if (error) throw error;
      return (data || []) as unknown as CalendarEvent[];
    },
    staleTime: 30_000,
  });
}

/** General (non-session) calendar events for the current therapist. */
export function useCalendarEvents(startDate?: string, endDate?: string, organizationId = "") {
  const { user, loading: authLoading } = useAuth();
  const window = startDate && endDate
    ? { startDate, endDate }
    : calendarWindowForDate(new Date());

  return useQuery<CalendarEvent[]>({
    ...calendarEventsQueryOptions(
      user?.id || "",
      window.startDate,
      window.endDate,
      organizationId,
    ),
    enabled: !!user && !authLoading,
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[1] === user?.id &&
      previousQuery?.queryKey[2] === organizationId
        ? previousData
        : undefined,
  });
}

export function calendarTreatmentOccurrencesQueryOptions(
  userId: string,
  startDate: string,
  endDate: string,
  organizationId = "",
) {
  const windowKey = `${startDate}:${endDate}`;
  return queryOptions({
    queryKey: ["calendar-treatment-occurrences", userId, organizationId, windowKey],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("calendar_treatment_occurrences")
        .select(CALENDAR_OCCURRENCES_SELECT)
        .eq("therapist_id", userId)
        .gte("occurrence_date", startDate)
        .lte("occurrence_date", endDate);
      if (error) throw error;
      return (data || []) as CalendarTreatmentOccurrence[];
    },
    staleTime: 30_000,
  });
}

/** Dated attendance and documentation links for the visible calendar week. */
export function useCalendarTreatmentOccurrences(
  startDate: string,
  endDate: string,
  organizationId = "",
) {
  const { user, loading: authLoading } = useAuth();

  return useQuery<CalendarTreatmentOccurrence[]>({
    ...calendarTreatmentOccurrencesQueryOptions(user?.id || "", startDate, endDate, organizationId),
    enabled: !!user && !authLoading,
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[1] === user?.id &&
      previousQuery?.queryKey[2] === organizationId
        ? previousData
        : undefined,
  });
}
