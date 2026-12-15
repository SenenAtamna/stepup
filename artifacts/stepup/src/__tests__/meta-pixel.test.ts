// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  canTrackMetaPage,
  captureMetaClickIdentifier,
  clearMetaTrackingIdentifiers,
  getMetaTrackingIdentifiers,
  setMetaTrackingConsent,
  syncMetaPixelForRoute,
  trackMetaConsentChoice,
  trackMetaRegistration,
} from "../lib/meta-pixel";

afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  clearMetaTrackingIdentifiers();
  delete window.fbq;
  delete window._fbq;
  delete window.__stepupMetaPixelInitialized;
  delete window.__stepupMetaPixelLastPageView;
  delete window.__stepupMetaRegistrationSent;
  document.getElementById("stepup-meta-pixel-script")?.remove();
  vi.restoreAllMocks();
});

describe("Meta Pixel consent and route guard", () => {
  it("tracks public marketing routes by default and excludes authenticated routes", () => {
    expect(canTrackMetaPage("/join", null, "stepupapp.co")).toBe(true);
    expect(canTrackMetaPage("/join", "rejected", "stepupapp.co")).toBe(false);
    expect(canTrackMetaPage("/pricing", null, "stepupapp.co")).toBe(true);
    expect(canTrackMetaPage("/calendar", null, "stepupapp.co")).toBe(false);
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

    syncMetaPixelForRoute("/join", null, "stepupapp.co");
    syncMetaPixelForRoute("/dashboard", "accepted");
    expect(document.getElementById("stepup-meta-pixel-script")).toBeNull();
  });

  it("sends a default public PageView immediately without waiting for a consent choice", () => {
    const serverPageView = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
    } as Response);

    syncMetaPixelForRoute("/join", null, "stepupapp.co");

    expect(window.fbq?.queue?.some((call) =>
      call[0] === "track" && call[1] === "PageView"
    )).toBe(true);
    expect(serverPageView).toHaveBeenCalledTimes(1);
    expect(JSON.parse(serverPageView.mock.calls[0]?.[1]?.body as string)).toMatchObject({
      path: "/join",
      consentAccepted: true,
      fbp: expect.stringMatching(/^fb\.1\.\d{10,13}\.\d{10}$/u),
      externalId: expect.stringMatching(/^[0-9a-f-]{36}$/iu),
    });
    expect(window.sessionStorage.getItem("stepup_meta_external_id_v1")).toBeTruthy();
    expect(window.sessionStorage.getItem("stepup_meta_fbp_v1")).toBeTruthy();
    expect(document.getElementById("stepup-meta-pixel-script")).not.toBeNull();
  });

  it("captures a first-touch fbclid as a session fbc and first-party cookie", () => {
    const fbc = captureMetaClickIdentifier(
      "?fbclid=test123",
      "/join",
      "stepupapp.co",
      1_730_000_000_000,
    );

    expect(fbc).toBe("fb.1.1730000000000.test123");
    expect(getMetaTrackingIdentifiers("/join", "stepupapp.co").fbc).toBe(fbc);
    expect(document.cookie).toContain(`_fbc=${encodeURIComponent(fbc || "")}`);
    expect(captureMetaClickIdentifier(
      "?fbclid=second-click",
      "/join",
      "stepupapp.co",
      1_740_000_000_000,
    )).toBe(fbc);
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
      }),
    );
    const pageViewBody = JSON.parse(serverPageView.mock.calls[0]?.[1]?.body as string);
    expect(pageViewBody).toMatchObject({
      eventId,
      path: "/pricing",
      consentAccepted: true,
      fbp: expect.stringMatching(/^fb\.1\.\d{10,13}\.\d{10}$/u),
      externalId: expect.stringMatching(/^[0-9a-f-]{36}$/iu),
    });
    serverPageView.mockRestore();
  });

  it("sends matched browser and CAPI registration events only after success and consent", () => {
    setMetaTrackingConsent("accepted");
    document.cookie = "_fbp=fb.1.1730000000000.4567890123; Path=/";
    const fbc = captureMetaClickIdentifier(
      "?fbclid=AbCdEf123456",
      "/join",
      "stepupapp.co",
      1_730_000_000_000,
    );
    const track = vi.fn();
    window.fbq = track;
    window.__stepupMetaPixelInitialized = true;
    const serverRegistration = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
    } as Response);

    trackMetaRegistration("/dashboard", "stepupapp.co");
    trackMetaRegistration("/join", "stepupapp.co");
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
        keepalive: true,
      }),
    );
    expect(JSON.parse(serverRegistration.mock.calls[0]?.[1]?.body as string)).toMatchObject({
      eventId,
      consentAccepted: true,
      fbc,
      fbp: "fb.1.1730000000000.4567890123",
      externalId: expect.stringMatching(/^[0-9a-f-]{36}$/iu),
    });
    const registrationRequest = JSON.parse(
      serverRegistration.mock.calls[0]?.[1]?.body as string,
    );
    expect(registrationRequest).not.toHaveProperty("email");
    expect(registrationRequest).not.toHaveProperty("phone");
    expect(registrationRequest).not.toHaveProperty("fullName");
    serverRegistration.mockRestore();
  });

  it("reuses the same anonymous session identifiers for PageView and signup", () => {
    setMetaTrackingConsent("accepted");
    const serverRequests = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
    } as Response);

    syncMetaPixelForRoute("/join", "accepted", "stepupapp.co");
    trackMetaRegistration("/join", "stepupapp.co");

    expect(serverRequests).toHaveBeenCalledTimes(2);
    const pageView = JSON.parse(serverRequests.mock.calls[0]?.[1]?.body as string);
    const registration = JSON.parse(serverRequests.mock.calls[1]?.[1]?.body as string);
    expect(registration.externalId).toBe(pageView.externalId);
    expect(registration.fbp).toBe(pageView.fbp);
    serverRequests.mockRestore();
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

  it("essential-only choice removes Meta identifiers and blocks future Pixel and CAPI events", () => {
    document.cookie = "_fbp=fb.1.1730000000000.4567890123; Path=/";
    captureMetaClickIdentifier("?fbclid=test123", "/join", "stepupapp.co");
    getMetaTrackingIdentifiers("/join", "stepupapp.co");
    setMetaTrackingConsent("rejected");
    const track = vi.fn();
    window.fbq = track;
    window.__stepupMetaPixelInitialized = true;
    const serverRequests = vi.spyOn(globalThis, "fetch");

    syncMetaPixelForRoute("/join", "rejected", "stepupapp.co");
    trackMetaRegistration("/join", "stepupapp.co");

    expect(track).toHaveBeenCalledWith("consent", "revoke");
    expect(track).not.toHaveBeenCalledWith("track", "PageView");
    expect(track).not.toHaveBeenCalledWith("track", "CompleteRegistration");
    expect(serverRequests).not.toHaveBeenCalled();
    expect(document.cookie).not.toContain("_fbp=");
    expect(document.cookie).not.toContain("_fbc=");
    expect(window.sessionStorage.getItem("stepup_meta_fbp_v1")).toBeNull();
    expect(window.sessionStorage.getItem("stepup_meta_external_id_v1")).toBeNull();
    expect(getMetaTrackingIdentifiers("/join", "stepupapp.co")).toEqual({});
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
