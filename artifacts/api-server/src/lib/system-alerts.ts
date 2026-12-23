import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { buildAdminEmailHtml } from "./admin-email-template";
import { isEmailDeliveryDisabled, sendEmailViaProvider } from "./email-delivery";
import { logger } from "./logger";

const DEDUPE_WINDOW_MS = 15 * 60_000;
const DEDUPE_MAX_ENTRIES = 1_000;
const ADMIN_RECIPIENT_CACHE_MS = 5 * 60_000;
const EXPECTED_ERROR_CODES = new Set([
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
  "exhausted",
  "progress_check_requires_three_sessions",
  "summary_requires_documented_session",
  "invalid_ai_job",
  "job_not_retryable",
]);
const ALERT_ERROR_CODES = new Set([
  "api_unhandled_error",
  "background_job_failed",
  "background_worker_failed",
  "db_connection_error",
  "deterministic_fallback",
  "ai_timeout",
  "client_ai_request_timeout",
  "invalid_model_output",
  "provider_rate_limited",
  "provider_unavailable",
  "react_boundary_error",
  "restart_requires_retry",
  "retry_start_failed",
  "system_failure",
]);
const CLIENT_ROUTE_SEGMENTS = new Set([
  "admin",
  "auth",
  "calendar",
  "child",
  "child-share",
  "dashboard",
  "document-download",
  "documents",
  "email-unsubscribe",
  "helpers",
  "home-practice",
  "install",
  "join",
  "messages",
  "organization",
  "organization-document-download",
  "organization-ecological-download",
  "organizations",
  "pricing",
  "privacy",
  "private-ecological",
  "private-shared-plans",
  "report-share",
  "session-preparation-docx-download",
  "settings",
  "shared-with-me",
  "sharing",
  "templates",
]);
const CLIENT_TASK_TYPES = new Set([
  "adaptive_session_preparation",
  "admin_email_draft",
  "annual_work_plan",
  "briefing",
  "goal_recommendations",
  "home_practice_suggestions",
  "initial_iep",
  "iep",
  "intervention_alert",
  "organization_ecological_iep",
  "organization_iep_draft",
  "organization_parent_conversation_draft",
  "organization_parent_update",
  "organization_treatment_summary",
  "parent_snapshot",
  "parent_update",
  "private_ecological_iep",
  "progress_check",
  "report",
  "session_note_improvement",
  "session_preparation",
  "summary",
]);

type SystemAlertCategory = "ai" | "api" | "client";
export type AiFallbackReasonCategory =
  | "empty_bank"
  | "empty_model_array"
  | "out_of_range_indices"
  | "unparseable_items";
export type AiFallbackDiagnostics = {
  bankSize: number;
  rawItemCount: number;
  validCount: number;
  fallbackReasonCategory: AiFallbackReasonCategory;
};
type AlertState = {
  createdAt: number;
  auditId: string | null;
  suppressedCount: number;
  fallbackEmailThresholdReached: boolean;
};

type AlertMetadata = {
  category: SystemAlertCategory;
  route: string;
  taskType?: string;
  model?: string | null;
  statusCode?: number | null;
  errorCode: string;
  usedFallback?: boolean;
  fallbackDiagnostics?: AiFallbackDiagnostics;
};

type AuditInsertResult = {
  data?: { id?: string } | null;
  error: unknown;
};
type AuditLogClient = {
  from: (table: "audit_log") => {
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        contains: (column: string, value: Record<string, unknown>) => {
          gte: (column: string, value: string) => {
            order: (column: string, options: { ascending: boolean }) => {
              limit: (count: number) => {
                maybeSingle: () => Promise<{
                  data?: { id?: string; created_at?: string; details?: unknown } | null;
                  error: unknown;
                }>;
              };
            };
          };
        };
      };
    };
    insert: (row: Record<string, unknown>) => {
      select: (columns: string) => {
        single: () => Promise<AuditInsertResult>;
      };
    };
    update: (row: Record<string, unknown>) => {
      eq: (column: string, value: string) => Promise<{ error: unknown }>;
    };
  };
};

const alertState = new Map<string, AlertState>();
const locks = new Map<string, Promise<void>>();
let cachedAuditClient: SupabaseClient | null = null;
let cachedRecipient: { email: string | null; expiresAt: number } | null = null;
const testEmailRateLimits = new Map<string, number>();

function supabaseAdmin(): SupabaseClient | null {
  if (cachedAuditClient) return cachedAuditClient;
  const url = process.env.VITE_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  cachedAuditClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedAuditClient;
}

function normalizeErrorCode(value: unknown): string {
  const normalized = typeof value === "string" && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(value)
    ? value.toLowerCase()
    : "";
  return ALERT_ERROR_CODES.has(normalized) ||
      EXPECTED_ERROR_CODES.has(normalized) ||
      normalized.startsWith("session_preparation_") ||
      /^provider_http_5\d\d$/.test(normalized)
    ? normalized
    : "system_failure";
}

function normalizeRoute(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/api/")) return "/api/unknown";
  const path = value.split(/[?#]/, 1)[0].slice(0, 180);
  return `/${path
    .split("/")
    .filter(Boolean)
    .map((segment) =>
      /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(segment)
        ? ":id"
        : /^[a-z0-9:_-]{1,60}$/i.test(segment)
          ? segment
          : ":segment",
    )
    .join("/")}`;
}

function safeTaskType(value: unknown): string | undefined {
  const normalized = typeof value === "string" && /^[a-z][a-z0-9_-]{0,79}$/i.test(value)
    ? value.toLowerCase()
    : "";
  return CLIENT_TASK_TYPES.has(normalized) ? normalized : undefined;
}

export function normalizeClientCrashRoute(value: unknown): string {
  if (value === "/" || value === "application page") return value;
  if (typeof value !== "string" || value.length > 180) return "application page";
  const segments = value.split(/[?#]/, 1)[0].split("/").filter(Boolean);
  const first = segments[0]?.toLowerCase();
  if (first === "child" && segments.length >= 2) return "/child/:id";
  if (first === "organization" && segments.length >= 3) {
    return "/organization/:id/child/:id";
  }
  return first && CLIENT_ROUTE_SEGMENTS.has(first) ? `/${first}` : "application page";
}

function safeModel(value: unknown): string | null | undefined {
  if (value === null) return null;
  return typeof value === "string" && /^[a-z0-9][a-z0-9._-]{0,63}$/i.test(value)
    ? value
    : undefined;
}

function safeStatus(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 100 && value <= 599
    ? value
    : null;
}

function isExpectedFailure(errorCode: string, statusCode: number | null): boolean {
  return EXPECTED_ERROR_CODES.has(errorCode) ||
    errorCode.startsWith("session_preparation_") ||
    (statusCode !== null && statusCode >= 400 && statusCode < 500);
}

function fingerprint(metadata: AlertMetadata): string {
  return createHash("sha256")
    .update([
      metadata.category,
      metadata.route,
      metadata.taskType ?? "",
      metadata.model ?? "",
      metadata.statusCode ?? "",
      metadata.errorCode,
      metadata.usedFallback === true ? "fallback" : "no-fallback",
      metadata.fallbackDiagnostics?.fallbackReasonCategory ?? "",
    ].join("|"))
    .digest("hex");
}

function isSoftFallback(metadata: AlertMetadata): boolean {
  return metadata.category === "ai" &&
    metadata.statusCode === 200 &&
    metadata.errorCode === "deterministic_fallback" &&
    metadata.usedFallback === true;
}

function safeCount(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= 100_000
    ? value
    : null;
}

function normalizeFallbackDiagnostics(
  metadata: AlertMetadata,
): AiFallbackDiagnostics | undefined {
  if (!isSoftFallback(metadata) || !metadata.fallbackDiagnostics) return undefined;
  const { bankSize, rawItemCount, validCount, fallbackReasonCategory } =
    metadata.fallbackDiagnostics;
  const safeBankSize = safeCount(bankSize);
  const safeRawItemCount = safeCount(rawItemCount);
  const safeValidCount = safeCount(validCount);
  const safeReason = new Set<AiFallbackReasonCategory>([
    "empty_bank",
    "empty_model_array",
    "out_of_range_indices",
    "unparseable_items",
  ]).has(fallbackReasonCategory)
    ? fallbackReasonCategory
    : null;
  if (
    safeBankSize === null ||
    safeRawItemCount === null ||
    safeValidCount === null ||
    !safeReason
  ) return undefined;
  return {
    bankSize: safeBankSize,
    rawItemCount: safeRawItemCount,
    validCount: safeValidCount,
    fallbackReasonCategory: safeReason,
  };
}

function auditDetails(
  metadata: AlertMetadata,
  key: string,
  suppressedCount: number,
  fallbackEmailThresholdReached: boolean,
): Record<string, unknown> {
  const diagnostics = metadata.fallbackDiagnostics;
  return {
    category: metadata.category,
    route: metadata.route,
    ...(metadata.taskType ? { task_type: metadata.taskType } : {}),
    ...(metadata.model !== undefined ? { model: metadata.model } : {}),
    status_code: metadata.statusCode,
    error_code: metadata.errorCode,
    used_fallback: metadata.usedFallback === true,
    ...(diagnostics
      ? {
          bank_size: diagnostics.bankSize,
          raw_item_count: diagnostics.rawItemCount,
          valid_count: diagnostics.validCount,
          fallback_reason_category: diagnostics.fallbackReasonCategory,
        }
      : {}),
    fingerprint: key,
    suppressed_count: suppressedCount,
    ...(isSoftFallback(metadata)
      ? { fallback_email_threshold_reached: fallbackEmailThresholdReached }
      : {}),
  };
}

async function withLock<T>(key: string, work: () => Promise<T>): Promise<T> {
  const previous = locks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => { release = resolve; });
  locks.set(key, current);
  await previous;
  try {
    return await work();
  } finally {
    release();
    if (locks.get(key) === current) locks.delete(key);
  }
}

function emailIsValid(value: unknown): value is string {
  return typeof value === "string" &&
    value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export async function resolveAdminAlertRecipient(admin: SupabaseClient): Promise<string | null> {
  const configured = process.env.ADMIN_ALERT_EMAIL?.trim();
  if (configured && emailIsValid(configured)) return configured.toLowerCase();
  const now = Date.now();
  if (cachedRecipient && cachedRecipient.expiresAt > now) return cachedRecipient.email;

  const { data: profiles, error } = await admin
    .from("profiles")
    .select("id, email")
    .eq("is_admin", true)
    .limit(25);
  if (error) throw error;
  for (const profile of profiles ?? []) {
    const profileEmail = emailIsValid(profile.email) ? profile.email.trim().toLowerCase() : "";
    if (!profileEmail || !profile.id) continue;
    const { data, error: authError } = await admin.auth.admin.getUserById(profile.id);
    if (authError) continue;
    const user = data?.user;
    if (
      user?.email &&
      emailIsValid(user.email) &&
      (user.email_confirmed_at || user.confirmed_at) &&
      !user.deleted_at &&
      (!user.banned_until || Date.parse(user.banned_until) <= now) &&
      user.email.trim().toLowerCase() === profileEmail
    ) {
      cachedRecipient = { email: profileEmail, expiresAt: now + ADMIN_RECIPIENT_CACHE_MS };
      return profileEmail;
    }
  }
  cachedRecipient = { email: null, expiresAt: now + ADMIN_RECIPIENT_CACHE_MS };
  return null;
}

function alertCopy(metadata: AlertMetadata, suppressedCount: number): { subject: string; body: string } {
  const softFallback = isSoftFallback(metadata);
  const categoryLabel =
    metadata.category === "ai" ? "שירות AI" :
      metadata.category === "client" ? "ממשק המשתמש" : "שירות API";
  const lines = [
    softFallback
      ? "המערכת עברה לגיבוי מובנה לאחר שלא התקבלה בחירת מטרות תקינה."
      : "זוהתה תקלה טכנית ב-StepUp.",
    "",
    `רכיב: ${categoryLabel}`,
    `נתיב: ${metadata.route}`,
    `קוד: ${metadata.errorCode}`,
    ...(metadata.statusCode ? [`קוד HTTP: ${metadata.statusCode}`] : []),
    ...(metadata.taskType ? [`סוג משימה: ${metadata.taskType}`] : []),
    ...(metadata.model ? [`מודל: ${metadata.model}`] : []),
    ...(metadata.usedFallback ? ["המערכת השתמשה בתוצאה חלופית."] : []),
    ...(suppressedCount ? [`מופעים זהים שהושתקו בחלון הקודם: ${suppressedCount}`] : []),
    "",
    "ההתראה מכילה נתונים טכניים בלבד.",
  ];
  return {
    subject: softFallback
      ? "התראת fallback חוזר ב-StepUp"
      : `התראת מערכת StepUp: ${categoryLabel}`,
    body: lines.join("\n"),
  };
}

async function sendAlertNotifications(
  metadata: AlertMetadata,
  suppressedCount: number,
  options: { sendEmail?: boolean; sendWebhook?: boolean } = {},
): Promise<void> {
  const admin = supabaseAdmin();
  if (!admin) return;
  const { subject, body } = alertCopy(metadata, suppressedCount);
  const work: Promise<unknown>[] = [];

  if (options.sendEmail !== false && !isEmailDeliveryDisabled() && process.env.MAIL_FROM) {
    work.push((async () => {
      const recipient = await resolveAdminAlertRecipient(admin);
      if (!recipient) {
        logger.warn({ category: metadata.category }, "System alert recipient unavailable");
        return;
      }
      const response = await sendEmailViaProvider({
        method: "POST",
        headers: {},
        body: {
          from: process.env.MAIL_FROM,
          to: [recipient],
          subject,
          html: buildAdminEmailHtml(subject, body),
          text: body,
        },
      }, { timeoutMs: 5_000 });
      if (!response.ok) throw new Error("email_delivery_failed");
    })());
  }

  const webhookUrl = process.env.SYSTEM_ALERT_WEBHOOK_URL?.trim();
  if (options.sendWebhook !== false && webhookUrl) {
    work.push((async () => {
      let parsed: URL;
      try {
        parsed = new URL(webhookUrl);
      } catch {
        return;
      }
      if (parsed.protocol !== "https:") return;
      const response = await fetch(parsed, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject,
          category: metadata.category,
          route: metadata.route,
          errorCode: metadata.errorCode,
          statusCode: metadata.statusCode,
          suppressedCount,
        }),
        signal: AbortSignal.timeout(3_000),
      });
      if (!response.ok) throw new Error("webhook_delivery_failed");
    })());
  }

  const outcomes = await Promise.allSettled(work);
  for (const outcome of outcomes) {
    if (outcome.status === "rejected") {
      logger.warn({ category: metadata.category }, "System alert delivery failed");
    }
  }
}

export async function recordSystemAlert(input: AlertMetadata): Promise<boolean> {
  if (process.env.NODE_ENV === "test" || isExpectedFailure(
    normalizeErrorCode(input.errorCode),
    safeStatus(input.statusCode),
  )) return false;

  const metadata: AlertMetadata = {
    category: input.category,
    route: input.category === "client"
      ? normalizeClientCrashRoute(input.route)
      : normalizeRoute(input.route),
    ...(safeTaskType(input.taskType) ? { taskType: safeTaskType(input.taskType) } : {}),
    ...(safeModel(input.model) !== undefined ? { model: safeModel(input.model) } : {}),
    statusCode: safeStatus(input.statusCode),
    errorCode: normalizeErrorCode(input.errorCode),
    usedFallback: input.usedFallback === true,
    ...(normalizeFallbackDiagnostics(input)
      ? { fallbackDiagnostics: normalizeFallbackDiagnostics(input) }
      : {}),
  };
  const key = fingerprint(metadata);
  try {
    return await withLock(key, async () => {
      const now = Date.now();
      for (const [entryKey, entry] of alertState) {
        if (now - entry.createdAt >= DEDUPE_WINDOW_MS) alertState.delete(entryKey);
      }
      const auditClient = supabaseAdmin();
      if (!auditClient) {
        logger.warn({ category: metadata.category }, "System alert storage unavailable");
        return false;
      }
      const auditLog = (auditClient as unknown as AuditLogClient).from("audit_log");
      const action = metadata.category === "ai" ? "ai_generation_failure" :
        metadata.category === "client" ? "client_crash" : "system_failure";
      let existing = alertState.get(key);
      if (!existing) {
        const { data, error } = await auditLog.select("id, created_at, details")
          .eq("action", action)
          .contains("details", { fingerprint: key })
          .gte("created_at", new Date(now - DEDUPE_WINDOW_MS).toISOString())
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!error && data?.id && data.created_at) {
          const oldDetails = data.details && typeof data.details === "object"
            ? data.details as Record<string, unknown>
            : {};
          existing = {
            createdAt: Date.parse(data.created_at),
            auditId: data.id,
            suppressedCount: Number.isSafeInteger(oldDetails.suppressed_count)
              ? Number(oldDetails.suppressed_count)
              : 0,
            fallbackEmailThresholdReached:
              oldDetails.fallback_email_threshold_reached === true,
          };
          if (Number.isFinite(existing.createdAt) && now - existing.createdAt < DEDUPE_WINDOW_MS) {
            alertState.set(key, existing);
          } else {
            existing = undefined;
          }
        }
      }
      if (existing && now - existing.createdAt < DEDUPE_WINDOW_MS) {
        const nextSuppressedCount = existing.suppressedCount + 1;
        const notifyFallbackSpike = isSoftFallback(metadata) &&
          !existing.fallbackEmailThresholdReached &&
          nextSuppressedCount + 1 >= 3;
        const nextThresholdReached =
          existing.fallbackEmailThresholdReached || notifyFallbackSpike;
        let updateFailed = false;
        if (existing.auditId) {
          const { error } = await auditLog.update({
            details: auditDetails(
              metadata,
              key,
              nextSuppressedCount,
              nextThresholdReached,
            ),
          }).eq("id", existing.auditId);
          if (error) {
            updateFailed = true;
            logger.warn({ category: metadata.category }, "System alert count update failed");
          }
        }
        if (!updateFailed) {
          existing.suppressedCount = nextSuppressedCount;
          existing.fallbackEmailThresholdReached = nextThresholdReached;
          if (notifyFallbackSpike) {
            void sendAlertNotifications(metadata, nextSuppressedCount, {
              sendEmail: true,
              sendWebhook: false,
            }).catch(() => {
              logger.warn({ category: metadata.category }, "System alert delivery failed");
            });
          }
        }
        return false;
      }

      if (alertState.size >= DEDUPE_MAX_ENTRIES) {
        const oldestKey = [...alertState.entries()].sort((a, b) => a[1].createdAt - b[1].createdAt)[0]?.[0];
        if (oldestKey) alertState.delete(oldestKey);
      }
      const { data, error } = await auditLog.insert({
        admin_id: null,
        action,
        target_type: metadata.category === "ai" ? "ai_generation" : "system",
        target_id: null,
        details: auditDetails(metadata, key, 0, false),
      }).select("id").single();
      if (error) {
        logger.warn({ category: metadata.category }, "System alert persistence failed");
        return false;
      }
      alertState.set(key, {
        createdAt: now,
        auditId: typeof data?.id === "string" ? data.id : null,
        suppressedCount: 0,
        fallbackEmailThresholdReached: false,
      });
      void sendAlertNotifications(metadata, 0, {
        sendEmail: !isSoftFallback(metadata),
        sendWebhook: true,
      }).catch(() => {
        logger.warn({ category: metadata.category }, "System alert delivery failed");
      });
      return true;
    });
  } catch {
    logger.warn({ category: metadata.category }, "System alert reporting failed");
    return false;
  }
}

export async function sendSystemAlertTestEmail(adminUserId: string): Promise<"sent" | "rate_limited" | "unavailable"> {
  const now = Date.now();
  const nextAllowedAt = testEmailRateLimits.get(adminUserId) ?? 0;
  if (nextAllowedAt > now) return "rate_limited";
  testEmailRateLimits.set(adminUserId, now + 5 * 60_000);
  if (isEmailDeliveryDisabled() || !process.env.MAIL_FROM) return "unavailable";
  const admin = supabaseAdmin();
  if (!admin) return "unavailable";
  try {
    const recipient = await resolveAdminAlertRecipient(admin);
    if (!recipient) return "unavailable";
    const subject = "בדיקת התראות מערכת ב-StepUp";
    const text = "זוהי הודעת בדיקה. הגדרת שליחת התראות המערכת פועלת.";
    const response = await sendEmailViaProvider({
      method: "POST",
      headers: {},
      body: {
        from: process.env.MAIL_FROM,
        to: [recipient],
        subject,
        html: buildAdminEmailHtml(subject, text),
        text,
      },
    }, { timeoutMs: 5_000 });
    return response.ok ? "sent" : "unavailable";
  } catch {
    return "unavailable";
  }
}

export function resetSystemAlertsForTests(): void {
  alertState.clear();
  locks.clear();
  cachedAuditClient = null;
  cachedRecipient = null;
  testEmailRateLimits.clear();
}

export const systemAlertExpectedErrorCodes = EXPECTED_ERROR_CODES;
