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
  created_at: string;
}

export function useAllTherapists() {
  const [therapists, setTherapists] = useState<TherapistRow[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchTherapists = useCallback(async () => {
    setLoading(true);
    try {
      const { data: profiles } = await supabase
        .from("profiles")
        .select(`
          id, full_name, id_number, profession, institution,
          subscription_status, payment_exempt, payment_exempt_reason,
          payment_exempt_until, subscription_expires_at, organization_id, created_at,
          organizations(name)
        `)
        .order("created_at", { ascending: false });

      const { data: childCounts } = await supabase
        .from("children")
        .select("therapist_id");

      const countMap: Record<string, number> = {};
      childCounts?.forEach((c) => {
        countMap[c.therapist_id] = (countMap[c.therapist_id] || 0) + 1;
      });

      const rows: TherapistRow[] = (profiles || []).map((p: any) => ({
        id: p.id,
        full_name: p.full_name,
        id_number: p.id_number,
        profession: p.profession,
        institution: p.institution,
        subscription_status: p.subscription_status,
        payment_exempt: p.payment_exempt,
        payment_exempt_reason: p.payment_exempt_reason,
        payment_exempt_until: p.payment_exempt_until,
        subscription_expires_at: p.subscription_expires_at,
        organization_id: p.organization_id,
        organization_name: p.organizations?.name,
        child_count: countMap[p.id] || 0,
        created_at: p.created_at,
      }));

      setTherapists(rows);
    } catch (e) {
      console.error("useAllTherapists error", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTherapists();
  }, [fetchTherapists]);

  return { therapists, loading, refetch: fetchTherapists };
}
