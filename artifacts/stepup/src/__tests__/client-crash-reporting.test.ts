import { afterEach, describe, expect, it, vi } from "vitest";
import {
  reportClientCrash,
  resetClientCrashReportsForTests,
} from "@/lib/client-crash-reporting";

describe("safe client crash reporting", () => {
  afterEach(() => {
    resetClientCrashReportsForTests();
    vi.unstubAllGlobals();
  });

  it("sends only boundary and an identifier-masked route, with a local cooldown", () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    reportClientCrash("/child/550e8400-e29b-41d4-a716-446655440000", "route");
    reportClientCrash("/child/550e8400-e29b-41d4-a716-446655440000", "route");

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0]?.[0]).toContain("api/client-crashes");
    const payload = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string);
    expect(payload).toEqual({ route: "/child/:id", boundary: "route" });
    expect(JSON.stringify(payload)).not.toMatch(/550e8400|error|stack|message|patient/i);
  });

  it("does not send free-form route segments that may contain personal data", () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    reportClientCrash("/child/jane-smith", "route");
    reportClientCrash("/unregistered-route/jane-smith", "route");

    const payloads = fetchMock.mock.calls.map((call) => JSON.parse(call[1]?.body as string));
    expect(payloads).toEqual([
      { route: "/child/:id", boundary: "route" },
      { route: "application page", boundary: "route" },
    ]);
    expect(JSON.stringify(payloads)).not.toContain("jane-smith");
  });
});
