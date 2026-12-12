export const STARTUP_BACKGROUND_JOBS_DELAY_MS = 120_000;

export function shouldRunStartupBackgroundJobs(
  nodeEnv: string | undefined,
  vitest: string | undefined,
): boolean {
  return nodeEnv !== "test" && vitest === undefined;
}

export function deferStartupBackgroundJobs(
  startJobs: () => void,
  delayMs = STARTUP_BACKGROUND_JOBS_DELAY_MS,
  environment = {
    nodeEnv: process.env.NODE_ENV,
    vitest: process.env.VITEST,
  },
): ReturnType<typeof setTimeout> | null {
  if (!shouldRunStartupBackgroundJobs(environment.nodeEnv, environment.vitest)) {
    return null;
  }

  const timer = setTimeout(startJobs, delayMs);
  timer.unref?.();
  return timer;
}
