export const FIRST_TOUCH_ATTRIBUTION_STORAGE_KEY =
  "stepup_first_touch_attribution";

const UTM_PARAMETERS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_adset",
  "utm_content",
] as const;

const SAFE_LANDING_PATHS = new Set([
  "/",
  "/join",
  "/pricing",
  "/privacy",
  "/child/demo",
]);

export type UTMParameter = (typeof UTM_PARAMETERS)[number];

export interface SignupAttribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_adset?: string;
  utm_content?: string;
  landing_path: string;
  captured_at: string;
}

let memoryAttribution: SignupAttribution | null = null;

function sanitizeUTMValue(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const normalized = value.trim().replace(/\s+/gu, "-");
  if (
    normalized.length > 120 ||
    !/^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u.test(normalized) ||
    /\d{7,}/u.test(normalized)
  ) {
    return undefined;
  }
  return normalized;
}

function safeLandingPath(pathname: string): string {
  return SAFE_LANDING_PATHS.has(pathname) ? pathname : "/";
}

function normalizeStoredAttribution(value: unknown): SignupAttribution | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const attribution: Partial<SignupAttribution> = {};

  for (const parameter of UTM_PARAMETERS) {
    const safeValue = sanitizeUTMValue(record[parameter]);
    if (safeValue) attribution[parameter] = safeValue;
  }

  if (!UTM_PARAMETERS.some((parameter) => attribution[parameter])) return null;
  if (
    typeof record.captured_at !== "string" ||
    record.captured_at.length > 40 ||
    !Number.isFinite(Date.parse(record.captured_at))
  ) {
    return null;
  }

  const landingPath =
    typeof record.landing_path === "string"
      ? safeLandingPath(record.landing_path)
      : "/";

  return {
    ...attribution,
    landing_path: landingPath,
    captured_at: new Date(record.captured_at).toISOString(),
  };
}

function readStoredAttribution(): SignupAttribution | null {
  if (typeof window === "undefined") return memoryAttribution;

  try {
    const stored = window.sessionStorage.getItem(
      FIRST_TOUCH_ATTRIBUTION_STORAGE_KEY,
    );
    if (!stored) return memoryAttribution;
    const parsed: unknown = JSON.parse(stored);
    const normalized = normalizeStoredAttribution(parsed);
    if (normalized) {
      memoryAttribution = normalized;
      return normalized;
    }
    window.sessionStorage.removeItem(FIRST_TOUCH_ATTRIBUTION_STORAGE_KEY);
  } catch {
    // Keep the attribution in memory when browser storage is unavailable.
  }
  return memoryAttribution;
}

function attributionFromSearch(
  search: string,
  pathname: string,
  capturedAt = new Date().toISOString(),
): SignupAttribution | null {
  const params = new URLSearchParams(search);
  const attribution: Partial<SignupAttribution> = {};
  for (const parameter of UTM_PARAMETERS) {
    const safeValue = sanitizeUTMValue(params.get(parameter));
    if (safeValue) attribution[parameter] = safeValue;
  }

  if (!UTM_PARAMETERS.some((parameter) => attribution[parameter])) return null;

  return {
    ...attribution,
    landing_path: safeLandingPath(pathname),
    captured_at: capturedAt,
  };
}

/**
 * Capture the first safe campaign touch in this browser tab. A later route
 * only replaces it when a different, valid utm_source starts a new campaign.
 */
export function captureFirstTouchAttribution(
  search?: string,
  pathname?: string,
): SignupAttribution | null {
  if (typeof window === "undefined") return null;

  const existing = readStoredAttribution();
  const incoming = attributionFromSearch(
    search ?? window.location.search,
    pathname ?? window.location.pathname,
  );
  if (!incoming) return existing;

  if (
    existing &&
    (!incoming.utm_source || incoming.utm_source === existing.utm_source)
  ) {
    return existing;
  }

  memoryAttribution = incoming;
  try {
    window.sessionStorage.setItem(
      FIRST_TOUCH_ATTRIBUTION_STORAGE_KEY,
      JSON.stringify(incoming),
    );
  } catch {
    // Keep best-effort attribution in memory when storage is unavailable.
  }
  return incoming;
}

export function getFirstTouchAttribution(): SignupAttribution | null {
  return readStoredAttribution();
}

export function clearFirstTouchAttribution(): void {
  memoryAttribution = null;
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(FIRST_TOUCH_ATTRIBUTION_STORAGE_KEY);
  } catch {
    // The in-memory copy is still cleared when browser storage is unavailable.
  }
}

export function parseSignupAttribution(value: unknown): SignupAttribution | null {
  return normalizeStoredAttribution(value);
}

export function formatSignupAttributionLabel(
  attribution: SignupAttribution,
): string {
  return [
    attribution.utm_source,
    attribution.utm_campaign,
    attribution.utm_content,
    attribution.utm_medium,
    attribution.utm_adset,
  ]
    .filter((value): value is string => Boolean(value))
    .join(" • ");
}
