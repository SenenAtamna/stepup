import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetSession, mockRefreshSession } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockRefreshSession: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: mockGetSession,
      refreshSession: mockRefreshSession,
    },
  },
}));

import {
  startAIGenerationJob,
  startBackgroundGeneration,
} from "@/lib/smartContent";

const nowSeconds = () => Math.floor(Date.now() / 1000);

describe("AI generation start token freshness", () => {
  beforeEach(() => {
    mockGetSession.mockReset();
    mockRefreshSession.mockReset();
    vi.stubGlobal("window", { dispatchEvent: vi.fn() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("refreshes a session with under five minutes left before starting a job", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "near-expiry-token", expires_at: nowSeconds() + 299 } },
      error: null,
    });
    mockRefreshSession.mockResolvedValue({
      data: { session: { access_token: "fresh-token", expires_at: nowSeconds() + 3600 } },
      error: null,
    });
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ jobId: "job-fresh", status: "queued" }), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await startAIGenerationJob({
      operation: "smart_content",
      childId: "child-1",
      input: { type: "initial_iep" },
    });

    expect(result).toMatchObject({ ok: true, jobId: "job-fresh" });
    expect(mockRefreshSession).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledOnce();
    const request = fetchMock.mock.calls[0][1] as RequestInit;
    expect(new Headers(request.headers).get("authorization")).toBe("Bearer fresh-token");
  });

  it("refreshes once and retries a start request after a 401", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "current-token", expires_at: nowSeconds() + 900 } },
      error: null,
    });
    mockRefreshSession.mockResolvedValue({
      data: { session: { access_token: "refreshed-token", expires_at: nowSeconds() + 3600 } },
      error: null,
    });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Invalid session" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ jobId: "job-retried", status: "queued" }), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await startBackgroundGeneration({
      type: "initial_iep",
      childId: "child-2",
    });

    expect(result).toMatchObject({ jobId: "job-retried", error: null });
    expect(mockRefreshSession).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstRequest = fetchMock.mock.calls[0][1] as RequestInit;
    const retryRequest = fetchMock.mock.calls[1][1] as RequestInit;
    expect(new Headers(firstRequest.headers).get("authorization")).toBe("Bearer current-token");
    expect(new Headers(retryRequest.headers).get("authorization")).toBe("Bearer refreshed-token");
  });
});
