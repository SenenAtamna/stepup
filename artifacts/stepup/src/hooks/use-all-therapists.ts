import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { invokeApi } from "@/lib/apiClient";

export interface TherapistRow {
  id: string;
  full_name: string;
  id_number: string;
  profession: string;
  institution: string;
  email?: string;
  phone?: string;
  subscription_status: string;
  payment_exempt: boolean;
  payment_exempt_reason?: string;
  payment_exempt_until?: string;
  subscription_expires_at?: string;
  payment_method?: string;
  payment_status?: string;
  payment_notes?: string;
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
    // Counts are authoritative only after the complete profile/org/count
    // refresh succeeds; do not keep stale values visible during a refresh.
    setTherapists([]);
    try {
      // Fetch profiles - the organizations join may fail silently if RLS blocks it,
      // so we fetch orgs separately
      const profilesResult = await supabase
        .from("profiles")
        .select(
          `
          id, full_name, id_number, email, phone, profession, institution,
          subscription_status, payment_exempt, payment_exempt_reason,
          payment_exempt_until, subscription_expires_at, payment_method,
          payment_status, payment_notes, organization_id, is_admin, updated_at, created_at
        `,
        )
        .order("updated_at", { ascending: false });
      let profiles: any[] | null = profilesResult.data;
      let profilesError = profilesResult.error;

      if (profilesError) {
        const fallback = await supabase
          .from("profiles")
          .select(
            `
            id, full_name, id_number, profession, institution,
            subscription_status, payment_exempt, payment_exempt_reason,
            payment_exempt_until, subscription_expires_at, organization_id, is_admin, updated_at
          `,
          )
          .order("updated_at", { ascending: false });
        if (fallback.error) throw fallback.error;
        profiles = fallback.data;
        profilesError = null;
      }

      // Fetch organizations separately for safe mapping
      const { data: orgsData, error: organizationsError } = await supabase
        .from("organizations")
        .select("id, name");
      if (organizationsError) throw organizationsError;

      const orgMap: Record<string, string> = {};
      orgsData?.forEach((org) => {
        orgMap[org.id] = org.name;
      });

      // Clinical rows stay behind RLS. The server returns aggregate counts
      // after verifying that the caller is an admin.
      const { data: childCountResponse, error: childCountsError } =
        await invokeApi("admin/therapist-child-counts", {});
      if (childCountsError) throw childCountsError;
      if (!Array.isArray(childCountResponse?.counts)) {
        throw new Error("Invalid therapist child count response");
      }

      const countMap: Record<string, number> = {};
      childCountResponse.counts.forEach((entry: any) => {
        if (
          typeof entry?.therapist_id !== "string" ||
          !Number.isInteger(entry?.child_count) ||
          entry.child_count < 0
        ) {
          throw new Error("Invalid therapist child count entry");
        }
        countMap[entry.therapist_id] = entry.child_count;
      });

      const rows: TherapistRow[] = (profiles || []).map((p: any) => ({
        id: p.id,
        full_name: p.full_name || "",
        id_number: p.id_number || "",
        profession: p.profession || "",
        institution: p.institution || "",
        email: p.email || "",
        phone: p.phone || "",
        subscription_status: p.subscription_status || "trial",
        payment_exempt: p.payment_exempt || false,
        payment_exempt_reason: p.payment_exempt_reason,
        payment_exempt_until: p.payment_exempt_until,
        subscription_expires_at: p.subscription_expires_at,
        payment_method: p.payment_method,
        payment_status: p.payment_status,
        payment_notes: p.payment_notes,
        organization_id: p.organization_id,
        organization_name: p.organization_id
          ? orgMap[p.organization_id]
          : undefined,
        child_count: countMap[p.id] || 0,
        is_admin: p.is_admin || false,
        created_at: p.created_at || p.updated_at,
      }));

      setTherapists(rows);
    } catch {
      // Do not leave old or synthetic zero counts on screen when the
      // authoritative count source is unavailable.
      setTherapists([]);
      setError("לא ניתן לטעון את נתוני המשתמשים כרגע. נסו שוב.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchTherapists();

    const refresh = () => {
      void fetchTherapists();
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const channel = supabase
      .channel("admin-therapist-data")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "children" },
        refresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles" },
        refresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "organizations" },
        refresh,
      )
      .subscribe();

    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      void supabase.removeChannel(channel);
    };
  }, [fetchTherapists]);

  return { therapists, loading, error, refetch: fetchTherapists };
}
