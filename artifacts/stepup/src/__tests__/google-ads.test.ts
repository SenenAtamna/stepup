// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  canTrackGoogleAdsPage,
  getGoogleAdsTrackingConsent,
  GOOGLE_ADS_ID,
  GOOGLE_ADS_LEAD_CONVERSION_SEND_TO,
  setGoogleAdsTrackingConsent,
  trackGoogleAdsLeadConversion,
  syncGoogleAdsForRoute,
} from "../lib/google-ads";

afterEach(() => {
  window.localStorage.clear();
  delete window.gtag;
  delete window.dataLayer;
  delete window.__stepupGoogleAdsInitialized;
  delete window.__stepupGoogleAdsLastPage;
  delete window.__stepupGoogleAdsConsentStatus;
  document.getElementById("stepup-google-ads-script")?.remove();
  vi.restoreAllMocks();
});

describe("Google Ads consent and route guard", () => {
  it("uses the configured STEPUP signup conversion action", () => {
    expect(GOOGLE_ADS_LEAD_CONVERSION_SEND_TO).toBe(
      "AW-17767558143/SU5BCiepjr8dEP_Xn2hC",
    );
  });

  it("defaults to no consent and stores an independent explicit choice", () => {
    window.localStorage.setItem("stepup_meta_tracking_consent_v1", "accepted");

    expect(getGoogleAdsTrackingConsent()).toBeNull();
    setGoogleAdsTrackingConsent("accepted");
    expect(getGoogleAdsTrackingConsent()).toBe("accepted");
    expect(window.localStorage.getItem("stepup_google_ads_consent_v1")).toBe("accepted");
    expect(window.localStorage.getItem("stepup_meta_tracking_consent_v1")).toBe("accepted");
  });

  it("allows only approved marketing routes on the HTTPS production domain", () => {
    for (const pathname of ["/", "/join", "/pricing"]) {
      expect(canTrackGoogleAdsPage(pathname, "accepted", "stepupapp.co", "https:")).toBe(true);
      expect(canTrackGoogleAdsPage(pathname, "accepted", "www.stepupapp.co", "https:")).toBe(true);
    }

    for (const pathname of ["/privacy", "/auth", "/dashboard", "/child/123", "/pricing/"]) {
      expect(canTrackGoogleAdsPage(pathname, "accepted", "stepupapp.co", "https:")).toBe(false);
    }
    expect(canTrackGoogleAdsPage("/join", null, "stepupapp.co", "https:")).toBe(false);
    expect(canTrackGoogleAdsPage("/join", "rejected", "stepupapp.co", "https:")).toBe(false);
    expect(canTrackGoogleAdsPage("/join", "accepted", "preview.replit.dev", "https:")).toBe(false);
    expect(canTrackGoogleAdsPage("/join", "accepted", "stepupapp.co.evil.test", "https:")).toBe(false);
    expect(canTrackGoogleAdsPage("/join", "accepted", "stepupapp.co", "http:")).toBe(false);
  });

  it("loads gtag only after consent and deduplicates sanitized public page views", () => {
    window.history.replaceState({}, "", "/pricing?email=private@example.test#clinical");
    syncGoogleAdsForRoute("/pricing", null, "stepupapp.co", "https:");
    expect(document.getElementById("stepup-google-ads-script")).toBeNull();

    syncGoogleAdsForRoute("/dashboard", "accepted", "stepupapp.co", "https:");
    expect(document.getElementById("stepup-google-ads-script")).toBeNull();

    syncGoogleAdsForRoute("/pricing", "accepted", "stepupapp.co", "https:");
    syncGoogleAdsForRoute("/pricing", "accepted", "stepupapp.co", "https:");

    const script = document.getElementById("stepup-google-ads-script");
    expect(script).toHaveProperty(
      "src",
      `https://www.googletagmanager.com/gtag/js?id=${GOOGLE_ADS_ID}`,
    );
    expect(document.querySelectorAll("#stepup-google-ads-script")).toHaveLength(1);

    const queuedCalls = window.dataLayer ?? [];
    expect(queuedCalls).toContainEqual(["config", GOOGLE_ADS_ID, expect.objectContaining({
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    })]);
    const pageViews = queuedCalls.filter((args) => args[0] === "event" && args[1] === "page_view");
    expect(pageViews).toHaveLength(1);
    expect(pageViews[0]).toEqual([
      "event",
      "page_view",
      {
        page_location: "https://stepupapp.co/pricing",
        page_path: "/pricing",
      },
    ]);
    expect(JSON.stringify(queuedCalls)).not.toContain("private@example.test");
    expect(JSON.stringify(queuedCalls)).not.toContain("clinical");
    expect(queuedCalls.filter((args) => args[0] === "event" && args[1] !== "page_view")).toEqual([]);

    syncGoogleAdsForRoute("/dashboard", "accepted", "stepupapp.co", "https:");
    expect((window.dataLayer ?? []).filter((args) => args[0] === "event")).toHaveLength(1);
    expect((window.dataLayer ?? []).filter(
      (args) => args[0] === "consent" && args[1] === "update",
    ).at(-1)).toEqual([
      "consent",
      "update",
      { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" },
    ]);
    expect(document.getElementById("stepup-google-ads-script")).toBeNull();
  });

  it("revokes and restores ad consent without duplicate initialization", () => {
    syncGoogleAdsForRoute("/join", "accepted", "stepupapp.co", "https:");
    syncGoogleAdsForRoute("/dashboard", "accepted", "stepupapp.co", "https:");
    syncGoogleAdsForRoute("/join", "accepted", "stepupapp.co", "https:");

    const consentUpdates = (window.dataLayer ?? []).filter(
      (args) => args[0] === "consent" && args[1] === "update",
    );
    expect(consentUpdates).toHaveLength(3);
    expect(consentUpdates[1]).toEqual([
      "consent",
      "update",
      { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" },
    ]);
    expect(consentUpdates[2]).toEqual([
      "consent",
      "update",
      { ad_storage: "granted", ad_user_data: "granted", ad_personalization: "denied" },
    ]);
    expect(document.querySelectorAll("#stepup-google-ads-script")).toHaveLength(1);
  });

  it("sends the configured lead conversion only after successful-signup code opts in", () => {
    setGoogleAdsTrackingConsent("accepted");
    syncGoogleAdsForRoute("/join", "accepted", "stepupapp.co", "https:");
    trackGoogleAdsLeadConversion("/join", "stepupapp.co", "https:");

    const conversions = (window.dataLayer ?? []).filter(
      (args) => args[0] === "event" && args[1] === "conversion",
    );
    expect(conversions).toEqual([
      ["event", "conversion", { send_to: GOOGLE_ADS_LEAD_CONVERSION_SEND_TO }],
    ]);
    expect(JSON.stringify(conversions)).not.toMatch(/email|name|phone|clinical/i);
  });

  it("does not send a conversion without consent or from an ineligible route", () => {
    setGoogleAdsTrackingConsent("rejected");
    syncGoogleAdsForRoute("/join", "accepted", "stepupapp.co", "https:");
    trackGoogleAdsLeadConversion("/join", "stepupapp.co", "https:");
    setGoogleAdsTrackingConsent("accepted");
    trackGoogleAdsLeadConversion("/dashboard", "stepupapp.co", "https:");
    trackGoogleAdsLeadConversion("/join", "stepupapp.co", "http:");

    expect((window.dataLayer ?? []).filter(
      (args) => args[0] === "event" && args[1] === "conversion",
    )).toEqual([]);
  });
});
