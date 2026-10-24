import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/AuthProvider";
import type { CalendarTreatmentOccurrence } from "@/lib/models";

export interface CalendarEvent {
  id: string;
  therapist_id: string;
  title: string;
  type: string;
  date: string;
  created_at?: string;
}

/** General (non-session) calendar events for the current therapist. */
export function useCalendarEvents() {
  const { user, loading: authLoading } = useAuth();

  return useQuery<CalendarEvent[]>({
    queryKey: ["calendar_events", user?.id],
    queryFn: async () => {
      if (!user) return [];
      const { data, error } = await supabase
        .from("calendar_events")
        .select("*")
        .eq("therapist_id", user.id);
      if (error) throw error;
      return data || [];
    },
    enabled: !!user && !authLoading,
  });
}

/** Dated attendance and documentation links for the visible calendar week. */
export function useCalendarTreatmentOccurrences(startDate: string, endDate: string) {
  const { user, loading: authLoading } = useAuth();

  return useQuery<CalendarTreatmentOccurrence[]>({
    queryKey: ["calendar-treatment-occurrences", user?.id, startDate, endDate],
    queryFn: async () => {
      if (!user) return [];
      const { data, error } = await supabase
        .from("calendar_treatment_occurrences")
        .select("*")
        .eq("therapist_id", user.id)
        .gte("occurrence_date", startDate)
        .lte("occurrence_date", endDate);
      if (error) throw error;
      return (data || []) as CalendarTreatmentOccurrence[];
    },
    enabled: !!user && !authLoading,
    staleTime: 15_000,
  });
}
