import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_MAX_ATTEMPTS,
  buildDedupeKey,
  classifyGenerationError,
  decideDuplicate,
  notificationCopy,
  resultHref,
  snapshotFromBody,
  isEmptyReturningError,
  type DurableJobRecord,
  type GenerationRequestSnapshot,
  type JobStatus,
  safeJobRequestFromBody,
} from "../../lib/generation-jobs";

function adminClient(): SupabaseClient {
  const url = process.env.VITE_SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!url || !key) throw new Error("missing supabase env");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function mapRow(row: any): DurableJobRecord {
  return {
    id: row.id,
    therapist_id: row.therapist_id,
    child_id: row.child_id,
    type: row.type,
    dedupe_key: row.dedupe_key,
    request: row.request,
    status: row.status,
    stage: row.stage,
    attempt_count: row.attempt_count,
    max_attempts: row.max_attempts,
    error_code: row.error_code,
    error_message: row.error_message,
    result: row.result,
    report_id: row.report_id,
    used_fallback: row.used_fallback,
    created_at: row.created_at,
    updated_at: row.updated_at,
    started_at: row.started_at,
    finished_at: row.finished_at,
  };
}

export async function persistNewJob(input: {
  id: string;
  therapistId: string;
  body: Record<string, unknown>;
}): Promise<DurableJobRecord> {
  const snapshot = snapshotFromBody(input.body);
  const persistedRequest = safeJobRequestFromBody(input.body);
  const dedupe_key = buildDedupeKey(input.therapistId, snapshot);
  const now = new Date().toISOString();
  const row = {
    id: input.id,
    therapist_id: input.therapistId,
    child_id: snapshot.childId,
    type: snapshot.type,
    dedupe_key,
    request: persistedRequest,
    status: "queued" as JobStatus,
    stage: "queued",
    attempt_count: 0,
    max_attempts: DEFAULT_MAX_ATTEMPTS,
    created_at: now,
    updated_at: now,
  };
  const admin = adminClient();
  const { error } = await admin.from("ai_generation_jobs").insert(row);
  if (error && !isEmptyReturningError(error.message)) {
    throw new Error(error.message || "failed to persist generation job");
  }
  const { data, error: readError } = await admin
    .from("ai_generation_jobs")
    .select("*")
    .eq("id", input.id)
    .maybeSingle();
  if (readError || !data) {
    throw new Error(readError?.message || error?.message || "failed to persist generation job");
  }
  return mapRow(data);
}

export async function findReusableJob(
  therapistId: string,
  body: Record<string, unknown>,
): Promise<{ decision: ReturnType<typeof decideDuplicate>; job: DurableJobRecord | null }> {
  const snapshot = snapshotFromBody(body);
  const key = buildDedupeKey(therapistId, snapshot);
  const admin = adminClient();
  const query = admin
    .from("ai_generation_jobs")
    .select("*")
    .eq("therapist_id", therapistId)
    .eq("type", snapshot.type);
  const { data: rows } = await (snapshot.childId
    ? query.eq("child_id", snapshot.childId)
    : query.is("child_id", null))
    .order("created_at", { ascending: false })
    .limit(8);

  const jobs = (rows || []).map(mapRow);
  const active = jobs.find((j) => j.status === "queued" || j.status === "running") || null;
  // One-click buttons send force=true to mint a fresh document. Reuse an
  // in-flight job to absorb double-clicks, but never return yesterday's
  // completed result as if a new update had been created.
  if (snapshot.force) {
    if (active) return { decision: "reuse_active", job: active };
    return { decision: "start_new", job: null };
  }
  const completed =
    jobs.find((j) => j.status === "done" && j.dedupe_key === key && (j.result as any)?.payload) || null;
  const decision = decideDuplicate({
    active,
    completed: completed
      ? {
          id: completed.id,
          finishedAt: completed.finished_at ? new Date(completed.finished_at).getTime() : null,
          reportId: completed.report_id,
        }
      : null,
  });
  if (decision === "reuse_active") return { decision, job: active };
  if (decision === "return_completed") return { decision, job: completed };
  return { decision, job: null };
}

export async function getDurableJob(id: string): Promise<DurableJobRecord | null> {
  const { data, error } = await adminClient()
    .from("ai_generation_jobs")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  return mapRow(data);
}

export async function listTherapistJobs(
  therapistId: string,
  limit = 20,
): Promise<DurableJobRecord[]> {
  const { data } = await adminClient()
    .from("ai_generation_jobs")
    .select("*")
    .eq("therapist_id", therapistId)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data || []).map(mapRow);
}

export async function listIncompleteJobs(): Promise<DurableJobRecord[]> {
  const { data } = await adminClient()
    .from("ai_generation_jobs")
    .select("*")
    .in("status", ["queued", "running"])
    .gte("created_at", new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString())
    .order("created_at", { ascending: true });
  return (data || []).map(mapRow);
}

export async function updateDurableJob(
  id: string,
  patch: Record<string, unknown>,
): Promise<void> {
  const { error } = await adminClient()
    .from("ai_generation_jobs")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) {
    console.error(`[durable-jobs] update ${id} failed:`, error.message);
  }
}

export async function insertGenerationNotification(input: {
  therapistId: string;
  jobId: string;
  childId: string | null;
  type: string;
  success: boolean;
  childName?: string | null;
  error?: string | null;
  reportId?: string | null;
}): Promise<void> {
  const copy = notificationCopy(input);
  const { error } = await adminClient().from("generation_notifications").insert({
    therapist_id: input.therapistId,
    job_id: input.jobId,
    child_id: input.childId,
    kind: input.success ? "ready" : "error",
    title: copy.title,
    message: copy.message,
    href: resultHref(input.childId, input.reportId),
  });
  if (error) {
    console.error("[durable-jobs] notification insert failed:", error.message);
  }
}

export async function listNotifications(therapistId: string, unreadOnly = false) {
  let q = adminClient()
    .from("generation_notifications")
    .select("*")
    .eq("therapist_id", therapistId)
    .order("created_at", { ascending: false })
    .limit(30);
  if (unreadOnly) q = q.eq("is_read", false);
  const { data } = await q;
  return data || [];
}

export async function markNotificationRead(therapistId: string, id: string) {
  await adminClient()
    .from("generation_notifications")
    .update({ is_read: true })
    .eq("id", id)
    .eq("therapist_id", therapistId);
}

export function shouldRetryJob(job: DurableJobRecord, errorMessage: string): boolean {
  if (job.attempt_count >= job.max_attempts) return false;
  return classifyGenerationError(errorMessage) === "transient";
}

export function requestToBody(request: GenerationRequestSnapshot): Record<string, unknown> {
  return {
    type: request.type,
    childId: request.childId,
    profession: request.profession,
    ...(request.therapistNotes ? { therapistNotes: request.therapistNotes } : {}),
    ...(request.approvedGoals ? { approvedGoals: request.approvedGoals } : {}),
    ...(request.customTemplateContent ? { customTemplateContent: request.customTemplateContent } : {}),
    ...(request.initialObservation !== undefined ? { initialObservation: request.initialObservation } : {}),
    period: request.period,
    sessionDate: request.sessionDate,
    therapistInstruction: request.therapistInstruction,
    automatic: request.automatic,
    force: request.force,
    operation: request.operation,
    targetRoute: request.targetRoute,
    scope: request.scope,
    organizationId: request.organizationId,
    cycleId: request.cycleId,
    stepId: request.stepId,
    profileId: request.profileId,
    schoolYear: request.schoolYear,
    estimatedSessions: request.estimatedSessions,
    targetGoalId: request.targetGoalId,
  };
}
