import { createClient } from "@supabase/supabase-js";

export type AIUsageContext = {
  therapistId?: string | null;
  childId?: string | null;
  jobId?: string | null;
  taskType: string;
};

export type AIUsageRecord = AIUsageContext & {
  model: string;
  attempt: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
};

type ModelPricing = {
  inputPerMillion: number;
  outputPerMillion: number;
};

// Public list pricing used for an estimate. The recorded token counts remain
// authoritative. Replit's current docs do not publish token rates for the
// verified gpt-6 models, so keep those estimates explicitly unknown.
const MODEL_PRICING: Record<string, ModelPricing | null> = {
  "gpt-4o": { inputPerMillion: 5, outputPerMillion: 15 },
  "gpt-4o-mini": { inputPerMillion: 0.15, outputPerMillion: 0.6 },
  "gpt-5-nano": { inputPerMillion: 0.05, outputPerMillion: 0.4 },
  "gpt-6-luna": null,
  "gpt-6.1-sol": null,
};

export function estimateAIUsageCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number | null {
  const pricing = MODEL_PRICING[model];
  if (
    !pricing ||
    !Number.isFinite(inputTokens) ||
    !Number.isFinite(outputTokens)
  ) return null;
  const estimate =
    (Math.max(0, inputTokens) / 1_000_000) * pricing.inputPerMillion +
    (Math.max(0, outputTokens) / 1_000_000) * pricing.outputPerMillion;
  return Number.isFinite(estimate) ? Number(estimate.toFixed(8)) : null;
}

function adminClient() {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("service-role credentials missing");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function recordAIUsage(record: AIUsageRecord): Promise<void> {
  try {
    const { error } = await adminClient().from("ai_usage_events").insert({
      therapist_id: record.therapistId || null,
      child_id: record.childId || null,
      job_id: record.jobId || null,
      task_type: record.taskType,
      model: record.model,
      attempt: record.attempt,
      input_tokens: record.inputTokens,
      output_tokens: record.outputTokens,
      total_tokens: record.totalTokens,
      estimated_cost_usd: estimateAIUsageCostUsd(
        record.model,
        record.inputTokens,
        record.outputTokens,
      ),
    });
    if (error) {
      console.warn("[ai-usage] Could not persist usage event:", error.message);
    }
  } catch (error: unknown) {
    // Usage reporting must never fail the therapist's generation.
    const message = (
      (typeof error === "object" && error !== null) || typeof error === "function"
    ) && "message" in error
      ? error.message
      : error;
    console.warn("[ai-usage] Usage event failed:", message || error);
  }
}