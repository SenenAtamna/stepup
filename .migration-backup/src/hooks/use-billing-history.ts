import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { BillingRecord } from "@/lib/models";

export function useBillingHistory() {
  const [records, setRecords] = useState<BillingRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchRecords = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await supabase
        .from("billing_history")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);

      setRecords(data || []);
    } catch (e) {
      console.error("useBillingHistory error", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  return { records, loading, refetch: fetchRecords };
}
