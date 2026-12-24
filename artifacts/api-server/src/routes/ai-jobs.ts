import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { checkSubscriptionAccess } from "../lib/subscription";
import {
  getOpenAIFastModel,
  getOpenAIQualityModel,
} from "@workspace/integrations-openai-ai-server";
import { recordAiGenerationFailureAlert } from "../lib/ai-failure-alerts";
import { recordSystemAlert } from "../lib/system-alerts";
import {
  buildGenericAiJobCompletionEmail,
  sendGenericAiJobCompletionEmail,
} from "../lib/ai-job-email";
import {
  authenticate as authenticateOrganization,
  hasDocumentingChildAssignment,
} from "./school-clinic";

const router = Router();
const LONG_SMART_CONTENT_TYPES = new Set([
  "initial_iep",
  "iep",
  "progress_check",
  "summary",
  "report",
  "parent_snapshot",
  "session_preparation",
  "intervention_alert",
]);
const EMAIL_DELAY_MS = 20_000;
const LONG_JOB_EMAIL_THRESHOLD_MS = 10_000;
const emailTimers = new Map<string, ReturnType<typeof setTimeout>>();
const emailSentInProcess = new Set<string>();
const dedupeLocks = new Map<string, Promise<void>>();

type Operation =
  | "annual_work_plan"
  | "adaptive_session_preparation"
  | "smart_content"
  | "organization_iep_draft"
  | "organization_report";

type StartInput = {
  operation: Operation;
  childId: string;
  input: Record<string, unknown>;
};

type JobRoute = {
  taskType: string;
  scope: "private" | "organization";
  route: string;
  targetRoute: (childId: string) => string;
  input: Record<string, unknown>;
};

function taskLabel(taskType: string) {
  return taskType === "annual_work_plan"
    ? "תוכנית העבודה השנתית"
    : taskType === "adaptive_session_preparation" || taskType === "session_preparation"
      ? "הכנת המפגש"
      : taskType.includes("iep")
        ? "טיוטת התל״א"
        : taskType.includes("parent")
          ? "עדכון ההורים"
          : taskType === "ai_generation"
            ? "יצירת ה-AI"
            : "סיכום הטיפול";
}

const ANNUAL_WORK_PLAN_ERROR_COPY: Record<string, { title: string; message: string }> = {
  child_age_invalid: {
    title: "נדרש גיל תקין בפרופיל",
    message: "לא ניתן להפיק תוכנית שנתית עד לעדכון גיל תקין בפרופיל הילד/ה.",
  },
  child_profile_incomplete: {
    title: "נדרש להשלים את פרופיל הילד/ה",
    message: "יש להשלים גיל ולפחות שלושה תחומי תפקוד בפרופיל הילד/ה לפני הפקת התוכנית.",
  },
  unsupported_profession: {
    title: "לא זוהה מקצוע נתמך",
    message: "לא ניתן להפיק תוכנית שנתית: לא זוהה מקצוע נתמך בתפקיד הארגוני או בתיק.",
  },
  profile_profession_mismatch: {
    title: "נדרשת התאמת מקצוע בפרופיל",
    message: "לא ניתן להפיק תוכנית שנתית כיוון שפרופיל הילד/ה שמור למקצוע שונה מהתפקיד שלך בארגון. יש לעדכן את התפקיד הארגוני או את פרופיל הילד/ה בהתאם.",
  },
  organization_profile_incomplete: {
    title: "נדרש להשלים את הפרופיל המקצועי",
    message: "יש להשלים פרופיל מקצועי ארגוני מלא התואם לתפקיד הנוכחי לפני הפקת התוכנית.",
  },
  approved_goal_required: {
    title: "נדרשת מטרה מקצועית מאושרת",
    message: "נדרשת לפחות מטרה פעילה ומאושרת אחת המשויכת למקצוע שלך.",
  },
  approved_goal_unusable: {
    title: "לא נמצאה מטרה מתאימה",
    message: "לא נמצאה מטרה מקצועית מאושרת שניתן להשתמש בה לאחר הסרת פרטים מזהים.",
  },
};
const SAFE_ANNUAL_WORK_PLAN_ERROR_CODES = new Set(Object.keys(ANNUAL_WORK_PLAN_ERROR_COPY));
const PRE_LLM_DATA_ERROR_CODES = new Set([
  "session_evidence_unavailable",
  "session_count_unavailable",
  "session_lookup_unavailable",
  "adaptive_evidence_unavailable",
  "organization_session_evidence_unavailable",
  "organization_session_count_unavailable",
  "organization_session_evidence_incomplete",
  "organization_adaptive_evidence_unavailable",
]);
const GENERAL_JOB_ERROR_COPY: Record<string, { title: string; message: string }> = {
  child_profile_incomplete: {
    title: "נדרש להשלים את פרופיל הילד/ה",
    message: "חסרים פרטי חובה בפרופיל הילד/ה. יש להשלים את פרטי התיק ולהפעיל מחדש.",
  },
  profile_profession_mismatch: {
    title: "נדרשת התאמת מקצוע בפרופיל",
    message: "פרופיל הילד/ה שמור תחת מקצוע שונה מהמקצוע המוגדר בפרופיל שלך. יש לבדוק את הגדרת המקצוע בתיק ובפרופיל.",
  },
  unsupported_profession: {
    title: "לא זוהה מקצוע נתמך",
    message: "לא זוהה מקצוע נתמך בפרופיל האישי או בתיק. יש לבדוק את הגדרת המקצוע לפני הפעלה מחדש.",
  },
  exhausted: {
    title: "מכסת היצירה מוצתה",
    message: "מכסת היצירה מוצתה. יש לבדוק את המכסה או לנסות שוב לאחר התחדשותה.",
  },
  progress_check_requires_three_sessions: {
    title: "חסרים מפגשים מתועדים",
    message: "יש לתעד לפחות שלושה מפגשים בתיק לפני הפקת ניתוח התקדמות.",
  },
  summary_requires_documented_session: {
    title: "חסר מפגש מתועד",
    message: "יש לתעד לפחות מפגש אחד בתיק לפני הפקת סיכום טיפול.",
  },
  session_count_unavailable: {
    title: "תקלה זמנית באימות המפגשים",
    message: "אירעה תקלה זמנית באימות מספר המפגשים. אפשר לנסות שוב כעת.",
  },
  organization_session_count_unavailable: {
    title: "תקלה זמנית באימות המפגשים",
    message: "אירעה תקלה זמנית באימות מספר המפגשים הארגוניים. אפשר לנסות שוב כעת.",
  },
  session_preparation_unavailable: {
    title: "תקלה זמנית בהכנת המפגש",
    message: "אירעה תקלה זמנית בהפקת הכנת המפגש. אפשר לנסות שוב כעת.",
  },
  restart_requires_retry: {
    title: "התהליך הופסק עקב אתחול זמני",
    message: "התהליך הופסק עקב אתחול זמני של השרת. אפשר לנסות שוב מאותו מידע.",
  },
};
const ALLOWED_SMART_CONTENT_FIELDS = [
  "type",
  "profession",
  "therapistNotes",
  "goalBank",
  "force",
  "customTemplateContent",
  "approvedGoals",
  "initialObservation",
  "period",
  "sessionDate",
  "therapistInstruction",
  "automatic",
  "targetGoalId",
  "noGoalSelected",
  "quickThemeInterest",
  "difficultyScaffoldingLevel",
  "sessionId",
  "sessionDraft",
  "clinicalData",
  "goalDescription",
  "relevantSessionIds",
] as const;
const NON_RETRYABLE_JOB_ERROR_CODES = new Set([
  "child_profile_incomplete",
  "child_age_invalid",
  "profile_profession_mismatch",
  "unsupported_profession",
  "organization_profile_incomplete",
  "approved_goal_required",
  "approved_goal_unusable",
  "exhausted",
  "progress_check_requires_three_sessions",
  "summary_requires_documented_session",
]);
const RETRYABLE_JOB_ERROR_CODES = new Set([
  "session_count_unavailable",
  "organization_session_count_unavailable",
  "session_preparation_unavailable",
  "restart_requires_retry",
  "background_route_failed",
  "background_worker_failed",
  "provider_unavailable",
  "session_evidence_unavailable",
  "session_lookup_unavailable",
  "profile_lookup_unavailable",
  "db_unavailable",
]);
const RETRYABLE_HTTP_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

export function isRetryableJobFailure(httpStatus: unknown, errorCode: unknown): boolean {
  if (typeof errorCode === "string" && NON_RETRYABLE_JOB_ERROR_CODES.has(errorCode)) return false;
  if ([400, 401, 403, 404, 422].includes(Number(httpStatus))) return false;
  if (typeof errorCode === "string" && RETRYABLE_JOB_ERROR_CODES.has(errorCode)) return true;
  return RETRYABLE_HTTP_STATUSES.has(Number(httpStatus));
}

function recordInput(metadata: Record<string, unknown>): Record<string, unknown> {
  const value = metadata.input;
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...metadata, ...(value as Record<string, unknown>) }
    : metadata;
}

function pickFields(source: Record<string, unknown>, keys: readonly string[]) {
  return Object.fromEntries(keys.flatMap((key) =>
    Object.hasOwn(source, key) && source[key] !== undefined ? [[key, source[key]]] : [],
  ));
}

function safeJobErrorCode(taskType: string, value: unknown): value is string {
  if (typeof value !== "string" || !/^[a-z0-9_-]{1,80}$/i.test(value)) return false;
  if (taskType !== "annual_work_plan") return true;
  return (
    SAFE_ANNUAL_WORK_PLAN_ERROR_CODES.has(value)
    || NON_RETRYABLE_JOB_ERROR_CODES.has(value)
    || RETRYABLE_JOB_ERROR_CODES.has(value)
    || PRE_LLM_DATA_ERROR_CODES.has(value)
    || /^http_\d{3}$/i.test(value)
  );
}

export function notificationCopy(
  taskType: string,
  success: boolean,
  errorCode?: string | null,
  usedFallback = false,
) {
  if (!success && errorCode) {
    if (taskType === "annual_work_plan") {
      const specificCopy = ANNUAL_WORK_PLAN_ERROR_COPY[errorCode];
      if (specificCopy) return specificCopy;
    }
    const generalCopy = GENERAL_JOB_ERROR_COPY[errorCode];
    if (generalCopy) return generalCopy;
  }
  const label = taskLabel(taskType);
  const masculine =
    taskType.includes("parent") ||
    taskType.includes("summary") ||
    taskType === "report";
  return success
    ? {
        title: `${label} ${masculine ? "מוכן" : "מוכנה"}`,
        message: usedFallback
          ? `הוכנה טיוטת גיבוי מובנית עבור ${label}. אפשר לצפות בה ולנסות שוב ב-AI מלא.`
          : `${label} ${masculine ? "מוכן" : "מוכנה"} לצפייה.`,
      }
    : { title: `לא ניתן להשלים ${label}`, message: "היצירה לא הושלמה. אפשר לנסות שוב מתוך התיק." };
}

function safeTargetRoute(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return null;
  return /^\/(?:child|organization)\/[a-z0-9-]+(?:\/child\/[a-z0-9-]+)?$/i.test(value)
    ? value
    : null;
}

function callerClient(authHeader: string) {
  return createClient(
    process.env.VITE_SUPABASE_URL ?? "",
    process.env.VITE_SUPABASE_ANON_KEY ?? "",
    {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
}

function adminClient() {
  const url = process.env.VITE_SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!url || !key) throw new Error("service_unavailable");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function cleanId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return /^[0-9a-f-]{16,64}$/i.test(trimmed) ? trimmed : null;
}

function normalizeSuggestedGoalEdits(
  value: unknown,
  selectedIds: string[],
): Record<string, string> | null {
  if (value === undefined) return {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > 6) return null;
  const edits: Record<string, string> = {};
  for (const [rawId, rawDescription] of entries) {
    const id = cleanId(rawId);
    if (
      !id
      || !selectedIds.includes(id)
      || typeof rawDescription !== "string"
      || !rawDescription.trim()
      || rawDescription.length > 500
    ) return null;
    edits[id] = rawDescription.trim();
  }
  return edits;
}

async function withDedupeLock<T>(key: string, work: () => Promise<T>): Promise<T> {
  const previous = dedupeLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => { release = resolve; });
  dedupeLocks.set(key, current);
  await previous;
  try {
    return await work();
  } finally {
    release();
    if (dedupeLocks.get(key) === current) dedupeLocks.delete(key);
  }
}

function safeMetadata(input: StartInput, organizationId: string | null) {
  const common: Record<string, unknown> = {
    type: input.operation,
    operation: input.operation,
    childId: input.childId,
    scope: organizationId ? "organization" : "private",
    targetRoute: organizationId
      ? `/organization/${encodeURIComponent(organizationId)}/child/${encodeURIComponent(input.childId)}`
      : `/child/${encodeURIComponent(input.childId)}`,
  };
  const copyKeys = [
    "cycleId",
    "stepId",
    "sessionDate",
    "estimatedSessions",
    "profileId",
    "schoolYear",
    "period",
    "forceRegenerate",
    "force",
    "automatic",
    "noGoalSelected",
    "quickThemeInterest",
    "difficultyScaffoldingLevel",
    "type",
    "profession",
    "targetGoalId",
    "sessionId",
    "replaceBasicDraft",
  ];
  for (const key of copyKeys) {
    const value = input.input[key];
    if (
      (key.endsWith("Id") || key === "type" || key === "profession" || key === "period" || key === "schoolYear" || key === "sessionDate" || key === "quickThemeInterest" || key === "difficultyScaffoldingLevel")
      && typeof value === "string"
      && value.length <= 120
    ) {
      common[key] = value;
    } else if (key === "estimatedSessions" && typeof value === "number" && Number.isFinite(value)) {
      common[key] = value;
    } else if ((key === "forceRegenerate" || key === "replaceBasicDraft" || key === "force" || key === "automatic" || key === "noGoalSelected") && typeof value === "boolean") {
      common[key] = value;
    }
  }
  for (const key of ["goalIds", "suggestedGoalIds"]) {
    const value = input.input[key];
    if (Array.isArray(value)) {
      common[key] = value
        .map(cleanId)
        .filter((id): id is string => Boolean(id))
        .slice(0, 15);
    }
  }
  const suggestedGoalIds = Array.isArray(input.input.suggestedGoalIds)
    ? input.input.suggestedGoalIds.map(cleanId).filter((id): id is string => Boolean(id)).slice(0, 6)
    : [];
  const suggestedGoalEdits = normalizeSuggestedGoalEdits(
    input.input.suggestedGoalEdits,
    suggestedGoalIds,
  );
  if (suggestedGoalEdits && Object.keys(suggestedGoalEdits).length) {
    common.suggestedGoalEdits = suggestedGoalEdits;
  }
  if (organizationId) common.organizationId = organizationId;
  return common;
}

function resolveOperation(
  operation: unknown,
  childId: string,
  rawInput: unknown,
  organizationId: string | null,
): JobRoute | null {
  if (!rawInput || typeof rawInput !== "object" || Array.isArray(rawInput)) return null;
  const input = rawInput as Record<string, unknown>;
  if (operation === "annual_work_plan" && !organizationId) {
    if (input.replaceBasicDraft !== undefined && typeof input.replaceBasicDraft !== "boolean") return null;
    if (
      input.estimatedSessions !== undefined
      && (!Number.isInteger(input.estimatedSessions)
        || Number(input.estimatedSessions) < 1
        || Number(input.estimatedSessions) > 250)
    ) return null;
    const annualInput = pickFields(input, ["estimatedSessions", "replaceBasicDraft"]);
    return {
      taskType: "annual_work_plan",
      scope: "private",
      route: "/annual-work-plans/generate",
      targetRoute: (id) => `/child/${encodeURIComponent(id)}`,
      input: { ...annualInput, childId },
    };
  }
  if (operation === "annual_work_plan" && organizationId) {
    if (input.replaceBasicDraft !== undefined && typeof input.replaceBasicDraft !== "boolean") return null;
    if (
      input.estimatedSessions !== undefined
      && (!Number.isInteger(input.estimatedSessions)
        || Number(input.estimatedSessions) < 1
        || Number(input.estimatedSessions) > 250)
    ) return null;
    return {
      taskType: "annual_work_plan",
      scope: "organization",
      route: "/annual-work-plans/generate",
      targetRoute: (id) => `/organization/${encodeURIComponent(organizationId)}/child/${encodeURIComponent(id)}`,
      input: { ...pickFields(input, ["estimatedSessions", "replaceBasicDraft"]), childId },
    };
  }
  if (operation === "adaptive_session_preparation") {
    const cycleId = cleanId(input.cycleId);
    const stepId = cleanId(input.stepId);
    if (!cycleId || !stepId || typeof input.sessionDate !== "string") return null;
    return {
      taskType: "adaptive_session_preparation",
      scope: organizationId ? "organization" : "private",
      route: `/adaptive-session-cycles/${encodeURIComponent(cycleId)}/prepare-next`,
      targetRoute: (id) => organizationId
        ? `/organization/${encodeURIComponent(organizationId)}/child/${encodeURIComponent(id)}`
        : `/child/${encodeURIComponent(id)}`,
      input: { cycleId, stepId, sessionDate: input.sessionDate, forceRegenerate: input.forceRegenerate === true },
    };
  }
  if (operation === "smart_content" && !organizationId) {
    const type = typeof input.type === "string" ? input.type : "";
    if (!LONG_SMART_CONTENT_TYPES.has(type) || type === "session_note_improvement") return null;
    return {
      taskType: type,
      scope: "private",
      route: "/generate-smart-content",
      targetRoute: (id) => `/child/${encodeURIComponent(id)}`,
      input: { ...pickFields(input, ALLOWED_SMART_CONTENT_FIELDS), childId, async: false },
    };
  }
  if (operation === "organization_iep_draft" && organizationId) {
    const profileId = cleanId(input.profileId);
    if (!profileId || typeof input.schoolYear !== "string" || typeof input.period !== "string") return null;
    const suggestedGoalIds = Array.isArray(input.suggestedGoalIds)
      ? input.suggestedGoalIds.map(cleanId).filter((id): id is string => Boolean(id)).slice(0, 6)
      : [];
    const suggestedGoalEdits = normalizeSuggestedGoalEdits(input.suggestedGoalEdits, suggestedGoalIds);
    if (!suggestedGoalEdits) return null;
    return {
      taskType: "organization_iep_draft",
      scope: "organization",
      route: `/school-clinic/children/${encodeURIComponent(childId)}/ieps/draft`,
      targetRoute: (id) => `/organization/${encodeURIComponent(organizationId)}/child/${encodeURIComponent(id)}`,
      input: {
        profileId,
        schoolYear: input.schoolYear,
        period: input.period,
        goalIds: Array.isArray(input.goalIds) ? input.goalIds.map(cleanId).filter(Boolean).slice(0, 15) : [],
        suggestedGoalIds: Array.isArray(input.suggestedGoalIds)
          ? input.suggestedGoalIds.map(cleanId).filter(Boolean).slice(0, 6)
          : [],
        suggestedGoalEdits,
      },
    };
  }
  if (operation === "organization_report" && organizationId) {
    const type = input.type;
    if (type !== "summary" && type !== "parent_snapshot") return null;
    return {
      taskType: type === "parent_snapshot" ? "organization_parent_update" : "organization_treatment_summary",
      scope: "organization",
      route: `/school-clinic/children/${encodeURIComponent(childId)}/reports`,
      targetRoute: (id) => `/organization/${encodeURIComponent(organizationId)}/child/${encodeURIComponent(id)}`,
      input: { type },
    };
  }
  return null;
}

function apiOrigin() {
  const port = Number(process.env.PORT || 8080);
  return `http://127.0.0.1:${port}/api`;
}

function modelForAiTask(taskType: string): string {
  return taskType === "annual_work_plan" || taskType === "organization_iep_draft"
    ? getOpenAIQualityModel()
    : getOpenAIFastModel();
}

async function makeNotification(input: {
  therapistId: string;
  jobId: string;
  childId: string;
  organizationScoped: boolean;
  taskType: string;
  targetRoute: string;
  success: boolean;
  errorCode?: string;
  usedFallback?: boolean;
}) {
  const { title, message } = notificationCopy(
    input.taskType,
    input.success,
    input.errorCode,
    input.usedFallback === true,
  );
  const { error } = await adminClient().from("generation_notifications").insert({
    therapist_id: input.therapistId,
    job_id: input.jobId,
    child_id: input.organizationScoped ? null : input.childId,
    kind: input.success ? "ready" : "error",
    title,
    message,
    href: input.targetRoute,
    is_read: false,
  });
  if (error) throw error;
}

export function buildCompletionEmail(targetRoute: string) {
  return buildGenericAiJobCompletionEmail(targetRoute);
}

async function sendCompletionEmail(input: {
  jobId: string;
  therapistId: string;
  email: string | undefined;
  targetRoute: string;
}) {
  if (!input.email || !process.env.MAIL_FROM || process.env.NODE_ENV === "test") return;
  if (emailSentInProcess.has(input.jobId)) return;
  emailSentInProcess.add(input.jobId);
  const sent = await sendGenericAiJobCompletionEmail({
    ...input,
    recipientUserId: input.therapistId,
  });
  if (!sent) emailSentInProcess.delete(input.jobId);
}

async function scheduleCompletionEmail(input: {
  jobId: string;
  therapistId: string;
  email: string | undefined;
  childId: string;
  targetRoute: string;
  elapsedMs: number;
  secureDocumentDeliveryQueued: boolean;
}) {
  if (input.secureDocumentDeliveryQueued) return;
  if (input.elapsedMs >= LONG_JOB_EMAIL_THRESHOLD_MS) {
    await sendCompletionEmail(input);
    return;
  }
  const timer = setTimeout(async () => {
    emailTimers.delete(input.jobId);
    if (!input.email || process.env.NODE_ENV === "test") return;
    const { data } = await adminClient()
      .from("generation_notifications")
      .select("is_read")
      .eq("job_id", input.jobId)
      .eq("therapist_id", input.therapistId)
      .maybeSingle();
    if (data && data.is_read !== true) {
      await sendCompletionEmail(input);
    }
  }, EMAIL_DELAY_MS);
  timer.unref?.();
  emailTimers.set(input.jobId, timer);
}

async function runDetached(input: {
  jobId: string;
  userId: string;
  email?: string;
  childId: string;
  route: JobRoute;
  authHeader: string;
  organizationId: string | null;
}) {
  const startedAt = Date.now();
  const targetRoute = input.route.targetRoute(input.childId);
  await adminClient().from("ai_generation_jobs").update({
    status: "running",
    stage: "running",
    started_at: new Date().toISOString(),
  }).eq("id", input.jobId);

  let status = "completed";
  let errorCode: string | undefined;
  let statusCode: number | undefined;
  let retryable: boolean | null = null;
  let secureDocumentDeliveryQueued = false;
  let usedFallback = false;
  try {
    const response = await fetch(`${apiOrigin()}${input.route.route}`, {
      method: "POST",
      headers: {
        Authorization: input.authHeader,
        "Content-Type": "application/json",
        "x-stepup-background-job-id": input.jobId,
        ...(input.organizationId ? { "x-organization-id": input.organizationId } : {}),
      },
      body: JSON.stringify(input.route.input),
      signal: AbortSignal.timeout(12 * 60_000),
    });
    statusCode = response.status;
    if (!response.ok) {
      status = "failed";
      try {
        const payload = await response.json() as { code?: unknown };
        if (safeJobErrorCode(input.route.taskType, payload?.code)) {
          errorCode = payload.code;
        }
      } catch {
        // Avoid reading or logging provider / clinical response content.
      }
      errorCode ||= `http_${response.status}`;
    } else {
      try {
        const payload = await response.json() as {
          secureDocumentDeliveryQueued?: unknown;
          usedFallback?: unknown;
          reason?: unknown;
        };
        secureDocumentDeliveryQueued = payload.secureDocumentDeliveryQueued === true;
        usedFallback = payload.usedFallback === true || payload.reason === "deterministic_fallback";
        if (usedFallback && input.route.route === "/generate-smart-content") {
          await recordAiGenerationFailureAlert({
            taskType: input.route.taskType,
            route: input.route.route,
            model: modelForAiTask(input.route.taskType),
            statusCode: 200,
            errorCode: "deterministic_fallback",
            usedFallback: true,
          });
        }
      } catch {
        // If no explicit delivery confirmation is returned, keep the generic
        // completion email as a fallback.
      }
    }
  } catch {
    status = "failed";
    errorCode = "background_route_failed";
    statusCode = 503;
  }
  if (status === "failed") {
    const failureCode = errorCode || "background_route_failed";
    retryable = isRetryableJobFailure(statusCode, failureCode);
    if (statusCode !== undefined && statusCode >= 500) {
      await recordAiGenerationFailureAlert({
        taskType: input.route.taskType,
        route: input.route.route,
        model: PRE_LLM_DATA_ERROR_CODES.has(failureCode)
          ? null
          : modelForAiTask(input.route.taskType),
        statusCode,
        errorCode: failureCode,
        usedFallback: false,
      });
    }
  }

  const finishedAt = new Date().toISOString();
  await adminClient().from("ai_generation_jobs").update({
    status: status === "completed" ? "done" : "error",
    stage: status === "completed" ? "done" : "error",
    error_code: status === "failed" ? errorCode : null,
    error_message: null,
    result: {
      status,
      targetRoute,
      errorCode: errorCode ?? null,
      httpStatus: statusCode ?? null,
      httpStatusCode: statusCode ?? null,
      retryable,
      secureDocumentDeliveryQueued,
      usedFallback,
      ...(usedFallback ? { fallbackReason: "deterministic_fallback" } : {}),
    },
    finished_at: finishedAt,
  }).eq("id", input.jobId);
  await makeNotification({
    therapistId: input.userId,
    jobId: input.jobId,
    childId: input.childId,
    organizationScoped: Boolean(input.organizationId),
    taskType: input.route.taskType,
    targetRoute,
    success: status === "completed",
    errorCode,
    usedFallback,
  });
  if (status === "completed") {
    await scheduleCompletionEmail({
      jobId: input.jobId,
      therapistId: input.userId,
      email: input.email,
      childId: input.childId,
      targetRoute,
      elapsedMs: Date.now() - startedAt,
      secureDocumentDeliveryQueued,
    });
  }
}

async function authenticate(req: Request, res: Response) {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    res.status(401).json({ error: "Unauthorized" });
    return null;
  }
  const caller = callerClient(authHeader);
  const { data: { user }, error } = await caller.auth.getUser();
  if (error || !user) {
    res.status(401).json({ error: "Invalid session" });
    return null;
  }
  const entitlement = await checkSubscriptionAccess(caller, user.id);
  if (!entitlement.allowed) {
    res.status(entitlement.status).json(entitlement.payload);
    return null;
  }
  return { authHeader, caller, user };
}

function bearerTokenExpiresAt(authHeader: string): number | null {
  const match = /^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(
    authHeader.trim(),
  );
  if (!match) return null;
  try {
    const payloadText = Buffer.from(match[1].split(".")[1], "base64url").toString("utf8");
    const payload: unknown = JSON.parse(payloadText);
    if (
      !payload ||
      typeof payload !== "object" ||
      !("exp" in payload) ||
      typeof payload.exp !== "number" ||
      !Number.isFinite(payload.exp)
    ) {
      return null;
    }
    return payload.exp;
  } catch {
    return null;
  }
}

function isBearerTokenExpiringSoon(authHeader: string, nowMs = Date.now()): boolean {
  const expiresAt = bearerTokenExpiresAt(authHeader);
  return expiresAt !== null && expiresAt - nowMs / 1000 < 90;
}

async function canReadJob(caller: any, userId: string, job: any): Promise<boolean> {
  if (!job || job.therapist_id !== userId) return false;
  const metadata = job.request || {};
  const childId = cleanId(job.child_id || metadata.childId);
  if (!childId) return false;
  if (metadata.scope === "organization" && cleanId(metadata.organizationId)) {
    const organizationId = metadata.organizationId;
    const [membership, assignment] = await Promise.all([
      caller.from("organization_memberships").select("organization_id")
        .eq("user_id", userId).eq("organization_id", organizationId).eq("status", "approved").maybeSingle(),
      caller.from("school_clinic_child_assignments").select("therapist_id")
        .eq("organization_id", organizationId).eq("child_id", childId)
        .eq("therapist_id", userId).eq("status", "פעילה").maybeSingle(),
    ]);
    return Boolean(membership.data || assignment.data);
  }
  const { data } = await caller.from("children").select("id").eq("id", childId).maybeSingle();
  return Boolean(data);
}

function publicJob(job: any, notification?: any) {
  const metadata = job.request || {};
  const status =
    job.status === "done" ? "completed" :
    job.status === "error" ? "failed" : job.status;
  return {
    jobId: job.id,
    therapistId: job.therapist_id,
    childId: job.child_id || cleanId(metadata.childId),
    taskType: job.type,
    status,
    targetRoute: metadata.targetRoute || null,
    errorCode: safeJobErrorCode(String(job.type || ""), job.error_code) ? job.error_code : null,
    httpStatus: Number.isInteger(job.result?.httpStatus)
      ? job.result.httpStatus
      : Number.isInteger(job.result?.httpStatusCode) ? job.result.httpStatusCode : null,
    retryable: typeof job.result?.retryable === "boolean"
      ? job.result.retryable
      : isRetryableJobFailure(
          job.result?.httpStatus ?? job.result?.httpStatusCode,
          job.error_code,
        ),
    usedFallback: job.status === "done" && job.result?.usedFallback === true,
    createdAt: job.created_at,
    completedAt: job.finished_at,
    isRead: notification?.is_read === true,
    readAt: null,
  };
}

router.post("/ai-jobs/start", async (req, res) => {
  const auth = await authenticate(req, res);
  if (!auth) return;
  if (isBearerTokenExpiringSoon(auth.authHeader)) {
    res.status(401).json({
      error: "token_expiring_soon",
      retryable: true,
      message: "תוקף החיבור עומד לפוג, מרענן חיבור...",
    });
    return;
  }
  const childId = cleanId(req.body?.childId);
  const organizationId = cleanId(req.header("x-organization-id"));
  const route = childId
    ? resolveOperation(req.body?.operation, childId, req.body?.input, organizationId)
    : null;
  if (!childId || !route) {
    res.status(400).json({ error: "פרטי משימת ה-AI אינם תקינים", code: "invalid_ai_job" });
    return;
  }
  if (req.body?.operation === "annual_work_plan" && organizationId) {
    const organizationAuth = await authenticateOrganization(req, res);
    if (!organizationAuth) return;
    if (
      organizationAuth.organizationId !== organizationId
      || !(await hasDocumentingChildAssignment(organizationAuth, childId, auth.user.id))
    ) {
      res.status(403).json({ error: "יצירת תוכנית שנתית זמינה למטפל/ת עם שיוך פעיל והרשאת תיעוד." });
      return;
    }
  }
  if (req.body?.operation === "organization_iep_draft" && organizationId) {
    const organizationAuth = await authenticateOrganization(req, res);
    if (!organizationAuth) return;
    if (
      organizationAuth.organizationId !== organizationId
      || !(await hasDocumentingChildAssignment(organizationAuth, childId, auth.user.id))
    ) {
      res.status(403).json({ error: "יצירת טיוטת תל״א זמינה למטפל/ת עם שיוך פעיל והרשאת תיעוד." });
      return;
    }
  }

  const scopeKey = organizationId ? `organization:${organizationId}` : "private";
  const dedupeKey = `${auth.user.id}:${scopeKey}:${childId}:${route.taskType}`;
  const accepted = await withDedupeLock(dedupeKey, async () => {
    const admin = adminClient();
    const { data: activeJobs, error: activeError } = await admin.from("ai_generation_jobs")
      .select("id, status, stage, created_at")
      .eq("dedupe_key", dedupeKey)
      .in("status", ["queued", "running"])
      .order("created_at", { ascending: false })
      .limit(1);
    if (activeError) {
      return { status: 503, body: { error: "לא ניתן לבדוק כרגע משימות פעילות.", code: "job_lookup_failed" } };
    }
    if (activeJobs?.[0]) {
      return {
        status: 202,
        body: { jobId: activeJobs[0].id, status: activeJobs[0].status, reused: true },
      };
    }

    const jobId = randomUUID();
    const metadata = safeMetadata({
      operation: req.body.operation,
      childId,
      input: route.input,
    }, organizationId);
    const { error: insertError } = await admin.from("ai_generation_jobs").insert({
      id: jobId,
      therapist_id: auth.user.id,
      // Organization child IDs belong to school_clinic_children, not children.
      // The scoped ID remains in sanitized request metadata instead.
      child_id: organizationId ? null : childId,
      type: route.taskType,
      dedupe_key: dedupeKey,
      request: metadata,
      status: "queued",
      stage: "queued",
      attempt_count: 0,
      max_attempts: 1,
    });
    if (insertError) {
      return { status: 503, body: { error: "לא ניתן לשמור כרגע את המשימה.", code: "job_persist_failed" } };
    }

    void runDetached({
      jobId,
      userId: auth.user.id,
      email: auth.user.email,
      childId,
      route,
      authHeader: auth.authHeader,
      organizationId,
    }).catch(async () => {
      try {
        await adminClient().from("ai_generation_jobs").update({
          status: "error",
          stage: "error",
          error_code: "background_worker_failed",
          error_message: null,
          result: {
            status: "failed",
            targetRoute: metadata.targetRoute,
            errorCode: "background_worker_failed",
            httpStatus: 503,
            retryable: true,
          },
          finished_at: new Date().toISOString(),
        }).eq("id", jobId);
        await makeNotification({
          therapistId: auth.user.id,
          jobId,
          childId,
          organizationScoped: Boolean(organizationId),
          taskType: route.taskType,
          targetRoute: String(metadata.targetRoute),
          success: false,
          errorCode: "background_worker_failed",
        });
      } catch {
        // No request or generation content is logged or persisted here.
      }
      try {
        await recordAiGenerationFailureAlert({
          taskType: route.taskType,
          route: route.route,
          model: modelForAiTask(route.taskType),
          statusCode: 503,
          errorCode: "background_worker_failed",
          usedFallback: false,
        });
      } catch {
        // Alert delivery must not make the detached worker rejection observable.
      }
    });
    return { status: 202, body: { jobId, status: "queued", reused: false } };
  });
  res.status(accepted.status).json(accepted.body);
});

router.post("/ai-jobs/:jobId/retry", async (req, res) => {
  const auth = await authenticate(req, res);
  if (!auth) return;
  const { data: job } = await adminClient().from("ai_generation_jobs").select("*")
    .eq("id", req.params.jobId).eq("therapist_id", auth.user.id).maybeSingle();
  if (!job || !await canReadJob(auth.caller, auth.user.id, job)) {
    res.status(404).json({ error: "job_not_found" });
    return;
  }
  const isFallbackCompletion = job.status === "done" && job.result?.usedFallback === true;
  if (job.status !== "error" && !isFallbackCompletion) {
    res.status(202).json({ jobId: job.id, status: job.status, reused: true });
    return;
  }
  const metadata = job.request || {};
  const operation = metadata.operation;
  const sourceInput = recordInput(metadata);
  const childId = job.child_id || cleanId(metadata.childId);
  const oldHttpStatus = job.result?.httpStatus ?? job.result?.httpStatusCode;
  const retryable = isFallbackCompletion || (typeof job.result?.retryable === "boolean"
    ? job.result.retryable
    : isRetryableJobFailure(oldHttpStatus, job.error_code));
  if (!retryable) {
    res.status(409).json({
      error: "הכשל דורש תיקון פרטים או הרשאות לפני הפעלה מחדש.",
      code: "job_not_retryable",
      retryable: false,
    });
    return;
  }
  if (!childId) {
    res.status(409).json({ error: "לא ניתן לאמת את התיק להפעלה מחדש.", code: "retry_input_unavailable" });
    return;
  }
  let retryInput: Record<string, unknown> = sourceInput;
  if (operation === "annual_work_plan") {
    retryInput = { ...pickFields(sourceInput, ["estimatedSessions", "replaceBasicDraft"]), childId };
  } else if (operation === "smart_content") {
    retryInput = {
      ...pickFields(sourceInput, ALLOWED_SMART_CONTENT_FIELDS),
      childId,
    };
  } else if (operation === "organization_iep_draft") {
    retryInput = pickFields(sourceInput, [
      "profileId",
      "schoolYear",
      "period",
      "goalIds",
      "suggestedGoalIds",
    ]);
  } else if (operation === "adaptive_session_preparation") {
    retryInput = pickFields(sourceInput, ["cycleId", "stepId", "sessionDate", "forceRegenerate"]);
  } else if (operation === "organization_report") {
    retryInput = pickFields(sourceInput, ["type"]);
  }
  const response = await fetch(`${apiOrigin()}/ai-jobs/start`, {
    method: "POST",
    headers: {
      Authorization: auth.authHeader,
      "Content-Type": "application/json",
      ...(cleanId(metadata.organizationId)
        ? { "x-organization-id": String(metadata.organizationId) }
        : {}),
    },
    body: JSON.stringify({
      operation: metadata.operation,
      childId,
      input: retryInput,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    void recordSystemAlert({
      category: "api",
      route: "/api/ai-jobs/:jobId/retry",
      statusCode: 503,
      errorCode: "retry_start_failed",
    });
    res.status(503).json({ error: "לא ניתן להתחיל ניסיון נוסף כרגע.", code: "retry_start_failed" });
    return;
  }
  const payload = await response.json();
  res.status(202).json(payload);
});

router.get("/ai-jobs/recent", async (req, res) => {
  const auth = await authenticate(req, res);
  if (!auth) return;
  try {
    const admin = adminClient();
    const [{ data: jobs, error: jobsError }, { data: notifications, error: notificationError }] =
      await Promise.all([
        admin.from("ai_generation_jobs").select("*").eq("therapist_id", auth.user.id)
          .order("created_at", { ascending: false }).limit(30),
        admin.from("generation_notifications").select("*").eq("therapist_id", auth.user.id)
          .order("created_at", { ascending: false }).limit(30),
      ]);
    if (jobsError || notificationError) {
      res.status(503).json({ error: "לא ניתן לטעון כרגע את ההתראות.", code: "notifications_unavailable" });
      return;
    }
    const notificationByJob = new Map((notifications || []).map((item: any) => [item.job_id, item]));
    const jobById = new Map((jobs || []).map((job: any) => [job.id, job]));
    const accessible = [];
    for (const job of jobs || []) {
      if (await canReadJob(auth.caller, auth.user.id, job)) {
        accessible.push(publicJob(job, notificationByJob.get(job.id)));
      }
    }
    const accessibleJobs = new Set(accessible.map((job) => job.jobId));
    const safeNotifications = (notifications || []).filter((item: any) =>
      !item.job_id || accessibleJobs.has(item.job_id),
    ).map((item: any) => {
      const job = jobById.get(item.job_id);
      const errorCode = job && safeJobErrorCode(String(job.type || ""), job.error_code)
        ? job.error_code
        : null;
      const publicJobData = job ? publicJob(job) : null;
      const copy = notificationCopy(
        String(job?.type || "ai_generation"),
        item.kind === "ready",
        errorCode,
        publicJobData?.usedFallback === true,
      );
      return {
        id: item.id,
        jobId: item.job_id,
        kind: item.kind,
        errorCode,
        httpStatus: publicJobData?.httpStatus ?? null,
        retryable: publicJobData?.retryable ?? null,
        usedFallback: publicJobData?.usedFallback === true,
        title: copy.title,
        message: copy.message,
        targetRoute: safeTargetRoute(job?.request?.targetRoute),
        isRead: item.is_read === true,
        createdAt: item.created_at,
      };
    });
    res.json({
      jobs: accessible,
      notifications: safeNotifications,
      unreadCount: safeNotifications.filter((item: any) => !item.isRead).length,
    });
  } catch {
    res.status(503).json({ error: "לא ניתן לאמת כרגע את הרשאות המשימות.", code: "job_authorization_unavailable" });
  }
});

router.get("/ai-jobs/:jobId", async (req, res) => {
  const auth = await authenticate(req, res);
  if (!auth) return;
  const { data: job, error } = await adminClient().from("ai_generation_jobs")
    .select("*").eq("id", req.params.jobId).maybeSingle();
  if (error || !job || !await canReadJob(auth.caller, auth.user.id, job)) {
    res.status(404).json({ error: "job_not_found" });
    return;
  }
  const { data: notification } = await adminClient().from("generation_notifications")
    .select("is_read, created_at").eq("job_id", job.id).eq("therapist_id", auth.user.id).maybeSingle();
  res.json(publicJob(job, notification));
});

router.post("/ai-jobs/:jobId/mark-read", async (req, res) => {
  const auth = await authenticate(req, res);
  if (!auth) return;
  const admin = adminClient();
  const { data: job } = await admin.from("ai_generation_jobs").select("*")
    .eq("id", req.params.jobId).eq("therapist_id", auth.user.id).maybeSingle();
  if (!job || !await canReadJob(auth.caller, auth.user.id, job)) {
    res.status(404).json({ error: "job_not_found" });
    return;
  }
  await admin.from("generation_notifications").update({ is_read: true })
    .eq("job_id", job.id).eq("therapist_id", auth.user.id);
  const timer = emailTimers.get(job.id);
  if (timer) clearTimeout(timer);
  emailTimers.delete(job.id);
  res.json({ success: true });
});

router.post("/ai-jobs/mark-all-read", async (req, res) => {
  const auth = await authenticate(req, res);
  if (!auth) return;
  const admin = adminClient();
  const { data: unread } = await admin.from("generation_notifications")
    .select("job_id").eq("therapist_id", auth.user.id).eq("is_read", false);
  const { error } = await admin.from("generation_notifications")
    .update({ is_read: true }).eq("therapist_id", auth.user.id).eq("is_read", false);
  if (error) {
    res.status(503).json({ error: "לא ניתן לעדכן כרגע את ההתראות.", code: "mark_read_failed" });
    return;
  }
  for (const row of unread || []) {
    if (!row.job_id) continue;
    const timer = emailTimers.get(row.job_id);
    if (timer) clearTimeout(timer);
    emailTimers.delete(row.job_id);
  }
  res.json({ success: true });
});

export default router;
