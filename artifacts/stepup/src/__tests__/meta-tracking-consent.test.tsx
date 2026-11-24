// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import {
  GoogleAdsTrackingConsentBanner,
  MetaTrackingConsentBanner,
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
  it("asks before tracking and remembers an explicit acceptance", () => {
    const track = vi.fn();
    window.umami = { track };

    render(
      <MemoryRouter initialEntries={["/join"]}>
        <MetaTrackingConsentBanner />
      </MemoryRouter>,
    );

    const banner = screen.getByRole("complementary");
    expect(banner).toBeTruthy();
    expect(banner.className).toContain("relative");
    expect(banner.className).not.toContain("sm:fixed");
    expect(banner.className).toContain("sm:mx-auto");
    const accept = screen.getByRole("button", { name: "לאשר מדידת Meta" });
    const decline = screen.getByRole("button", { name: "לדחות מדידת Meta" });
    expect(accept.className).toBe(decline.className);
    fireEvent.click(accept);

    expect(getMetaTrackingConsent()).toBe("accepted");
    expect(getGoogleAdsTrackingConsent()).toBeNull();
    expect(screen.getByRole("complementary")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "לדחות Google Ads" }));
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(track).toHaveBeenCalledWith("marketing_tracking_consent", {
      choice: "accepted",
      surface: "banner",
    });
  });

  it("keeps declining measurement just as visible and does not block signup", () => {
    render(
      <MemoryRouter initialEntries={["/join"]}>
        <MetaTrackingConsentBanner />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "לדחות מדידת Meta" }));

    expect(getMetaTrackingConsent()).toBe("rejected");
    expect(getGoogleAdsTrackingConsent()).toBeNull();
    expect(screen.getByRole("complementary")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "לדחות Google Ads" }));
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("lets visitors change the preference from the privacy center", () => {
    const track = vi.fn();
    window.umami = { track };
    window.localStorage.setItem("stepup_meta_tracking_consent_v1", "accepted");
    render(
      <MemoryRouter initialEntries={["/privacy"]}>
        <MetaTrackingPreferences />
      </MemoryRouter>,
    );

    expect(screen.getByText("המדידה מאושרת")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "לכבות מדידת Meta" }));
    expect(getMetaTrackingConsent()).toBe("rejected");
    expect(screen.getByText("המדידה נדחתה")).toBeTruthy();
    expect(track).toHaveBeenCalledWith("marketing_tracking_consent", {
      choice: "rejected",
      surface: "privacy_center",
    });
  });

  it("keeps Google Ads consent separate and lets visitors change it in the privacy center", () => {
    window.localStorage.setItem("stepup_meta_tracking_consent_v1", "accepted");
    render(
      <MemoryRouter initialEntries={["/join"]}>
        <MetaTrackingConsentBanner />
      </MemoryRouter>,
    );

    expect(getMetaTrackingConsent()).toBe("accepted");
    expect(getGoogleAdsTrackingConsent()).toBeNull();
    expect(screen.getByRole("button", { name: "לאשר Google Ads" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "לאשר Google Ads" }));
    expect(getGoogleAdsTrackingConsent()).toBe("accepted");
    expect(screen.queryByRole("complementary")).toBeNull();

    cleanup();
    render(
      <MemoryRouter initialEntries={["/privacy"]}>
        <GoogleAdsTrackingPreferences />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "לכבות Google Ads" }));
    expect(getGoogleAdsTrackingConsent()).toBe("rejected");
    expect(getMetaTrackingConsent()).toBe("accepted");
  });

  it("shows only the Google Ads consent prompt while Meta tracking is disabled", () => {
    window.localStorage.setItem("stepup_meta_tracking_consent_v1", "accepted");
    render(
      <MemoryRouter initialEntries={["/join"]}>
        <GoogleAdsTrackingConsentBanner />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "בחירת מדידת Google Ads" })).toBeTruthy();
    expect(screen.queryByText("מדידה של Meta")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "לאשר Google Ads" }));
    expect(getGoogleAdsTrackingConsent()).toBe("accepted");
    expect(getMetaTrackingConsent()).toBe("accepted");
    expect(screen.queryByRole("complementary")).toBeNull();
  });
});
