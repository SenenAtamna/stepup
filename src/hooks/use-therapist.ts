import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { Therapist } from "@/lib/models";
import { useAuth } from "@/components/AuthProvider";

export function useTherapist() {
  const { user, loading: authLoading } = useAuth();
  const [therapist, setTherapist] = useState<Therapist | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchTherapist = useCallback(async () => {
    if (!user) {
      setTherapist(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    
    try {
      console.log("[useTherapist] Fetching profile for user:", user.id);
      
      const { data: profile, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();

      if (error) {
        console.error("[useTherapist] Error fetching profile:", error);
        setTherapist(null);
        setLoading(false);
        return;
      }

      if (profile) {
        console.log("[useTherapist] Profile fetched:", {
          id: profile.id,
          full_name: profile.full_name,
          is_admin: profile.is_admin,
          subscription_status: profile.subscription_status
        });
        
        setTherapist(
          new Therapist({
            ...profile,
            name: profile.full_name,
            email: user.email,
            id_number: profile.id_number,
          })
        );
      } else {
        console.warn("[useTherapist] No profile found for user:", user.id);
        setTherapist(null);
      }
    } catch (e) {
      console.error("[useTherapist] Unexpected error:", e);
      setTherapist(null);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading) {
      fetchTherapist();
    }
  }, [authLoading, fetchTherapist]);

  return { therapist, loading: loading || authLoading, refetch: fetchTherapist };
}