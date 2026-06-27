import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/components/AuthProvider";
import type { Session } from "@/lib/models";

/** Sessions for a single child, newest first (ChildProfile). */
export function useChildSessions(childId: string | undefined) {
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
    enabled: !!childId && !!user && !authLoading,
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
        .select("*, children!inner(name, therapist_id)")
        .eq("children.therapist_id", user.id)
        .order("date", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data || [];
    },
    enabled: !!user && !authLoading,
  });
}

/** All sessions for the therapist's children with child name (Calendar). */
export function useTherapistSessions() {
  const { user, loading: authLoading } = useAuth();

  return useQuery<Session[]>({
    queryKey: ["sessions", "therapist", user?.id],
    queryFn: async () => {
      if (!user) return [];
      const { data, error } = await supabase
        .from("sessions")
        .select("*, children!inner(name, therapist_id)")
        .eq("children.therapist_id", user.id);
      if (error) throw error;
      return data || [];
    },
    enabled: !!user && !authLoading,
  });
}
