import { createHash, randomUUID } from "node:crypto";

export const BACKGROUND_TYPES = new Set([
  "iep",
  "initial_iep",
  "summary",
  "report",
  "parent_snapshot",
  "progress_check",
  "session_preparation",
]);

export type JobStatus = "queued" | "running" | "done" | "error";
export type ErrorClass = "transient" | "final";
export type DuplicateDecision = "reuse_active" | "return_completed" | "start_new";

export interface GenerationRequestSnapshot {
  type: string;
  childId: string | null;
  profession?: string;
  therapistNotes?: string;
  approvedGoals?: string[];
  customTemplateContent?: string;
  initialObservation?: string | null;
  period?: string;
  sessionDate?: string;
  therapistInstruction?: string;
  automatic?: boolean;
  force?: boolean;
  operation?: string;
  targetRoute?: string;
  scope?: "private" | "organization";
  organizationId?: string;
  cycleId?: string;
  stepId?: string;
  profileId?: string;
  schoolYear?: string;
  estimatedSessions?: number;
  targetGoalId?: string;
}

export interface DurableJobRecord {
  id: string;
  therapist_id: string;
  child_id: string | null;
  type: string;
  dedupe_key: string;
  request: GenerationRequestSnapshot;
  status: JobStatus;
  stage: string;
  attempt_count: number;
  max_attempts: number;
  error_code: string | null;
  error_message: string | null;
  result: Record<string, unknown> | null;
  report_id: string | null;
  used_fallback: boolean;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export const DEFAULT_MAX_ATTEMPTS = 3;
export const FAST_FALLBACK_AFTER_MS = 90_000;
export const COMPLETED_REUSE_MS = 24 * 60 * 60 * 1000;
export const STALE_RUNNING_MS = 15 * 60 * 1000;

export function canonicalClientType(type: string): string {
  if (type === "parent_snapshot") return "parent_snapshot";
  if (type === "iep" || type === "initial_iep") return "iep";
  if (type === "summary" || type === "report" || type === "progress_check") {
    return "summary";
  }
  return type;
}

export function isBackgroundGenerationType(type: string): boolean {
  return BACKGROUND_TYPES.has(type);
}

export function hashRequest(input: GenerationRequestSnapshot): string {
  const payload = {
    type: canonicalClientType(input.type),
    childId: input.childId || null,
    period: input.period || "",
    sessionDate: input.sessionDate || "",
    profession: (input.profession || "").trim(),
    therapistNotes: (input.therapistNotes || "").trim(),
    // An omitted value means "use the current child record"; null/empty is an
    // explicit override that intentionally disables the optional evidence.
    initialObservation:
      input.initialObservation === undefined
        ? "__child_record__"
        : (input.initialObservation || "").trim(),
    therapistInstruction: (input.therapistInstruction || "").trim(),
    automatic: Boolean(input.automatic),
    approvedGoals: Array.isArray(input.approvedGoals)
      ? input.approvedGoals.map((g) => String(g).trim()).filter(Boolean)
      : [],
    customTemplateContent: (input.customTemplateContent || "").trim(),
  };
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 24);
}

export function buildDedupeKey(
  userId: string,
  snapshot: GenerationRequestSnapshot,
): string {
  return `${userId}:${snapshot.childId ?? "none"}:${canonicalClientType(snapshot.type)}:${hashRequest(snapshot)}`;
}

export function classifyGenerationError(message: string | null | undefined): ErrorClass {
  const text = (message || "").toLowerCase();
  if (!text) return "transient";
  // Persistence / validation failures must not re-run the expensive AI call.
  // Checked before the generic 5xx pattern so Postgres 23505 is not treated
  // as a retryable HTTP 500.
  if (
    /period_exists|already_exists|save_failed|archive_failed|failed to save|duplicate key|unique_iep_per_child|23505|child not found|unauthorized|subscription|חסר|required|validation|400|לא ניתן היה לשמור|לא ניתן היה להעביר|no rows returned|pgrst116|parent_update_failed|אין חיבור לשרת|AI_INTEGRATIONS_OPENAI/.test(
      text,
    )
  ) {
    return "final";
  }
  if (
    /timeout|etimedout|econnreset|econnrefused|socket|429|rate limit|5\d\d|unavailable|network|fetch failed|aborted/.test(
      text,
    )
  ) {
    return "transient";
  }
  return "transient";
}

/** PostgREST: write succeeded but RETURNING / .single() got an empty body. */
export function isEmptyReturningError(message?: string | null): boolean {
  return /no rows returned|pgrst116|cannot coerce the result to a single json object/i.test(
    message || "",
  );
}

const AI_JOB_ERROR_MESSAGES: Record<string, string> = {
  child_age_invalid: "לא ניתן להפיק תוכנית שנתית עד לעדכון גיל תקין בפרופיל הילד/ה.",
  child_profile_incomplete: "חסרים פרטי חובה בפרופיל הילד/ה. יש להשלים את פרטי התיק ולהפעיל מחדש.",
  unsupported_profession: "לא זוהה מקצוע נתמך בפרופיל האישי או בתיק. יש לבדוק את הגדרת המקצוע לפני הפעלה מחדש.",
  profile_profession_mismatch:
    "פרופיל הילד/ה שמור תחת מקצוע שונה מהמקצוע בפרופיל האישי שלך. יש לבדוק את הגדרת המקצוע בפרופיל ובתיק לפני הפעלה מחדש.",
  organization_profile_incomplete:
    "יש להשלים פרופיל מקצועי ארגוני מלא התואם לתפקיד הנוכחי לפני הפקת התוכנית.",
  approved_goal_required: "נדרשת לפחות מטרה פעילה ומאושרת אחת המשויכת למקצוע שלך.",
  approved_goal_unusable: "לא נמצאה מטרה מקצועית מאושרת שניתן להשתמש בה לאחר הסרת פרטים מזהים.",
  exhausted: "מכסת היצירה מוצתה. יש לבדוק את המכסה או לנסות שוב לאחר התחדשותה.",
  progress_check_requires_three_sessions: "יש לתעד לפחות שלושה מפגשים בתיק לפני הפקת ניתוח התקדמות.",
  summary_requires_documented_session: "יש לתעד לפחות מפגש אחד בתיק לפני הפקת סיכום טיפול.",
  session_count_unavailable: "אירעה תקלה זמנית באימות מספר המפגשים. אפשר לנסות שוב כעת.",
  organization_session_count_unavailable: "אירעה תקלה זמנית באימות מספר המפגשים הארגוניים. אפשר לנסות שוב כעת.",
  session_preparation_unavailable: "אירעה תקלה זמנית בהפקת הכנת המפגש. אפשר לנסות שוב כעת.",
  session_evidence_unavailable: "אירעה תקלה זמנית בטעינת תיעוד המפגשים. אפשר לנסות שוב כעת.",
  restart_requires_retry: "התהליך הופסק עקב אתחול זמני של השרת. אפשר לנסות שוב מאותו מידע.",
  provider_unavailable: "שירות יצירת התוכן אינו זמין זמנית. אפשר לנסות שוב בעוד רגע.",
  background_route_failed: "אירעה תקלה זמנית בהרצת המשימה ברקע. אפשר לנסות שוב.",
  background_worker_failed: "אירעה תקלה זמנית בהרצת המשימה ברקע. אפשר לנסות שוב.",
  profile_lookup_unavailable: "אירעה תקלה זמנית בטעינת פרטי הפרופיל. אפשר לנסות שוב בעוד רגע.",
  db_unavailable: "אירעה תקלה זמנית בחיבור למסד הנתונים. אפשר לנסות שוב בעוד רגע.",
};

export function getAIJobErrorMessage(errorCode: unknown): string | null {
  if (typeof errorCode !== "string") return null;
  return AI_JOB_ERROR_MESSAGES[errorCode] ?? null;
}

/** Map error codes / Postgres English to a short Hebrew sentence for therapists. */
export function userFacingGenerationError(error?: string | null): string {
  const text = (error || "").trim();
  if (!text) return 'יצירת המסמך נכשלה. אפשר להמשיך מאותו מידע.';
  const mapped = getAIJobErrorMessage(text);
  if (mapped) return mapped;
  const lower = text.toLowerCase();
  if (isEmptyReturningError(text)) {
    return "השמירה בוצעה אך לא אושרה במסד הנתונים. רעננו את העמוד — אם המסמך לא מופיע, נסו שוב.";
  }
  if (/parent_update_failed/.test(lower)) {
    return "לא ניתן היה ליצור עדכון להורים. תעדו מפגש עם הערות, ואז נסו שוב.";
  }
  if (/אין חיבור לשרת|AI_INTEGRATIONS_OPENAI|openai ping failed|incorrect api key|invalid_api_key/.test(lower)) {
    return "אין חיבור לשירות יצירת התוכן כרגע. נסו שוב מאוחר יותר.";
  }
  if (
    /save_failed|failed to save|failed saved|duplicate key|unique_iep_per_child|23505/.test(lower)
  ) {
    return 'לא ניתן היה לשמור את התל"א. אם כבר קיימת תוכנית פעילה למטופל, מחקו אותה או נסו שוב בעוד רגע.';
  }
  if (/archive_failed/.test(lower)) {
    return 'לא ניתן היה להעביר את התל"א הקודמת לארכיון. אנא נסו שוב.';
  }
  if (/generation failed/.test(lower)) {
    return 'יצירת המסמך נכשלה. אפשר להמשיך מאותו מידע.';
  }
  return 'יצירת המסמך נכשלה. אפשר להמשיך מאותו מידע.';
}

export function shouldUseFastFallback(input: {
  attempt: number;
  elapsedMs: number;
  lastError?: string | null;
  emptyAi?: boolean;
}): boolean {
  if (input.emptyAi) return true;
  if (input.elapsedMs >= FAST_FALLBACK_AFTER_MS) return true;
  if (input.attempt >= 2 && classifyGenerationError(input.lastError) === "transient") {
    return true;
  }
  return false;
}

export function decideDuplicate(input: {
  active: { id: string } | null;
  completed: { id: string; finishedAt: number | null; reportId?: string | null } | null;
  now?: number;
}): DuplicateDecision {
  if (input.active) return "reuse_active";
  const now = input.now ?? Date.now();
  if (
    input.completed &&
    input.completed.finishedAt &&
    now - input.completed.finishedAt < COMPLETED_REUSE_MS
  ) {
    return "return_completed";
  }
  return "start_new";
}

export function notificationCopy(input: {
  type: string;
  success: boolean;
  childName?: string | null;
  error?: string | null;
}): { title: string; message: string } {
  const kind = canonicalClientType(input.type);
  const label =
    kind === "iep"
      ? 'תל"א'
      : kind === "parent_snapshot"
        ? "עדכון להורים"
        : kind === "session_preparation"
          ? "הכנה למפגש"
          : "סיכום טיפול";
  if (input.success) {
    return {
      title: `${label} מוכן`,
      message: `${label} מוכן לצפייה.`,
    };
  }
  const message =
    kind === "session_preparation" &&
    input.error?.trim() === "לא נמצאה פעילות מאושרת בטווח הגיל."
      ? "לא נמצאה פעילות מאושרת המתאימה לטווח הגיל. בדקו את הגיל והמטרה ונסו שוב."
      : "היצירה לא הושלמה. אפשר לנסות שוב מתוך התיק.";
  return {
    title: `שגיאה ביצירת ${label}`,
    message,
  };
}

export function resultHref(childId: string | null, reportId?: string | null): string {
  if (!childId) return "/dashboard";
  if (reportId) return `/child/${childId}?report=${reportId}`;
  return `/child/${childId}`;
}

export function newJobId(): string {
  return randomUUID();
}

export function snapshotFromBody(body: Record<string, unknown>): GenerationRequestSnapshot {
  const approved = Array.isArray(body.approvedGoals)
    ? body.approvedGoals.map((g) => String(g).trim()).filter(Boolean)
    : undefined;
  return {
    type: String(body.type || ""),
    childId: body.childId ? String(body.childId) : null,
    profession: typeof body.profession === "string" ? body.profession : undefined,
    therapistNotes: typeof body.therapistNotes === "string" ? body.therapistNotes : undefined,
    approvedGoals: approved,
    customTemplateContent:
      typeof body.customTemplateContent === "string" ? body.customTemplateContent : undefined,
    initialObservation:
      typeof body.initialObservation === "string"
        ? body.initialObservation
        : body.initialObservation === null
          ? null
          : undefined,
    period: typeof body.period === "string" ? body.period : undefined,
    sessionDate: typeof body.sessionDate === "string" ? body.sessionDate : undefined,
    therapistInstruction:
      typeof body.therapistInstruction === "string" ? body.therapistInstruction : undefined,
    automatic: body.automatic === true,
    force: body.force === true,
  };
}

/**
 * Persist only routing and selection metadata. Clinical text remains in the
 * in-process request closure that performs the generation, never in the job
 * table or notification payload.
 */
export function safeJobRequestFromBody(
  body: Record<string, unknown>,
): GenerationRequestSnapshot {
  const raw = snapshotFromBody(body);
  const safe: GenerationRequestSnapshot = {
    type: raw.type,
    childId: raw.childId,
    ...(raw.childId ? { targetRoute: `/child/${encodeURIComponent(raw.childId)}` } : {}),
  };
  for (const key of [
    "profession",
    "period",
    "sessionDate",
    "operation",
    "targetRoute",
    "scope",
    "organizationId",
    "cycleId",
    "stepId",
    "profileId",
    "schoolYear",
    "targetGoalId",
  ] as const) {
    const value = body[key];
    if (typeof value === "string" && value.length <= 160) {
      (safe as any)[key] = value;
    }
  }
  if (typeof body.estimatedSessions === "number" && Number.isFinite(body.estimatedSessions)) {
    safe.estimatedSessions = body.estimatedSessions;
  }
  if (typeof body.force === "boolean") safe.force = body.force;
  return safe;
}
