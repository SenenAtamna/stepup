type AnalyticsData = Record<string, string | number | boolean>;
export type ActivationStepKey = "patient" | "goal" | "session" | "reminder";
type CampaignParameter =
  | "utm_source"
  | "utm_medium"
  | "utm_campaign"
  | "utm_adset"
  | "utm_content";
type CampaignAttribution = Partial<Record<CampaignParameter, string>>;

const CAMPAIGN_STORAGE_KEY = "stepup_campaign_attribution";
const CAMPAIGN_PARAMETERS: CampaignParameter[] = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_adset",
  "utm_content",
];
const MAX_ELAPSED_SECONDS = 24 * 60 * 60;
let memoryCampaignAttribution: CampaignAttribution = {};

function sanitizeCampaignValue(value: string | null): string | undefined {
  if (!value) return undefined;

  const normalized = value.trim().replace(/\s+/g, "-");
  if (
    normalized.length > 120 ||
    !/^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u.test(normalized) ||
    /\d{7,}/.test(normalized)
  ) {
    return undefined;
  }

  return normalized;
}

function readStoredCampaignAttribution(): CampaignAttribution {
  if (typeof window === "undefined") return {};

  try {
    const stored = window.sessionStorage.getItem(CAMPAIGN_STORAGE_KEY);
    if (!stored) return { ...memoryCampaignAttribution };

    const parsed: unknown = JSON.parse(stored);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ...memoryCampaignAttribution };
    }

    const attribution: CampaignAttribution = { ...memoryCampaignAttribution };
    for (const parameter of CAMPAIGN_PARAMETERS) {
      const value = (parsed as Record<string, unknown>)[parameter];
      if (typeof value === "string") {
        const safeValue = sanitizeCampaignValue(value);
        if (safeValue) attribution[parameter] = safeValue;
      }
    }
    return attribution;
  } catch {
    return { ...memoryCampaignAttribution };
  }
}

/**
 * Keep non-sensitive campaign tags in this tab so route changes and reloads
 * retain attribution. Search terms are deliberately excluded because they can
 * contain sensitive clinical intent.
 */
export function captureCampaignAttribution(
  search?: string,
): CampaignAttribution {
  if (typeof window === "undefined") return {};

  const query = new URLSearchParams(search ?? window.location.search);
  const attribution = readStoredCampaignAttribution();
  let changed = false;

  for (const parameter of CAMPAIGN_PARAMETERS) {
    const value = sanitizeCampaignValue(query.get(parameter));
    if (value) {
      attribution[parameter] = value;
      changed = true;
    }
  }

  if (changed) {
    try {
      window.sessionStorage.setItem(
        CAMPAIGN_STORAGE_KEY,
        JSON.stringify(attribution),
      );
    } catch {
      // Attribution is best effort when browser storage is unavailable.
      memoryCampaignAttribution = { ...attribution };
    }
  }

  return attribution;
}

export function getCampaignQueryString(): string {
  const query = new URLSearchParams();
  for (const [parameter, value] of Object.entries(readStoredCampaignAttribution())) {
    if (value) query.set(parameter, value);
  }
  const serialized = query.toString();
  return serialized ? `?${serialized}` : "";
}

export function trackCampaignEvent(
  name: string,
  data?: AnalyticsData,
): void {
  trackEvent(name, { ...data, ...readStoredCampaignAttribution() });
}

export function getBoundedElapsedSeconds(
  startedAt: number,
  completedAt = Date.now(),
): number {
  if (
    !Number.isFinite(startedAt) ||
    !Number.isFinite(completedAt) ||
    completedAt < startedAt
  ) {
    return 0;
  }

  return Math.min(
    Math.floor((completedAt - startedAt) / 1000),
    MAX_ELAPSED_SECONDS,
  );
}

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

/**
 * Activation analytics deliberately accept only a fixed step key and numbers;
 * child/user identifiers and clinical content cannot be passed through.
 */
export function trackActivationStepCompleted(
  stepKey: ActivationStepKey,
  stepNumber: number,
): void {
  if (!Number.isInteger(stepNumber) || stepNumber < 1 || stepNumber > 4) return;
  trackEvent("activation_core_step_completed", {
    step_key: stepKey,
    step_number: stepNumber,
  });
}

export function trackActivationTimeToFirstSession(elapsedMinutes: number): void {
  if (!Number.isFinite(elapsedMinutes) || elapsedMinutes < 0) return;
  trackEvent("activation_time_to_first_session", {
    elapsed_minutes: Math.floor(elapsedMinutes),
  });
}