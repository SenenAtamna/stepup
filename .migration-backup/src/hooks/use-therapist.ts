import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { Therapist } from "@/lib/models";
import { useAuth } from "@/components/AuthProvider";

export function useTherapist() {
  const { user, loading: authLoading } = useAuth();

  const { data: therapist = null, isLoading, refetch } = useQuery<Therapist | null>({
    queryKey: ["therapist", user?.id],
    queryFn: async () => {
      if (!user) return null;
      console.log("[useTherapist] Fetching profile for user:", user.id);
      
      const { data: profile, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();

      if (error) {
        console.error("[useTherapist] Error fetching profile:", error);
        throw error;
      }

      if (profile) {
        console.log("[useTherapist] Profile fetched:", {
          id: profile.id,
          full_name: profile.full_name,
          is_admin: profile.is_admin,
          subscription_status: profile.subscription_status
        });
        
        return new Therapist({
          ...profile,
          name: profile.full_name,
          email: user.email,
          id_number: profile.id_number,
        });
      }
      
      console.warn("[useTherapist] No profile found for user:", user.id);
      return null;
    },
    enabled: !!user && !authLoading,
    staleTime: 1000 * 60 * 5, // 5 minutes cache validity
    gcTime: 1000 * 60 * 30, // Keep in memory for 30 minutes
  });

  return { 
    therapist, 
    loading: authLoading || isLoading, 
    refetch 
  };
}