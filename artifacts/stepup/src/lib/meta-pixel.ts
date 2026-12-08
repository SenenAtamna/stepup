import { trackEvent } from "./analytics";

export type MetaTrackingConsent = "accepted" | "rejected" | null;

const META_PIXEL_ID = "2079210152718617";
const CONSENT_STORAGE_KEY = "stepup_meta_tracking_consent_v1";
export const META_CONSENT_CHANGE_EVENT = "stepup:meta-consent-change";

const META_TRACKING_HOSTS = new Set(["stepupapp.co", "www.stepupapp.co"]);
const META_TRACKING_ROUTES = new Set(["/", "/join", "/pricing"]);
const META_CONSENT_ANALYTICS_ROUTES = new Set([
  ...META_TRACKING_ROUTES,
  "/privacy",
]);
const COMPLETE_REGISTRATION_ROUTE = "/join";

export type MetaConsentSurface = "banner" | "privacy_center";

type MetaPixelFunction = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue?: unknown[][];
  push?: MetaPixelFunction;
  loaded?: boolean;
  version?: string;
};

declare global {
  interface Window {
    fbq?: MetaPixelFunction;
    _fbq?: MetaPixelFunction;
    __stepupMetaPixelInitialized?: boolean;
  }
}

let memoryConsent: MetaTrackingConsent = null;

export function getMetaTrackingConsent(): MetaTrackingConsent {
  if (typeof window === "undefined") return memoryConsent;

  try {
    const stored = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (stored === "accepted" || stored === "rejected") {
      memoryConsent = stored;
      return stored;
    }
    return null;
  } catch {
    // Keep consent in memory when browser storage is unavailable.
    return memoryConsent;
  }
}

export function setMetaTrackingConsent(consent: Exclude<MetaTrackingConsent, null>): void {
  memoryConsent = consent;

  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, consent);
  } catch {
    // The choice still applies for this page session when storage is blocked.
  }

  window.dispatchEvent(new Event(META_CONSENT_CHANGE_EVENT));
}

export function isMetaTrackingRoute(pathname: string): boolean {
  return META_TRACKING_ROUTES.has(pathname);
}

export function canTrackMetaPage(
  pathname: string,
  consent: MetaTrackingConsent,
  hostname: string = currentHostname(),
): boolean {
  return (
    consent === "accepted" &&
    isMetaTrackingRoute(pathname) &&
    META_TRACKING_HOSTS.has(hostname.toLowerCase())
  );
}

function currentHostname(): string {
  return typeof window === "undefined" ? "" : window.location.hostname;
}

function sendMetaServerPageView(eventId: string, pathname: string): void {
  try {
    void fetch(`${import.meta.env.BASE_URL}api/meta/page-view`, {
      method: "POST",
      credentials: "same-origin",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventId,
        path: pathname,
        consentAccepted: true,
      }),
    }).catch(() => {
      // Server-side measurement is optional and never blocks the visitor flow.
    });
  } catch {
    // Browser tracking must never affect the product flow.
  }
}

function sendMetaServerCompleteRegistration(eventId: string): void {
  try {
    void fetch(`${import.meta.env.BASE_URL}api/meta/complete-registration`, {
      method: "POST",
      credentials: "same-origin",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventId,
        consentAccepted: true,
      }),
    }).catch(() => {
      // Server-side measurement is optional and never blocks signup.
    });
  } catch {
    // Tracking must never affect the completed signup flow.
  }
}

/**
 * Count explicit marketing-tracking choices only on public consent surfaces.
 * The event contains fixed labels only; it never includes a URL, visitor data,
 * or values entered into a form.
 */
export function trackMetaConsentChoice(
  pathname: string,
  consent: Exclude<MetaTrackingConsent, null>,
  surface: MetaConsentSurface,
): void {
  if (!META_CONSENT_ANALYTICS_ROUTES.has(pathname)) return;

  trackEvent("marketing_tracking_consent", {
    choice: consent,
    surface,
  });
}

function initializeMetaPixel(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  if (!window.fbq) {
    const queueingFunction = function (...args: unknown[]) {
      if (queueingFunction.callMethod) {
        queueingFunction.callMethod(...args);
      } else {
        queueingFunction.queue?.push(args);
      }
    } as MetaPixelFunction;

    queueingFunction.queue = [];
    queueingFunction.loaded = true;
    queueingFunction.version = "2.0";
    queueingFunction.push = queueingFunction;
    window.fbq = queueingFunction;
    window._fbq = queueingFunction;
  }

  if (!window.__stepupMetaPixelInitialized) {
    // Keep Meta's automatic matching disabled: StepUp sends no form values.
    window.fbq("set", "autoConfig", false, META_PIXEL_ID);
    window.fbq("init", META_PIXEL_ID);
    window.__stepupMetaPixelInitialized = true;
  }

  if (!document.getElementById("stepup-meta-pixel-script")) {
    const script = document.createElement("script");
    script.id = "stepup-meta-pixel-script";
    script.async = true;
    script.src = "https://connect.facebook.net/en_US/fbevents.js";
    const firstScript = document.getElementsByTagName("script")[0];
    if (firstScript?.parentNode) {
      firstScript.parentNode.insertBefore(script, firstScript);
    } else {
      document.head.appendChild(script);
    }
  }
}

export function syncMetaPixelForRoute(
  pathname: string,
  consent: MetaTrackingConsent = getMetaTrackingConsent(),
  hostname: string = currentHostname(),
): void {
  if (typeof window === "undefined") return;

  if (!canTrackMetaPage(pathname, consent, hostname)) {
    try {
      window.fbq?.("consent", "revoke");
    } catch {
      // A blocked or unavailable tracker must never affect app navigation.
    }
    if (typeof document !== "undefined") {
      document.getElementById("stepup-meta-pixel-script")?.remove();
    }
    return;
  }

  try {
    initializeMetaPixel();
    window.fbq?.("consent", "grant");
    const eventId = window.crypto.randomUUID();
    window.fbq?.("track", "PageView", {}, { eventID: eventId });
    sendMetaServerPageView(eventId, pathname);
  } catch {
    // Meta tracking is optional and must never affect the product flow.
  }
}

export function trackMetaRegistration(
  pathname: string,
  hostname: string = currentHostname(),
): void {
  if (
    typeof window === "undefined" ||
    pathname !== COMPLETE_REGISTRATION_ROUTE ||
    !canTrackMetaPage(pathname, getMetaTrackingConsent(), hostname)
  ) {
    return;
  }

  try {
    // Use one opaque event ID for browser/CAPI deduplication without sending
    // account, contact, organization, or clinical data.
    const eventId = window.crypto.randomUUID();
    try {
      window.fbq?.("track", "CompleteRegistration", {}, { eventID: eventId });
    } catch {
      // A browser Pixel failure must not suppress the consented CAPI event.
    }
    sendMetaServerCompleteRegistration(eventId);
  } catch {
    // Meta tracking is optional and must never affect the completed signup.
  }
}
