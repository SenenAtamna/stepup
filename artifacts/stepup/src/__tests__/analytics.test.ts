// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  captureCampaignAttribution,
  getCampaignQueryString,
  trackActivationStepCompleted,
  trackActivationTimeToFirstSession,
  trackCampaignEvent,
  trackEvent,
} from "../lib/analytics";

afterEach(() => {
  delete window.umami;
  window.sessionStorage.clear();
  window.history.replaceState({}, "", "/");
});

describe("trackEvent", () => {
  it("forwards safe event data when the tracker is available", () => {
    const track = vi.fn();
    window.umami = { track };

    trackEvent("signup_completed", { location: "join_form" });

    expect(track).toHaveBeenCalledWith("signup_completed", { location: "join_form" });
  });

  it("is a safe no-op when the tracker is not available", () => {
    expect(() => trackEvent("landing_cta_click", { location: "hero" })).not.toThrow();
  });

  it("does not let a throwing tracker break the product flow", () => {
    window.umami = {
      track: () => {
        throw new Error("tracker unavailable");
      },
    };

    expect(() =>
      trackEvent("landing_cta_click", {
        location: "hero",
        destination: "signup",
      }),
    ).not.toThrow();
  });

  it("preserves safe campaign tags through the signup route and events", () => {
    const track = vi.fn();
    window.umami = { track };

    captureCampaignAttribution(
      "?utm_source=google&utm_medium=paid-search&utm_campaign=fall-2026&utm_content=hero",
    );
    const joinQuery = getCampaignQueryString();
    trackCampaignEvent("signup_form_view", { location: "join_form" });

    expect(joinQuery).toBe(
      "?utm_source=google&utm_medium=paid-search&utm_campaign=fall-2026&utm_content=hero",
    );
    expect(track).toHaveBeenCalledWith("signup_form_view", {
      location: "join_form",
      utm_source: "google",
      utm_medium: "paid-search",
      utm_campaign: "fall-2026",
      utm_content: "hero",
    });
  });

  it("attaches the same safe campaign tags to login start, completion, and failure", () => {
    const track = vi.fn();
    window.umami = { track };
    captureCampaignAttribution(
      "?utm_source=google&utm_medium=paid-search&utm_campaign=fall-2026&utm_content=hero&utm_term=therapy",
    );

    trackCampaignEvent("login_started", { location: "auth_form" });
    trackCampaignEvent("login_completed", { destination: "dashboard" });
    trackCampaignEvent("login_failed", { reason: "invalid_or_rejected" });

    const expectedAttribution = {
      utm_source: "google",
      utm_medium: "paid-search",
      utm_campaign: "fall-2026",
      utm_content: "hero",
    };
    for (const eventName of ["login_started", "login_completed", "login_failed"]) {
      expect(track).toHaveBeenCalledWith(
        eventName,
        expect.objectContaining(expectedAttribution),
      );
    }

    const serializedEvents = JSON.stringify(track.mock.calls);
    expect(serializedEvents).not.toContain("utm_term");
    expect(serializedEvents).not.toContain("therapy");
  });

  it("excludes search terms and values that resemble personal contact data", () => {
    const attribution = captureCampaignAttribution(
      "?utm_source=google&utm_campaign=0501234567&utm_content=parent%40example.com&utm_term=therapy",
    );

    expect(attribution).toEqual({ utm_source: "google" });
    expect(getCampaignQueryString()).toBe("?utm_source=google");
  });

  it("retains earlier campaign tags when a signup route has no campaign query", () => {
    captureCampaignAttribution("?utm_source=google&utm_campaign=spring");
    expect(captureCampaignAttribution("")).toEqual({
      utm_source: "google",
      utm_campaign: "spring",
    });
  });

  it("captures campaign tags from a direct signup URL", () => {
    window.history.replaceState(
      {},
      "",
      "/join?utm_source=newsletter&utm_campaign=clinic-intro",
    );

    expect(captureCampaignAttribution()).toEqual({
      utm_source: "newsletter",
      utm_campaign: "clinic-intro",
    });
  });
});

describe("privacy-safe activation events", () => {
  it("sends only a fixed step key and number for checklist completion", () => {
    const track = vi.fn();
    window.umami = { track };

    trackActivationStepCompleted("session", 3);

    expect(track).toHaveBeenCalledWith("activation_core_step_completed", {
      step_key: "session",
      step_number: 3,
    });
    expect(JSON.stringify(track.mock.calls)).not.toMatch(/child|therapist|email|diagnos|observation|patient/i);
  });

  it("sends only elapsed minutes for time to first session", () => {
    const track = vi.fn();
    window.umami = { track };

    trackActivationTimeToFirstSession(61.8);

    expect(track).toHaveBeenCalledWith("activation_time_to_first_session", {
      elapsed_minutes: 61,
    });
    expect(JSON.stringify(track.mock.calls)).not.toMatch(/child|therapist|email|diagnos|observation|patient/i);
  });

  it("ignores invalid step indexes and durations", () => {
    const track = vi.fn();
    window.umami = { track };
    trackActivationStepCompleted("patient", 5);
    trackActivationTimeToFirstSession(-1);
    expect(track).not.toHaveBeenCalled();
  });
});