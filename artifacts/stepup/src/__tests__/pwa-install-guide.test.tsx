// @vitest-environment jsdom
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PwaInstallGuide } from "@/components/PwaInstallGuide";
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
    expect(installGuideCss).not.toMatch(/(?:left|right):\s*50%|translateX\(\s*-50%\s*\)/iu);
    expect(dialog.getAttribute("dir")).toBe("rtl");
    const close = screen.getByTestId("close-install-guide");
    const continueButton = screen.getByTestId("continue-to-workboard");
    expect(close).toBeTruthy();
    expect(continueButton).toBeTruthy();
    expect(close.closest('[data-testid="install-guide-scroll"]')).toBeNull();
    expect(continueButton.closest('[data-testid="install-guide-scroll"]')).toBeNull();
    expect(screen.getByTestId("install-guide-footer")).toBeTruthy();
  });

  it("renders a compact fixed-viewBox animation with three synchronized Safari steps", () => {
    const props = renderGuide("ios");
    expect(screen.getByRole("heading", {
      name: "החשבון אומת בהצלחה — הוסיפי את StepUp למסך הבית",
    })).toBeTruthy();
    const miniPlayer = screen.getByTestId("install-mini-player");
    const svg = screen.getByTestId("install-mini-svg");
    expect(miniPlayer.className).toContain("stepup-mini-player");
    expect(svg.getAttribute("viewBox")).toBe("0 0 360 144");
    expect(installGuideCss).toMatch(/\.stepup-mini-player\s*\{[^}]*height:\s*144px/iu);
    expect(installGuideCss).toMatch(/animation-duration:\s*6s/iu);
    expect(installGuideCss).toMatch(/prefers-reduced-motion/iu);
    expect(screen.getByTestId("mini-scene-1")).toBeTruthy();
    expect(screen.getByTestId("mini-scene-2")).toBeTruthy();
    const finalScene = screen.getByTestId("mini-scene-3");
    expect(finalScene.querySelector("image")?.getAttribute("href")).toContain("favicon-512.png");
    expect(screen.getByText("stepupapp.co")).toBeTruthy();
    expect(screen.getByText("≡ / •••")).toBeTruthy();
    expect(screen.getByTestId("install-mini-step-1").getAttribute("aria-current")).toBe("step");
    expect(screen.getByText("פותחים שיתוף או תפריט Safari")).toBeTruthy();

    fireEvent.click(screen.getByTestId("continue-to-workboard"));
    expect(props.onContinue).toHaveBeenCalledOnce();
    expect(screen.getByTestId("ios-first-launch-note").textContent).toContain("התחברי פעם אחת");
  });

  it("cycles three scenes every two seconds but respects reduced motion", () => {
    const originalMatchMedia = Object.getOwnPropertyDescriptor(window, "matchMedia");
    let reducedMotion = false;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn(() => ({ matches: reducedMotion })),
    });
    vi.useFakeTimers();

    renderGuide("ios");
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByTestId("install-mini-step-2").getAttribute("aria-current")).toBe("step");
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByTestId("install-mini-step-3").getAttribute("aria-current")).toBe("step");
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByTestId("install-mini-step-1").getAttribute("aria-current")).toBe("step");

    cleanup();
    reducedMotion = true;
    renderGuide("ios");
    act(() => vi.advanceTimersByTime(6000));
    expect(screen.getByTestId("install-mini-step-1").getAttribute("aria-current")).toBe("step");

    vi.useRealTimers();
    if (originalMatchMedia) Object.defineProperty(window, "matchMedia", originalMatchMedia);
    else Reflect.deleteProperty(window, "matchMedia");
  });

  it("prompts Android installation directly and provides a three-step SVG fallback", async () => {
    const onInstall = vi.fn().mockResolvedValue(undefined);
    renderGuide("android", { canPromptInstall: true, onInstall });
    expect(screen.queryByTestId("install-mini-player")).toBeNull();
    expect(screen.getByTestId("android-install-guidance").querySelector("[data-brand-mark='stepup-heart']")).toBeTruthy();
    expect(screen.getByTestId("android-install").textContent).toContain("התקנת האפליקציה בלחיצה אחת");
    fireEvent.click(screen.getByTestId("android-install"));
    await vi.waitFor(() => expect(onInstall).toHaveBeenCalledOnce());

    cleanup();
    renderGuide("android");
    expect(screen.getByTestId("install-mini-player")).toBeTruthy();
    expect(screen.getByTestId("install-mini-step-3")).toBeTruthy();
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
