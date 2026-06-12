import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { AdminStats } from "@/lib/models";

export function useAdminStats() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { count: totalTherapists, error: tError } = await supabase
        .from("profiles")
        .select("*", { count: "exact", head: true });

      if (tError) throw tError;

      const { count: totalChildren, error: cError } = await supabase
        .from("children")
        .select("*", { count: "exact", head: true });

      if (cError) throw cError;

      const { count: totalOrganizations, error: oError } = await supabase
        .from("organizations")
        .select("*", { count: "exact", head: true });

      if (oError) throw oError;

      const { data: therapists, error: thError } = await supabase
        .from("profiles")
        .select("subscription_status");

      if (thError) throw thError;

      const therapistsByTier: Record<string, number> = {};
      therapists?.forEach((t) => {
        const tier = t.subscription_status || "free";
        therapistsByTier[tier] = (therapistsByTier[tier] || 0) + 1;
      });

      const { data: billing, error: bError } = await supabase
        .from("billing_history")
        .select("amount, created_at");

      if (bError) throw bError;

      const monthlyRevenue = billing?.reduce((sum, b) => sum + (Number(b.amount) || 0), 0) || 0;

      const revenueMap: Record<string, number> = {};
      billing?.forEach((b) => {
        if (!b.created_at) return;
        const month = b.created_at.slice(0, 7);
        revenueMap[month] = (revenueMap[month] || 0) + (Number(b.amount) || 0);
      });

      const revenueByMonth = Object.entries(revenueMap)
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-12)
        .map(([month, amount]) => ({ month, amount }));

      // Fetch recent therapists with org names safely
      const { data: recentProfiles, error: rError } = await supabase
        .from("profiles")
        .select("id, full_name, profession, subscription_status, created_at, organization_id")
        .order("created_at", { ascending: false })
        .limit(5);

      if (rError) throw rError;

      // Fetch org names separately
      const orgIds = [...new Set((recentProfiles || []).map((p) => p.organization_id).filter(Boolean))];
      let orgMap: Record<string, string> = {};
      if (orgIds.length > 0) {
        const { data: orgs } = await supabase
          .from("organizations")
          .select("id, name")
          .in("id", orgIds);
        orgs?.forEach((org) => {
          orgMap[org.id] = org.name;
        });
      }

      const recentTherapists = (recentProfiles || []).map((p: any) => ({
        ...p,
        organizations: p.organization_id ? { name: orgMap[p.organization_id] } : null,
      }));

      setStats({
        totalTherapists: totalTherapists || 0,
        totalChildren: totalChildren || 0,
        totalOrganizations: totalOrganizations || 0,
        monthlyRevenue,
        therapistsByTier,
        revenueByMonth,
        recentTherapists,
      });
    } catch (e: any) {
      console.error("useAdminStats error:", e);
      setError(e.message || "שגיאה בטעינת נתונים");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  return { stats, loading, error, refetch: fetchStats };
}
