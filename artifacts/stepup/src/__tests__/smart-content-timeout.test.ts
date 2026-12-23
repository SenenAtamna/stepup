import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetSession } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: mockGetSession,
    },
  },
}));

import { invokeSmartContent } from "@/lib/smartContent";

describe("smart-content request timeout", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "unit-test-token" } },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("aborts a request after 65 seconds and returns Hebrew recovery guidance", async () => {
    const fetchMock = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const pending = invokeSmartContent({ type: "session_note_improvement" });
    for (let turn = 0; turn < 8 && fetchMock.mock.calls.length === 0; turn += 1) {
      await Promise.resolve();
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(65_000);
    const result = await pending;

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][1].signal?.aborted).toBe(true);
    expect(fetchMock.mock.calls[1][0]).toContain("api/system-monitoring/client-ai-timeouts");
    expect(result.data).toBeNull();
    expect(result.error.message).toContain("ארכה זמן רב מדי");
    expect(result.error.code).toBe("ai_timeout");
  });
});
