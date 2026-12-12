import { afterEach, describe, expect, it, vi } from "vitest";
import {
  deferStartupBackgroundJobs,
  STARTUP_BACKGROUND_JOBS_DELAY_MS,
} from "../src/lib/startup-background-jobs";

describe("startup background job delay", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not start background work during the first 120 seconds", () => {
    vi.useFakeTimers();
    const startJobs = vi.fn();

    deferStartupBackgroundJobs(startJobs);

    vi.advanceTimersByTime(STARTUP_BACKGROUND_JOBS_DELAY_MS - 1);
    expect(startJobs).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(startJobs).toHaveBeenCalledOnce();
  });
});
