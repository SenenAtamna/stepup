import { supabase } from "@/integrations/supabase/client";
import { userFacingGenerationMessage } from "@/lib/generation-alerts";
import { reportClientAiRequestTimeout } from "@/lib/ai-timeout-telemetry";
import { GoalRecommendationGateError } from "@/lib/goal-recommendation-gate";

const SMART_CONTENT_REQUEST_TIMEOUT_MS = 65_000;
const LONG_SMART_CONTENT_REQUEST_TIMEOUT_MS = 135_000;

function generationError(
  raw: string | null | undefined,
  fallback: string,
  code?: string | null,
) {
  const error = new Error(userFacingGenerationMessage(raw, fallback)) as Error & {
    code?: string;
  };
  if (code) error.code = code;
  return error;
}

/**
 * Calls the StepUp API Server's smart-content endpoint, which ports the logic
 * previously hosted in the Supabase `generate-smart-content` Edge Function.
 *
 * Mirrors the shape of `supabase.functions.invoke(...)` (returns `{ data, error }`)
 * so existing call sites keep working. The current user's Supabase session token
 * is forwarded as a Bearer token so the server can enforce RLS on the user's behalf.
 */
export async function invokeSmartContent(
  body: Record<string, unknown>,
  options: { signal?: AbortSignal } = {},
): Promise<{ data: any; error: any }> {
  const controller = new AbortController();
  let timedOut = false;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const abortFromCaller = () => controller.abort();
  const requestTimeoutMs =
    body.type === "initial_iep" || String(body.type || "").startsWith("annual_work_plan")
      ? LONG_SMART_CONTENT_REQUEST_TIMEOUT_MS
      : SMART_CONTENT_REQUEST_TIMEOUT_MS;
  try {
    const token = await getAccessToken();
    if (!token) {
      return { data: null, error: new Error("חיבור פג תוקף, אנא התחבר מחדש") };
    }

    if (options.signal?.aborted) controller.abort();
    else options.signal?.addEventListener("abort", abortFromCaller, { once: true });
    timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, requestTimeoutMs);

    const response = await fetch(
      `${import.meta.env.BASE_URL}api/generate-smart-content`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
        body: JSON.stringify(body),
      },
    );

    let json: any = null;
    try {
      json = await response.json();
    } catch {
      // non-JSON response (e.g. proxy error page)
    }

    if (!response.ok) {
      return {
        data: null,
        error: generationError(
          json?.error || json?.message,
          "שגיאה ביצירת המסמך",
          json?.code,
        ),
      };
    }

    return { data: json, error: null };
  } catch (err: any) {
    if (timedOut) {
      reportClientAiRequestTimeout("/api/generate-smart-content");
      return {
        data: null,
        error: generationError(
          "בקשת ה-AI ארכה זמן רב מדי. נסו שוב בעוד מספר שניות.",
          "בקשת ה-AI ארכה זמן רב מדי. נסו שוב בעוד מספר שניות.",
          "ai_timeout",
        ),
      };
    }
    return { data: null, error: err };
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
    options.signal?.removeEventListener("abort", abortFromCaller);
  }
}

export interface GoalRecommendation {
  id: string;
  description: string;
  category: string;
  suggestedObjectives?: string[];
  /** A concise, safe explanation generated from structured profile-to-domain matching. */
  fitReason?: string;
}

/**
 * Ask the server for profile-based goal suggestions. The server owns the
 * approved bank and returns exact bank wording; this helper never sends the
 * browser's locally rendered goal list as an authority.
 */
export async function fetchGoalRecommendations(input: {
  childId: string;
  profession?: string | null;
  signal?: AbortSignal;
}): Promise<{ recommendations: GoalRecommendation[]; reason?: string; message?: string }> {
  const token = await getAccessToken();
  if (!token) {
    throw new Error("חיבור פג תוקף, אנא התחבר מחדש");
  }

  const controller = new AbortController();
  let timedOut = false;
  const abortFromCaller = () => controller.abort();
  if (input.signal?.aborted) controller.abort();
  else input.signal?.addEventListener("abort", abortFromCaller, { once: true });
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 60_000);

  try {
    const response = await fetch(`${import.meta.env.BASE_URL}api/goal-recommendations`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        childId: input.childId,
        ...(input.profession?.trim()
          ? { profession: input.profession.trim() }
          : {}),
      }),
    });

    let data: any = null;
    try {
      data = await response.json();
    } catch {
      // The API normally returns JSON; keep the user-facing error useful if a proxy
      // returns an HTML error page instead.
    }
    if (!response.ok) {
      if (data?.code === "selected_profile_domains_incomplete") {
        throw new GoalRecommendationGateError({
          message: typeof data.error === "string"
            ? data.error
            : "כדי לקבל המלצות יש להשלים מענה או הערה בתחומים שנבחרו.",
          missingAge: data.missingAge === true,
          missingDomainIds: Array.isArray(data.missingDomainIds)
            ? data.missingDomainIds.filter((id: unknown): id is string => typeof id === "string")
            : [],
          requiresDomainSelection: data.requiresDomainSelection === true,
        });
      }
      throw generationError(
        data?.error || data?.message,
        "לא ניתן ליצור המלצות כרגע. אפשר לבחור מטרות מבנק המטרות ידנית.",
      );
    }

    return {
      recommendations: Array.isArray(data?.recommendations) ? data.recommendations : [],
      reason: typeof data?.reason === "string" ? data.reason : undefined,
      message: typeof data?.message === "string" ? data.message : undefined,
    };
  } catch (error) {
    if (timedOut) {
      reportClientAiRequestTimeout("/api/goal-recommendations");
      throw generationError(
        "בקשת ה-AI ארכה זמן רב מדי. אפשר לנסות שוב.",
        "בקשת ה-AI ארכה זמן רב מדי. אפשר לנסות שוב.",
        "ai_timeout",
      );
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
    input.signal?.removeEventListener("abort", abortFromCaller);
  }
}

// ═══════════════════════ ASYNC JOB API ═══════════════════════
//
// Long generations (a תל"א can take 2+ minutes) run as a server-side job:
// the server returns a job id immediately and the client polls for the
// result. This survives browser/proxy timeouts, page refreshes, and
// double-clicks (the server reuses an in-flight job per child+type).

export type GenerationStage = "starting" | "collecting" | "ai" | "saving";

/** Hebrew labels for the staged progress indicator. */
export const STAGE_LABELS: Record<GenerationStage, string> = {
  starting: "מתחיל...",
  collecting: "אוסף נתונים",
  ai: "מעבד את נתוני הילד בחוכמה",
  saving: "שומר",
};

export const STAGE_ORDER: GenerationStage[] = ["collecting", "ai", "saving"];

interface PendingJobRecord {
  jobId: string;
  childId: string;
  type: string;
  startedAt: number;
}

const jobStorageKey = (childId: string, type: string) =>
  `stepup_genjob_${childId}_${type}`;

export function getPendingJob(
  childId: string,
  type: string,
  contextKey?: string,
): PendingJobRecord | null {
  try {
    const raw = localStorage.getItem(jobStorageKey(childId, contextKey ? `${type}_${contextKey}` : type));
    if (!raw) return null;
    const rec = JSON.parse(raw) as PendingJobRecord;
    if (!rec?.jobId) return null;
    // Ignore records older than 30 minutes (server keeps finished jobs ~30m).
    if (Date.now() - (rec.startedAt || 0) > 30 * 60 * 1000) {
      clearPendingJob(childId, type, contextKey);
      return null;
    }
    return rec;
  } catch {
    return null;
  }
}

export function clearPendingJob(childId: string, type: string, contextKey?: string) {
  try {
    localStorage.removeItem(jobStorageKey(childId, contextKey ? `${type}_${contextKey}` : type));
  } catch {
    // ignore storage errors
  }
}

function savePendingJob(rec: PendingJobRecord, contextKey?: string) {
  try {
    localStorage.setItem(
      jobStorageKey(rec.childId, contextKey ? `${rec.type}_${contextKey}` : rec.type),
      JSON.stringify(rec),
    );
  } catch {
    // ignore storage errors
  }
}

async function getAccessToken(): Promise<string | null> {
  const { data: sessionData } = await supabase.auth.getSession();
  return sessionData.session?.access_token ?? null;
}

const AI_JOB_TOKEN_REFRESH_MARGIN_SECONDS = 300;

async function getJobStartAccessToken(forceRefresh = false): Promise<string | null> {
  const { data, error } = await supabase.auth.getSession();
  const session = data.session;
  if (error || !session?.access_token) return null;

  const expiresSoon =
    typeof session.expires_at === "number" &&
    session.expires_at - Math.floor(Date.now() / 1000) < AI_JOB_TOKEN_REFRESH_MARGIN_SECONDS;
  if (!forceRefresh && !expiresSoon) return session.access_token;

  const refreshed = await supabase.auth.refreshSession();
  if (refreshed.error) return null;
  return refreshed.data.session?.access_token ?? null;
}

async function fetchAiGenerationStart(
  url: string,
  buildRequest: (accessToken: string) => RequestInit,
): Promise<{
  response: Awaited<ReturnType<typeof fetchJson>> | null;
}> {
  let token = await getJobStartAccessToken();
  if (!token) return { response: null };

  let response = await fetchJson(url, buildRequest(token));
  if (response.status === 401) {
    const refreshedToken = await getJobStartAccessToken(true);
    if (refreshedToken) {
      token = refreshedToken;
      response = await fetchJson(url, buildRequest(token));
    }
  }
  return { response };
}

export type DocumentDeliveryStatus =
  | "pending"
  | "processing"
  | "sent"
  | "failed"
  | "expired"
  | "revoked";

export interface DocumentDelivery {
  id: string;
  reportId: string;
  status: DocumentDeliveryStatus;
  sentAt: string | null;
  expiresAt: string | null;
  attemptCount: number;
}

export interface RedeemedDocumentDownload {
  signedUrl: string;
  fileName: string;
}

async function authenticatedDocumentRequest(
  url: string,
  init: RequestInit = {},
): Promise<any> {
  const token = await getAccessToken();
  if (!token) throw new Error("חיבור פג תוקף, אנא התחבר מחדש");
  const response = await fetch(url, {
    ...init,
    headers: {
      ...init.headers,
      Authorization: `Bearer ${token}`,
    },
  });
  let json: any = null;
  try {
    json = await response.json();
  } catch {
    // Keep the user-facing error below when a proxy returns non-JSON.
  }
  if (!response.ok) {
    throw new Error(json?.message || json?.error || "לא ניתן להשלים את הפעולה כרגע");
  }
  return json;
}

export async function listDocumentDeliveries(childId: string): Promise<DocumentDelivery[]> {
  const json = await authenticatedDocumentRequest(
    `${import.meta.env.BASE_URL}api/document-deliveries?childId=${encodeURIComponent(childId)}`,
  );
  return Array.isArray(json?.deliveries) ? json.deliveries : [];
}

export async function retryDocumentDelivery(reportId: string): Promise<DocumentDelivery> {
  return authenticatedDocumentRequest(
    `${import.meta.env.BASE_URL}api/document-deliveries/${encodeURIComponent(reportId)}/retry`,
    { method: "POST" },
  );
}

export async function redeemDocumentDownload(token: string): Promise<RedeemedDocumentDownload> {
  return authenticatedDocumentRequest(
    `${import.meta.env.BASE_URL}api/document-download/redeem`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    },
  );
}

export async function redeemOrganizationDocumentDownload(token: string): Promise<RedeemedDocumentDownload> {
  return authenticatedDocumentRequest(
    `${import.meta.env.BASE_URL}api/school-clinic/organization-document-download/redeem`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    },
  );
}

export async function redeemOrganizationEcologicalDocumentDownload(token: string): Promise<{
  blob: Blob;
  fileName: string;
}> {
  const accessToken = await getAccessToken();
  if (!accessToken) throw new Error("חיבור פג תוקף, אנא התחבר מחדש");
  const response = await fetch(
    `${import.meta.env.BASE_URL}api/school-clinic/organization-ecological-document-download/redeem`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ token }),
    },
  );
  if (!response.ok) {
    let message = "";
    try {
      const data = await response.json();
      message = typeof data?.error === "string" ? data.error : "";
    } catch {
      // Return a generic error if the proxy response is not JSON.
    }
    throw new Error(message || "לא ניתן לפתוח את המסמך המאובטח");
  }
  const disposition = response.headers.get("content-disposition") || "";
  const fileName = disposition.match(/filename="([A-Za-z0-9._-]+)"/)?.[1] || "StepUp-ecological-plan.docx";
  return { blob: await response.blob(), fileName };
}

export async function redeemSessionPreparationDocx(token: string): Promise<{
  blob: Blob;
  fileName: string;
}> {
  const accessToken = await getAccessToken();
  if (!accessToken) throw new Error("חיבור פג תוקף, אנא התחבר מחדש");
  const response = await fetch(
    `${import.meta.env.BASE_URL}api/session-preparation-docx/redeem`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ token }),
    },
  );
  if (!response.ok) {
    let message = "";
    try {
      const data = await response.json();
      message = typeof data?.error === "string" ? data.error : "";
    } catch {
      // Use the generic secure-link error when a proxy returns non-JSON.
    }
    throw new Error(message || "לא ניתן לפתוח את מסמך ההכנה המאובטח");
  }
  const fileName =
    response.headers.get("content-disposition")?.match(/filename="([A-Za-z0-9._-]+)"/)?.[1] ||
    "STEPUP-session-preparation.docx";
  return { blob: await response.blob(), fileName };
}

async function fetchJson(
  url: string,
  init: RequestInit,
): Promise<{ ok: boolean; status: number; json: any }> {
  const response = await fetch(url, init);
  let json: any = null;
  try {
    json = await response.json();
  } catch {
    // non-JSON response (e.g. proxy error page)
  }
  return { ok: response.ok, status: response.status, json };
}

/**
 * Starts (or re-attaches to) a server-side generation job and polls until it
 * finishes. Returns `{ data, error }` with the same payload shape as the sync
 * `invokeSmartContent`, so call sites can switch with minimal changes.
 *
 * - `onStage` fires whenever the server-reported stage changes.
 * - The pending job is persisted in localStorage per child+type so a page
 *   refresh can resume polling instead of starting a duplicate.
 */
export async function startBackgroundGeneration(
  body: Record<string, unknown> & { type: string; childId: string },
): Promise<{
  data: any;
  error: any;
  jobId?: string;
  alreadyDone?: boolean;
  reused?: boolean;
  code?: string;
}> {
  try {
    const pending = getPendingJob(
      body.childId,
      body.type,
      typeof body.sessionDate === "string" ? body.sessionDate : undefined,
    );
    const contextKey = typeof body.sessionDate === "string" ? body.sessionDate : undefined;
    const { response: start } = await fetchAiGenerationStart(
      `${import.meta.env.BASE_URL}api/generate-smart-content`,
      (token) => ({
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ...body, async: true }),
      }),
    );
    if (!start) {
      return { data: null, error: new Error("חיבור פג תוקף, אנא התחבר מחדש") };
    }

    if (start.status === 200 && start.json?.alreadyDone) {
      clearPendingJob(body.childId, body.type, contextKey);
      return {
        data: start.json.result,
        error: null,
        jobId: start.json.jobId,
        alreadyDone: true,
        reused: true,
      };
    }

    if (start.status === 409) {
      return {
        data: start.json,
        error: generationError(
          start.json?.error || start.json?.message,
          "כבר קיימת תל\"א. אם ברצונך להחליף אותה — אשרי ושלחי.",
          start.json?.code,
        ),
        code: start.json?.code,
      };
    }

    if (start.status === 401) {
      return {
        data: null,
        error: generationError(
          start.json?.message || start.json?.error,
          "חיבור פג תוקף, אנא התחברו מחדש",
          start.json?.code,
        ),
      };
    }

    if (!start.ok || !start.json?.jobId) {
      if (pending) {
        return { data: null, error: null, jobId: pending.jobId, reused: true };
      }
      return {
        data: null,
        error: generationError(
          start.json?.error || start.json?.message,
          "שגיאה ביצירת המסמך",
          start.json?.code,
        ),
      };
    }

    savePendingJob({
      jobId: start.json.jobId,
      childId: body.childId,
      type: body.type,
      startedAt: start.json.startedAt || Date.now(),
    }, contextKey);
    return {
      data: null,
      error: null,
      jobId: start.json.jobId,
      reused: Boolean(start.json.reused),
    };
  } catch (err: any) {
    return { data: null, error: err };
  }
}

export async function startOneClickReport(input: {
  type: "summary" | "parent_snapshot";
  childId: string;
  profession?: string;
}): Promise<{ error: Error | null; jobId?: string; alreadyDone?: boolean }> {
  const started = await startAIGenerationJob({
    operation: "smart_content",
    childId: input.childId,
    input: {
      type: input.type,
      profession: input.profession,
      force: true,
    },
  });
  return {
    error: started.ok ? null : new Error(started.error || "לא ניתן להתחיל יצירת דוח ברקע"),
    jobId: started.jobId,
  };
}

export async function fetchMyGenerationJobs(): Promise<any[]> {
  const token = await getAccessToken();
  if (!token) return [];
  const res = await fetchJson(`${import.meta.env.BASE_URL}api/smart-content-jobs`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.ok ? res.json?.jobs || [] : [];
}

export interface AIGenerationJobOverview {
  jobs: Array<{
    jobId: string;
    taskType: string;
    status: "queued" | "running" | "completed" | "failed";
    errorCode?: string | null;
    httpStatus?: number | null;
    retryable?: boolean | null;
    usedFallback?: boolean;
    targetRoute: string | null;
    createdAt: string;
    completedAt: string | null;
    isRead: boolean;
  }>;
  notifications: Array<{
    id: string;
    jobId: string | null;
    kind: "ready" | "error";
    title: string;
    message: string;
    errorCode?: string | null;
    httpStatus?: number | null;
    retryable?: boolean | null;
    usedFallback?: boolean;
    targetRoute: string | null;
    isRead: boolean;
    createdAt: string;
  }>;
  unreadCount: number;
}

export async function startAIGenerationJob(input: {
  operation: string;
  childId: string;
  input: Record<string, unknown>;
  organizationId?: string | null;
}): Promise<{ ok: boolean; jobId?: string; reused?: boolean; error?: string }> {
  const { response } = await fetchAiGenerationStart(
    `${import.meta.env.BASE_URL}api/ai-jobs/start`,
    (token) => ({
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(input.organizationId ? { "x-organization-id": input.organizationId } : {}),
      },
      body: JSON.stringify({
        operation: input.operation,
        childId: input.childId,
        input: input.input,
      }),
    }),
  );
  if (!response) return { ok: false, error: "חיבור פג תוקף, אנא התחברו מחדש." };
  if (!response.ok || typeof response.json?.jobId !== "string") {
    return {
      ok: false,
      error: response.json?.error || "לא ניתן להתחיל את היצירה ברקע כרגע.",
    };
  }
  window.dispatchEvent(new CustomEvent("stepup:ai-job-started"));
  return {
    ok: true,
    jobId: response.json.jobId,
    reused: Boolean(response.json.reused),
  };
}

export async function fetchAIGenerationOverview(): Promise<AIGenerationJobOverview> {
  const token = await getAccessToken();
  if (!token) return { jobs: [], notifications: [], unreadCount: 0 };
  const response = await fetchJson(`${import.meta.env.BASE_URL}api/ai-jobs/recent`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response.ok
    ? {
        jobs: Array.isArray(response.json?.jobs) ? response.json.jobs : [],
        notifications: Array.isArray(response.json?.notifications) ? response.json.notifications : [],
        unreadCount: Number(response.json?.unreadCount) || 0,
      }
    : { jobs: [], notifications: [], unreadCount: 0 };
}

export async function fetchAIGenerationJobStatus(
  jobId: string,
): Promise<{ jobId: string; status: string } | null> {
  const token = await getAccessToken();
  if (!token) return null;

  try {
    const response = await fetchJson(
      `${import.meta.env.BASE_URL}api/ai-jobs/${encodeURIComponent(jobId)}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (response.status === 404) return { jobId, status: "missing" };
    if (!response.ok || response.json?.jobId !== jobId || typeof response.json?.status !== "string") {
      return null;
    }
    return { jobId, status: response.json.status };
  } catch {
    return null;
  }
}

export async function markAIGenerationJobRead(jobId: string): Promise<void> {
  const token = await getAccessToken();
  if (!token) return;
  await fetchJson(`${import.meta.env.BASE_URL}api/ai-jobs/${encodeURIComponent(jobId)}/mark-read`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function markAllAIGenerationJobsRead(): Promise<void> {
  const token = await getAccessToken();
  if (!token) return;
  await fetchJson(`${import.meta.env.BASE_URL}api/ai-jobs/mark-all-read`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function retryAIGenerationJob(jobId: string): Promise<{ ok: boolean; error?: string }> {
  const token = await getAccessToken();
  if (!token) return { ok: false, error: "חיבור פג תוקף, אנא התחברו מחדש." };
  const response = await fetchJson(`${import.meta.env.BASE_URL}api/ai-jobs/${encodeURIComponent(jobId)}/retry`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (response.ok) window.dispatchEvent(new CustomEvent("stepup:ai-job-started"));
  if (response.ok) return { ok: true };
  const legacy = await retryGenerationJob(jobId);
  return legacy.ok
    ? legacy
    : { ok: false, error: response.json?.error || legacy.error || "לא ניתן להתחיל ניסיון נוסף כרגע." };
}

export async function fetchGenerationNotifications(unreadOnly = false): Promise<any[]> {
  const token = await getAccessToken();
  if (!token) return [];
  const res = await fetchJson(
    `${import.meta.env.BASE_URL}api/generation-notifications${unreadOnly ? "?unread=1" : ""}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return res.ok ? res.json?.notifications || [] : [];
}

export async function markGenerationNotificationRead(id: string): Promise<void> {
  const token = await getAccessToken();
  if (!token) return;
  await fetchJson(`${import.meta.env.BASE_URL}api/generation-notifications/${id}/read`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function retryGenerationJob(jobId: string): Promise<{ ok: boolean; error?: string }> {
  const token = await getAccessToken();
  if (!token) return { ok: false, error: "חיבור פג תוקף, אנא התחבר מחדש" };
  const res = await fetchJson(`${import.meta.env.BASE_URL}api/smart-content-jobs/${jobId}/retry`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.ok ? { ok: true } : { ok: false, error: res.json?.error || "שגיאה בניסיון חוזר" };
}

export async function invokeSmartContentAsync(
  body: Record<string, unknown> & { type: string; childId: string },
  options: { onStage?: (stage: GenerationStage) => void } = {},
): Promise<{ data: any; error: any }> {
  const { onStage } = options;
  try {
    onStage?.("starting");
    const started = await startBackgroundGeneration(body);
    if (started.error) return { data: null, error: started.error };
    if (started.alreadyDone) return { data: started.data, error: null };
    if (!started.jobId) return { data: null, error: new Error("לא התקבל מזהה יצירה") };
    const contextKey = typeof body.sessionDate === "string" ? body.sessionDate : undefined;
    const pending = getPendingJob(body.childId, body.type, contextKey);
    return await pollJobUntilDone(
      started.jobId,
      body.childId,
      body.type,
      pending?.startedAt || Date.now(),
      onStage,
      contextKey,
    );
  } catch (err: any) {
    return { data: null, error: err };
  }
}

/**
 * Resume polling an already-started job (used after a page refresh).
 * If the server no longer knows the job (restart), falls back to checking
 * ai_reports for a report created after the job started.
 */
export async function resumePendingJob(
  childId: string,
  type: string,
  onStage?: (stage: GenerationStage) => void,
  contextKey?: string,
): Promise<{ data: any; error: any } | null> {
  const pending = getPendingJob(childId, type, contextKey);
  if (!pending) return null;
  return pollJobUntilDone(pending.jobId, childId, type, pending.startedAt, onStage, contextKey);
}

const POLL_INTERVAL_MS = 2500;
const POLL_BUDGET_MS = 8 * 60 * 1000; // generous: AI can take 2+ minutes

async function pollJobUntilDone(
  jobId: string,
  childId: string,
  type: string,
  startedAt: number,
  onStage?: (stage: GenerationStage) => void,
  contextKey?: string,
): Promise<{ data: any; error: any }> {
  const deadline = Date.now() + POLL_BUDGET_MS;
  let lastStage: string | null = null;
  let consecutiveNetworkErrors = 0;

  while (Date.now() < deadline) {
    let token: string | null = null;
    try {
      token = await getAccessToken();
    } catch {
      // treat as transient
    }
    if (!token) {
      return { data: null, error: new Error("חיבור פג תוקף, אנא התחבר מחדש") };
    }

    try {
      const poll = await fetchJson(
        `${import.meta.env.BASE_URL}api/smart-content-jobs/${jobId}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );

      if (poll.status === 404) {
        // Server restarted and lost the job. The finished report (if any) is
        // still durable in ai_reports — check for one created after job start.
        clearPendingJob(childId, type, contextKey);
        const recovered = await recoverFromReports(childId, type, startedAt);
        if (recovered) return { data: recovered, error: null };
        return {
          data: null,
          error: new Error("השרת הופעל מחדש במהלך היצירה. אנא נסה שוב."),
        };
      }

      if (poll.ok && poll.json) {
        consecutiveNetworkErrors = 0;
        const stage = poll.json.stage as string;
        if (stage !== lastStage && (stage === "collecting" || stage === "ai" || stage === "saving")) {
          lastStage = stage;
          onStage?.(stage as GenerationStage);
        }
        if (stage === "done") {
          clearPendingJob(childId, type, contextKey);
          const resultStatus = poll.json.resultStatus;
          if (typeof resultStatus === "number" && resultStatus >= 400) {
            return {
              data: null,
              error: generationError(
                poll.json.result?.error || poll.json.result?.message,
                "שגיאה ביצירת הדוח",
                poll.json.result?.code,
              ),
            };
          }
          return { data: poll.json.result, error: null };
        }
        if (stage === "error") {
          clearPendingJob(childId, type, contextKey);
          return {
            data: null,
            error: generationError(
              poll.json.result?.error || poll.json.error,
              "שגיאה ביצירת הדוח",
              poll.json.result?.code || poll.json.error_code,
            ),
          };
        }
      }
    } catch {
      // Transient network error (e.g. brief offline) — keep polling; the job
      // continues server-side regardless.
      consecutiveNetworkErrors++;
      if (consecutiveNetworkErrors > 20) {
        return {
          data: null,
          error: new Error("אבד הקשר עם השרת. הדוח ימשיך להיווצר ברקע ויופיע בפרופיל המטופל."),
        };
      }
    }

    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }

  return {
    data: null,
    error: new Error("היצירה נמשכת זמן רב מהרגיל. הדוח יופיע בפרופיל המטופל כשיושלם."),
  };
}

/** Map client type names to the ai_reports.type column values. */
const REPORT_TYPE_MAP: Record<string, string> = {
  iep: "iep",
  initial_iep: "iep",
  summary: "progress",
  report: "progress",
  parent_snapshot: "progress",
  progress_check: "progress",
};

/**
 * Fallback recovery: look in ai_reports for a report of the right type
 * created after the job started (server saves the finished report there).
 */
async function recoverFromReports(
  childId: string,
  type: string,
  startedAt: number,
): Promise<any | null> {
  try {
    const reportType = REPORT_TYPE_MAP[type];
    if (!reportType) return null;
    const { data } = await supabase
      .from("ai_reports")
      .select("id, content, title, created_at")
      .eq("child_id", childId)
      .eq("type", reportType)
      .gte("created_at", new Date(startedAt - 60_000).toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!data) return null;
    return { success: true, data: data.content, recovered: true };
  } catch {
    return null;
  }
}
