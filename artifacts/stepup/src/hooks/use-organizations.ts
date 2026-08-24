import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { Organization } from "@/lib/models";

export function useOrganizations() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchOrganizations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: organizationsError } = await supabase
        .from("organizations")
        .select("*")
        .order("created_at", { ascending: false });
      if (organizationsError) throw organizationsError;

      const { data: counts, error: countsError } = await supabase
        .from("profiles")
        .select("organization_id")
        .not("organization_id", "is", null);
      if (countsError) throw countsError;

      const countMap: Record<string, number> = {};
      counts?.forEach((c) => {
        countMap[c.organization_id] = (countMap[c.organization_id] || 0) + 1;
      });

      const rows: Organization[] = (data || []).map((o: any) => ({
        ...o,
        therapist_count: countMap[o.id] || 0,
      }));

      setOrganizations(rows);
    } catch {
      setError("לא ניתן לטעון את נתוני הארגונים כרגע. נסו שוב.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOrganizations();
  }, [fetchOrganizations]);

  return { organizations, loading, error, refetch: fetchOrganizations };
}
