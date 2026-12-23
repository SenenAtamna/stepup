import {
  recordSystemAlert,
  resetSystemAlertsForTests,
  type AiFallbackDiagnostics,
} from "./system-alerts";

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

export async function recordAiGenerationFailureAlert(input: {
  taskType: string;
  route?: string;
  model: string | null;
  statusCode?: number;
  errorCode: string;
  usedFallback: boolean;
  fallbackDiagnostics?: AiFallbackDiagnostics;
}): Promise<boolean> {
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
  return recordSystemAlert({
    category: "ai",
    taskType,
    route,
    model,
    statusCode,
    errorCode,
    usedFallback,
    ...(input.fallbackDiagnostics ? { fallbackDiagnostics: input.fallbackDiagnostics } : {}),
  });
}

function isBusinessOrPrerequisiteFailure(errorCode: string): boolean {
  return BUSINESS_OR_PREREQUISITE_ERROR_CODES.has(errorCode)
    || errorCode.startsWith("session_preparation_");
}

export function resetAiFailureAlertRateLimitForTests(): void {
  resetSystemAlertsForTests();
}
