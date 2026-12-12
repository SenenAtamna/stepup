// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BrandMark, STEPUP_BRAND_COLORS, STEPUP_LOGO_SRC, StepUpWordmark } from "@/components/BrandMark";
import { AppRoutes, isDevLoaderPreviewEnabled } from "@/App";

vi.mock("@/components/PwaHomeRoute", () => ({
  default: () => <main data-testid="normal-home-route">דף הבית</main>,
}));

vi.mock("@/components/GoogleAdsRouteTracker", () => ({
  GoogleAdsRouteTracker: () => null,
}));

vi.mock("@/components/MetaPixelRouteTracker", () => ({
  MetaPixelRouteTracker: () => null,
}));

vi.mock("@/components/MetaTrackingConsent", () => ({
  MarketingTrackingConsentBanner: () => null,
}));

afterEach(() => {
  cleanup();
});

describe("BrandMark", () => {
  it("renders the pixel-sampled 100x100 split-heart SVG geometry without animation by default", () => {
    const { container } = render(<BrandMark />);
    const mark = container.querySelector("svg[data-brand-mark='stepup-heart']");

    expect(mark).toBeTruthy();
    expect(mark?.getAttribute("viewBox")).toBe("0 0 100 100");
    expect(mark?.getAttribute("aria-hidden")).toBe("true");
    expect(mark?.querySelector(":scope > rect")?.getAttribute("fill")).toBe(
      STEPUP_BRAND_COLORS.backgroundNavy,
    );
    expect(mark?.querySelector("path[data-heart-segment='upper-white']")?.getAttribute("stroke")).toBe(
      STEPUP_BRAND_COLORS.heartWhite,
    );
    expect(mark?.querySelector("path[data-heart-segment='lower-left-white']")?.getAttribute("stroke")).toBe(
      STEPUP_BRAND_COLORS.heartWhite,
    );
    expect(mark?.querySelector("path[data-heart-segment='lower-right-blue']")?.getAttribute("stroke")).toBe(
      STEPUP_BRAND_COLORS.pulseBlue,
    );
    expect(mark?.querySelectorAll("clipPath").length).toBe(3);
    expect(mark?.querySelector("mask")).toBeTruthy();
    expect(mark?.querySelector(".stepup-loader-pulse-line")).toBeNull();
    expect(mark?.querySelector(".stepup-loader-pulse-head")).toBeNull();
    expect(mark?.getAttribute("data-animated")).toBeNull();
    expect(STEPUP_LOGO_SRC).toBe("/favicon-512.png?v=stepup-heart-v5");
  });

  it("adds left-to-right ECG wave and bright head overlays only for an animated mark", () => {
    const { container } = render(<BrandMark animated />);
    const mark = container.querySelector("svg[data-brand-mark='stepup-heart']");
    const wave = mark?.querySelector("path.stepup-loader-pulse-line");
    const head = mark?.querySelector("path.stepup-loader-pulse-head");

    expect(mark?.getAttribute("data-animated")).toBe("true");
    expect(mark?.querySelector(".stepup-loader-pulse-track")).toBeTruthy();
    expect(wave).toBeTruthy();
    expect(head).toBeTruthy();
    expect(wave?.getAttribute("d")).toMatch(/^M 10 49\.9 .* H 90$/);
    expect(wave?.getAttribute("stroke-width")).toBe("4.69");
    expect(head?.getAttribute("stroke")).toMatch(/^url\(#stepup-pulse-head-/);
    expect(mark?.querySelector("linearGradient stop[offset='0']")?.getAttribute("stop-color")).toBe("#B8E1FF");
    expect(mark?.querySelector("linearGradient stop[offset='0.5']")?.getAttribute("stop-color")).toBe(
      STEPUP_BRAND_COLORS.pulseHeadLight,
    );
  });
});

describe("StepUpWordmark", () => {
  it("preserves the single StepUp text while splitting colors for light and dark backgrounds", () => {
    const { container } = render(
      <>
        <StepUpWordmark />
        <StepUpWordmark tone="dark" />
      </>,
    );
    const [light, dark] = Array.from(container.querySelectorAll("[data-stepup-wordmark='true']"));

    expect(light?.querySelector(".sr-only")?.textContent).toBe("StepUp");
    expect(light?.querySelectorAll("span")[1]?.className).toContain("text-[#101729]");
    expect(light?.querySelectorAll("span")[2]?.className).toContain("text-[#2563EB]");
    expect(dark?.querySelector(".sr-only")?.textContent).toBe("StepUp");
    expect(dark?.querySelectorAll("span")[1]?.className).toContain("text-white");
    expect(dark?.querySelectorAll("span")[2]?.className).toContain("text-[#60A3F4]");
  });
});

describe("dev preview-loader query flag", () => {
  it("enables preview only on dev/localhost/replit.dev and never on stepupapp.co", () => {
    expect(isDevLoaderPreviewEnabled("?preview-loader=1", "localhost", false)).toBe(true);
    expect(isDevLoaderPreviewEnabled("?preview-loader=1", "127.0.0.1", false)).toBe(true);
    expect(isDevLoaderPreviewEnabled("?preview-loader=1", "abc.sisko.replit.dev", false)).toBe(true);
    expect(isDevLoaderPreviewEnabled("?preview-loader=1", "preview.local", true)).toBe(true);

    expect(isDevLoaderPreviewEnabled("?preview-loader=1", "stepupapp.co", true)).toBe(false);
    expect(isDevLoaderPreviewEnabled("?preview-loader=1", "www.stepupapp.co", true)).toBe(false);
    expect(isDevLoaderPreviewEnabled("?preview-loader=1", "example.com", false)).toBe(false);
    expect(isDevLoaderPreviewEnabled("", "localhost", true)).toBe(false);
    expect(isDevLoaderPreviewEnabled("?preview-loader=0", "localhost", true)).toBe(false);
  });

  it("renders PageLoader continuously at /?preview-loader=1 and leaves normal navigation untouched", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/?preview-loader=1"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(screen.getByRole("status", { name: "טוען את StepUp" })).toBeTruthy();
    expect(container.querySelector("svg[data-brand-mark='stepup-heart'][data-animated='true']")).toBeTruthy();
    expect(screen.queryByTestId("normal-home-route")).toBeNull();

    cleanup();

    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("normal-home-route")).toBeTruthy();
    expect(screen.queryByRole("status", { name: "טוען את StepUp" })).toBeNull();
  });
});
