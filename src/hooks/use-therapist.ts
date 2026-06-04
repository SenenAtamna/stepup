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
    const { data: profile } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .single();

    if (profile) {
      setTherapist(
        new Therapist({
          id: profile.id,
          name: profile.full_name,
          email: user.email,
          id_number: profile.id_number,
          birth_date: profile.birth_date,
          profession: profile.profession,
          license_number: profile.license_number,
          institution: profile.institution,
          subscription_status: profile.subscription_status,
        })
      );
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    if (!authLoading) {
      fetchTherapist();
    }
  }, [authLoading, fetchTherapist]);

  return { therapist, loading: loading || authLoading, refetch: fetchTherapist };
}
