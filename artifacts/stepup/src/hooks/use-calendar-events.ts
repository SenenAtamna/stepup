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
  description?: string | null;
  created_at?: string;
}

/** General (non-session) calendar events for the current therapist. */
export function useCalendarEvents(startDate?: string, endDate?: string) {
  const { user, loading: authLoading } = useAuth();

  return useQuery<CalendarEvent[]>({
    queryKey: ["calendar_events", user?.id, startDate, endDate],
    queryFn: async () => {
      if (!user) return [];
      let request = supabase
        .from("calendar_events")
        .select("*")
        .eq("therapist_id", user.id);
      if (startDate && endDate) {
        const start = new Date(`${startDate}T00:00:00`);
        const end = new Date(`${endDate}T00:00:00`);
        end.setDate(end.getDate() + 1);
        request = request.gte("date", start.toISOString()).lt("date", end.toISOString());
      }
      const { data, error } = await request.order("date", { ascending: true });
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
