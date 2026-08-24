export class AsyncTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AsyncTimeoutError";
  }
}

/**
 * Bounds an external async operation. The timer is always released and a late
 * result can no longer settle the returned promise.
 */
export function withTimeout<T>(
  operation: PromiseLike<T>,
  timeoutMs: number,
  message = "הפעולה ארכה זמן רב מדי",
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = globalThis.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new AsyncTimeoutError(message));
    }, timeoutMs);

    Promise.resolve(operation).then(
      (value) => {
        if (settled) return;
        settled = true;
        globalThis.clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        if (settled) return;
        settled = true;
        globalThis.clearTimeout(timer);
        reject(error);
      },
    );
  });
}