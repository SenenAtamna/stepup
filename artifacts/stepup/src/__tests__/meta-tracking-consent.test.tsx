// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import {
  MarketingTrackingConsentBanner,
  GoogleAdsTrackingPreferences,
  MetaTrackingPreferences,
} from "../components/MetaTrackingConsent";
import {
  clearMetaTrackingIdentifiers,
  getMetaTrackingConsent,
  trackMetaRegistration,
} from "../lib/meta-pixel";
import { getGoogleAdsTrackingConsent } from "../lib/google-ads";
import { MetaPixelRouteTracker } from "../components/MetaPixelRouteTracker";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
  clearMetaTrackingIdentifiers();
  delete window.umami;
  delete window.fbq;
  delete window._fbq;
  delete window.__stepupMetaPixelInitialized;
  delete window.__stepupMetaPixelLastPageView;
  delete window.__stepupMetaRegistrationSent;
  document.getElementById("stepup-meta-pixel-script")?.remove();
  vi.restoreAllMocks();
});

describe("Meta tracking consent controls", () => {
  it("offers one public choice that accepts Meta and Google together", () => {
    const track = vi.fn();
    window.umami = { track };

    render(
      <MemoryRouter initialEntries={["/join"]}>
        <MarketingTrackingConsentBanner />
      </MemoryRouter>,
    );

    const banner = screen.getByRole("complementary");
    expect(banner).toBeTruthy();
    expect(banner.className).toContain("fixed");
    expect(banner.getAttribute("style")).toContain("safe-area-inset-bottom");
    expect(screen.getByRole("heading", { name: "בחירת מדידה ושיווק" })).toBeTruthy();
    const accept = screen.getByRole("button", { name: "אישור" });
    const decline = screen.getByRole("button", { name: "רק הכרחיות" });
    expect(accept.className).toBe(decline.className);
    fireEvent.click(accept);

    expect(getMetaTrackingConsent()).toBe("accepted");
    expect(getGoogleAdsTrackingConsent()).toBe("accepted");
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(track).toHaveBeenCalledWith("marketing_tracking_consent", {
      choice: "accepted",
      surface: "banner",
    });
  });

  it("declines both marketing trackers with the necessary-only choice", () => {
    render(
      <MemoryRouter initialEntries={["/join"]}>
        <MarketingTrackingConsentBanner />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "רק הכרחיות" }));

    expect(getMetaTrackingConsent()).toBe("rejected");
    expect(getGoogleAdsTrackingConsent()).toBe("rejected");
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("keeps already-saved choices and asks only when one preference is unset", () => {
    window.localStorage.setItem("stepup_meta_tracking_consent_v1", "accepted");
    render(
      <MemoryRouter initialEntries={["/join"]}>
        <MarketingTrackingConsentBanner />
      </MemoryRouter>,
    );

    expect(getMetaTrackingConsent()).toBe("accepted");
    expect(getGoogleAdsTrackingConsent()).toBeNull();
    expect(screen.getByRole("complementary")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "רק הכרחיות" }));
    expect(getMetaTrackingConsent()).toBe("rejected");
    expect(getGoogleAdsTrackingConsent()).toBe("rejected");
  });

  it("does not show the marketing consent banner on authenticated routes", () => {
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <MarketingTrackingConsentBanner />
      </MemoryRouter>,
    );

    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("sends PageView with first-click fbc and fbp on the first public join visit", async () => {
    document.cookie = "_fbp=fb.1.1730000000000.4567890123; Path=/";
    const serverPageView = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
    } as Response);

    render(
      <MemoryRouter initialEntries={["/join?fbclid=test123"]}>
        <MetaPixelRouteTracker hostname="stepupapp.co" />
        <MarketingTrackingConsentBanner placement="join" />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        window.fbq?.queue?.some(
          (call) => call[0] === "track" && call[1] === "PageView",
        ),
      ).toBe(true);
      expect(serverPageView).toHaveBeenCalledWith(
        expect.stringContaining("/api/meta/page-view"),
        expect.objectContaining({
          method: "POST",
          body: expect.stringContaining('"consentAccepted":true'),
        }),
      );
    });
    const request = JSON.parse(serverPageView.mock.calls[0]?.[1]?.body as string);
    expect(request).toMatchObject({
      path: "/join",
      fbp: "fb.1.1730000000000.4567890123",
    });
    expect(request.fbc).toMatch(/^fb\.1\.\d{13}\.test123$/);
    const pixelEvent = window.fbq?.queue?.find((call) =>
      call[0] === "track" && call[1] === "PageView"
    );
    expect((pixelEvent?.[3] as { eventID?: string } | undefined)?.eventID).toBe(request.eventId);
    expect(screen.getByTestId("marketing-consent-banner").className).toContain("relative");
    expect(screen.getByTestId("marketing-consent-banner").className).not.toContain("fixed");
  });

  it("essential-only choice prevents later Pixel and CAPI events and clears Meta cookies", async () => {
    document.cookie = "_fbp=fb.1.1730000000000.4567890123; Path=/";
    const serverPageView = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
    } as Response);
    render(
      <MemoryRouter initialEntries={["/join?fbclid=test123"]}>
        <MetaPixelRouteTracker hostname="stepupapp.co" />
        <MarketingTrackingConsentBanner placement="join" />
      </MemoryRouter>,
    );

    await waitFor(() => expect(serverPageView).toHaveBeenCalledTimes(1));
    serverPageView.mockClear();
    fireEvent.click(screen.getByTestId("button-consent-essential-only"));

    expect(getMetaTrackingConsent()).toBe("rejected");
    trackMetaRegistration("/join", "stepupapp.co");
    expect(window.fbq?.queue?.filter((call) =>
      call[0] === "track" && call[1] === "CompleteRegistration"
    )).toHaveLength(0);
    expect(document.getElementById("stepup-meta-pixel-script")).toBeNull();
    expect(serverPageView).not.toHaveBeenCalled();
    expect(document.cookie).not.toContain("_fbp=");
    expect(document.cookie).not.toContain("_fbc=");
  });

  it("does not send Meta events from the authenticated calendar route", () => {
    const serverEvents = vi.spyOn(globalThis, "fetch");
    render(
      <MemoryRouter initialEntries={["/calendar"]}>
        <MetaPixelRouteTracker hostname="stepupapp.co" />
      </MemoryRouter>,
    );

    expect(serverEvents).not.toHaveBeenCalled();
    expect(document.getElementById("stepup-meta-pixel-script")).toBeNull();
  });

  it("does not show the banner on internal or privacy-center routes", () => {
    const internal = render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <MarketingTrackingConsentBanner />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId("marketing-consent-banner")).toBeNull();
    internal.unmount();

    render(
      <MemoryRouter initialEntries={["/privacy"]}>
        <MarketingTrackingConsentBanner />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId("marketing-consent-banner")).toBeNull();
  });

  it("lets visitors update Meta and Google independently in the privacy center", () => {
    const track = vi.fn();
    window.umami = { track };
    window.localStorage.setItem("stepup_meta_tracking_consent_v1", "accepted");
    render(
      <MemoryRouter initialEntries={["/privacy"]}>
        <>
          <MetaTrackingPreferences />
          <GoogleAdsTrackingPreferences />
        </>
      </MemoryRouter>,
    );

    expect(screen.getByText("המדידה מאושרת")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "לכבות מדידת Meta" }));
    expect(getMetaTrackingConsent()).toBe("rejected");
    expect(getGoogleAdsTrackingConsent()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "לאפשר Google Ads" }));
    expect(getGoogleAdsTrackingConsent()).toBe("accepted");
    expect(track).toHaveBeenCalledWith("marketing_tracking_consent", {
      choice: "rejected",
      surface: "privacy_center",
    });
  });
});
