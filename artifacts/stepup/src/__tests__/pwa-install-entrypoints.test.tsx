// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import PwaInstallBanner from "@/components/PwaInstallBanner";
import PwaInstallMenuItem from "@/components/PwaInstallMenuItem";
import { PwaInstallGuide } from "@/components/PwaInstallGuide";
import {
  OPEN_PWA_INSTALL_GUIDE_EVENT,
  PWA_INSTALL_BANNER_DISMISSED_KEY,
  PWA_INSTALL_COMPLETED_KEY,
  announcePwaInstallGuideState,
} from "@/lib/pwa-install";

const originalNavigator = new Map(
  ["userAgent", "platform", "maxTouchPoints"].map((name) => [
    name,
    Object.getOwnPropertyDescriptor(navigator, name),
  ]),
);
const originalMatchMedia = Object.getOwnPropertyDescriptor(window, "matchMedia");

function setBrowser(userAgent: string, platform: string, standalone = false) {
  Object.defineProperty(navigator, "userAgent", { configurable: true, value: userAgent });
  Object.defineProperty(navigator, "platform", { configurable: true, value: platform });
  Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, value: 5 });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: query === "(display-mode: standalone)" && standalone,
    })),
  });
}

function setIPhone(standalone = false) {
  setBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", "iPhone", standalone);
}

function InstallGuideEventHost() {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    const openGuide = () => setOpen(true);
    window.addEventListener(OPEN_PWA_INSTALL_GUIDE_EVENT, openGuide);
    return () => window.removeEventListener(OPEN_PWA_INSTALL_GUIDE_EVENT, openGuide);
  }, []);

  return (
    <>
      <PwaInstallMenuItem onSelect={vi.fn()} />
      {open && (
        <PwaInstallGuide
          platform="ios"
          entry="existing-user"
          isInAppBrowser={false}
          canPromptInstall={false}
          onInstall={vi.fn().mockResolvedValue(undefined)}
          onOpenChrome={vi.fn()}
          onContinue={() => setOpen(false)}
          onCopyLink={vi.fn().mockResolvedValue(undefined)}
          copied={false}
        />
      )}
    </>
  );
}

afterEach(() => {
  cleanup();
  window.localStorage.removeItem(PWA_INSTALL_BANNER_DISMISSED_KEY);
  window.localStorage.removeItem(PWA_INSTALL_COMPLETED_KEY);
  announcePwaInstallGuideState(false);
  for (const [name, descriptor] of originalNavigator) {
    if (descriptor) Object.defineProperty(navigator, name, descriptor);
    else Reflect.deleteProperty(navigator, name);
  }
  if (originalMatchMedia) Object.defineProperty(window, "matchMedia", originalMatchMedia);
  else Reflect.deleteProperty(window, "matchMedia");
});

describe("existing-user PWA entry points", () => {
  it("shows the private dashboard banner on mobile and hides it while the guide is open", () => {
    setIPhone();
    render(<PwaInstallBanner />);
    expect(screen.getByTestId("pwa-install-banner")).toBeTruthy();
    expect(screen.getByText(/גישה בנגיעה אחת בין טיפולים/u)).toBeTruthy();

    act(() => announcePwaInstallGuideState(true));
    expect(screen.queryByTestId("pwa-install-banner")).toBeNull();
    act(() => announcePwaInstallGuideState(false));
    expect(screen.getByTestId("pwa-install-banner")).toBeTruthy();
  });

  it("opens the shared guide and remembers dismissal and completed installation", () => {
    setIPhone();
    const openListener = vi.fn();
    window.addEventListener(OPEN_PWA_INSTALL_GUIDE_EVENT, openListener);
    const view = render(<PwaInstallBanner />);
    fireEvent.click(screen.getByTestId("pwa-install-banner-open"));
    expect(openListener).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByTestId("pwa-install-banner-dismiss"));
    expect(screen.queryByTestId("pwa-install-banner")).toBeNull();
    expect(window.localStorage.getItem(PWA_INSTALL_BANNER_DISMISSED_KEY)).toBe("1");
    view.unmount();

    window.localStorage.removeItem(PWA_INSTALL_BANNER_DISMISSED_KEY);
    render(<PwaInstallBanner />);
    act(() => window.dispatchEvent(new Event("appinstalled")));
    expect(screen.queryByTestId("pwa-install-banner")).toBeNull();
    expect(window.localStorage.getItem(PWA_INSTALL_COMPLETED_KEY)).toBe("1");
    expect(window.localStorage.getItem(PWA_INSTALL_BANNER_DISMISSED_KEY)).toBe("1");
    window.removeEventListener(OPEN_PWA_INSTALL_GUIDE_EVENT, openListener);
  });

  it("hides the dashboard banner on desktop and in standalone mode", () => {
    setBrowser("Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0 Safari/537.36", "Linux x86_64");
    const view = render(<PwaInstallBanner />);
    expect(screen.queryByTestId("pwa-install-banner")).toBeNull();

    setIPhone(true);
    view.unmount();
    render(<PwaInstallBanner />);
    expect(screen.queryByTestId("pwa-install-banner")).toBeNull();
  });

  it("adds the install action to the mobile More menu and hides it on desktop or standalone", () => {
    setIPhone();
    const onSelect = vi.fn();
    const openListener = vi.fn();
    window.addEventListener(OPEN_PWA_INSTALL_GUIDE_EVENT, openListener);
    const view = render(<PwaInstallMenuItem onSelect={onSelect} />);
    fireEvent.click(screen.getByTestId("more-menu-install-app"));
    expect(onSelect).toHaveBeenCalledOnce();
    expect(openListener).toHaveBeenCalledOnce();

    setIPhone(true);
    view.rerender(<PwaInstallMenuItem onSelect={onSelect} />);
    expect(screen.queryByTestId("more-menu-install-app")).toBeNull();

    setBrowser("Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0 Safari/537.36", "Linux x86_64");
    view.rerender(<PwaInstallMenuItem onSelect={onSelect} />);
    expect(screen.queryByTestId("more-menu-install-app")).toBeNull();
    window.removeEventListener(OPEN_PWA_INSTALL_GUIDE_EVENT, openListener);
  });

  it("opens the compact looping guide from the mobile menu and keeps close and continue available", () => {
    setIPhone();
    render(<InstallGuideEventHost />);

    fireEvent.click(screen.getByTestId("more-menu-install-app"));

    expect(screen.getByTestId("install-mini-player")).toBeTruthy();
    expect(screen.getByTestId("install-mini-svg").getAttribute("viewBox")).toBe("0 0 360 144");
    expect(screen.getByTestId("install-mini-step-1")).toBeTruthy();
    expect(screen.getByTestId("install-mini-step-2")).toBeTruthy();
    expect(screen.getByTestId("install-mini-step-3")).toBeTruthy();
    expect(screen.getByTestId("close-install-guide")).toBeTruthy();
    expect(screen.getByTestId("continue-to-workboard")).toBeTruthy();

    fireEvent.click(screen.getByTestId("close-install-guide"));
    expect(screen.queryByTestId("install-mini-player")).toBeNull();
  });
});
