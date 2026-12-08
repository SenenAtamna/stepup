export type GoogleAdsTrackingConsent = "accepted" | "rejected" | null;

export const GOOGLE_ADS_ID = "AW-17767558143";
export const GOOGLE_ADS_LEAD_CONVERSION_SEND_TO =
  "AW-17767558143/SU5BCiepjr8dEP_Xn2hC";
const CONSENT_STORAGE_KEY = "stepup_google_ads_consent_v1";
export const GOOGLE_ADS_CONSENT_CHANGE_EVENT = "stepup:google-ads-consent-change";

const GOOGLE_ADS_TRACKING_HOSTS = new Set(["stepupapp.co", "www.stepupapp.co"]);
const GOOGLE_ADS_TRACKING_ROUTES = new Set(["/", "/join", "/pricing"]);
const DENIED_AD_CONSENT = {
  ad_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
} as const;
const GRANTED_AD_CONSENT = {
  ad_storage: "granted",
  ad_user_data: "granted",
  ad_personalization: "denied",
} as const;

type GoogleAdsFunction = (...args: unknown[]) => void;

declare global {
  interface Window {
    dataLayer?: unknown[][];
    gtag?: GoogleAdsFunction;
    __stepupGoogleAdsInitialized?: boolean;
    __stepupGoogleAdsLastPage?: string;
    __stepupGoogleAdsConsentStatus?: "granted" | "denied";
  }
}

let memoryConsent: GoogleAdsTrackingConsent = null;

export function getGoogleAdsTrackingConsent(): GoogleAdsTrackingConsent {
  if (typeof window === "undefined") return memoryConsent;

  try {
    const stored = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (stored === "accepted" || stored === "rejected") {
      memoryConsent = stored;
      return stored;
    }
    return null;
  } catch {
    return memoryConsent;
  }
}

export function setGoogleAdsTrackingConsent(
  consent: Exclude<GoogleAdsTrackingConsent, null>,
): void {
  memoryConsent = consent;

  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, consent);
  } catch {
    // Keep the visitor's explicit choice for this page session.
  }

  window.dispatchEvent(new Event(GOOGLE_ADS_CONSENT_CHANGE_EVENT));
}

export function canTrackGoogleAdsPage(
  pathname: string,
  consent: GoogleAdsTrackingConsent,
  hostname: string = currentHostname(),
  protocol: string = currentProtocol(),
): boolean {
  return (
    consent === "accepted" &&
    isEligibleGoogleAdsPage(pathname, hostname, protocol)
  );
}

function isEligibleGoogleAdsPage(
  pathname: string,
  hostname: string,
  protocol: string,
): boolean {
  return (
    GOOGLE_ADS_TRACKING_ROUTES.has(pathname) &&
    GOOGLE_ADS_TRACKING_HOSTS.has(hostname.toLowerCase()) &&
    protocol === "https:"
  );
}

function currentHostname(): string {
  return typeof window === "undefined" ? "" : window.location.hostname;
}

function currentProtocol(): string {
  return typeof window === "undefined" ? "" : window.location.protocol;
}

function initializeGoogleAdsTag(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  if (!window.dataLayer) window.dataLayer = [];
  if (!window.gtag) {
    window.gtag = (...args: unknown[]) => {
      window.dataLayer?.push(args);
    };
  }

  if (!window.__stepupGoogleAdsInitialized) {
    window.gtag("js", new Date());
    window.gtag("consent", "default", DENIED_AD_CONSENT);
    window.gtag("consent", "update", GRANTED_AD_CONSENT);
    window.__stepupGoogleAdsConsentStatus = "granted";
    // Disable automatic page views and ad personalization. StepUp sends only
    // explicitly constructed public-page views and no conversion events.
    window.gtag("config", GOOGLE_ADS_ID, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      ads_data_redaction: true,
      url_passthrough: false,
    });
    window.__stepupGoogleAdsInitialized = true;
  }

  if (!document.getElementById("stepup-google-ads-script")) {
    const script = document.createElement("script");
    script.id = "stepup-google-ads-script";
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${GOOGLE_ADS_ID}`;
    document.head.appendChild(script);
  }
}

/**
 * Send only fixed public marketing paths. Never use location.href, query
 * parameters, page titles, form contents, identity, or clinical data.
 */
export function syncGoogleAdsForRoute(
  pathname: string,
  consent: GoogleAdsTrackingConsent = getGoogleAdsTrackingConsent(),
  hostname: string = currentHostname(),
  protocol: string = currentProtocol(),
): void {
  if (typeof window === "undefined") return;

  if (!isEligibleGoogleAdsPage(pathname, hostname, protocol)) {
    window.__stepupGoogleAdsLastPage = undefined;
    denyGoogleAdsConsent();
    document.getElementById("stepup-google-ads-script")?.remove();
    return;
  }

  if (consent !== "accepted") {
    window.__stepupGoogleAdsLastPage = undefined;
    if (
      window.__stepupGoogleAdsInitialized &&
      window.__stepupGoogleAdsConsentStatus !== "denied"
    ) {
      denyGoogleAdsConsent();
    }
    return;
  }

  try {
    initializeGoogleAdsTag();
    if (!window.gtag || !window.__stepupGoogleAdsInitialized) return;
    if (window.__stepupGoogleAdsConsentStatus !== "granted") {
      window.gtag("consent", "update", GRANTED_AD_CONSENT);
      window.__stepupGoogleAdsConsentStatus = "granted";
    }

    const currentPage = `${hostname.toLowerCase()}${pathname}`;
    if (window.__stepupGoogleAdsLastPage === currentPage) return;

    window.gtag("event", "page_view", {
      page_location: `https://stepupapp.co${pathname}`,
      page_path: pathname,
    });
    window.__stepupGoogleAdsLastPage = currentPage;
  } catch {
    // Optional advertising measurement must never affect navigation.
  }
}

function denyGoogleAdsConsent(): void {
  if (
    typeof window === "undefined" ||
    !window.__stepupGoogleAdsInitialized ||
    !window.gtag ||
    window.__stepupGoogleAdsConsentStatus === "denied"
  ) {
    return;
  }

  try {
    window.gtag("consent", "update", DENIED_AD_CONSENT);
    window.__stepupGoogleAdsConsentStatus = "denied";
  } catch {
    // Consent revocation must never affect navigation.
  }
}

/**
 * Record the configured lead conversion only after the signup API confirms
 * success. The payload contains only Google's supplied destination label.
 */
export function trackGoogleAdsLeadConversion(
  pathname: string,
  hostname: string = currentHostname(),
  protocol: string = currentProtocol(),
): void {
  if (
    typeof window === "undefined" ||
    !canTrackGoogleAdsPage(pathname, getGoogleAdsTrackingConsent(), hostname, protocol) ||
    !window.gtag ||
    !window.__stepupGoogleAdsInitialized
  ) {
    return;
  }

  try {
    window.gtag("event", "conversion", {
      send_to: GOOGLE_ADS_LEAD_CONVERSION_SEND_TO,
    });
  } catch {
    // Conversion reporting must never block a completed signup.
  }
}
