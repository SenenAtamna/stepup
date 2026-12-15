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
const META_FBC_STORAGE_KEY = "stepup_meta_fbc_v1";
const META_FBP_STORAGE_KEY = "stepup_meta_fbp_v1";
const META_EXTERNAL_ID_STORAGE_KEY = "stepup_meta_external_id_v1";
const META_REGISTRATION_SENT_KEY = "stepup_meta_complete_registration_sent_v1";
const META_COOKIE_PATTERN = /^fb\.\d{1,2}\.\d{10,13}\.[A-Za-z0-9_-]{1,200}$/;
const META_FBP_PATTERN = /^fb\.1\.\d{10,13}\.\d{10}$/;
const META_CLICK_ID_PATTERN = /^[A-Za-z0-9_-]{1,200}$/;
const SESSION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export type MetaConsentSurface = "banner" | "privacy_center";
export type MetaTrackingIdentifiers = { fbc?: string; fbp?: string; externalId?: string };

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
    __stepupMetaPixelLastPageView?: string;
    __stepupMetaRegistrationSent?: boolean;
  }
}

let memoryConsent: MetaTrackingConsent = null;
let memoryFbc: string | undefined;
let memoryFbp: string | undefined;
let memoryExternalId: string | undefined;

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

  if (consent === "rejected") clearMetaTrackingIdentifiers();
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
    consent !== "rejected" &&
    isMetaTrackingRoute(pathname) &&
    META_TRACKING_HOSTS.has(hostname.toLowerCase())
  );
}

function currentHostname(): string {
  return typeof window === "undefined" ? "" : window.location.hostname;
}

function getMetaCookie(name: "_fbp" | "_fbc"): string | undefined {
  if (typeof document === "undefined") return undefined;
  const entry = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  const value = entry?.slice(name.length + 1);
  if (!value) return undefined;
  try {
    const decoded = decodeURIComponent(value);
    return (name === "_fbp" ? META_FBP_PATTERN : META_COOKIE_PATTERN).test(decoded)
      ? decoded
      : undefined;
  } catch {
    return undefined;
  }
}

function createSessionUuid(): string {
  try {
    const generated = window.crypto.randomUUID();
    if (SESSION_ID_PATTERN.test(generated)) return generated;
  } catch {
    // Fall through for browsers without randomUUID support.
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/gu, (character) => {
    const value = Math.floor(Math.random() * 16);
    return (character === "x" ? value : (value & 0x3) | 0x8).toString(16);
  });
}

function createFbp(nowMs = Date.now()): string {
  let randomNumber: number;
  try {
    const values = new Uint32Array(1);
    window.crypto.getRandomValues(values);
    randomNumber = 1_000_000_000 + (values[0]! % 9_000_000_000);
  } catch {
    randomNumber = 1_000_000_000 + Math.floor(Math.random() * 9_000_000_000);
  }
  return `fb.1.${Math.trunc(nowMs)}.${randomNumber}`;
}

function saveMetaFbp(fbp: string, hostname: string): void {
  memoryFbp = fbp;
  try {
    window.sessionStorage.setItem(META_FBP_STORAGE_KEY, fbp);
  } catch {
    // Keep the identifier in memory when session storage is blocked.
  }

  if (typeof document === "undefined") return;
  const domain = META_TRACKING_HOSTS.has(hostname.toLowerCase())
    ? "; Domain=stepupapp.co"
    : "";
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `_fbp=${encodeURIComponent(fbp)}; Path=/; Max-Age=7776000; SameSite=Lax${domain}${secure}`;
}

function getOrCreateMetaFbp(hostname: string): string {
  const cookieFbp = getMetaCookie("_fbp");
  if (cookieFbp) {
    saveMetaFbp(cookieFbp, hostname);
    return cookieFbp;
  }

  try {
    const stored = window.sessionStorage.getItem(META_FBP_STORAGE_KEY);
    if (stored && META_FBP_PATTERN.test(stored)) {
      saveMetaFbp(stored, hostname);
      return stored;
    }
  } catch {
    // Use the in-memory value or create a new session identifier.
  }

  if (memoryFbp && META_FBP_PATTERN.test(memoryFbp)) {
    saveMetaFbp(memoryFbp, hostname);
    return memoryFbp;
  }

  const fbp = createFbp();
  saveMetaFbp(fbp, hostname);
  return fbp;
}

function getOrCreateMetaExternalId(): string {
  try {
    const stored = window.sessionStorage.getItem(META_EXTERNAL_ID_STORAGE_KEY);
    if (stored && SESSION_ID_PATTERN.test(stored)) {
      memoryExternalId = stored;
      return stored;
    }
  } catch {
    // Use the in-memory value or create a new session identifier.
  }

  if (memoryExternalId && SESSION_ID_PATTERN.test(memoryExternalId)) {
    return memoryExternalId;
  }

  memoryExternalId = createSessionUuid();
  try {
    window.sessionStorage.setItem(META_EXTERNAL_ID_STORAGE_KEY, memoryExternalId);
  } catch {
    // Keep the identifier in memory for this page session.
  }
  return memoryExternalId;
}

function saveMetaFbc(fbc: string): void {
  memoryFbc = fbc;
  try {
    window.sessionStorage.setItem(META_FBC_STORAGE_KEY, fbc);
  } catch {
    // Keep the identifier in memory if storage is blocked.
  }

  if (typeof document === "undefined") return;
  const domain = META_TRACKING_HOSTS.has(currentHostname().toLowerCase())
    ? "; Domain=stepupapp.co"
    : "";
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `_fbc=${encodeURIComponent(fbc)}; Path=/; Max-Age=7776000; SameSite=Lax${domain}${secure}`;
}

export function captureMetaClickIdentifier(
  search: string,
  pathname: string,
  hostname: string = currentHostname(),
  nowMs = Date.now(),
): string | undefined {
  if (
    typeof window === "undefined" ||
    getMetaTrackingConsent() === "rejected" ||
    !isMetaTrackingRoute(pathname) ||
    !META_TRACKING_HOSTS.has(hostname.toLowerCase())
  ) {
    return undefined;
  }

  try {
    const stored = window.sessionStorage.getItem(META_FBC_STORAGE_KEY);
    if (stored && META_COOKIE_PATTERN.test(stored)) {
      memoryFbc = stored;
      return stored;
    }
  } catch {
    // Check the first-party cookie and current URL when session storage is blocked.
  }
  if (memoryFbc && META_COOKIE_PATTERN.test(memoryFbc)) return memoryFbc;

  const cookieFbc = getMetaCookie("_fbc");
  if (cookieFbc) {
    memoryFbc = cookieFbc;
    try {
      window.sessionStorage.setItem(META_FBC_STORAGE_KEY, cookieFbc);
    } catch {
      // The cookie remains available for this page session.
    }
    return cookieFbc;
  }

  const fbclid = new URLSearchParams(search).get("fbclid");
  if (!fbclid || !META_CLICK_ID_PATTERN.test(fbclid)) return undefined;
  const fbc = `fb.1.${Math.trunc(nowMs)}.${fbclid}`;
  if (!META_COOKIE_PATTERN.test(fbc)) return undefined;
  saveMetaFbc(fbc);
  return fbc;
}

export function getMetaTrackingIdentifiers(
  pathname: string = typeof window === "undefined" ? "" : window.location.pathname,
  hostname: string = currentHostname(),
): MetaTrackingIdentifiers {
  if (
    typeof window === "undefined" ||
    !canTrackMetaPage(pathname, getMetaTrackingConsent(), hostname)
  ) {
    return {};
  }

  captureMetaClickIdentifier(window.location.search, pathname, hostname);
  let fbc = memoryFbc;
  try {
    const stored = window.sessionStorage.getItem(META_FBC_STORAGE_KEY);
    if (stored && META_COOKIE_PATTERN.test(stored)) {
      fbc = stored;
      memoryFbc = stored;
    }
  } catch {
    // Use the first-party cookie fallback below.
  }
  fbc = fbc || getMetaCookie("_fbc");
  const fbp = getOrCreateMetaFbp(hostname);
  const externalId = getOrCreateMetaExternalId();
  if (fbc) memoryFbc = fbc;
  return {
    ...(fbc ? { fbc } : {}),
    fbp,
    externalId,
  };
}

export function clearMetaTrackingIdentifiers(): void {
  memoryFbc = undefined;
  memoryFbp = undefined;
  memoryExternalId = undefined;
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(META_FBC_STORAGE_KEY);
    window.sessionStorage.removeItem(META_FBP_STORAGE_KEY);
    window.sessionStorage.removeItem(META_EXTERNAL_ID_STORAGE_KEY);
  } catch {
    // Cookie expiration below still removes browser-managed identifiers.
  }
  if (typeof document === "undefined") return;

  for (const name of ["_fbp", "_fbc"]) {
    document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`;
    if (META_TRACKING_HOSTS.has(currentHostname().toLowerCase())) {
      document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax; Domain=stepupapp.co`;
      document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax; Domain=.stepupapp.co`;
    }
  }
}

function sendMetaServerPageView(
  eventId: string,
  pathname: string,
  identifiers: MetaTrackingIdentifiers,
): void {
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
        ...identifiers,
      }),
    }).catch(() => {
      // Server-side measurement is optional and never blocks the visitor flow.
    });
  } catch {
    // Browser tracking must never affect the product flow.
  }
}

function sendMetaServerCompleteRegistration(
  eventId: string,
  identifiers: MetaTrackingIdentifiers,
): void {
  try {
    void fetch(`${import.meta.env.BASE_URL}api/meta/complete-registration`, {
      method: "POST",
      credentials: "same-origin",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventId,
        consentAccepted: true,
        ...identifiers,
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
    window.__stepupMetaPixelLastPageView = undefined;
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
    captureMetaClickIdentifier(window.location.search, pathname, hostname);
    const identifiers = getMetaTrackingIdentifiers(pathname, hostname);
    initializeMetaPixel();
    window.fbq?.("consent", "grant");
    const currentPage = `${hostname.toLowerCase()}${pathname}`;
    if (window.__stepupMetaPixelLastPageView === currentPage) return;
    const eventId = window.crypto.randomUUID();
    window.fbq?.("track", "PageView", {}, { eventID: eventId });
    sendMetaServerPageView(eventId, pathname, identifiers);
    window.__stepupMetaPixelLastPageView = currentPage;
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

  if (window.__stepupMetaRegistrationSent) return;
  try {
    if (window.sessionStorage.getItem(META_REGISTRATION_SENT_KEY)) return;
  } catch {
    // The in-memory guard below still prevents duplicate delivery this page session.
  }

  try {
    // Use one opaque event ID for browser/CAPI deduplication without sending
    // account, contact, organization, or clinical data.
    captureMetaClickIdentifier(window.location.search, pathname, hostname);
    const identifiers = getMetaTrackingIdentifiers(pathname, hostname);
    const eventId = window.crypto.randomUUID();
    window.__stepupMetaRegistrationSent = true;
    try {
      window.sessionStorage.setItem(META_REGISTRATION_SENT_KEY, eventId);
    } catch {
      // Keep the in-memory duplicate guard if session storage is blocked.
    }
    try {
      window.fbq?.("track", "CompleteRegistration", {}, { eventID: eventId });
    } catch {
      // A browser Pixel failure must not suppress the consented CAPI event.
    }
    sendMetaServerCompleteRegistration(eventId, identifiers);
  } catch {
    // Meta tracking is optional and must never affect the completed signup.
  }
}
