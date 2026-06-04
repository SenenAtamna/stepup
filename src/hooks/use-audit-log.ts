import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { AuditEntry } from "@/lib/models";

export function useAuditLog() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchEntries = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await supabase
        .from("audit_log")
        .select(`
          *,
          admin:profiles!audit_log_admin_id_fkey(full_name)
        `)
        .order("created_at", { ascending: false })
        .limit(500);

      const rows: AuditEntry[] = (data || []).map((e: any) => ({
        id: e.id,
        admin_id: e.admin_id,
        action: e.action,
        target_type: e.target_type,
        target_id: e.target_id,
        details: e.details,
        created_at: e.created_at,
        admin_name: e.admin?.full_name,
      }));

      setEntries(rows);
    } catch (e) {
      console.error("useAuditLog error", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEntries();
  }, [fetchEntries]);

  return { entries, loading, refetch: fetchEntries };
}
