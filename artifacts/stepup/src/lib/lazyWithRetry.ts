import { lazy, type ComponentType } from "react";

type DynamicImport<T extends ComponentType<any>> = () => Promise<{
  default: T;
}>;

const RETRY_KEY_PREFIX = "stepup:lazy-import-retry:";

export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /(?:dynamically imported module|importing a module script failed|failed to fetch dynamically imported module|chunkloaderror|loading chunk)/i.test(
    message,
  );
}

/**
 * A published app can briefly have an old HTML shell pointing at hashed
 * chunks that are no longer available. Retry that navigation once with a
 * fresh document; all other runtime errors are allowed to reach the route
 * error boundary normally.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: DynamicImport<T>,
  name: string,
) {
  return lazy(async () => {
    try {
      const module = await importer();
      try {
        window.sessionStorage.removeItem(`${RETRY_KEY_PREFIX}${name}`);
      } catch {
        // Storage can be unavailable in privacy-restricted browsers.
      }
      return module;
    } catch (error) {
      if (!isChunkLoadError(error)) throw error;

      const key = `${RETRY_KEY_PREFIX}${name}`;
      let alreadyRetried = false;
      try {
        alreadyRetried = window.sessionStorage.getItem(key) === "1";
        if (!alreadyRetried) window.sessionStorage.setItem(key, "1");
      } catch {
        // If storage is unavailable, avoid a reload loop by failing normally.
        throw error;
      }

      if (!alreadyRetried) {
        window.location.reload();
        await new Promise<never>(() => {});
      }

      throw error;
    }
  });
}