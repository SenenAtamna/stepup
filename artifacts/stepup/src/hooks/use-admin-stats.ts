import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { AdminStats } from "@/lib/models";
import { invokeApi } from "@/lib/apiClient";

export function useAdminStats() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    setStats(null);
    try {
      // Fetch therapists count
      let totalTherapists = 0;
      try {
        const { count, error: tError } = await supabase
          .from("profiles")
          .select("*", { count: "exact", head: true });
        if (!tError) totalTherapists = count || 0;
      } catch {
        if (import.meta.env.DEV)
          console.warn("[useAdminStats] therapists count failed");
      }

      // Fetch children count
      let totalChildren: number | null = null;
      let childrenCountError: string | null = null;
      try {
        const { data: childCountResponse, error: cError } = await invokeApi(
          "admin/therapist-child-counts",
          {},
        );
        if (cError) throw cError;
        if (!Array.isArray(childCountResponse?.counts)) {
          throw new Error("Invalid therapist child count response");
        }

        totalChildren = childCountResponse.counts.reduce(
          (sum: number, entry: { child_count?: number }) => {
            if (
              !Number.isInteger(entry.child_count) ||
              (entry.child_count ?? 0) < 0
            ) {
              throw new Error("Invalid therapist child count entry");
            }
            return sum + (entry.child_count ?? 0);
          },
          0,
        );
      } catch (e) {
        childrenCountError = "נתוני המטופלים אינם זמינים כרגע. נסו שוב.";
        if (import.meta.env.DEV) {
          console.warn("[useAdminStats] children count failed", e);
        }
      }

      // Fetch organizations count
      let totalOrganizations = 0;
      try {
        const { count, error: oError } = await supabase
          .from("organizations")
          .select("*", { count: "exact", head: true });
        if (!oError) totalOrganizations = count || 0;
      } catch {
        if (import.meta.env.DEV)
          console.warn("[useAdminStats] organizations count failed");
      }

      // Fetch therapists by tier
      let therapistsByTier: Record<string, number> = {};
      try {
        const { data: therapists, error: thError } = await supabase
          .from("profiles")
          .select("subscription_status");
        if (!thError && therapists) {
          therapists.forEach((t) => {
            const tier = t.subscription_status || "free";
            therapistsByTier[tier] = (therapistsByTier[tier] || 0) + 1;
          });
        }
      } catch {
        if (import.meta.env.DEV)
          console.warn("[useAdminStats] therapists by tier failed");
      }

      // Fetch billing/revenue
      let monthlyRevenue = 0;
      let revenueByMonth: { month: string; amount: number }[] = [];
      try {
        const { data: billing, error: bError } = await supabase
          .from("billing_history")
          .select("amount, created_at");
        if (!bError && billing) {
          monthlyRevenue = billing.reduce(
            (sum, b) => sum + (Number(b.amount) || 0),
            0,
          );

          const revenueMap: Record<string, number> = {};
          billing.forEach((b) => {
            if (!b.created_at) return;
            const month = b.created_at.slice(0, 7);
            revenueMap[month] =
              (revenueMap[month] || 0) + (Number(b.amount) || 0);
          });

          revenueByMonth = Object.entries(revenueMap)
            .sort(([a], [b]) => a.localeCompare(b))
            .slice(-12)
            .map(([month, amount]) => ({ month, amount }));
        }
      } catch {
        if (import.meta.env.DEV) console.warn("[useAdminStats] billing failed");
      }

      // Fetch recent therapists with org names
      let recentTherapists: any[] = [];
      try {
        const { data: recentProfiles, error: rError } = await supabase
          .from("profiles")
          .select(
            "id, full_name, profession, subscription_status, created_at, organization_id",
          )
          .order("created_at", { ascending: false })
          .limit(5);

        if (!rError && recentProfiles) {
          const orgIds = [
            ...new Set(
              recentProfiles.map((p) => p.organization_id).filter(Boolean),
            ),
          ];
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

          recentTherapists = recentProfiles.map((p: any) => ({
            ...p,
            organizations: p.organization_id
              ? { name: orgMap[p.organization_id] }
              : null,
          }));
        }
      } catch {
        if (import.meta.env.DEV)
          console.warn("[useAdminStats] recent therapists failed");
      }

      if (childrenCountError) {
        setError(childrenCountError);
      } else {
        setStats({
          totalTherapists,
          totalChildren,
          totalOrganizations,
          monthlyRevenue,
          therapistsByTier,
          revenueByMonth,
          recentTherapists,
        });
      }
    } catch (e: any) {
      if (import.meta.env.DEV)
        console.error("[useAdminStats] unexpected fetch failure");
      setError(e.message || "שגיאה בטעינת נתונים");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStats();

    const channel = supabase
      .channel("admin-stats-changes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles" },
        () => {
          fetchStats();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "children" },
        () => {
          fetchStats();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "organizations" },
        () => {
          fetchStats();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchStats]);

  return { stats, loading, error, refetch: fetchStats };
}
