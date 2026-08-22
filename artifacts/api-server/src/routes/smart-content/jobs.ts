// In-memory job store for long-running smart-content generations.
//
// Why in-memory: the api-server runs as a single process, and the durable
// artifact of a generation is the ai_reports row the job writes on success.
// If the server restarts mid-job, the client falls back to checking
// ai_reports for a report created after the job started.

import { randomUUID } from "node:crypto";

export type JobStage = "collecting" | "ai" | "saving" | "done" | "error";

export interface SmartContentJob {
  id: string;
  userId: string;
  childId: string | null;
  type: string;
  stage: JobStage;
  createdAt: number;
  finishedAt: number | null;
  /** HTTP-ish status + payload of the finished generation (same shape as the sync route). */
  result: { status: number; payload: any } | null;
  error: string | null;
}

const jobs = new Map<string, SmartContentJob>();
/** active job per `${userId}:${childId}:${type}` to prevent duplicates */
const activeByKey = new Map<string, string>();

const FINISHED_TTL_MS = 30 * 60 * 1000; // keep finished jobs 30 min for late pollers
const STALE_ACTIVE_MS = 15 * 60 * 1000; // an "active" job older than this is considered dead

function dedupeKey(userId: string, childId: string | null, type: string): string {
  return `${userId}:${childId ?? "none"}:${type}`;
}

function cleanup() {
  const now = Date.now();
  for (const [id, job] of jobs) {
    const isFinished = job.stage === "done" || job.stage === "error";
    if (isFinished && job.finishedAt && now - job.finishedAt > FINISHED_TTL_MS) {
      jobs.delete(id);
    } else if (!isFinished && now - job.createdAt > STALE_ACTIVE_MS) {
      // Should not happen (generation has its own timeouts) but never let a
      // stuck record block new generations forever.
      job.stage = "error";
      job.error = "Job timed out";
      job.finishedAt = now;
      const key = dedupeKey(job.userId, job.childId, job.type);
      if (activeByKey.get(key) === id) activeByKey.delete(key);
    }
  }
}

/** Returns the id of an in-flight job for this user+child+type, if any. */
export function findActiveJob(
  userId: string,
  childId: string | null,
  type: string,
): SmartContentJob | null {
  cleanup();
  const id = activeByKey.get(dedupeKey(userId, childId, type));
  if (!id) return null;
  const job = jobs.get(id);
  if (!job || job.stage === "done" || job.stage === "error") return null;
  return job;
}

export function createJob(
  userId: string,
  childId: string | null,
  type: string,
  id?: string,
): SmartContentJob {
  cleanup();
  const job: SmartContentJob = {
    id: id || randomUUID(),
    userId,
    childId,
    type,
    stage: "collecting",
    createdAt: Date.now(),
    finishedAt: null,
    result: null,
    error: null,
  };
  jobs.set(job.id, job);
  activeByKey.set(dedupeKey(userId, childId, type), job.id);
  return job;
}

export function setJobStage(jobId: string, stage: JobStage) {
  const job = jobs.get(jobId);
  if (job && job.stage !== "done" && job.stage !== "error") {
    job.stage = stage;
  }
}

export function finishJob(jobId: string, result: { status: number; payload: any }) {
  const job = jobs.get(jobId);
  if (!job) return;
  job.stage = result.status >= 400 ? "error" : "done";
  job.error = result.status >= 400 ? result.payload?.error || "Generation failed" : null;
  job.result = result;
  job.finishedAt = Date.now();
  const key = dedupeKey(job.userId, job.childId, job.type);
  if (activeByKey.get(key) === jobId) activeByKey.delete(key);
}

export function failJob(jobId: string, message: string) {
  finishJob(jobId, { status: 500, payload: { error: message } });
}

export function getJob(jobId: string): SmartContentJob | null {
  cleanup();
  return jobs.get(jobId) ?? null;
}
