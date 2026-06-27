import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";

export interface SystemAlert {
  id: string;
  type: string;
  message: string;
  target_id: string;
  target_name: string;
  created_at: string;
  is_read: boolean;
}

export function useSystemAlerts() {
  const [alerts, setAlerts] = useState<SystemAlert[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const alertsList: SystemAlert[] = [];

      const { data: expiring } = await supabase
        .from("profiles")
        .select("id, full_name, subscription_expires_at")
        .not("subscription_expires_at", "is", null)
        .lte("subscription_expires_at", new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));

      expiring?.forEach((p: any) => {
        alertsList.push({
          id: `exp-${p.id}`,
          type: "expiring",
          message: `מנוי של ${p.full_name} עומד לפוג ב-${p.subscription_expires_at}`,
          target_id: p.id,
          target_name: p.full_name,
          created_at: p.subscription_expires_at,
          is_read: false,
        });
      });

      const { data: orgs } = await supabase
        .from("organizations")
        .select("id, name, max_therapists");

      if (orgs) {
        const { data: counts } = await supabase
          .from("profiles")
          .select("organization_id")
          .not("organization_id", "is", null);

        const countMap: Record<string, number> = {};
        counts?.forEach((c) => {
          countMap[c.organization_id] = (countMap[c.organization_id] || 0) + 1;
        });

        orgs.forEach((o: any) => {
          if (countMap[o.id] >= (o.max_therapists || 1)) {
            alertsList.push({
              id: `quota-org-${o.id}`,
              type: "org_quota",
              message: `הארגון ${o.name} הגיע למכסת המטפלים (${countMap[o.id]}/${o.max_therapists})`,
              target_id: o.id,
              target_name: o.name,
              created_at: new Date().toISOString(),
              is_read: false,
            });
          }
        });
      }

      const { data: inactive } = await supabase
        .from("profiles")
        .select("id, full_name, updated_at")
        .lt("updated_at", new Date(Date.now() - 30 * 86400000).toISOString());

      inactive?.forEach((p: any) => {
        alertsList.push({
          id: `inactive-${p.id}`,
          type: "inactive",
          message: `מטפל ${p.full_name} לא פעיל מעל 30 יום`,
          target_id: p.id,
          target_name: p.full_name,
          created_at: p.updated_at,
          is_read: false,
        });
      });

      setAlerts(alertsList.sort((a, b) => b.created_at.localeCompare(a.created_at)));
    } catch (e) {
      console.error("useSystemAlerts error", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  return { alerts, loading, refetch: fetchAlerts };
}
