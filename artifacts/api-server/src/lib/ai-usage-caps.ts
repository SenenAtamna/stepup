import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Response } from "express";

export const AI_USAGE_CAP_NEAR_LIMIT_PERCENT = 80;
export const AI_USAGE_CAP_MAX_TOKENS = 100_000_000;
export const AI_USAGE_CAP_TIME_ZONE = "Asia/Jerusalem";
export const AI_USAGE_CAP_UNAVAILABLE_MESSAGE =
  "לא ניתן לבדוק כרגע את מכסת השימוש. אפשר לנסות שוב בעוד רגע.";

export type AiUsageCapDefaults = {
  dailyTokenCap: number;
  monthlyTokenCap: number;
  timeZone: string;
};

export type AiUsageCapOverride = {
  dailyTokenCap: number | null;
  monthlyTokenCap: number | null;
};

export type AiUsageCapWindow = {
  usedTokens: number;
  limitTokens: number;
  utilizationPercent: number;
  nearLimit: boolean;
  exceeded: boolean;
  resetAt: string;
  overrideTokenCap: number | null;
};

export type AiUsageCapStatus = {
  adminExempt: boolean;
  allowed: boolean;
  daily: AiUsageCapWindow;
  monthly: AiUsageCapWindow;
};

export type AiUsageWindowBounds = {
  dayStart: Date;
  monthStart: Date;
  dayReset: Date;
  monthReset: Date;
};

export type AiUsageCapRepository = {
  isAdmin: (therapistId: string) => Promise<boolean>;
  getOverride: (therapistId: string) => Promise<AiUsageCapOverride | null>;
  getUsageTotals: (
    therapistId: string,
    monthStart: Date,
    dayStart: Date,
    now: Date,
  ) => Promise<{ dailyTokens: number; monthlyTokens: number }>;
};

function boundedEnvironmentCap(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > AI_USAGE_CAP_MAX_TOKENS) {
    return fallback;
  }
  return parsed;
}

export function getAiUsageCapDefaults(
  environment: NodeJS.ProcessEnv = process.env,
): AiUsageCapDefaults {
  const timeZone = environment.AI_USAGE_TIME_ZONE?.trim() || AI_USAGE_CAP_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en", { timeZone }).format(new Date(0));
  } catch {
    return {
      dailyTokenCap: boundedEnvironmentCap(environment.AI_DAILY_TOKEN_CAP, 250_000),
      monthlyTokenCap: boundedEnvironmentCap(environment.AI_MONTHLY_TOKEN_CAP, 2_000_000),
      timeZone: AI_USAGE_CAP_TIME_ZONE,
    };
  }
  return {
    dailyTokenCap: boundedEnvironmentCap(environment.AI_DAILY_TOKEN_CAP, 250_000),
    monthlyTokenCap: boundedEnvironmentCap(environment.AI_MONTHLY_TOKEN_CAP, 2_000_000),
    timeZone,
  };
}

type ZonedDateParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

function getZonedDateParts(date: Date, timeZone: string): ZonedDateParts {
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
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
    second: Number(values.second),
  };
}

function localCalendarTimeToUtc(
  parts: Pick<ZonedDateParts, "year" | "month" | "day">,
  timeZone: string,
): Date {
  const targetUtc = Date.UTC(parts.year, parts.month - 1, parts.day);
  let guess = targetUtc;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const local = getZonedDateParts(new Date(guess), timeZone);
    const representedUtc = Date.UTC(
      local.year,
      local.month - 1,
      local.day,
      local.hour,
      local.minute,
      local.second,
    );
    const correction = targetUtc - representedUtc;
    guess += correction;
    if (correction === 0) break;
  }
  return new Date(guess);
}

export function getAiUsageWindowBounds(
  now = new Date(),
  timeZone = getAiUsageCapDefaults().timeZone,
): AiUsageWindowBounds {
  const localNow = getZonedDateParts(now, timeZone);
  const nextDayCalendar = new Date(Date.UTC(localNow.year, localNow.month - 1, localNow.day + 1));
  const nextMonthCalendar = new Date(Date.UTC(localNow.year, localNow.month, 1));
  const today = { year: localNow.year, month: localNow.month, day: localNow.day };
  const firstOfMonth = { year: localNow.year, month: localNow.month, day: 1 };
  return {
    dayStart: localCalendarTimeToUtc(today, timeZone),
    monthStart: localCalendarTimeToUtc(firstOfMonth, timeZone),
    dayReset: localCalendarTimeToUtc({
      year: nextDayCalendar.getUTCFullYear(),
      month: nextDayCalendar.getUTCMonth() + 1,
      day: nextDayCalendar.getUTCDate(),
    }, timeZone),
    monthReset: localCalendarTimeToUtc({
      year: nextMonthCalendar.getUTCFullYear(),
      month: nextMonthCalendar.getUTCMonth() + 1,
      day: nextMonthCalendar.getUTCDate(),
    }, timeZone),
  };
}

function makeWindow(
  usedTokens: number,
  limitTokens: number,
  resetAt: Date,
  overrideTokenCap: number | null,
): AiUsageCapWindow {
  const safeUsedTokens = Math.max(0, Math.floor(usedTokens));
  const safeLimitTokens = Math.max(0, Math.floor(limitTokens));
  const utilizationPercent = safeLimitTokens === 0
    ? 100
    : Number(((safeUsedTokens / safeLimitTokens) * 100).toFixed(1));
  return {
    usedTokens: safeUsedTokens,
    limitTokens: safeLimitTokens,
    utilizationPercent,
    nearLimit: utilizationPercent >= AI_USAGE_CAP_NEAR_LIMIT_PERCENT,
    exceeded: safeUsedTokens >= safeLimitTokens,
    resetAt: resetAt.toISOString(),
    overrideTokenCap,
  };
}

export function calculateAiUsageCapStatus(input: {
  isAdmin: boolean;
  usedDailyTokens: number;
  usedMonthlyTokens: number;
  defaults: AiUsageCapDefaults;
  override?: AiUsageCapOverride | null;
  now?: Date;
}): AiUsageCapStatus {
  const now = input.now ?? new Date();
  const bounds = getAiUsageWindowBounds(now, input.defaults.timeZone);
  const override = input.override ?? { dailyTokenCap: null, monthlyTokenCap: null };
  const dailyOverride = isValidAiUsageTokenCap(override.dailyTokenCap)
    ? override.dailyTokenCap
    : null;
  const monthlyOverride = isValidAiUsageTokenCap(override.monthlyTokenCap)
    ? override.monthlyTokenCap
    : null;
  const hasOverride = dailyOverride !== null || monthlyOverride !== null;
  const adminExempt = input.isAdmin && !hasOverride;
  const dailyLimit = dailyOverride ?? input.defaults.dailyTokenCap;
  const monthlyLimit = monthlyOverride ?? input.defaults.monthlyTokenCap;
  const daily = makeWindow(
    input.usedDailyTokens,
    dailyLimit,
    bounds.dayReset,
    dailyOverride,
  );
  const monthly = makeWindow(
    input.usedMonthlyTokens,
    monthlyLimit,
    bounds.monthReset,
    monthlyOverride,
  );
  return {
    adminExempt,
    allowed: adminExempt || (!daily.exceeded && !monthly.exceeded),
    daily,
    monthly,
  };
}

export function isMissingAiUsageCapOverrideSchema(error: unknown): boolean {
  const code = error && typeof error === "object" && "code" in error
    ? String((error as { code?: unknown }).code || "")
    : "";
  return code === "42P01" || code === "PGRST205" || code === "PGRST204";
}

function serviceRoleClient(): SupabaseClient {
  const url = process.env.VITE_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new Error("AI usage cap service configuration unavailable");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function numericTokenCount(value: unknown): number {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
}

export const supabaseAiUsageCapRepository: AiUsageCapRepository = {
  async isAdmin(therapistId) {
    const { data, error } = await serviceRoleClient()
      .from("profiles")
      .select("is_admin")
      .eq("id", therapistId)
      .maybeSingle();
    if (error) throw error;
    return data?.is_admin === true;
  },
  async getOverride(therapistId) {
    const { data, error } = await serviceRoleClient()
      .from("ai_usage_cap_overrides")
      .select("daily_token_cap, monthly_token_cap")
      .eq("therapist_id", therapistId)
      .maybeSingle();
    if (error) {
      if (isMissingAiUsageCapOverrideSchema(error)) return null;
      throw error;
    }
    return data
      ? {
          dailyTokenCap: data.daily_token_cap == null ? null : Number(data.daily_token_cap),
          monthlyTokenCap:
            data.monthly_token_cap == null ? null : Number(data.monthly_token_cap),
        }
      : null;
  },
  async getUsageTotals(therapistId, monthStart, dayStart, now) {
    const client = serviceRoleClient();
    let dailyTokens = 0;
    let monthlyTokens = 0;
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await client
        .from("ai_usage_events")
        .select("total_tokens, created_at")
        .eq("therapist_id", therapistId)
        .gte("created_at", monthStart.toISOString())
        .lt("created_at", now.toISOString())
        .order("created_at", { ascending: true })
        .range(offset, offset + 999);
      if (error) throw error;
      const page = data ?? [];
      for (const event of page) {
        const count = numericTokenCount(event.total_tokens);
        monthlyTokens += count;
        if (new Date(event.created_at).getTime() >= dayStart.getTime()) {
          dailyTokens += count;
        }
      }
      if (page.length < 1000) break;
    }
    return { dailyTokens, monthlyTokens };
  },
};

export async function getAiUsageCapStatus(
  therapistId: string,
  options: {
    now?: Date;
    repository?: AiUsageCapRepository;
    defaults?: AiUsageCapDefaults;
  } = {},
): Promise<AiUsageCapStatus> {
  const now = options.now ?? new Date();
  const defaults = options.defaults ?? getAiUsageCapDefaults();
  const repository = options.repository ?? supabaseAiUsageCapRepository;
  const isAdmin = await repository.isAdmin(therapistId);
  let override: AiUsageCapOverride | null = null;
  try {
    override = await repository.getOverride(therapistId);
  } catch (error) {
    if (!isMissingAiUsageCapOverrideSchema(error)) throw error;
  }
  const hasOverride =
    override?.dailyTokenCap != null || override?.monthlyTokenCap != null;
  if (isAdmin && !hasOverride) {
    return calculateAiUsageCapStatus({
      isAdmin,
      usedDailyTokens: 0,
      usedMonthlyTokens: 0,
      defaults,
      override,
      now,
    });
  }
  const bounds = getAiUsageWindowBounds(now, defaults.timeZone);
  const usage = await repository.getUsageTotals(
    therapistId,
    bounds.monthStart,
    bounds.dayStart,
    now,
  );
  return calculateAiUsageCapStatus({
    isAdmin,
    usedDailyTokens: usage.dailyTokens,
    usedMonthlyTokens: usage.monthlyTokens,
    defaults,
    override,
    now,
  });
}

function resetTimeForExceededWindow(status: AiUsageCapStatus): Date {
  const resetTimes = [
    status.daily.exceeded ? new Date(status.daily.resetAt).getTime() : 0,
    status.monthly.exceeded ? new Date(status.monthly.resetAt).getTime() : 0,
  ];
  return new Date(Math.max(...resetTimes));
}

export function formatAiUsageCapExceededMessage(
  status: AiUsageCapStatus,
  timeZone = getAiUsageCapDefaults().timeZone,
): string {
  const dailyExceeded = status.daily.exceeded;
  const monthlyExceeded = status.monthly.exceeded;
  const period = dailyExceeded && monthlyExceeded
    ? "היומית והחודשית"
    : dailyExceeded
      ? "היומית"
      : "החודשית";
  const resetAt = resetTimeForExceededWindow(status);
  const formattedReset = new Intl.DateTimeFormat("he-IL", {
    timeZone,
    dateStyle: "full",
    timeStyle: "short",
  }).format(resetAt);
  return `מכסת השימוש ${period} בבינה מלאכותית נוצלה. אפשר לנסות שוב ב־${formattedReset}.`;
}

export async function enforceAiUsageCap(
  therapistId: string,
  response: Pick<Response, "set" | "status" | "json">,
  options: {
    now?: Date;
    repository?: AiUsageCapRepository;
    defaults?: AiUsageCapDefaults;
  } = {},
): Promise<boolean> {
  let status: AiUsageCapStatus;
  try {
    status = await getAiUsageCapStatus(therapistId, options);
  } catch {
    response.status(503).json({
      error: AI_USAGE_CAP_UNAVAILABLE_MESSAGE,
      code: "ai_usage_cap_unavailable",
    });
    return false;
  }
  if (status.allowed) return true;
  const resetAt = resetTimeForExceededWindow(status);
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((resetAt.getTime() - (options.now ?? new Date()).getTime()) / 1000),
  );
  response.set("Retry-After", String(retryAfterSeconds));
  response.status(429).json({
    error: formatAiUsageCapExceededMessage(status, options.defaults?.timeZone),
    code: "ai_usage_cap_exceeded",
    resetAt: resetAt.toISOString(),
    daily: {
      usedTokens: status.daily.usedTokens,
      limitTokens: status.daily.limitTokens,
      resetAt: status.daily.resetAt,
    },
    monthly: {
      usedTokens: status.monthly.usedTokens,
      limitTokens: status.monthly.limitTokens,
      resetAt: status.monthly.resetAt,
    },
  });
  return false;
}

export function isValidAiUsageTokenCap(value: unknown): value is number | null {
  return value === null ||
    (typeof value === "number" &&
      Number.isSafeInteger(value) &&
      value >= 0 &&
      value <= AI_USAGE_CAP_MAX_TOKENS);
}

export async function saveAiUsageCapOverride(input: {
  admin: SupabaseClient;
  therapistId: string;
  updatedBy: string;
  dailyTokenCap: number | null;
  monthlyTokenCap: number | null;
}): Promise<void> {
  if (input.dailyTokenCap === null && input.monthlyTokenCap === null) {
    const { error } = await input.admin
      .from("ai_usage_cap_overrides")
      .delete()
      .eq("therapist_id", input.therapistId);
    if (error) throw error;
    return;
  }
  const { error } = await input.admin.from("ai_usage_cap_overrides").upsert(
    {
      therapist_id: input.therapistId,
      daily_token_cap: input.dailyTokenCap,
      monthly_token_cap: input.monthlyTokenCap,
      updated_by: input.updatedBy,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "therapist_id" },
  );
  if (error) throw error;
}
