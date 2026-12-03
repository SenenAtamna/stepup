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
  capDefaults: {
    dailyTokenCap: number;
    monthlyTokenCap: number;
    timeZone: string;
  };
  capOverrideStorageAvailable: boolean;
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
  capStatus: AdminAIUsageCapStatus | null;
};

export type AdminAIUsageCapWindow = {
  usedTokens: number;
  limitTokens: number;
  utilizationPercent: number;
  nearLimit: boolean;
  exceeded: boolean;
  resetAt: string;
  overrideTokenCap: number | null;
};

export type AdminAIUsageCapStatus = {
  adminExempt: boolean;
  allowed: boolean;
  daily: AdminAIUsageCapWindow;
  monthly: AdminAIUsageCapWindow;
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

export type AdminAIUsagePayload = {
  summary: AdminAIUsageSummary;
  events: AdminAIUsageEvent[];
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
  capDefaults: {
    dailyTokenCap: 250_000,
    monthlyTokenCap: 2_000_000,
    timeZone: "Asia/Jerusalem",
  },
  capOverrideStorageAvailable: false,
};

export function useAdminAIUsage({ enabled = true }: { enabled?: boolean } = {}) {
  const [summary, setSummary] = useState<AdminAIUsageSummary>(emptySummary);
  const [events, setEvents] = useState<AdminAIUsageEvent[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);

  const fetchUsage = useCallback(async (therapistId?: string): Promise<AdminAIUsagePayload> => {
    const { data, error: requestError } = await invokeApi(
      "admin/ai-usage",
      therapistId ? { therapistId } : {},
    );
    if (requestError) {
      throw requestError;
    }
    if (!data?.summary || !Array.isArray(data.events)) {
      throw new Error("התקבלה תשובת שימוש לא תקינה");
    }
    return {
      summary: { ...emptySummary, ...data.summary },
      events: data.events,
    };
  }, []);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchUsage();
      setSummary(result.summary);
      setEvents(result.events);
    } catch (requestError: any) {
      setError(requestError?.message || "נתוני השימוש אינם זמינים כרגע");
    } finally {
      setLoading(false);
    }
  }, [fetchUsage]);

  const updateCaps = useCallback(async (input: {
    therapistId: string;
    dailyTokenCap: number | null;
    monthlyTokenCap: number | null;
  }) => {
    const { error: requestError } = await invokeApi("admin/ai-usage/cap", input);
    if (requestError) throw requestError;
    await refetch();
  }, [refetch]);

  useEffect(() => {
    if (!enabled) return;
    void refetch();
  }, [enabled, refetch]);

  return { summary, events, loading, error, refetch, fetchUsage, updateCaps };
}
