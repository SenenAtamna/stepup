import { afterEach, describe, expect, it, vi } from "vitest";
import { customFetch, setAuthTokenGetter } from "@workspace/api-client-react";
import { configureWebApiAuth } from "@/lib/api-auth";

afterEach(() => {
  setAuthTokenGetter(null);
  vi.unstubAllGlobals();
});

describe("web generated API authentication", () => {
  it("adds the current bearer token to private and organization requests without replacing organization headers", async () => {
    const getSession = vi.fn().mockResolvedValue({
      data: { session: { access_token: "test-session-token" } },
    });
    configureWebApiAuth({ auth: { getSession } });
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);

    await customFetch("/api/adaptive-session-cycles/private/child-1", {
      method: "GET",
      responseType: "json",
    });
    await customFetch("/api/adaptive-session-cycles/organization/child-2", {
      method: "GET",
      responseType: "json",
      headers: { "x-organization-id": "org-1" },
    });

    const privateHeaders = new Headers(fetchMock.mock.calls[0][1]?.headers);
    const organizationHeaders = new Headers(fetchMock.mock.calls[1][1]?.headers);
    expect(privateHeaders.get("authorization")).toBe("Bearer test-session-token");
    expect(organizationHeaders.get("authorization")).toBe("Bearer test-session-token");
    expect(organizationHeaders.get("x-organization-id")).toBe("org-1");
    expect(getSession).toHaveBeenCalledTimes(2);
  });
});
