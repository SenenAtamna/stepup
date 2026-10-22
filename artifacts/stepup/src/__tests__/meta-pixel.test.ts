// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  canTrackMetaPage,
  setMetaTrackingConsent,
  syncMetaPixelForRoute,
  trackMetaConsentChoice,
  trackMetaRegistration,
} from "../lib/meta-pixel";

afterEach(() => {
  window.localStorage.clear();
  delete window.fbq;
  delete window._fbq;
  delete window.__stepupMetaPixelInitialized;
  document.getElementById("stepup-meta-pixel-script")?.remove();
  vi.restoreAllMocks();
});

describe("Meta Pixel consent and route guard", () => {
  it("requires explicit consent and limits PageView to public marketing routes", () => {
    expect(canTrackMetaPage("/join", null, "stepupapp.co")).toBe(false);
    expect(canTrackMetaPage("/join", "rejected", "stepupapp.co")).toBe(false);
    expect(canTrackMetaPage("/dashboard", "accepted", "stepupapp.co")).toBe(false);
    expect(canTrackMetaPage("/child/123", "accepted", "stepupapp.co")).toBe(false);
    expect(canTrackMetaPage("/join", "accepted", "stepupapp.co")).toBe(true);
    expect(canTrackMetaPage("/join", "accepted", "preview.pike.replit.dev")).toBe(false);

    syncMetaPixelForRoute("/join", null);
    syncMetaPixelForRoute("/dashboard", "accepted");
    expect(document.getElementById("stepup-meta-pixel-script")).toBeNull();
  });

  it("loads the browser pixel and tracks a public page only after consent", () => {
    setMetaTrackingConsent("accepted");

    syncMetaPixelForRoute("/pricing", "accepted", "stepupapp.co");

    expect(document.getElementById("stepup-meta-pixel-script")).not.toBeNull();
    expect(document.getElementById("stepup-meta-pixel-script")).toHaveProperty(
      "src",
      "https://connect.facebook.net/en_US/fbevents.js",
    );
    expect(window.fbq?.queue).toEqual([
      ["set", "autoConfig", false, "2079210152718617"],
      ["init", "2079210152718617"],
      ["consent", "grant"],
      ["track", "PageView"],
    ]);
  });

  it("sends CompleteRegistration only on the join route and without user data", () => {
    setMetaTrackingConsent("accepted");
    const track = vi.fn();
    window.fbq = track;
    window.__stepupMetaPixelInitialized = true;

    trackMetaRegistration("/dashboard", "stepupapp.co");
    trackMetaRegistration("/join", "stepupapp.co");

    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith("track", "CompleteRegistration");
  });

  it("does not send registration events after consent is rejected", () => {
    setMetaTrackingConsent("rejected");
    const track = vi.fn();
    window.fbq = track;
    window.__stepupMetaPixelInitialized = true;

    trackMetaRegistration("/join", "stepupapp.co");

    expect(track).not.toHaveBeenCalled();
  });

  it("revokes Meta tracking when an accepted visitor enters a private route", () => {
    const track = vi.fn();
    window.fbq = track;
    window.__stepupMetaPixelInitialized = true;

    syncMetaPixelForRoute("/dashboard", "accepted");

    expect(track).toHaveBeenCalledWith("consent", "revoke");
    expect(track).not.toHaveBeenCalledWith("track", "PageView");
  });

  it("records only fixed consent labels on public routes, never private routes", () => {
    const track = vi.fn();
    window.umami = { track };

    trackMetaConsentChoice("/pricing", "accepted", "banner");
    trackMetaConsentChoice("/privacy", "rejected", "privacy_center");
    trackMetaConsentChoice("/dashboard", "accepted", "banner");
    trackMetaConsentChoice("/organization/children", "rejected", "privacy_center");

    expect(track).toHaveBeenCalledTimes(2);
    expect(track).toHaveBeenNthCalledWith(1, "marketing_tracking_consent", {
      choice: "accepted",
      surface: "banner",
    });
    expect(track).toHaveBeenNthCalledWith(2, "marketing_tracking_consent", {
      choice: "rejected",
      surface: "privacy_center",
    });
  });
});
