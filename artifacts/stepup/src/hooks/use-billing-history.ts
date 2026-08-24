import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { BillingRecord } from "@/lib/models";

export function useBillingHistory() {
  const [records, setRecords] = useState<BillingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: recordsError } = await supabase
        .from("billing_history")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      if (recordsError) throw recordsError;

      setRecords(data || []);
    } catch {
      setError("לא ניתן לטעון את היסטוריית החיובים כרגע. נסו שוב.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  return { records, loading, error, refetch: fetchRecords };
}
