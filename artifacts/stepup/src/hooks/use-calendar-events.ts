import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/AuthProvider";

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
