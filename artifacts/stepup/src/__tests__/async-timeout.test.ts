import { afterEach, describe, expect, it, vi } from "vitest";
import { AsyncTimeoutError, withTimeout } from "@/lib/async-timeout";

afterEach(() => {
  vi.useRealTimers();
});

describe("withTimeout", () => {
  it("returns an operation that completes within the bound", async () => {
    await expect(withTimeout(Promise.resolve("ok"), 100)).resolves.toBe("ok");
  });

  it("rejects a stalled operation at the bound and ignores its late result", async () => {
    vi.useFakeTimers();
    let finish!: (value: string) => void;
    const operation = new Promise<string>((resolve) => {
      finish = resolve;
    });
    const bounded = withTimeout(operation, 1_000, "timeout");
    const assertion = expect(bounded).rejects.toEqual(
      expect.objectContaining<Partial<AsyncTimeoutError>>({
        name: "AsyncTimeoutError",
        message: "timeout",
      }),
    );

    await vi.advanceTimersByTimeAsync(1_000);
    await assertion;
    finish("late");
    await Promise.resolve();
  });
});