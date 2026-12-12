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

export interface SignupAttribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_adset?: string;
  utm_content?: string;
  landing_path: string;
  captured_at: string;
}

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

export function parseSignupAttribution(
  value: unknown,
): SignupAttribution | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const attribution: Partial<SignupAttribution> = {};

  for (const parameter of UTM_PARAMETERS) {
    const safeValue = sanitizeUTMValue(record[parameter]);
    if (safeValue) attribution[parameter] = safeValue;
  }

  if (!UTM_PARAMETERS.some((parameter) => attribution[parameter])) return null;

  const capturedAt =
    typeof record.captured_at === "string" &&
    record.captured_at.length <= 40 &&
    Number.isFinite(Date.parse(record.captured_at))
      ? new Date(record.captured_at).toISOString()
      : new Date().toISOString();
  const landingPath =
    typeof record.landing_path === "string" &&
    SAFE_LANDING_PATHS.has(record.landing_path)
      ? record.landing_path
      : "/";

  return {
    ...attribution,
    landing_path: landingPath,
    captured_at: capturedAt,
  };
}
