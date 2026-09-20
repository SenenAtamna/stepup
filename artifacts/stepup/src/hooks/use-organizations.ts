import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { Organization } from "@/lib/models";

export function getActiveOrganizationId(
  organizations: Array<{ id?: string | null }>,
  activeOrganizationId?: string | null,
  fallbackOrganizationId?: string | null,
): string {
  const availableIds = new Set(
    organizations
      .map((organization) => organization.id)
      .filter((id): id is string => typeof id === "string" && id.length > 0),
  );

  if (activeOrganizationId && availableIds.has(activeOrganizationId)) {
    return activeOrganizationId;
  }
  if (fallbackOrganizationId && availableIds.has(fallbackOrganizationId)) {
    return fallbackOrganizationId;
  }
  return organizations.find((organization) => organization.id)?.id || "";
}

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

      const { data: memberships, error: countsError } = await supabase
        .from("organization_memberships")
        .select("organization_id, user_id")
        .eq("status", "approved");
      if (countsError) throw countsError;

      const countMap: Record<string, number> = {};
      memberships?.forEach((membership) => {
        if (!membership.organization_id || !membership.user_id) return;
        const key = membership.organization_id;
        countMap[key] = (countMap[key] || 0) + 1;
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
