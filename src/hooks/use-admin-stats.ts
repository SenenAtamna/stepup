import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { AdminStats } from "@/lib/models";

export function useAdminStats() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchStats = useCallback(async () => {
    setLoading(true);
    try {
      const { count: totalTherapists } = await supabase
        .from("profiles")
        .select("*", { count: "exact", head: true });

      const { count: totalChildren } = await supabase
        .from("children")
        .select("*", { count: "exact", head: true });

      const { count: totalOrganizations } = await supabase
        .from("organizations")
        .select("*", { count: "exact", head: true });

      const { data: therapists } = await supabase
        .from("profiles")
        .select("subscription_status");

      const therapistsByTier: Record<string, number> = {};
      therapists?.forEach((t) => {
        const tier = t.subscription_status || "free";
        therapistsByTier[tier] = (therapistsByTier[tier] || 0) + 1;
      });

      const { data: billing } = await supabase
        .from("billing_history")
        .select("amount, created_at");

      const monthlyRevenue = billing?.reduce((sum, b) => sum + (b.amount || 0), 0) || 0;

      const revenueMap: Record<string, number> = {};
      billing?.forEach((b) => {
        if (!b.created_at) return;
        const month = b.created_at.slice(0, 7);
        revenueMap[month] = (revenueMap[month] || 0) + (b.amount || 0);
      });

      const revenueByMonth = Object.entries(revenueMap)
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-12)
        .map(([month, amount]) => ({ month, amount }));

      const { data: recentTherapists } = await supabase
        .from("profiles")
        .select("id, full_name, profession, subscription_status, created_at, organization_id, organizations(name)")
        .order("created_at", { ascending: false })
        .limit(5);

      setStats({
        totalTherapists: totalTherapists || 0,
        totalChildren: totalChildren || 0,
        totalOrganizations: totalOrganizations || 0,
        monthlyRevenue,
        therapistsByTier,
        revenueByMonth,
        recentTherapists: recentTherapists || [],
      });
    } catch (e) {
      console.error("useAdminStats error", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  return { stats, loading, refetch: fetchStats };
}
