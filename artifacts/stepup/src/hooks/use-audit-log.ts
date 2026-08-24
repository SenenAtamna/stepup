import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { AuditEntry } from "@/lib/models";

export function useAuditLog() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchEntries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: auditData, error: auditError } = await supabase
        .from("audit_log")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      if (auditError) throw auditError;

      const adminIds = [...new Set((auditData || []).map((e: any) => e.admin_id).filter(Boolean))];
      let nameMap: Record<string, string> = {};

      if (adminIds.length > 0) {
        const { data: admins, error: adminsError } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", adminIds);
        if (adminsError) throw adminsError;
        admins?.forEach((a: any) => {
          nameMap[a.id] = a.full_name;
        });
      }

      const rows: AuditEntry[] = (auditData || []).map((e: any) => ({
        id: e.id,
        admin_id: e.admin_id,
        action: e.action,
        target_type: e.target_type,
        target_id: e.target_id,
        details: e.details,
        created_at: e.created_at,
        admin_name: nameMap[e.admin_id],
      }));

      setEntries(rows);
    } catch {
      setError("לא ניתן לטעון את יומן הפעולות כרגע. נסו שוב.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEntries();
  }, [fetchEntries]);

  return { entries, loading, error, refetch: fetchEntries };
}
