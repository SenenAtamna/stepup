import { createClient } from "@supabase/supabase-js";

export type AiFailureMetadata = {
  statusCode: 502 | 503;
  errorCode: string;
};

export class AiGenerationError extends Error {
  readonly statusCode: 502 | 503;
  readonly code: string;

  constructor(metadata: AiFailureMetadata) {
    super("AI generation failed");
    this.name = "AiGenerationError";
    this.statusCode = metadata.statusCode;
    this.code = metadata.errorCode;
  }
}

const TASK_ROUTES: Record<string, string> = {
  adaptive_session_preparation: "/api/adaptive-session-cycles/:cycleId/prepare-next",
  admin_email_draft: "/api/admin/email-messages",
  annual_work_plan: "/api/annual-work-plans/generate",
  briefing: "/api/generate-smart-content",
  goal_recommendations: "/api/goal-recommendations",
  home_practice_suggestions: "/api/home-practice/children/:childId/suggestions",
  initial_iep: "/api/generate-smart-content",
  intervention_alert: "/api/generate-smart-content",
  organization_ecological_iep: "/api/school-clinic/children/:childId/ecological",
  organization_iep_draft: "/api/school-clinic/children/:childId/iep-draft",
  organization_parent_conversation_draft:
    "/api/school-clinic/children/:childId/parent-conversation/draft",
  organization_parent_update: "/api/school-clinic/children/:childId/reports",
  organization_treatment_summary: "/api/school-clinic/children/:childId/reports",
  parent_snapshot: "/api/generate-smart-content",
  private_ecological_iep: "/api/children/:childId/private-ecological",
  progress_check: "/api/generate-smart-content",
  report: "/api/generate-smart-content",
  summary: "/api/generate-smart-content",
  iep: "/api/generate-smart-content",
  parent_update: "/api/generate-smart-content",
  session_note_improvement: "/api/generate-smart-content",
  session_preparation: "/api/generate-smart-content",
};

const ALERT_DEDUPE_WINDOW_MS = 5 * 60_000;
const MAX_DEDUPE_ENTRIES = 1_000;
const lastAlertByKey = new Map<string, number>();
const BUSINESS_OR_PREREQUISITE_ERROR_CODES = new Set([
  "child_profile_incomplete",
  "child_age_invalid",
  "unsupported_profession",
  "profile_profession_mismatch",
  "organization_profile_incomplete",
  "approved_goal_required",
  "approved_goal_unusable",
  "invalid_approved_goals",
  "asd_social_goal_required",
  "child_access_denied",
]);
let cachedAuditClient: ReturnType<typeof createClient> | null = null;
type AuditLogInsertClient = {
  from: (table: "audit_log") => {
    insert: (row: Record<string, unknown>) => Promise<{ error: unknown }>;
  };
};

function normalizedTaskType(value: unknown): string {
  return typeof value === "string" && /^[a-z][a-z0-9_-]{0,79}$/i.test(value)
    ? value.toLowerCase()
    : "unknown";
}

function normalizedModel(value: unknown): string {
  return typeof value === "string" && /^[a-z0-9][a-z0-9._-]{0,63}$/i.test(value)
    ? value
    : "unknown";
}

function normalizedErrorCode(value: unknown): string {
  return typeof value === "string" && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(value)
    ? value.toLowerCase()
    : "provider_unavailable";
}

function validStatusCode(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 100 &&
    value <= 599
    ? value
    : null;
}

export function classifyAiGenerationFailure(error: unknown): AiFailureMetadata {
  if (error instanceof AiGenerationError) {
    return { statusCode: error.statusCode, errorCode: error.code };
  }

  const candidate = error as {
    code?: unknown;
    message?: unknown;
    name?: unknown;
    status?: unknown;
    statusCode?: unknown;
  } | null;
  const name = typeof candidate?.name === "string" ? candidate.name.toLowerCase() : "";
  const message = typeof candidate?.message === "string" ? candidate.message.toLowerCase() : "";
  if (
    name.includes("abort") ||
    name.includes("timeout") ||
    message.includes("ai_timeout") ||
    message.includes("timed out")
  ) {
    return { statusCode: 503, errorCode: "ai_timeout" };
  }
  if (
    message.includes("json validation failed") ||
    message.includes("invalid_model_output") ||
    message.includes("output contract")
  ) {
    return { statusCode: 502, errorCode: "invalid_model_output" };
  }

  const upstreamStatus =
    typeof candidate?.status === "number"
      ? candidate.status
      : typeof candidate?.statusCode === "number"
        ? candidate.statusCode
        : null;
  const code = normalizedErrorCode(candidate?.code);
  if (upstreamStatus === 429) {
    return { statusCode: 503, errorCode: "provider_rate_limited" };
  }
  if (upstreamStatus !== null && upstreamStatus >= 400 && upstreamStatus < 600) {
    return {
      statusCode: upstreamStatus >= 500 ? 503 : 502,
      errorCode: code === "provider_unavailable" ? `provider_http_${upstreamStatus}` : code,
    };
  }
  if (code !== "provider_unavailable") {
    return { statusCode: 503, errorCode: code };
  }
  return { statusCode: 503, errorCode: "provider_unavailable" };
}

function getAuditClient() {
  if (cachedAuditClient) return cachedAuditClient;
  const url = process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) return null;
  cachedAuditClient = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedAuditClient;
}

function shouldSuppressAlert(key: string, now: number): boolean {
  for (const [entryKey, timestamp] of lastAlertByKey) {
    if (now - timestamp >= ALERT_DEDUPE_WINDOW_MS) lastAlertByKey.delete(entryKey);
  }
  const previous = lastAlertByKey.get(key);
  if (previous !== undefined && now - previous < ALERT_DEDUPE_WINDOW_MS) return true;

  if (lastAlertByKey.size >= MAX_DEDUPE_ENTRIES) {
    const oldest = [...lastAlertByKey.entries()]
      .sort((left, right) => left[1] - right[1])
      .slice(0, Math.ceil(MAX_DEDUPE_ENTRIES / 10));
    for (const [entryKey] of oldest) lastAlertByKey.delete(entryKey);
  }
  lastAlertByKey.set(key, now);
  return false;
}

export async function recordAiGenerationFailureAlert(input: {
  taskType: string;
  route?: string;
  model: string | null;
  statusCode?: number;
  errorCode: string;
  usedFallback: boolean;
}): Promise<boolean> {
  if (process.env.NODE_ENV === "test") return false;
  const taskType = normalizedTaskType(input.taskType);
  const route = TASK_ROUTES[taskType] || "/api/ai-generation";
  const statusCode = validStatusCode(input.statusCode);
  const errorCode = normalizedErrorCode(input.errorCode);
  const usedFallback = input.usedFallback === true;
  if (statusCode !== null && statusCode >= 400 && statusCode < 500) {
    return false;
  }
  if (isBusinessOrPrerequisiteFailure(errorCode)) {
    return false;
  }
  const model = input.model === null ? null : normalizedModel(input.model);
  const dedupeKey = `${taskType}|${route}|${model}|${usedFallback}`;
  if (shouldSuppressAlert(dedupeKey, Date.now())) return false;

  try {
    const client = getAuditClient();
    if (!client) {
      console.warn("[ai-alert] audit log is not configured");
      return false;
    }
    const auditLog = (client as unknown as AuditLogInsertClient).from("audit_log");
    const { error } = await auditLog.insert({
      admin_id: null,
      action: "ai_generation_failure",
      target_type: "ai_generation",
      target_id: null,
      details: {
        task_type: taskType,
        route,
        model,
        status_code: statusCode,
        error_code: errorCode,
        used_fallback: usedFallback,
      },
    });
    if (error) {
      console.warn("[ai-alert] could not persist technical alert");
      return false;
    }
    return true;
  } catch {
    console.warn("[ai-alert] could not persist technical alert");
    return false;
  }
}

function isBusinessOrPrerequisiteFailure(errorCode: string): boolean {
  return BUSINESS_OR_PREREQUISITE_ERROR_CODES.has(errorCode)
    || errorCode.startsWith("session_preparation_");
}

export function resetAiFailureAlertRateLimitForTests(): void {
  lastAlertByKey.clear();
  cachedAuditClient = null;
}
