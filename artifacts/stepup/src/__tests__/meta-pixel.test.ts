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
    expect(
      canTrackMetaPage(
        "/organization/org-id/child/child-id",
        "accepted",
        "stepupapp.co",
      ),
    ).toBe(false);
    expect(canTrackMetaPage("/admin/users", "accepted", "stepupapp.co")).toBe(false);
    expect(canTrackMetaPage("/join", "accepted", "stepupapp.co")).toBe(true);
    expect(canTrackMetaPage("/join", "accepted", "preview.pike.replit.dev")).toBe(false);

    syncMetaPixelForRoute("/join", null);
    syncMetaPixelForRoute("/dashboard", "accepted");
    expect(document.getElementById("stepup-meta-pixel-script")).toBeNull();
  });

  it("loads the browser pixel and tracks a public page only after consent", () => {
    setMetaTrackingConsent("accepted");
    const serverPageView = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
    } as Response);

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
      expect.arrayContaining(["track", "PageView", {}, expect.objectContaining({ eventID: expect.any(String) })]),
    ]);
    const pixelCall = window.fbq?.queue?.find((args) => args[0] === "track");
    const eventId = (pixelCall?.[3] as { eventID?: string } | undefined)?.eventID;
    expect(eventId).toEqual(expect.any(String));
    expect(serverPageView).toHaveBeenCalledWith(
      "/api/meta/page-view",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        keepalive: true,
        body: JSON.stringify({
          eventId,
          path: "/pricing",
          consentAccepted: true,
        }),
      }),
    );
    serverPageView.mockRestore();
  });

  it("sends matched browser and CAPI registration events only after success and consent", () => {
    setMetaTrackingConsent("accepted");
    const track = vi.fn();
    window.fbq = track;
    window.__stepupMetaPixelInitialized = true;
    const serverRegistration = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
    } as Response);

    trackMetaRegistration("/dashboard", "stepupapp.co");
    trackMetaRegistration("/join", "stepupapp.co");

    expect(track).toHaveBeenCalledTimes(1);
    const eventId = (track.mock.calls[0]?.[3] as { eventID?: string } | undefined)?.eventID;
    expect(track.mock.calls[0]).toEqual([
      "track",
      "CompleteRegistration",
      {},
      { eventID: expect.stringMatching(/^[0-9a-f-]{36}$/i) },
    ]);
    expect(serverRegistration).toHaveBeenCalledWith(
      "/api/meta/complete-registration",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        body: JSON.stringify({ eventId, consentAccepted: true }),
      }),
    );
    serverRegistration.mockRestore();
  });

  it("does not send registration events after consent is rejected", () => {
    setMetaTrackingConsent("rejected");
    const track = vi.fn();
    window.fbq = track;
    window.__stepupMetaPixelInitialized = true;
    const serverRegistration = vi.spyOn(globalThis, "fetch");

    trackMetaRegistration("/join", "stepupapp.co");

    expect(track).not.toHaveBeenCalled();
    expect(serverRegistration).not.toHaveBeenCalled();
    serverRegistration.mockRestore();
  });

  it("still sends consented CAPI registration if the browser Pixel is unavailable", () => {
    setMetaTrackingConsent("accepted");
    const serverRegistration = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
    } as Response);

    trackMetaRegistration("/join", "stepupapp.co");

    expect(serverRegistration).toHaveBeenCalledTimes(1);
    const request = serverRegistration.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(request.body as string)).toMatchObject({
      eventId: expect.stringMatching(/^[0-9a-f-]{36}$/i),
      consentAccepted: true,
    });
    serverRegistration.mockRestore();
  });

  it("revokes Meta tracking when an accepted visitor enters a private route", () => {
    const track = vi.fn();
    const serverPageView = vi.spyOn(globalThis, "fetch");
    window.fbq = track;
    window.__stepupMetaPixelInitialized = true;

    syncMetaPixelForRoute("/dashboard", "accepted");

    expect(track).toHaveBeenCalledWith("consent", "revoke");
    expect(track).not.toHaveBeenCalledWith("track", "PageView");
    expect(serverPageView).not.toHaveBeenCalled();
    expect(document.getElementById("stepup-meta-pixel-script")).toBeNull();
    serverPageView.mockRestore();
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
