import { invokeApi } from "@/lib/apiClient";
import {
  getPwaEnvironment,
  PWA_APP_INSTALLED_PENDING_KEY,
  type PwaPlatform,
} from "@/lib/pwa-install";

const STANDALONE_REPORT_PREFIX = "stepup:pwa-standalone-reported-v1:";
const STANDALONE_REPORT_TTL_MS = 12 * 60 * 60 * 1000;

type PendingInstall = {
  platform: PwaPlatform;
  recordedAt: number;
};

function readPendingInstall(target: Window): PendingInstall | null {
  try {
    const raw = target.localStorage.getItem(PWA_APP_INSTALLED_PENDING_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const candidate = parsed as Record<string, unknown>;
    if (
      candidate.platform !== "ios" &&
      candidate.platform !== "android" &&
      candidate.platform !== "desktop"
    ) return null;
    if (typeof candidate.recordedAt !== "number" || !Number.isFinite(candidate.recordedAt)) {
      return null;
    }
    return { platform: candidate.platform, recordedAt: candidate.recordedAt };
  } catch {
    return null;
  }
}

async function sendPwaEvent(
  event: "appinstalled" | "standalone_launch",
  platform: PwaPlatform,
  isStandalone: boolean,
): Promise<boolean> {
  try {
    const { data, error } = await invokeApi("pwa/telemetry", {
      event,
      platform,
      isStandalone,
    });
    return !error && data?.ok === true;
  } catch {
    return false;
  }
}

/**
 * Reports a pending pre-auth install, then a throttled standalone launch.
 * All failures are intentionally swallowed so telemetry cannot affect auth.
 */
export async function reportPwaTelemetryForUser(
  userId: string,
  target: Window = window,
): Promise<void> {
  if (!userId) return;
  try {
    const pending = readPendingInstall(target);
    if (pending) {
      const sent = await sendPwaEvent("appinstalled", pending.platform, false);
      if (sent) {
        const current = readPendingInstall(target);
        if (current?.recordedAt === pending.recordedAt) {
          target.localStorage.removeItem(PWA_APP_INSTALLED_PENDING_KEY);
        }
      }
    }

    const environment = getPwaEnvironment();
    if (!environment.isStandalone) return;

    const storageKey = `${STANDALONE_REPORT_PREFIX}${userId}`;
    const now = Date.now();
    let lastReportedAt = 0;
    try {
      lastReportedAt = Number(target.localStorage.getItem(storageKey)) || 0;
    } catch {
      // Continue to best-effort telemetry when local storage is disabled.
    }
    if (now - lastReportedAt < STANDALONE_REPORT_TTL_MS) return;

    try {
      target.localStorage.setItem(storageKey, String(now));
    } catch {
      // The server update remains idempotent even when browser storage is blocked.
    }
    const sent = await sendPwaEvent("standalone_launch", environment.platform, true);
    if (!sent) {
      try {
        target.localStorage.removeItem(storageKey);
      } catch {
        // Ignore storage errors; a future app session can retry.
      }
    }
  } catch {
    // Never allow optional install telemetry to interrupt a signed-in session.
  }
}
