import { useCallback, useEffect, useState } from "react";
import { invokeApi } from "@/lib/apiClient";

export type AdminAIUsageSummary = {
  eventCount: number;
  generationCount: number;
  totalCostUsd: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  unknownCostCount: number;
  byModel: Record<string, AdminAIUsageBucket>;
  byType: Record<string, AdminAIUsageBucket>;
  byTherapist: AdminAIUsageTherapist[];
};

export type AdminAIUsageBucket = {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
};

export type AdminAIUsageTherapist = AdminAIUsageBucket & {
  therapistId: string | null;
  therapistName: string | null;
  therapistEmail: string | null;
  generationCount: number;
  unknownCostCount: number;
};

export type AdminAIUsageEvent = {
  id: string;
  therapist_id: string | null;
  child_id: string | null;
  job_id: string | null;
  task_type: string;
  model: string;
  attempt: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  estimated_cost_usd: number | null;
  created_at: string;
  therapist?: { full_name?: string | null; email?: string | null } | null;
  child?: { name?: string | null } | null;
};

const emptySummary: AdminAIUsageSummary = {
  eventCount: 0,
  generationCount: 0,
  totalCostUsd: 0,
  totalInputTokens: 0,
  totalOutputTokens: 0,
  totalTokens: 0,
  unknownCostCount: 0,
  byModel: {},
  byType: {},
  byTherapist: [],
};

export function useAdminAIUsage() {
  const [summary, setSummary] = useState<AdminAIUsageSummary>(emptySummary);
  const [events, setEvents] = useState<AdminAIUsageEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: requestError } = await invokeApi("admin/ai-usage", {});
    if (requestError) {
      setError(requestError.message || "נתוני השימוש אינם זמינים כרגע");
      setLoading(false);
      return;
    }
    if (!data?.summary || !Array.isArray(data.events)) {
      setError("התקבלה תשובת שימוש לא תקינה");
      setLoading(false);
      return;
    }
    setSummary({ ...emptySummary, ...data.summary });
    setEvents(data.events);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  return { summary, events, loading, error, refetch };
}
