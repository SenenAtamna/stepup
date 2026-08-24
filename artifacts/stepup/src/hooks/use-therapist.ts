import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { Therapist } from "@/lib/models";
import { useAuth } from "@/components/AuthProvider";
import { withTimeout } from "@/lib/async-timeout";

const PROFILE_WAIT_MS = 10_000;

export function useTherapist() {
  const { user, loading: authLoading } = useAuth();

  const {
    data: therapist = null,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery<Therapist | null>({
    queryKey: ["therapist", user?.id],
    queryFn: async ({ signal }) => {
      if (!user) return null;

      const request = supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .abortSignal(signal)
        .maybeSingle();
      const { data: profile, error } = await withTimeout(
        request,
        PROFILE_WAIT_MS,
        "טעינת הפרופיל ארכה זמן רב מדי",
      );

      if (error) {
        throw error;
      }

      if (profile) {
        return new Therapist({
          ...profile,
          name: profile.full_name,
          email: user.email,
          id_number: profile.id_number,
        });
      }
      
      throw new Error("PROFILE_NOT_FOUND");
    },
    enabled: !!user && !authLoading,
    staleTime: 1000 * 60 * 5, // 5 minutes cache validity
    gcTime: 1000 * 60 * 30, // Keep in memory for 30 minutes
    retry: false,
  });

  return { 
    therapist, 
    loading: authLoading || isLoading, 
    refreshing: isFetching,
    error,
    refetch,
  };
}