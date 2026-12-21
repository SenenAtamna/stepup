// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildChromeIntentUrl,
  buildPwaInstallContinuePath,
  clearExistingUserPwaInstall,
  cleanPwaInstallQueryFromUrl,
  consumeExistingUserPwaInstall,
  consumePostVerificationInstallGuide,
  detectPwaEnvironment,
  hasDeferredInstallPrompt,
  installPwaInstallListeners,
  promptForPwaInstall,
  queueExistingUserPwaInstall,
  queuePostVerificationInstallGuide,
} from "@/lib/pwa-install";

const desktop = {
  userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36",
  platform: "Linux x86_64",
  maxTouchPoints: 0,
  displayModeStandalone: false,
  navigatorStandalone: false,
};

afterEach(() => {
  window.dispatchEvent(new Event("appinstalled"));
  window.sessionStorage.clear();
  window.localStorage.clear();
});

describe("PWA platform detection", () => {
  it("detects iPhone, Android, and touch-enabled iPadOS desktop mode", () => {
    expect(detectPwaEnvironment({
      ...desktop,
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
      platform: "iPhone",
      maxTouchPoints: 5,
    })).toMatchObject({ platform: "ios", isMobileOrTablet: true, isStandalone: false });

    expect(detectPwaEnvironment({
      ...desktop,
      userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36",
      platform: "Linux armv8l",
      maxTouchPoints: 5,
    })).toMatchObject({ platform: "android", isMobileOrTablet: true });

    expect(detectPwaEnvironment({
      ...desktop,
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)",
      platform: "MacIntel",
      maxTouchPoints: 5,
    })).toMatchObject({ platform: "ios", isMobileOrTablet: true });
  });

  it("detects embedded browsers and both standalone signals", () => {
    expect(detectPwaEnvironment({
      ...desktop,
      userAgent: "Mozilla/5.0 (iPhone) GSA/400.0",
      platform: "iPhone",
      maxTouchPoints: 5,
    }).isInAppBrowser).toBe(true);
    expect(detectPwaEnvironment({
      ...desktop,
      userAgent: "Mozilla/5.0 (iPhone) FBAN/FBIOS",
      platform: "iPhone",
      maxTouchPoints: 5,
    }).isInAppBrowser).toBe(true);
    expect(detectPwaEnvironment({
      ...desktop,
      displayModeStandalone: true,
    }).isStandalone).toBe(true);
    expect(detectPwaEnvironment({
      ...desktop,
      navigatorStandalone: true,
    }).isStandalone).toBe(true);
  });

  it("creates an Android browser handoff with an encoded safe fallback", () => {
    const intent = buildChromeIntentUrl("https://stepupapp.co");
    expect(intent).toMatch(/^intent:\/\/stepupapp\.co\//u);
    expect(intent).toContain("package=com.android.chrome");
    expect(intent).toContain(`S.browser_fallback_url=${encodeURIComponent("https://stepupapp.co/")}`);
  });
});

describe("PWA install prompt lifecycle", () => {
  it("captures the native install event before the guide is mounted and handles installation", async () => {
    const removeListeners = installPwaInstallListeners(window);
    const prompt = vi.fn().mockResolvedValue(undefined);
    const installEvent = new Event("beforeinstallprompt", { cancelable: true }) as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: "accepted"; platform: string }>;
    };
    installEvent.prompt = prompt;
    installEvent.userChoice = Promise.resolve({ outcome: "accepted", platform: "web" });

    window.dispatchEvent(installEvent);
    expect(installEvent.defaultPrevented).toBe(true);
    expect(hasDeferredInstallPrompt()).toBe(true);
    await expect(promptForPwaInstall()).resolves.toMatchObject({ outcome: "accepted" });
    expect(prompt).toHaveBeenCalledOnce();
    expect(hasDeferredInstallPrompt()).toBe(false);

    const secondInstallEvent = new Event("beforeinstallprompt", { cancelable: true }) as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: "dismissed"; platform: string }>;
    };
    secondInstallEvent.prompt = vi.fn().mockResolvedValue(undefined);
    secondInstallEvent.userChoice = Promise.resolve({ outcome: "dismissed", platform: "web" });
    window.dispatchEvent(secondInstallEvent);
    expect(hasDeferredInstallPrompt()).toBe(true);
    window.dispatchEvent(new Event("appinstalled"));
    expect(hasDeferredInstallPrompt()).toBe(false);
    expect(window.localStorage.getItem("stepup:pwa-appinstalled-pending-v1")).toContain(
      '"recordedAt"',
    );

    removeListeners();
  });
});

describe("post-verification install gate", () => {
  it("queues one mobile guide and consumes its safe continuation only once", () => {
    const onPostVerification = vi.fn();
    window.addEventListener("stepup:pwa-post-verification", onPostVerification);
    const mobile = detectPwaEnvironment({
      ...desktop,
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
      platform: "iPhone",
      maxTouchPoints: 5,
    });

    expect(queuePostVerificationInstallGuide("/dashboard", mobile)).toBe(true);
    expect(onPostVerification).toHaveBeenCalledOnce();
    expect(consumePostVerificationInstallGuide()).toEqual({ continueTo: "/dashboard" });
    expect(consumePostVerificationInstallGuide()).toBeNull();
    window.removeEventListener("stepup:pwa-post-verification", onPostVerification);
  });

  it("does not queue desktop or installed-app sessions and rejects external continuation URLs", () => {
    expect(queuePostVerificationInstallGuide("/dashboard", detectPwaEnvironment(desktop))).toBe(false);
    expect(queuePostVerificationInstallGuide(
      "/dashboard",
      detectPwaEnvironment({ ...desktop, userAgent: "Android", platform: "Android", maxTouchPoints: 1, displayModeStandalone: true }),
    )).toBe(false);
    expect(queuePostVerificationInstallGuide("//outside.example", detectPwaEnvironment({
      ...desktop,
      userAgent: "iPad",
      platform: "iPad",
      maxTouchPoints: 5,
    }))).toBe(true);
    expect(consumePostVerificationInstallGuide()).toEqual({ continueTo: "/dashboard" });
  });
});

describe("existing-user install link handoff", () => {
  it("cleans install=1 without dropping other query parameters or the hash", () => {
    window.history.replaceState({}, "", "/dashboard?install=1&source=wa#patient-list");
    expect(buildPwaInstallContinuePath(
      "/dashboard",
      "?install=1&source=wa",
      "#patient-list",
    )).toBe("/dashboard?source=wa#patient-list");
    expect(cleanPwaInstallQueryFromUrl()).toBe(true);
    expect(`${window.location.pathname}${window.location.search}${window.location.hash}`).toBe(
      "/dashboard?source=wa#patient-list",
    );
    expect(cleanPwaInstallQueryFromUrl()).toBe(false);
  });

  it("keeps the requested destination in session storage until it is consumed", () => {
    queueExistingUserPwaInstall("/dashboard?source=email#patient-list");
    expect(window.sessionStorage.getItem("stepup:pwa-install-existing-user-pending")).toContain(
      "/dashboard?source=email#patient-list",
    );
    expect(consumeExistingUserPwaInstall()).toEqual({
      continueTo: "/dashboard?source=email#patient-list",
    });
    expect(consumeExistingUserPwaInstall()).toBeNull();

    queueExistingUserPwaInstall("//outside.example");
    expect(consumeExistingUserPwaInstall()).toEqual({ continueTo: "/dashboard" });
    clearExistingUserPwaInstall();
  });
});
