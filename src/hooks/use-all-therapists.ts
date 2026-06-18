import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";

export interface TherapistRow {
  id: string;
  full_name: string;
  id_number: string;
  profession: string;
  institution: string;
  subscription_status: string;
  payment_exempt: boolean;
  payment_exempt_reason?: string;
  payment_exempt_until?: string;
  subscription_expires_at?: string;
  organization_id?: string;
  organization_name?: string;
  child_count: number;
  is_admin: boolean;
  created_at: string;
}

export function useAllTherapists() {
  const [therapists, setTherapists] = useState<TherapistRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTherapists = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Fetch profiles - the organizations join may fail silently if RLS blocks it,
      // so we fetch orgs separately
      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select(`
          id, full_name, id_number, profession, institution,
          subscription_status, payment_exempt, payment_exempt_reason,
          payment_exempt_until, subscription_expires_at, organization_id, is_admin, updated_at
        `)
        .order("updated_at", { ascending: false });

      if (profilesError) throw profilesError;

      // Fetch organizations separately for safe mapping
      const { data: orgsData } = await supabase
        .from("organizations")
        .select("id, name");

      const orgMap: Record<string, string> = {};
      orgsData?.forEach((org) => {
        orgMap[org.id] = org.name;
      });

      // Fetch child counts
      const { data: childCounts, error: childrenError } = await supabase
        .from("children")
        .select("therapist_id");

      if (childrenError) throw childrenError;

      const countMap: Record<string, number> = {};
      childCounts?.forEach((c) => {
        countMap[c.therapist_id] = (countMap[c.therapist_id] || 0) + 1;
      });

      const rows: TherapistRow[] = (profiles || []).map((p: any) => ({
        id: p.id,
        full_name: p.full_name || "",
        id_number: p.id_number || "",
        profession: p.profession || "",
        institution: p.institution || "",
        subscription_status: p.subscription_status || "trial",
        payment_exempt: p.payment_exempt || false,
        payment_exempt_reason: p.payment_exempt_reason,
        payment_exempt_until: p.payment_exempt_until,
        subscription_expires_at: p.subscription_expires_at,
        organization_id: p.organization_id,
        organization_name: p.organization_id ? orgMap[p.organization_id] : undefined,
        child_count: countMap[p.id] || 0,
        is_admin: p.is_admin || false,
        created_at: p.updated_at,
      }));

      setTherapists(rows);
    } catch (e: any) {
      console.error("useAllTherapists error:", e);
      setError(e.message || "שגיאה בטעינת נתונים");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTherapists();
  }, [fetchTherapists]);

  return { therapists, loading, error, refetch: fetchTherapists };
}
