// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  invokeApi: vi.fn(),
  environment: {
    isStandalone: true,
    isMobileOrTablet: true,
    platform: "ios" as "ios" | "android" | "desktop",
    isInAppBrowser: false,
  },
}));

vi.mock("@/lib/apiClient", () => ({ invokeApi: mocks.invokeApi }));
vi.mock("@/lib/pwa-install", () => ({
  getPwaEnvironment: () => mocks.environment,
  PWA_APP_INSTALLED_PENDING_KEY: "stepup:pwa-appinstalled-pending-v1",
}));

import { reportPwaTelemetryForUser } from "@/lib/pwa-telemetry";

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-21T12:00:00.000Z"));
  localStorage.clear();
  mocks.environment.isStandalone = true;
  mocks.environment.platform = "ios";
  mocks.invokeApi.mockResolvedValue({ data: { ok: true }, error: null });
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe("PWA telemetry reporter", () => {
  it("reports a standalone launch once per user in a 12-hour window", async () => {
    await reportPwaTelemetryForUser("user-a");
    await reportPwaTelemetryForUser("user-a");

    expect(mocks.invokeApi).toHaveBeenCalledOnce();
    expect(mocks.invokeApi).toHaveBeenCalledWith("pwa/telemetry", {
      event: "standalone_launch",
      platform: "ios",
      isStandalone: true,
    });

    vi.advanceTimersByTime(12 * 60 * 60 * 1000 + 1);
    await reportPwaTelemetryForUser("user-a");
    expect(mocks.invokeApi).toHaveBeenCalledTimes(2);
  });

  it("clears the 12-hour throttle after a failed server response", async () => {
    mocks.invokeApi.mockResolvedValue({
      data: null,
      error: new Error("server error"),
    });

    await reportPwaTelemetryForUser("user-a");

    expect(mocks.invokeApi).toHaveBeenCalledOnce();
    expect(localStorage.getItem("stepup:pwa-standalone-reported-v1:user-a")).toBeNull();
  });

  it("flushes an appinstalled marker saved before authentication", async () => {
    localStorage.setItem(
      "stepup:pwa-appinstalled-pending-v1",
      JSON.stringify({ platform: "android", recordedAt: 1_797_862_800_000 }),
    );
    mocks.environment.isStandalone = false;

    await reportPwaTelemetryForUser("new-user");

    expect(mocks.invokeApi).toHaveBeenCalledWith("pwa/telemetry", {
      event: "appinstalled",
      platform: "android",
      isStandalone: false,
    });
    expect(localStorage.getItem("stepup:pwa-appinstalled-pending-v1")).toBeNull();
  });
});
