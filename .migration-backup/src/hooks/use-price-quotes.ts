import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { PriceQuote } from "@/lib/models";

export function usePriceQuotes() {
  const [quotes, setQuotes] = useState<PriceQuote[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchQuotes = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await supabase
        .from("price_quotes")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);

      setQuotes(data || []);
    } catch (e) {
      console.error("usePriceQuotes error", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchQuotes();
  }, [fetchQuotes]);

  return { quotes, loading, refetch: fetchQuotes };
}
