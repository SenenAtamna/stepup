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

type NewUserRecord = {
  id: string;
  user_id: string | null;
  full_name: string | null;
  profession: string | null;
  status: string;
  created_at: string;
};

const NEW_USER_ALERT_WINDOW_DAYS = 30;
const DAY_IN_MS = 24 * 60 * 60 * 1000;

export function buildNewUserAlerts(
  requests: NewUserRecord[],
  now = Date.now(),
): SystemAlert[] {
  const cutoff = now - NEW_USER_ALERT_WINDOW_DAYS * DAY_IN_MS;

  return requests
    .filter((request) => {
      const createdAt = Date.parse(request.created_at);
      return (
        request.status === "approved" &&
        Boolean(request.user_id) &&
        Number.isFinite(createdAt) &&
        createdAt >= cutoff &&
        createdAt <= now
      );
    })
    .map((request) => ({
      id: `new-user-${request.id}`,
      type: "new_user",
      message: `נרשם משתמש חדש ל‑StepUp${request.profession ? ` · ${request.profession}` : ""}`,
      target_id: request.user_id!,
      target_name: request.full_name?.trim() || "משתמש/ת חדש/ה",
      created_at: request.created_at,
      is_read: false,
    }));
}

export function useSystemAlerts({
  refreshIntervalMs = 0,
}: {
  refreshIntervalMs?: number;
} = {}) {
  const [alerts, setAlerts] = useState<SystemAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAlerts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const alertsList: SystemAlert[] = [];

      const newUsersCutoff = new Date(
        Date.now() - NEW_USER_ALERT_WINDOW_DAYS * DAY_IN_MS,
      ).toISOString();
      const { data: newUsers, error: newUsersError } = await supabase
        .from("join_requests")
        .select("id, user_id, full_name, profession, status, created_at")
        .eq("status", "approved")
        .not("user_id", "is", null)
        .gte("created_at", newUsersCutoff)
        .order("created_at", { ascending: false })
        .limit(50);
      if (newUsersError) throw newUsersError;
      alertsList.push(...buildNewUserAlerts((newUsers || []) as NewUserRecord[]));

      const { data: expiring, error: expiringError } = await supabase
        .from("profiles")
        .select("id, full_name, subscription_expires_at")
        .not("subscription_expires_at", "is", null)
        .lte("subscription_expires_at", new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
      if (expiringError) throw expiringError;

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

      const { data: orgs, error: organizationsError } = await supabase
        .from("organizations")
        .select("id, name, max_therapists");
      if (organizationsError) throw organizationsError;

      if (orgs) {
        const { data: counts, error: countsError } = await supabase
          .from("profiles")
          .select("organization_id")
          .not("organization_id", "is", null);
        if (countsError) throw countsError;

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

      const { data: inactive, error: inactiveError } = await supabase
        .from("profiles")
        .select("id, full_name, updated_at")
        .lt("updated_at", new Date(Date.now() - 30 * 86400000).toISOString());
      if (inactiveError) throw inactiveError;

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
    } catch {
      setError("לא ניתן לטעון את התראות המערכת כרגע. נסו שוב.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAlerts();
    if (refreshIntervalMs <= 0) return;

    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") void fetchAlerts();
    };
    const interval = window.setInterval(refreshIfVisible, refreshIntervalMs);
    window.addEventListener("focus", refreshIfVisible);
    document.addEventListener("visibilitychange", refreshIfVisible);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshIfVisible);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [fetchAlerts, refreshIntervalMs]);

  return { alerts, loading, error, refetch: fetchAlerts };
}
