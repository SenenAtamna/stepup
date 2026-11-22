import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getSession } = vi.hoisted(() => ({
  getSession: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession } },
}));

import { invokeApi } from "@/lib/apiClient";

describe("invokeApi cache control", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    getSession.mockResolvedValue({
      data: { session: { access_token: "test-access-token" } },
    });
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ subscribed: true, preferenceSet: true }),
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("passes no-store through to the actual browser fetch request", async () => {
    const result = await invokeApi(
      "email-marketing-preferences",
      {},
      { method: "GET", cache: "no-store" },
    );

    expect(result).toEqual({
      data: { subscribed: true, preferenceSet: true },
      error: null,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("api/email-marketing-preferences"),
      expect.objectContaining({ method: "GET", cache: "no-store" }),
    );
  });
});
