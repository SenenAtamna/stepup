import { describe, expect, it, vi } from "vitest";
import {
  calculateAiUsageCapStatus,
  enforceAiUsageCap,
  formatAiUsageCapExceededMessage,
  getAiUsageCapDefaults,
  getAiUsageCapStatus,
  getAiUsageWindowBounds,
  type AiUsageCapRepository,
} from "../src/lib/ai-usage-caps";

const defaults = {
  dailyTokenCap: 100,
  monthlyTokenCap: 1_000,
  timeZone: "Asia/Jerusalem",
};

function repository(options: {
  admin?: boolean;
  override?: { dailyTokenCap: number | null; monthlyTokenCap: number | null } | null;
  dailyTokens?: number;
  monthlyTokens?: number;
  overrideError?: unknown;
} = {}): AiUsageCapRepository {
  return {
    isAdmin: vi.fn(async () => options.admin === true),
    getOverride: vi.fn(async () => {
      if (options.overrideError) throw options.overrideError;
      return options.override ?? null;
    }),
    getUsageTotals: vi.fn(async () => ({
      dailyTokens: options.dailyTokens ?? 0,
      monthlyTokens: options.monthlyTokens ?? 0,
    })),
  };
}

function responseMock() {
  const response: any = {
    set: vi.fn(),
    status: vi.fn(),
    json: vi.fn(),
  };
  response.set.mockReturnValue(response);
  response.status.mockReturnValue(response);
  return response;
}

describe("per-user AI usage caps", () => {
  it("uses the documented defaults and Israel calendar windows", () => {
    expect(getAiUsageCapDefaults({} as NodeJS.ProcessEnv)).toEqual({
      dailyTokenCap: 250_000,
      monthlyTokenCap: 2_000_000,
      timeZone: "Asia/Jerusalem",
    });
    const bounds = getAiUsageWindowBounds(
      new Date("2026-12-04T08:00:00.000Z"),
      "Asia/Jerusalem",
    );
    expect(bounds.dayStart.toISOString()).toBe("2026-12-03T22:00:00.000Z");
    expect(bounds.dayReset.toISOString()).toBe("2026-12-04T22:00:00.000Z");
    expect(bounds.monthStart.toISOString()).toBe("2026-11-30T22:00:00.000Z");
    expect(bounds.monthReset.toISOString()).toBe("2026-12-31T22:00:00.000Z");
  });

  it("returns a Hebrew 429 with the precise daily reset and Retry-After", async () => {
    const now = new Date("2026-12-04T08:00:00.000Z");
    const res = responseMock();
    const allowed = await enforceAiUsageCap("user-1", res, {
      now,
      defaults,
      repository: repository({ dailyTokens: 101, monthlyTokens: 300 }),
    });
    expect(allowed).toBe(false);
    expect(res.set).toHaveBeenCalledWith("Retry-After", "50400");
    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      code: "ai_usage_cap_exceeded",
      resetAt: "2026-12-04T22:00:00.000Z",
      error: expect.stringContaining("מכסת השימוש היומית"),
    }));
  });

  it("returns a Hebrew 429 with the monthly reset when only the monthly cap is exceeded", async () => {
    const now = new Date("2026-12-04T08:00:00.000Z");
    const res = responseMock();
    const allowed = await enforceAiUsageCap("user-1", res, {
      now,
      defaults,
      repository: repository({ dailyTokens: 20, monthlyTokens: 1_001 }),
    });
    expect(allowed).toBe(false);
    expect(res.status).toHaveBeenCalledWith(429);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      resetAt: "2026-12-31T22:00:00.000Z",
      error: expect.stringContaining("מכסת השימוש החודשית"),
    }));
  });

  it("releases a daily block automatically after the calendar day resets", async () => {
    const repo = repository({ dailyTokens: 100, monthlyTokens: 500 });
    const beforeReset = await getAiUsageCapStatus("user-1", {
      now: new Date("2026-12-04T21:59:00.000Z"),
      defaults,
      repository: repo,
    });
    const afterReset = await getAiUsageCapStatus("user-1", {
      now: new Date("2026-12-04T22:00:00.000Z"),
      defaults,
      repository: repository({ dailyTokens: 0, monthlyTokens: 500 }),
    });
    expect(beforeReset.allowed).toBe(false);
    expect(afterReset.allowed).toBe(true);
  });

  it("releases a monthly block automatically after the month resets", async () => {
    const beforeReset = await getAiUsageCapStatus("user-1", {
      now: new Date("2026-12-31T21:59:00.000Z"),
      defaults,
      repository: repository({ dailyTokens: 10, monthlyTokens: 1_000 }),
    });
    const afterReset = await getAiUsageCapStatus("user-1", {
      now: new Date("2026-12-31T22:00:00.000Z"),
      defaults,
      repository: repository({ dailyTokens: 0, monthlyTokens: 0 }),
    });
    expect(beforeReset.allowed).toBe(false);
    expect(afterReset.allowed).toBe(true);
  });

  it("does not block an admin by default", async () => {
    const repo = repository({ admin: true, dailyTokens: 10_000, monthlyTokens: 20_000 });
    const status = await getAiUsageCapStatus("admin-1", {
      defaults,
      repository: repo,
    });
    expect(status.adminExempt).toBe(true);
    expect(status.allowed).toBe(true);
    expect(repo.getUsageTotals).not.toHaveBeenCalled();
  });

  it("honors an explicit personal override above the default cap", async () => {
    const status = await getAiUsageCapStatus("user-1", {
      defaults,
      repository: repository({
        dailyTokens: 150,
        monthlyTokens: 1_500,
        override: { dailyTokenCap: 200, monthlyTokenCap: 2_000 },
      }),
    });
    expect(status.allowed).toBe(true);
    expect(status.daily.limitTokens).toBe(200);
    expect(status.monthly.limitTokens).toBe(2_000);
  });

  it("falls back to defaults if the override table is not installed", async () => {
    const status = await getAiUsageCapStatus("user-1", {
      defaults,
      repository: repository({
        dailyTokens: 80,
        monthlyTokens: 500,
        overrideError: { code: "PGRST205" },
      }),
    });
    expect(status.allowed).toBe(true);
    expect(status.daily.limitTokens).toBe(defaults.dailyTokenCap);
    expect(status.monthly.limitTokens).toBe(defaults.monthlyTokenCap);
  });

  it("fails closed with a safe Hebrew service response if usage cannot be read", async () => {
    const res = responseMock();
    const failingRepository = repository();
    failingRepository.getUsageTotals = vi.fn(async () => {
      throw new Error("database unavailable");
    });
    const allowed = await enforceAiUsageCap("user-1", res, {
      defaults,
      repository: failingRepository,
    });
    expect(allowed).toBe(false);
    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({
      error: "לא ניתן לבדוק כרגע את מכסת השימוש. אפשר לנסות שוב בעוד רגע.",
      code: "ai_usage_cap_unavailable",
    });
  });

  it("labels daily and monthly exhaustion without including user data", () => {
    const status = calculateAiUsageCapStatus({
      isAdmin: false,
      usedDailyTokens: 101,
      usedMonthlyTokens: 1_001,
      defaults,
      now: new Date("2026-12-04T08:00:00.000Z"),
    });
    expect(formatAiUsageCapExceededMessage(status)).toContain("היומית והחודשית");
    expect(formatAiUsageCapExceededMessage(status)).toContain("אפשר לנסות שוב ב־");
    expect(formatAiUsageCapExceededMessage(status)).not.toContain("user-");
  });
});
