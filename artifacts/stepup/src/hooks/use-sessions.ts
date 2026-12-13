import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/AuthProvider";
import type { Session } from "@/lib/models";

export interface CalendarSession {
  id: string;
  child_id: string;
  date: string;
  is_locked: boolean;
  created_at: string;
  calendar_occurrence_id?: string | null;
  calendar_event_id?: string | null;
  worksheet_name?: string | null;
  children?: { name: string };
}

const CALENDAR_SESSIONS_SELECT =
  "id,child_id,date,is_locked,created_at,calendar_occurrence_id,calendar_event_id,worksheet_name,children!inner(name)";

/** Sessions for a single child, newest first (ChildProfile). */
export function useChildSessions(childId: string | undefined, enabled = true) {
  const { user, loading: authLoading } = useAuth();

  return useQuery<Session[]>({
    queryKey: ["sessions", "child", childId],
    queryFn: async () => {
      if (!childId) return [];
      const { data, error } = await supabase
        .from("sessions")
        .select("*")
        .eq("child_id", childId)
        .order("date", { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: enabled && !!childId && !!user && !authLoading,
  });
}

/** Most recent sessions across all of the therapist's children (Dashboard). */
export function useRecentSessions(limit = 5) {
  const { user, loading: authLoading } = useAuth();

  return useQuery<Session[]>({
    queryKey: ["sessions", "recent", user?.id, limit],
    queryFn: async () => {
      if (!user) return [];
      const { data, error } = await supabase
        .from("sessions")
        .select("*, children!inner(name)")
        .order("date", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data || [];
    },
    enabled: !!user && !authLoading,
  });
}

/** Sessions for the therapist's children with child names; calendar can request only its visible date range. */
export function useTherapistSessions(
  startDate?: string,
  endDate?: string,
  calendarEventIds: string[] = [],
) {
  const { user, loading: authLoading } = useAuth();
  const linkedEventIds = [...new Set(calendarEventIds)]
    .filter((eventId) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(eventId))
    .sort();

  return useQuery<Session[]>({
    queryKey: ["sessions", "therapist", user?.id, startDate, endDate, linkedEventIds],
    queryFn: async () => {
      if (!user) return [];
      let request = supabase
        .from("sessions")
        .select("*, children!inner(name)");
      if (startDate && endDate) {
        const start = new Date(`${startDate}T00:00:00`);
        const end = new Date(`${endDate}T00:00:00`);
        end.setDate(end.getDate() + 1);
        if (linkedEventIds.length) {
          request = request.or(
            `and(date.gte.${start.toISOString()},date.lt.${end.toISOString()}),calendar_event_id.in.(${linkedEventIds.join(",")})`,
          );
        } else {
          request = request.gte("date", start.toISOString()).lt("date", end.toISOString());
        }
      }
      const { data, error } = await request.order("date", { ascending: false });
      if (error) throw error;
      return (data || []) as Session[];
    },
    enabled: !!user && !authLoading,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
  });
}

/** Minimal calendar session data; clinical notes are fetched only when the editor opens. */
export function calendarSessionsQueryOptions(
  userId: string,
  startDate: string,
  endDate: string,
  organizationId = "",
) {
  const windowKey = `${startDate}:${endDate}`;
  return queryOptions({
    queryKey: ["sessions", "therapist", userId, organizationId, windowKey],
    queryFn: async () => {
      const start = new Date(`${startDate}T00:00:00`);
      const end = new Date(`${endDate}T00:00:00`);
      end.setDate(end.getDate() + 1);
      const { data, error } = await supabase
        .from("sessions")
        .select(CALENDAR_SESSIONS_SELECT)
        .eq("therapist_id", userId)
        .gte("date", start.toISOString())
        .lt("date", end.toISOString())
        .order("date", { ascending: false });
      if (error) throw error;
      return (data || []) as unknown as CalendarSession[];
    },
    staleTime: 30_000,
  });
}

export function useCalendarSessions(
  startDate: string,
  endDate: string,
  organizationId = "",
) {
  const { user, loading: authLoading } = useAuth();
  return useQuery({
    ...calendarSessionsQueryOptions(user?.id || "", startDate, endDate, organizationId),
    enabled: !!user && !authLoading,
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[2] === user?.id &&
      previousQuery?.queryKey[3] === organizationId
        ? previousData
        : undefined,
  });
}
