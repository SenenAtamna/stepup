export const STARTUP_BACKGROUND_JOBS_DELAY_MS = 120_000;

export function deferStartupBackgroundJobs(
  startJobs: () => void,
  delayMs = STARTUP_BACKGROUND_JOBS_DELAY_MS,
): ReturnType<typeof setTimeout> {
  const timer = setTimeout(startJobs, delayMs);
  timer.unref?.();
  return timer;
}
