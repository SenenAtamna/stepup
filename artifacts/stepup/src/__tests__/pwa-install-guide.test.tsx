// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PwaInstallGuide } from "@/components/PwaInstallGuide";
import PwaPostVerificationInstall from "@/components/PwaPostVerificationInstall";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { queuePostVerificationInstallGuide } from "@/lib/pwa-install";

afterEach(() => {
  cleanup();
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
  it("switches among the three clean Safari steps and continues to the workboard", () => {
    const props = renderGuide("ios");
    expect(screen.getByRole("heading", {
      name: "החשבון אומת בהצלחה — הוסיפי את StepUp למסך הבית",
    })).toBeTruthy();
    expect(screen.getByTestId("safari-simulator").textContent).toContain("stepupapp.co");

    fireEvent.click(screen.getByTestId("safari-step-2"));
    expect(screen.getByTestId("safari-step-status").textContent).toContain("02");
    expect(screen.getByTestId("safari-simulator").textContent).toContain("הוספה למסך הבית");

    fireEvent.click(screen.getByTestId("safari-step-3"));
    expect(screen.getByTestId("safari-step-status").textContent).toContain("03");
    expect(screen.getByTestId("safari-simulator").textContent).toContain("stepupapp.co");

    fireEvent.click(screen.getByTestId("continue-to-workboard"));
    expect(props.onContinue).toHaveBeenCalledOnce();
    expect(screen.getByTestId("ios-first-launch-note").textContent).toContain("התחברי פעם אחת");
  });

  it("cycles the Safari demo every 2.8 seconds but respects reduced motion", () => {
    const originalMatchMedia = Object.getOwnPropertyDescriptor(window, "matchMedia");
    let reducedMotion = false;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn(() => ({ matches: reducedMotion })),
    });
    vi.useFakeTimers();

    renderGuide("ios");
    act(() => vi.advanceTimersByTime(2800));
    expect(screen.getByTestId("safari-step-status").textContent).toContain("02");

    cleanup();
    reducedMotion = true;
    renderGuide("ios");
    act(() => vi.advanceTimersByTime(5600));
    expect(screen.getByTestId("safari-step-status").textContent).toContain("01");

    vi.useRealTimers();
    if (originalMatchMedia) Object.defineProperty(window, "matchMedia", originalMatchMedia);
    else Reflect.deleteProperty(window, "matchMedia");
  });

  it("runs Android installation through the captured browser prompt and provides a two-step fallback", async () => {
    const onInstall = vi.fn().mockResolvedValue(undefined);
    renderGuide("android", { canPromptInstall: true, onInstall });
    expect(screen.getByTestId("android-install").textContent).toContain("התקנת StepUp למסך הבית");
    fireEvent.click(screen.getByTestId("android-install"));
    await vi.waitFor(() => expect(onInstall).toHaveBeenCalledOnce());
    expect(screen.getByTestId("android-home-preview")).toBeTruthy();

    cleanup();
    renderGuide("android");
    expect(screen.getByTestId("android-install-simulator")).toBeTruthy();
    fireEvent.click(screen.getByTestId("android-step-2"));
    expect(screen.getByTestId("android-step-status").textContent).toContain("2");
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
});
