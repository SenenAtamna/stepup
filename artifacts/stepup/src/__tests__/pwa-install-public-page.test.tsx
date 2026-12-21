// @vitest-environment jsdom
import React from "react";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import PwaInstallPublicPage from "@/components/PwaInstallPublicPage";
import { ANDROID_INSTALL_STEPS } from "@/components/PwaInstallGuide";
import PwaHomeRoute from "@/components/PwaHomeRoute";
import PwaPostVerificationInstall from "@/components/PwaPostVerificationInstall";
import { publicRoutes } from "@/public-routes";
import { clearExistingUserPwaInstall, installPwaInstallListeners } from "@/lib/pwa-install";

const authState = vi.hoisted(() => ({
  user: null as null | { id: string },
  loading: false,
}));
const installGuideCss = readFileSync(resolve(process.cwd(), "src/components/PwaInstallGuide.css"), "utf8");

vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => authState,
}));

const browserDescriptors = new Map(
  ["userAgent", "platform", "maxTouchPoints"].map((name) => [
    name,
    Object.getOwnPropertyDescriptor(navigator, name),
  ]),
);
browserDescriptors.set("clipboard", Object.getOwnPropertyDescriptor(navigator, "clipboard"));
const matchMediaDescriptor = Object.getOwnPropertyDescriptor(window, "matchMedia");
const promptListenerCleanups: Array<() => void> = [];

function setBrowser({
  userAgent = "Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0 Safari/537.36",
  platform = "Linux x86_64",
  touchPoints = 0,
  standalone = false,
}: {
  userAgent?: string;
  platform?: string;
  touchPoints?: number;
  standalone?: boolean;
} = {}) {
  Object.defineProperty(navigator, "userAgent", { configurable: true, value: userAgent });
  Object.defineProperty(navigator, "platform", { configurable: true, value: platform });
  Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, value: touchPoints });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: query === "(display-mode: standalone)" && standalone,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
}

function CurrentLocation() {
  const location = useLocation();
  return <span data-testid="current-location">{`${location.pathname}${location.search}`}</span>;
}

afterEach(() => {
  cleanup();
  authState.user = null;
  authState.loading = false;
  window.history.replaceState({}, "", "/");
  window.sessionStorage.clear();
  clearExistingUserPwaInstall();
  for (const removeListener of promptListenerCleanups.splice(0)) removeListener();
  vi.restoreAllMocks();
  for (const [name, descriptor] of browserDescriptors) {
    if (descriptor) Object.defineProperty(navigator, name, descriptor);
    else Reflect.deleteProperty(navigator, name);
  }
  if (matchMediaDescriptor) Object.defineProperty(window, "matchMedia", matchMediaDescriptor);
  else Reflect.deleteProperty(window, "matchMedia");
});

function renderPublicPage(path = "/install") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<PwaHomeRoute />} />
        <Route path="/install" element={<PwaInstallPublicPage />} />
        <Route path="/dashboard" element={<div data-testid="dashboard">לוח העבודה</div>} />
      </Routes>
      <PwaPostVerificationInstall />
      <CurrentLocation />
    </MemoryRouter>,
  );
}

describe("public PWA installation guide", () => {
  it("loads on desktop without login, defaults to iPhone, and switches to Android", () => {
    setBrowser();
    authState.user = null;
    renderPublicPage();

    expect(screen.getByTestId("pwa-install-guide")).toBeTruthy();
    expect(screen.getByTestId("ios-install-carousel")).toBeTruthy();
    expect(screen.getByTestId("ios-step-image").getAttribute("src")).toContain("ios-step-1.webp");
    expect(screen.getByTestId("install-login-link").getAttribute("href")).toBe("/auth");
    expect(screen.getByTestId("install-signup-link").getAttribute("href")).toBe("/join");
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByTestId("install-platform-android"));
    expect(screen.getByTestId("android-install-carousel")).toBeTruthy();
    expect(screen.getByTestId("android-step-visual").getAttribute("aria-label")).toContain("Chrome");
    expect(ANDROID_INSTALL_STEPS).toHaveLength(4);
    expect(screen.getByTestId("android-step-4")).toBeTruthy();
    expect(screen.queryByTestId("android-install-fallback")).toBeNull();
    expect(screen.queryByTestId("ios-install-carousel")).toBeNull();
    fireEvent.click(screen.getByTestId("install-platform-ios"));
    expect(screen.getByTestId("ios-install-carousel")).toBeTruthy();
  });

  it("redirects /?install=1 to the public guide without an auth step", async () => {
    setBrowser();
    authState.user = null;
    renderPublicPage("/?install=1");

    expect(await screen.findByTestId("ios-install-carousel")).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("current-location").textContent).toBe("/install"));
    expect(screen.getByTestId("install-login-link")).toBeTruthy();
    expect(screen.queryByTestId("pwa-install-overlay")).toBeNull();
    expect(window.sessionStorage.getItem("stepup:pwa-install-existing-user-pending")).toBeNull();
  });

  it("selects Android by default on Android devices", () => {
    setBrowser({
      userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36",
      platform: "Linux armv8l",
      touchPoints: 5,
    });
    renderPublicPage();

    expect(screen.getByTestId("install-platform-android").getAttribute("aria-selected")).toBe("true");
    expect(screen.getByTestId("android-install-carousel")).toBeTruthy();
    expect(screen.getByTestId("android-step-visual").getAttribute("aria-label")).toContain("Chrome");
    expect(screen.queryByTestId("android-install-fallback")).toBeNull();
  });

  it("restarts the slide timer on platform changes and reserves bottom space for Safari", () => {
    setBrowser();
    vi.useFakeTimers();
    renderPublicPage();

    act(() => vi.advanceTimersByTime(2100));
    fireEvent.click(screen.getByTestId("install-platform-android"));
    expect(screen.getByTestId("android-step-status").textContent).toBe("שלב 1 מתוך 4");
    act(() => vi.advanceTimersByTime(4199));
    expect(screen.getByTestId("android-step-status").textContent).toBe("שלב 1 מתוך 4");
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByTestId("android-step-status").textContent).toBe("שלב 2 מתוך 4");
    expect(installGuideCss).toContain(
      "padding: 10px 8px calc(5.5rem + env(safe-area-inset-bottom, 0px))",
    );

    cleanup();
    vi.useRealTimers();
  });

  it("opens the Android tab directly from a platform query for preview and sharing", () => {
    setBrowser();
    window.history.replaceState({}, "", "/install?platform=android&step=4");
    renderPublicPage("/install?platform=android&step=4");

    expect(screen.getByTestId("install-platform-android").getAttribute("aria-selected")).toBe("true");
    expect(screen.getByTestId("android-install-carousel")).toBeTruthy();
    expect(screen.getByTestId("android-home-screen")).toBeTruthy();
    expect(screen.getByTestId("android-step-status").textContent).toBe("שלב 4 מתוך 4");
  });

  it("uses Android's one-tap prompt when the browser provides it", async () => {
    setBrowser({
      userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36",
      platform: "Linux armv8l",
      touchPoints: 5,
    });
    const removePromptListener = installPwaInstallListeners(window);
    promptListenerCleanups.push(removePromptListener);
    const prompt = vi.fn().mockResolvedValue(undefined);
    const installEvent = new Event("beforeinstallprompt", { cancelable: true }) as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: "accepted"; platform: string }>;
    };
    installEvent.prompt = prompt;
    installEvent.userChoice = Promise.resolve({ outcome: "accepted", platform: "web" });
    act(() => window.dispatchEvent(installEvent));

    renderPublicPage();
    expect(screen.getByTestId("android-install-carousel")).toBeTruthy();
    expect(screen.getByTestId("android-step-visual").getAttribute("aria-label")).toContain("Chrome");
    expect(screen.getByTestId("android-install").textContent).toContain("התקנת האפליקציה בלחיצה אחת");
    fireEvent.click(screen.getByTestId("android-install"));
    await waitFor(() => expect(prompt).toHaveBeenCalledOnce());
  });

  it("copies the public /install URL and confirms success", async () => {
    setBrowser();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    renderPublicPage();

    fireEvent.click(screen.getByTestId("copy-public-install-link"));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/install`));
    expect(screen.getByRole("status").textContent).toBe("הקישור הועתק");
  });

  it("continues authenticated users to the workboard and redirects standalone users away", async () => {
    setBrowser();
    authState.user = { id: "signed-in" };
    renderPublicPage();
    fireEvent.click(screen.getByTestId("continue-to-workboard"));
    expect(await screen.findByTestId("dashboard")).toBeTruthy();

    cleanup();
    setBrowser({ standalone: true });
    renderPublicPage();
    expect(await screen.findByTestId("dashboard")).toBeTruthy();
    expect(screen.queryByTestId("pwa-install-guide")).toBeNull();
  });

  it("uses six sanitized screenshot assets and never references attached files in production UI", () => {
    const componentSource = readFileSync(resolve(process.cwd(), "src/components/PwaInstallGuide.tsx"), "utf8");
    const pageSource = readFileSync(resolve(process.cwd(), "src/components/PwaInstallPublicPage.tsx"), "utf8");
    const appSource = readFileSync(resolve(process.cwd(), "src/App.tsx"), "utf8");
    const manifest = JSON.parse(readFileSync(resolve(process.cwd(), "public/manifest.json"), "utf8")) as { start_url: string };
    const installRoute = publicRoutes.find((route) => route.path === "/install");

    for (let index = 1; index <= 5; index += 1) {
      expect(existsSync(resolve(process.cwd(), `public/pwa-guide/ios-step-${index}.webp`))).toBe(true);
    }
    expect(componentSource).not.toContain("android-step-1.svg");
    expect(componentSource).toContain('StepUpHomeScreen platform="android"');
    expect(componentSource).not.toContain("attached_assets/");
    expect(pageSource).not.toContain("attached_assets/");
    expect(appSource).toContain('<Route path="/install" element={<PwaInstallPublicPage />} />');
    expect(manifest.start_url).toBe("/");
    expect(installRoute).toBeTruthy();
  });
});
