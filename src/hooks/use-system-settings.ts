import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { SystemSetting } from "@/lib/models";

export function useSystemSettings() {
  const [settings, setSettings] = useState<SystemSetting[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchSettings = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await supabase
        .from("system_settings")
        .select("*")
        .order("key");

      setSettings(data || []);
    } catch (e) {
      console.error("useSystemSettings error", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const getValue = (key: string, fallback = ""): string => {
    return settings.find((s) => s.key === key)?.value ?? fallback;
  };

  const getNumeric = (key: string, fallback = 0): number => {
    const v = getValue(key, String(fallback));
    return Number(v) || fallback;
  };

  return { settings, loading, refetch: fetchSettings, getValue, getNumeric };
}
