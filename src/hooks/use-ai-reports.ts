import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";

export interface AIReport {
  id: string;
  child_id: string;
  therapist_id: string;
  type: "iep" | "progress" | "alert" | "summary";
  title: string;
  content: any;
  ai_model: string;
  created_at: string;
  is_read: boolean;
}

export interface AIInsight {
  id: string;
  child_id: string;
  insight_type: "progress" | "stagnation" | "achievement" | "suggestion";
  message: string;
  severity: "info" | "warning" | "critical";
  related_goal_id?: string;
  is_read: boolean;
  created_at: string;
}

export function useAIReports(childId: string | undefined) {
  const [reports, setReports] = useState<AIReport[]>([]);
  const [insights, setInsights] = useState<AIInsight[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    if (!childId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    try {
      const { data: reportsData, error: reportsError } = await supabase
        .from("ai_reports")
        .select("*")
        .eq("child_id", childId)
        .order("created_at", { ascending: false });

      if (reportsError) throw reportsError;

      const { data: insightsData, error: insightsError } = await supabase
        .from("ai_insights")
        .select("*")
        .eq("child_id", childId)
        .order("created_at", { ascending: false });

      if (insightsError) throw insightsError;

      setReports(reportsData || []);
      setInsights(insightsData || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [childId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const markInsightAsRead = useCallback(
    async (insightId: string) => {
      const { error } = await supabase
        .from("ai_insights")
        .update({ is_read: true })
        .eq("id", insightId);

      if (!error) {
        setInsights((prev) =>
          prev.map((i) => (i.id === insightId ? { ...i, is_read: true } : i))
        );
      }
    },
    []
  );

  const markReportAsRead = useCallback(
    async (reportId: string) => {
      const { error } = await supabase
        .from("ai_reports")
        .update({ is_read: true })
        .eq("id", reportId);

      if (!error) {
        setReports((prev) =>
          prev.map((r) => (r.id === reportId ? { ...r, is_read: true } : r))
        );
      }
    },
    []
  );

  const unreadInsights = insights.filter((i) => !i.is_read);
  const criticalInsights = insights.filter((i) => i.severity === "critical");
  const warningInsights = insights.filter((i) => i.severity === "warning");

  const overallStatus =
    criticalInsights.length > 0
      ? "critical"
      : warningInsights.length > 0
      ? "warning"
      : "good";

  return {
    reports,
    insights,
    loading,
    error,
    fetchData,
    markInsightAsRead,
    markReportAsRead,
    unreadInsights,
    criticalInsights,
    warningInsights,
    overallStatus,
  };
}
