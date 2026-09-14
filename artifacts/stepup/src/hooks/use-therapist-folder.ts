import { useCallback, useEffect, useState } from "react";
import { invokeApi } from "@/lib/apiClient";

export type TherapistFolder = {
  therapist: {
    id: string;
    full_name: string | null;
    id_number: string | null;
    birth_date: string | null;
    profession: string | null;
    license_number: string | null;
    institution: string | null;
    email: string | null;
    phone: string | null;
    organization_id: string | null;
    organization: { id: string; name: string } | null;
    subscription_status: string | null;
    subscription_expires_at: string | null;
    payment_exempt: boolean;
    payment_exempt_reason: string | null;
    payment_exempt_until: string | null;
    payment_method: string | null;
    payment_status: string | null;
    payment_notes: string | null;
    is_admin: boolean;
    created_at: string | null;
    updated_at: string | null;
  };
  children: Array<{
    id: string;
    name: string;
    gender: string | null;
    age: number | null;
    diagnosis: string | null;
    is_locked: boolean;
    created_at: string | null;
  }>;
  billingHistory: Array<Record<string, unknown>>;
  billingHistoryAvailable: boolean;
  aiUsage: {
    summary: {
      eventCount: number;
      generationCount: number;
      totalCostUsd: number;
      totalInputTokens: number;
      totalOutputTokens: number;
      totalTokens: number;
      unknownCostCount: number;
      byModel: Record<string, { calls: number; totalTokens: number; costUsd: number }>;
      byType: Record<string, { calls: number; totalTokens: number; costUsd: number }>;
    };
    events: Array<{
      id: string;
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
      child?: { name: string | null } | null;
    }>;
  };
};

export function useTherapistFolder(therapistId?: string) {
  const [folder, setFolder] = useState<TherapistFolder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    if (!therapistId) {
      setError("חסר מזהה מטפל/ת");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const { data, error: requestError } = await invokeApi("admin/therapist-folder", {
      therapistId,
    });
    if (requestError) {
      setFolder(null);
      setError(requestError.message || "לא ניתן לטעון את תיק המטפל/ת");
    } else if (!data?.therapist || !Array.isArray(data.children)) {
      setFolder(null);
      setError("התקבלה תשובת תיק מטפל לא תקינה");
    } else {
      setFolder(data as TherapistFolder);
    }
    setLoading(false);
  }, [therapistId]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  return { folder, loading, error, refetch };
}