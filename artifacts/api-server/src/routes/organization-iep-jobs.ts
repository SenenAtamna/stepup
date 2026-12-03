import { randomUUID } from "node:crypto";

export type OrganizationIepDraft = {
  summary: string;
  strengths_and_successes: string;
  present_level: string;
  goals: Array<{
    description: string;
    category: string;
    indicators: string;
    strategies: string;
    timeline: string;
  }>;
  recommendations: string;
  parent_recommendations: string;
  sourceSummary: {
    observations: Array<{ id: string; date: string; location: string; excerpt: string }>;
    sessions: Array<{ id: string; date: string; type: string; excerpt: string }>;
    notes: Array<{ id: string; date: string; excerpt: string }>;
    goals: Array<{ id: string; title: string; category: string }>;
    suggestedGoals: Array<{ title: string; category: string }>;
    priorPlan: { schoolYear: string; period: string } | null;
    professionalProfile: { id: string; profession: string };
  };
};

export type OrganizationIepDraftJob = {
  id: string;
  userId: string;
  organizationId: string;
  childId: string;
  stage: "collecting" | "ai" | "done" | "error";
  createdAt: number;
  finishedAt: number | null;
  draft: OrganizationIepDraft | null;
  error: string | null;
};

const jobs = new Map<string, OrganizationIepDraftJob>();
const activeByScope = new Map<string, string>();
const FINISHED_TTL_MS = 30 * 60 * 1000;
const ACTIVE_TTL_MS = 5 * 60 * 1000;

function scopeKey(userId: string, organizationId: string, childId: string) {
  return `${userId}:${organizationId}:${childId}`;
}

function cleanup() {
  const now = Date.now();
  for (const [id, job] of jobs) {
    const finished = job.stage === "done" || job.stage === "error";
    if (finished && job.finishedAt && now - job.finishedAt > FINISHED_TTL_MS) {
      jobs.delete(id);
    } else if (!finished && now - job.createdAt > ACTIVE_TTL_MS) {
      job.stage = "error";
      job.error = "הטיוטה לא הושלמה בזמן. אפשר לנסות שוב.";
      job.finishedAt = now;
      const key = scopeKey(job.userId, job.organizationId, job.childId);
      if (activeByScope.get(key) === id) activeByScope.delete(key);
    }
  }
}

export function createOrganizationIepDraftJob(input: {
  userId: string;
  organizationId: string;
  childId: string;
}): { job: OrganizationIepDraftJob; reused: boolean } {
  cleanup();
  const key = scopeKey(input.userId, input.organizationId, input.childId);
  const activeId = activeByScope.get(key);
  const active = activeId ? jobs.get(activeId) : null;
  if (active && active.stage !== "done" && active.stage !== "error") {
    return { job: active, reused: true };
  }

  const job: OrganizationIepDraftJob = {
    id: randomUUID(),
    ...input,
    stage: "collecting",
    createdAt: Date.now(),
    finishedAt: null,
    draft: null,
    error: null,
  };
  jobs.set(job.id, job);
  activeByScope.set(key, job.id);
  return { job, reused: false };
}

export function getActiveOrganizationIepDraftJob(input: {
  userId: string;
  organizationId: string;
  childId: string;
}): OrganizationIepDraftJob | null {
  cleanup();
  const id = activeByScope.get(scopeKey(input.userId, input.organizationId, input.childId));
  const job = id ? jobs.get(id) : null;
  return job && job.stage !== "done" && job.stage !== "error" ? job : null;
}

export function getOrganizationIepDraftJob(id: string) {
  cleanup();
  return jobs.get(id) ?? null;
}

export function updateOrganizationIepDraftJob(
  id: string,
  patch: Partial<Pick<OrganizationIepDraftJob, "stage" | "draft" | "error">>,
) {
  const job = jobs.get(id);
  if (!job || job.stage === "done" || job.stage === "error") return;
  Object.assign(job, patch);
  if (patch.stage === "done" || patch.stage === "error") {
    job.finishedAt = Date.now();
    const key = scopeKey(job.userId, job.organizationId, job.childId);
    if (activeByScope.get(key) === id) activeByScope.delete(key);
  }
}