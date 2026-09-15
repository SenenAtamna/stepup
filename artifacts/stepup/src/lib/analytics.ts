type AnalyticsData = Record<string, string | number | boolean>;

declare global {
  interface Window {
    umami?: {
      track(name: string, data?: AnalyticsData): void;
    };
  }
}

/**
 * Analytics is optional and must never affect the product flow.
 * Replit's tracker injects window.umami only after analytics is enabled and
 * the website is published, so this is intentionally a safe no-op elsewhere.
 */
export function trackEvent(name: string, data?: AnalyticsData): void {
  if (typeof window === "undefined") return;

  try {
    window.umami?.track(name, data);
  } catch {
    // Analytics failures must never break navigation or authentication.
  }
}