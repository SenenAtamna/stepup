import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/AuthProvider";
import type { Session } from "@/lib/models";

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
export function useTherapistSessions(startDate?: string, endDate?: string) {
  const { user, loading: authLoading } = useAuth();

  return useQuery<Session[]>({
    queryKey: ["sessions", "therapist", user?.id, startDate, endDate],
    queryFn: async () => {
      if (!user) return [];
      let request = supabase
        .from("sessions")
        .select("*, children!inner(name)");
      if (startDate && endDate) {
        const start = new Date(`${startDate}T00:00:00`);
        const end = new Date(`${endDate}T00:00:00`);
        end.setDate(end.getDate() + 1);
        request = request.gte("date", start.toISOString()).lt("date", end.toISOString());
      }
      const { data, error } = await request.order("date", { ascending: false });
      if (error) throw error;
      return (data || []) as Session[];
    },
    enabled: !!user && !authLoading,
    staleTime: 15_000,
  });
}
