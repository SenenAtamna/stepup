import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

export const WORKSHEET_DAILY_LIMIT = 5;
export const WORKSHEET_USAGE_TASK_TYPE = "visual_worksheet";
export const ANNUAL_WORK_PLAN_QUOTA_TASK_TYPE = "annual_work_plan_quota";
const DAILY_QUOTA_TASK_TYPES = [
  WORKSHEET_USAGE_TASK_TYPE,
  ANNUAL_WORK_PLAN_QUOTA_TASK_TYPE,
] as const;
export type WorksheetQuotaTaskType = typeof DAILY_QUOTA_TASK_TYPES[number];

export interface WorksheetQuotaReservation {
  id: string;
  used: number;
  remaining: number;
  taskType: WorksheetQuotaTaskType;
}

export interface WorksheetQuotaStore {
  countSince(input: {
    childId: string;
    since: string;
    taskTypes: readonly WorksheetQuotaTaskType[];
  }): Promise<number>;
  reserve(input: {
    reservationId: string;
    therapistId: string;
    childId: string;
    createdAt: string;
    taskType: WorksheetQuotaTaskType;
  }): Promise<void>;
  release(input: {
    therapistId: string;
    childId: string;
    reservationId: string;
    taskType: WorksheetQuotaTaskType;
  }): Promise<void>;
}

export class WorksheetQuotaExceededError extends Error {
  constructor(readonly used: number) {
    super("worksheet_quota_exceeded");
    this.name = "WorksheetQuotaExceededError";
  }
}

export class WorksheetQuotaUnavailableError extends Error {
  constructor() {
    super("worksheet_quota_unavailable");
    this.name = "WorksheetQuotaUnavailableError";
  }
}

function localDateParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

export function startOfWorksheetQuotaDay(
  now: Date,
  timeZone = "Asia/Jerusalem",
): Date {
  const today = localDateParts(now, timeZone);
  const year = Number(today.year);
  const month = Number(today.month);
  const day = Number(today.day);
  const targetLocalMidnight = Date.UTC(year, month - 1, day, 0, 0, 0);
  let candidate = targetLocalMidnight;

  // Convert local midnight to UTC without assuming a fixed daylight-saving offset.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const local = localDateParts(new Date(candidate), timeZone);
    const representedLocalTime = Date.UTC(
      Number(local.year),
      Number(local.month) - 1,
      Number(local.day),
      Number(local.hour),
      Number(local.minute),
      Number(local.second),
    );
    const correction = targetLocalMidnight - representedLocalTime;
    candidate += correction;
    if (correction === 0) break;
  }
  return new Date(candidate);
}

export function createWorksheetQuotaService(
  store: WorksheetQuotaStore,
  now: () => Date = () => new Date(),
) {
  const lockTails = new Map<string, Promise<void>>();

  async function withChildLock<T>(key: string, action: () => Promise<T>): Promise<T> {
    const previous = lockTails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    lockTails.set(key, current);
    await previous;
    try {
      return await action();
    } finally {
      release();
      if (lockTails.get(key) === current) lockTails.delete(key);
    }
  }

  return {
    async reserve(
      therapistId: string,
      childId: string,
      taskType: WorksheetQuotaTaskType = WORKSHEET_USAGE_TASK_TYPE,
    ): Promise<WorksheetQuotaReservation> {
      const currentTime = now();
      const lockKey = `${childId}:${startOfWorksheetQuotaDay(currentTime).toISOString()}`;
      return withChildLock(lockKey, async () => {
        let reservationId: string | null = null;
        try {
          const used = await store.countSince({
            childId,
            since: startOfWorksheetQuotaDay(currentTime).toISOString(),
            taskTypes: DAILY_QUOTA_TASK_TYPES,
          });
          if (used >= WORKSHEET_DAILY_LIMIT) {
            throw new WorksheetQuotaExceededError(used);
          }
          reservationId = randomUUID();
          await store.reserve({
            reservationId,
            therapistId,
            childId,
            createdAt: currentTime.toISOString(),
            taskType,
          });
          // Recount after reserving so concurrent API instances cannot each
          // claim the last slot based on the same earlier count.
          const confirmedUsed = await store.countSince({
            childId,
            since: startOfWorksheetQuotaDay(currentTime).toISOString(),
            taskTypes: DAILY_QUOTA_TASK_TYPES,
          });
          if (confirmedUsed > WORKSHEET_DAILY_LIMIT) {
            await store.release({ therapistId, childId, reservationId, taskType });
            throw new WorksheetQuotaExceededError(confirmedUsed - 1);
          }
          return {
            id: reservationId,
            used: confirmedUsed,
            remaining: Math.max(0, WORKSHEET_DAILY_LIMIT - confirmedUsed),
            taskType,
          };
        } catch (error) {
          if (error instanceof WorksheetQuotaExceededError) throw error;
          if (reservationId) {
            try {
              await store.release({ therapistId, childId, reservationId, taskType });
            } catch {
              // Fail closed. A reservation that could not be reconciled still
              // counts toward the limit and cannot grant an extra worksheet.
            }
          }
          throw new WorksheetQuotaUnavailableError();
        }
      });
    },
    async release(
      therapistId: string,
      childId: string,
      reservation: WorksheetQuotaReservation,
    ): Promise<void> {
      await store.release({
        therapistId,
        childId,
        reservationId: reservation.id,
        taskType: reservation.taskType,
      });
    },
  };
}

function createUsageStore(): WorksheetQuotaStore {
  const url = process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    throw new Error("worksheet usage storage is not configured");
  }
  const supabase = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    async countSince({ childId, since, taskTypes }) {
      const { count, error } = await supabase
        .from("ai_usage_events")
        .select("id", { count: "exact", head: true })
        .eq("child_id", childId)
        .in("task_type", [...taskTypes])
        .gte("created_at", since);
      if (error) throw error;
      return count ?? 0;
    },
    async reserve({ reservationId, therapistId, childId, createdAt, taskType }) {
      const { error } = await supabase
        .from("ai_usage_events")
        .insert({
          id: reservationId,
          therapist_id: therapistId,
          child_id: childId,
          task_type: taskType,
          model: "static_catalog",
          attempt: 1,
          input_tokens: 0,
          output_tokens: 0,
          total_tokens: 0,
          estimated_cost_usd: 0,
          created_at: createdAt,
        })
      if (error) throw error;
    },
    async release({ therapistId, childId, reservationId, taskType }) {
      const { error } = await supabase
        .from("ai_usage_events")
        .delete()
        .eq("id", reservationId)
        .eq("therapist_id", therapistId)
        .eq("child_id", childId)
        .eq("task_type", taskType);
      if (error) throw error;
    },
  };
}

let quotaService: ReturnType<typeof createWorksheetQuotaService> | null = null;

function getWorksheetQuotaService() {
  if (!quotaService) {
    try {
      quotaService = createWorksheetQuotaService(createUsageStore());
    } catch {
      throw new WorksheetQuotaUnavailableError();
    }
  }
  return quotaService;
}

export const worksheetQuota = {
  reserve(
    therapistId: string,
    childId: string,
    taskType: WorksheetQuotaTaskType = WORKSHEET_USAGE_TASK_TYPE,
  ) {
    return getWorksheetQuotaService().reserve(therapistId, childId, taskType);
  },
  release(
    therapistId: string,
    childId: string,
    reservation: WorksheetQuotaReservation,
  ) {
    return getWorksheetQuotaService().release(therapistId, childId, reservation);
  },
};
