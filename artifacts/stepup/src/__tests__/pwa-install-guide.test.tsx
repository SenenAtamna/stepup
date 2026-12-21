// @vitest-environment jsdom
import React from "react";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ANDROID_INSTALL_STEPS, IOS_INSTALL_STEPS, PwaInstallGuide } from "@/components/PwaInstallGuide";
import PwaPostVerificationInstall from "@/components/PwaPostVerificationInstall";
import { BrowserRouter, MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { clearExistingUserPwaInstall, queuePostVerificationInstallGuide } from "@/lib/pwa-install";

const installGuideCss = readFileSync(
  resolve(process.cwd(), "src/components/PwaInstallGuide.css"),
  "utf8",
);

const mockAuthState = vi.hoisted(() => ({
  user: null as null | { id: string },
  loading: false,
}));

vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => mockAuthState,
}));

afterEach(() => {
  cleanup();
  mockAuthState.user = null;
  mockAuthState.loading = false;
  window.sessionStorage.clear();
  clearExistingUserPwaInstall();
  window.history.replaceState({}, "", "/");
});

function renderGuide(platform: "ios" | "android", overrides: Partial<React.ComponentProps<typeof PwaInstallGuide>> = {}) {
  const props: React.ComponentProps<typeof PwaInstallGuide> = {
    platform,
    isInAppBrowser: false,
    canPromptInstall: false,
    onInstall: vi.fn().mockResolvedValue(undefined),
    onOpenChrome: vi.fn(),
    onContinue: vi.fn(),
    onCopyLink: vi.fn().mockResolvedValue(undefined),
    copied: false,
    ...overrides,
  };
  render(<PwaInstallGuide {...props} />);
  return props;
}

describe("post-verification PWA guide", () => {
  it("portals to the body and uses centered RTL-safe positioning without horizontal translation", () => {
    renderGuide("ios");
    const overlay = screen.getByTestId("pwa-install-overlay");
    const dialog = screen.getByTestId("pwa-install-guide");
    expect(overlay.parentElement).toBe(document.body);
    expect(dialog.parentElement).toBe(overlay);
    expect(dialog.className).not.toMatch(/left-1\/2|right-1\/2|translate-x/iu);
    expect(installGuideCss).not.toMatch(/translateX\(\s*-50%\s*\)/iu);
    expect(dialog.getAttribute("dir")).toBe("rtl");
    const close = screen.getByTestId("close-install-guide");
    const continueButton = screen.getByTestId("continue-to-workboard");
    expect(close).toBeTruthy();
    expect(continueButton).toBeTruthy();
    expect(close.closest('[data-testid="install-guide-scroll"]')).toBeNull();
    expect(continueButton.closest('[data-testid="install-guide-scroll"]')).toBeNull();
    expect(screen.getByTestId("install-guide-footer")).toBeTruthy();
  });

  it("renders five focused iPhone screenshots and an anonymized homescreen, then stops autoplay after manual navigation", () => {
    const props = renderGuide("ios");
    expect(screen.getByRole("heading", {
      name: "החשבון אומת בהצלחה — הוסיפי את StepUp למסך הבית",
    })).toBeTruthy();
    expect(IOS_INSTALL_STEPS).toHaveLength(6);
    for (const [index, step] of IOS_INSTALL_STEPS.slice(0, 5).entries()) {
      expect(existsSync(resolve(process.cwd(), `public/pwa-guide/${step.image}`))).toBe(true);
      expect(screen.getByTestId(`ios-step-${index + 1}`)).toBeTruthy();
    }
    expect(installGuideCss).toMatch(/aspect-ratio:\s*4\s*\/\s*4\.5/iu);
    expect(installGuideCss).toMatch(/object-fit:\s*cover/iu);
    expect(installGuideCss).toMatch(/prefers-reduced-motion/iu);
    expect(installGuideCss).toMatch(/max-height:\s*calc\(46dvh \+ 8px\)/iu);
    expect(installGuideCss).toMatch(/#146c64/iu);
    expect(installGuideCss).toMatch(/stepup-tap-pulse/iu);
    expect(screen.getByTestId("ios-step-image").getAttribute("src")).toContain("ios-step-1.webp");
    expect(screen.getByTestId("ios-step-status").textContent).toBe("שלב 1 מתוך 6");
    expect(screen.getByTestId("ios-tap-marker").getAttribute("data-step")).toBe("1");
    for (let index = 1; index <= 5; index += 1) {
      fireEvent.click(screen.getByTestId(`ios-step-${index}`));
      expect(screen.getByTestId("ios-tap-marker").getAttribute("data-step")).toBe(String(index));
      if (index === 2) {
        expect(screen.getByTestId("ios-tap-marker").getAttribute("style")).toContain("top: 44%");
        expect(screen.getByText("לחצי כאן").getAttribute("style")).toContain("left: 50%");
        expect(screen.getByText("לחצי כאן").querySelector("svg")?.getAttribute("class")).toContain("lucide-arrow-down");
      }
      if (index === 3) {
        const marker = screen.getByTestId("ios-tap-marker");
        const label = screen.getByText("לחצי כאן");
        expect(marker.getAttribute("style")).toContain("left: 70%");
        expect(marker.getAttribute("style")).toContain("top: 82%");
        expect(marker.getAttribute("style")).toContain("width: 25%");
        expect(marker.getAttribute("style")).toContain("height: 14.8%");
        expect(label.getAttribute("style")).toContain("left: 82.5%");
        expect(label.getAttribute("style")).toContain("top: 76%");
      }
      if (index === 4) {
        const marker = screen.getByTestId("ios-tap-marker");
        const label = screen.getByText("לחצי כאן");
        expect(marker.getAttribute("style")).toContain("left: 8%");
        expect(marker.getAttribute("style")).toContain("top: 71%");
        expect(marker.getAttribute("style")).toContain("width: 84%");
        expect(marker.getAttribute("style")).toContain("height: 9%");
        expect(label.getAttribute("style")).toContain("left: 74%");
        expect(label.getAttribute("style")).toContain("top: 64%");
      }
    }
    fireEvent.click(screen.getByTestId("ios-step-6"));
    const iosHomeScreen = screen.getByTestId("ios-home-screen");
    expect(iosHomeScreen).toBeTruthy();
    expect(iosHomeScreen.querySelectorAll(".stepup-home-app")).toHaveLength(12);
    expect(iosHomeScreen.querySelectorAll(".stepup-home-dock-tile")).toHaveLength(4);
    expect(screen.queryByTestId("ios-tap-marker")).toBeNull();
    expect(screen.getByTestId("ios-step-status").textContent).toBe("שלב 6 מתוך 6");
    fireEvent.click(screen.getByTestId("ios-step-4"));
    expect(screen.getByTestId("ios-step-image").getAttribute("src")).toContain("ios-step-4.webp");
    expect(screen.getByTestId("ios-step-status").textContent).toBe("שלב 4 מתוך 6");
    expect(screen.getByTestId("ios-carousel-play-pause").getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByTestId("ios-step-previous"));
    expect(screen.getByTestId("ios-step-image").getAttribute("src")).toContain("ios-step-3.webp");
    fireEvent.click(screen.getByTestId("ios-step-next"));
    expect(screen.getByTestId("ios-step-image").getAttribute("src")).toContain("ios-step-4.webp");

    fireEvent.click(screen.getByTestId("continue-to-workboard"));
    expect(props.onContinue).toHaveBeenCalledOnce();
    expect(screen.getByTestId("ios-first-launch-note").textContent).toContain("התחברי פעם אחת");
  });

  it("preloads iPhone screenshots and advances every 4.2 seconds while respecting reduced motion", () => {
    const originalMatchMedia = Object.getOwnPropertyDescriptor(window, "matchMedia");
    const originalImage = Object.getOwnPropertyDescriptor(window, "Image");
    const imageRequests: string[] = [];
    class MockImage {
      decoding: HTMLImageElement["decoding"] = "auto";
      onload: HTMLImageElement["onload"] = null;
      onerror: HTMLImageElement["onerror"] = null;
      set src(value: string) {
        imageRequests.push(value);
      }
    }
    Object.defineProperty(window, "Image", { configurable: true, value: MockImage });
    let reducedMotion = false;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn(() => ({ matches: reducedMotion })),
    });
    vi.useFakeTimers();

    renderGuide("ios");
    expect(imageRequests).toHaveLength(5);
    expect(imageRequests.every((url) => url.includes("/pwa-guide/ios-step-"))).toBe(true);
    expect(installGuideCss).toMatch(/animation:\s*stepup-carousel-progress 4200ms linear/iu);
    expect(screen.getByTestId("ios-carousel-play-pause").getAttribute("aria-pressed")).toBe("true");
    act(() => vi.advanceTimersByTime(4199));
    expect(screen.getByTestId("ios-step-image").getAttribute("src")).toContain("ios-step-1.webp");
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByTestId("ios-step-image").getAttribute("src")).toContain("ios-step-2.webp");

    act(() => vi.advanceTimersByTime(2100));
    fireEvent.click(screen.getByTestId("ios-carousel-play-pause"));
    expect(screen.getByTestId("ios-carousel-play-pause").getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByTestId("ios-carousel-progress").firstElementChild?.getAttribute("style")).toContain("animation-play-state: paused");
    act(() => vi.advanceTimersByTime(6000));
    expect(screen.getByTestId("ios-step-image").getAttribute("src")).toContain("ios-step-2.webp");
    fireEvent.click(screen.getByTestId("ios-carousel-play-pause"));
    act(() => vi.advanceTimersByTime(2099));
    expect(screen.getByTestId("ios-step-image").getAttribute("src")).toContain("ios-step-2.webp");
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByTestId("ios-step-image").getAttribute("src")).toContain("ios-step-3.webp");

    for (let index = 0; index < 4; index += 1) {
      act(() => vi.advanceTimersByTime(4200));
    }
    expect(screen.getByTestId("ios-step-image").getAttribute("src")).toContain("ios-step-1.webp");

    cleanup();
    reducedMotion = true;
    renderGuide("ios");
    act(() => vi.advanceTimersByTime(6000));
    expect(screen.getByTestId("ios-step-image").getAttribute("src")).toContain("ios-step-1.webp");

    vi.useRealTimers();
    if (originalMatchMedia) Object.defineProperty(window, "matchMedia", originalMatchMedia);
    else Reflect.deleteProperty(window, "matchMedia");
    if (originalImage) Object.defineProperty(window, "Image", originalImage);
    else Reflect.deleteProperty(window, "Image");
  });

  it("prompts Android installation directly and provides a two-step menu fallback", async () => {
    const onInstall = vi.fn().mockResolvedValue(undefined);
    renderGuide("android", { canPromptInstall: true, onInstall });
    expect(screen.queryByTestId("android-install-fallback")).toBeNull();
    expect(screen.getByTestId("android-install-guidance").querySelector("[data-brand-mark='stepup-heart']")).toBeTruthy();
    expect(screen.getByTestId("android-install").textContent).toContain("התקנת האפליקציה בלחיצה אחת");
    fireEvent.click(screen.getByTestId("android-install"));
    await vi.waitFor(() => expect(onInstall).toHaveBeenCalledOnce());

    cleanup();
    renderGuide("android");
    expect(screen.getByTestId("android-install-fallback")).toBeTruthy();
    expect(screen.getByTestId("android-install-fallback").querySelectorAll("li")).toHaveLength(2);
  });

  it("shows three Android visual steps, cycles them, and stops after manual navigation", () => {
    expect(ANDROID_INSTALL_STEPS).toHaveLength(4);
    expect(ANDROID_INSTALL_STEPS.map((step) => step.id)).toEqual([
      "chrome-menu",
      "install-option",
      "confirm-install",
      "home-screen",
    ]);

    vi.useFakeTimers();
    renderGuide("android", { presentation: "public-page", isAuthenticated: true });
    expect(screen.getByTestId("android-install-carousel")).toBeTruthy();
    expect(screen.getByTestId("android-step-visual").getAttribute("aria-label")).toContain("תקריב חד");
    expect(screen.getByTestId("android-step-visual").textContent).toContain("stepupapp.co");
    expect(screen.getByText("לחצי כאן")).toBeTruthy();
    act(() => vi.advanceTimersByTime(4200));
    expect(screen.getByTestId("android-step-visual").textContent).toContain("התקנת אפליקציה");
    expect(screen.getByTestId("android-step-visual").textContent).toContain("Install app / Add to Home screen");
    fireEvent.click(screen.getByTestId("android-step-3"));
    const confirmVisual = screen.getByTestId("android-step-visual");
    expect(confirmVisual.textContent).toContain("התקנת StepUp");
    expect(confirmVisual.querySelector(".stepup-android-target-install")).toBeTruthy();
    fireEvent.click(screen.getByTestId("android-step-4"));
    const androidHomeScreen = screen.getByTestId("android-home-screen");
    expect(androidHomeScreen.querySelectorAll(".stepup-home-app")).toHaveLength(12);
    expect(androidHomeScreen.querySelectorAll(".stepup-home-dock-tile")).toHaveLength(4);
    expect(screen.getByTestId("android-carousel-play-pause").getAttribute("aria-pressed")).toBe("false");
    cleanup();
    vi.useRealTimers();
  });

  it("shows a browser handoff and iOS link-copy action inside an embedded browser", () => {
    const onCopyLink = vi.fn().mockResolvedValue(undefined);
    const onOpenChrome = vi.fn();
    renderGuide("ios", { isInAppBrowser: true, onCopyLink });
    expect(screen.getByTestId("full-browser-demo")).toBeTruthy();
    expect(screen.getByTestId("copy-install-link").textContent).toContain("Safari");
    fireEvent.click(screen.getByTestId("copy-install-link"));
    expect(onCopyLink).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByTestId("continue-to-workboard"));

    cleanup();
    renderGuide("android", { isInAppBrowser: true, onOpenChrome });
    fireEvent.click(screen.getByTestId("open-in-chrome"));
    expect(onOpenChrome).toHaveBeenCalledOnce();
  });

  it("opens only from the post-verification event and the continue button navigates to the requested route", async () => {
    const names = ["userAgent", "platform", "maxTouchPoints"] as const;
    const descriptors = new Map(names.map((name) => [name, Object.getOwnPropertyDescriptor(navigator, name)]));
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "iPhone" });
    Object.defineProperty(navigator, "platform", { configurable: true, value: "iPhone" });
    Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, value: 5 });
    window.sessionStorage.clear();

    render(
      <MemoryRouter initialEntries={["/auth"]}>
        <PwaPostVerificationInstall />
        <Routes>
          <Route path="/auth" element={<div>Auth page</div>} />
          <Route path="/dashboard" element={<div>Dashboard destination</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByTestId("pwa-install-guide")).toBeNull();
    act(() => {
      expect(queuePostVerificationInstallGuide("/dashboard")).toBe(true);
    });
    expect(await screen.findByTestId("pwa-install-guide")).toBeTruthy();
    expect(window.sessionStorage.getItem("stepup:pwa-install-after-verification")).toBeNull();
    fireEvent.click(screen.getByTestId("continue-to-workboard"));
    expect(await screen.findByText("Dashboard destination")).toBeTruthy();

    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(navigator, name, descriptor);
      else Reflect.deleteProperty(navigator, name);
    }
  });

  it("closes from the visible close button, backdrop, and Escape key", () => {
    function ClosableGuide({ onClose }: { onClose: () => void }) {
      const [open, setOpen] = React.useState(true);
      if (!open) return <div data-testid="guide-closed">Closed</div>;
      return (
        <PwaInstallGuide
          platform="ios"
          isInAppBrowser={false}
          canPromptInstall={false}
          onInstall={vi.fn().mockResolvedValue(undefined)}
          onOpenChrome={vi.fn()}
          onContinue={() => {
            onClose();
            setOpen(false);
          }}
          onCopyLink={vi.fn().mockResolvedValue(undefined)}
          copied={false}
        />
      );
    }

    const onClose = vi.fn();
    let view = render(<ClosableGuide onClose={onClose} />);
    fireEvent.click(screen.getByTestId("close-install-guide"));
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.getByTestId("guide-closed")).toBeTruthy();

    view.unmount();
    view = render(<ClosableGuide onClose={onClose} />);
    expect(screen.getByTestId("close-install-guide")).toBeTruthy();
    fireEvent.click(screen.getByTestId("pwa-install-overlay"));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("guide-closed")).toBeTruthy();

    view.unmount();
    view = render(<ClosableGuide onClose={onClose} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(3);
    expect(screen.getByTestId("guide-closed")).toBeTruthy();
  });

  it("opens from install=1 after login, cleans the URL, and returns to the original page", async () => {
    const names = ["userAgent", "platform", "maxTouchPoints"] as const;
    const descriptors = new Map(names.map((name) => [name, Object.getOwnPropertyDescriptor(navigator, name)]));
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "iPhone" });
    Object.defineProperty(navigator, "platform", { configurable: true, value: "iPhone" });
    Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, value: 5 });
    mockAuthState.user = null;
    window.history.replaceState({}, "", "/dashboard?install=1&source=wa#patient-list");

    function CurrentLocation() {
      const location = useLocation();
      return <span data-testid="current-location">{`${location.pathname}${location.search}${location.hash}`}</span>;
    }
    function RequireLogin() {
      const navigate = useNavigate();
      return <button onClick={() => navigate("/auth")}>Continue to sign in</button>;
    }
    function FinishLogin() {
      const navigate = useNavigate();
      return <button onClick={() => navigate("/dashboard?source=wa#patient-list")}>Finish sign in</button>;
    }
    const renderPage = () => (
      <BrowserRouter>
        <PwaPostVerificationInstall />
        <Routes>
          <Route path="/dashboard" element={<RequireLogin />} />
          <Route path="/auth" element={<FinishLogin />} />
        </Routes>
        <CurrentLocation />
      </BrowserRouter>
    );
    render(renderPage());

    expect(screen.queryByTestId("pwa-install-guide")).toBeNull();
    await act(async () => {
      await Promise.resolve();
    });
    expect(window.location.search).toBe("?source=wa");
    expect(window.sessionStorage.getItem("stepup:pwa-install-existing-user-pending")).toContain(
      "/dashboard?source=wa#patient-list",
    );

    fireEvent.click(screen.getByText("Continue to sign in"));
    mockAuthState.user = { id: "existing-therapist" };
    fireEvent.click(screen.getByText("Finish sign in"));
    expect(await screen.findByTestId("pwa-install-guide")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "שמרי את StepUp במסך הבית" })).toBeTruthy();
    expect(screen.queryByTestId("install-verified-status")).toBeNull();
    expect(window.sessionStorage.getItem("stepup:pwa-install-existing-user-pending")).toBeNull();

    fireEvent.click(screen.getByTestId("continue-to-workboard"));
    expect(screen.getByTestId("current-location").textContent).toBe(
      "/dashboard?source=wa#patient-list",
    );

    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(navigator, name, descriptor);
      else Reflect.deleteProperty(navigator, name);
    }
  });

  it("cleans the install link but does not open while already installed", async () => {
    const originalMatchMedia = Object.getOwnPropertyDescriptor(window, "matchMedia");
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn(() => ({ matches: true })),
    });
    const names = ["userAgent", "platform", "maxTouchPoints"] as const;
    const descriptors = new Map(names.map((name) => [name, Object.getOwnPropertyDescriptor(navigator, name)]));
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "iPhone" });
    Object.defineProperty(navigator, "platform", { configurable: true, value: "iPhone" });
    Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, value: 5 });
    mockAuthState.user = { id: "existing-therapist" };
    window.history.replaceState({}, "", "/dashboard?install=1");

    render(
      <BrowserRouter>
        <PwaPostVerificationInstall />
        <Routes><Route path="/dashboard" element={<div>Dashboard destination</div>} /></Routes>
      </BrowserRouter>,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByTestId("pwa-install-guide")).toBeNull();
    expect(window.location.search).toBe("");
    expect(window.sessionStorage.getItem("stepup:pwa-install-existing-user-pending")).toBeNull();

    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(navigator, name, descriptor);
      else Reflect.deleteProperty(navigator, name);
    }
    if (originalMatchMedia) Object.defineProperty(window, "matchMedia", originalMatchMedia);
    else Reflect.deleteProperty(window, "matchMedia");
  });
});
