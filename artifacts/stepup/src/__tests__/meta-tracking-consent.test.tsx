// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import {
  MarketingTrackingConsentBanner,
  GoogleAdsTrackingPreferences,
  MetaTrackingPreferences,
} from "../components/MetaTrackingConsent";
import { getMetaTrackingConsent } from "../lib/meta-pixel";
import { getGoogleAdsTrackingConsent } from "../lib/google-ads";

afterEach(() => {
  window.localStorage.clear();
  delete window.umami;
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
    expect(banner.className).toContain("relative");
    expect(banner.className).not.toContain("sm:fixed");
    expect(banner.className).toContain("sm:mx-auto");
    expect(screen.getByRole("heading", { name: "בחירת מדידה ושיווק" })).toBeTruthy();
    const accept = screen.getByRole("button", { name: "מאשר מדידה ושיווק" });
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
