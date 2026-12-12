import { afterEach, describe, expect, it, vi } from "vitest";
import {
  deferStartupBackgroundJobs,
  shouldRunStartupBackgroundJobs,
  STARTUP_BACKGROUND_JOBS_DELAY_MS,
} from "../src/lib/startup-background-jobs";

describe("startup background job delay", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not start background work during the first 120 seconds", () => {
    vi.useFakeTimers();
    const startJobs = vi.fn();

    deferStartupBackgroundJobs(startJobs, undefined, {
      nodeEnv: "development",
      vitest: undefined,
    });

    vi.advanceTimersByTime(STARTUP_BACKGROUND_JOBS_DELAY_MS - 1);
    expect(startJobs).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(startJobs).toHaveBeenCalledOnce();
  });

  it("does not run startup background jobs in test or Vitest environments", () => {
    expect(shouldRunStartupBackgroundJobs("test", undefined)).toBe(false);
    expect(shouldRunStartupBackgroundJobs("production", "true")).toBe(false);
    expect(shouldRunStartupBackgroundJobs("development", "")).toBe(false);
    expect(shouldRunStartupBackgroundJobs("production", undefined)).toBe(true);

    const startJobs = vi.fn();
    expect(deferStartupBackgroundJobs(startJobs, undefined, {
      nodeEnv: "test",
      vitest: undefined,
    })).toBeNull();
    expect(deferStartupBackgroundJobs(startJobs, undefined, {
      nodeEnv: "production",
      vitest: "true",
    })).toBeNull();
    expect(startJobs).not.toHaveBeenCalled();
  });
});
