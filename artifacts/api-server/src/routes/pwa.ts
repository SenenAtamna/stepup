import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";
import { getAdminAuthenticatedContext, getAuthenticatedContext, requireAdmin, requireAuth } from "../middleware/auth";

const router: IRouter = Router();
const PLATFORM_VALUES = ["ios", "android", "desktop"] as const;
type PwaPlatform = (typeof PLATFORM_VALUES)[number];

type PwaProfile = {
  id: string;
  is_admin?: boolean | null;
  profession?: string | null;
  pwa_installed_at: string | null;
  pwa_platform: PwaPlatform | null;
  pwa_last_standalone_at: string | null;
};

type PwaSummary = {
  totalPwaInstalledUsers: number;
  verifiedTherapists: number;
  iosCount: number;
  androidCount: number;
  desktopCount: number;
  installationRatePercent: number;
};

export function summarizePwaInstallations(
  profiles: readonly PwaProfile[],
  verifiedUserIds: ReadonlySet<string>,
): PwaSummary {
  const therapists = profiles.filter(
    (profile) =>
      profile.is_admin !== true &&
      Boolean(profile.profession?.trim()) &&
      verifiedUserIds.has(profile.id),
  );
  const installed = therapists.filter((profile) => profile.pwa_installed_at !== null);
  const countFor = (platform: PwaPlatform) =>
    installed.filter((profile) => profile.pwa_platform === platform).length;

  return {
    totalPwaInstalledUsers: installed.length,
    verifiedTherapists: therapists.length,
    iosCount: countFor("ios"),
    androidCount: countFor("android"),
    desktopCount: countFor("desktop"),
    installationRatePercent: therapists.length
      ? Math.round((installed.length / therapists.length) * 100)
      : 0,
  };
}

function isTelemetryBody(
  value: unknown,
): value is {
  event: "appinstalled" | "standalone_launch";
  platform: PwaPlatform;
  isStandalone: boolean;
} {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const body = value as Record<string, unknown>;
  return (
    (body.event === "appinstalled" || body.event === "standalone_launch") &&
    PLATFORM_VALUES.includes(body.platform as PwaPlatform) &&
    typeof body.isStandalone === "boolean"
  );
}

function createPwaAdminClient() {
  const url = process.env.VITE_SUPABASE_URL?.trim() ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  if (!url || !serviceRoleKey) throw new Error("PWA telemetry storage is unavailable");
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

router.post("/pwa/telemetry", requireAuth, async (req, res): Promise<void> => {
  if (!isTelemetryBody(req.body)) {
    res.status(400).json({ error: "נתוני התקנת האפליקציה אינם תקינים" });
    return;
  }

  try {
    const { user } = getAuthenticatedContext(req);
    const admin = createPwaAdminClient();
    const { error } = await admin.rpc("record_pwa_install_telemetry", {
      p_user_id: user.id,
      p_platform: req.body.platform,
      p_is_standalone:
        req.body.isStandalone || req.body.event === "standalone_launch",
    });
    if (error) {
      req.log?.warn({ errorCode: "pwa_telemetry_write_failed" }, "PWA telemetry could not be saved");
    }
    // Telemetry must not interrupt a user's session or installation flow.
    res.status(200).json({ ok: true });
  } catch (error: unknown) {
    req.log?.warn({ errorCode: "pwa_telemetry_unavailable" }, "PWA telemetry is unavailable");
    if (isDbConnectionError(error)) {
      res.status(200).json({ ok: true });
      return;
    }
    res.status(200).json({ ok: true });
  }
});

router.get("/admin/pwa-installations", requireAdmin, async (req, res): Promise<void> => {
  try {
    const { admin } = getAdminAuthenticatedContext(req);
    const profiles: PwaProfile[] = [];
    const profilePageSize = 1_000;
    for (let from = 0; ; from += profilePageSize) {
      const { data, error } = await admin
        .from("profiles")
        .select("id, is_admin, profession, pwa_installed_at, pwa_platform, pwa_last_standalone_at")
        .range(from, from + profilePageSize - 1);
      if (error) throw error;
      profiles.push(...((data ?? []) as PwaProfile[]));
      if (!data || data.length < profilePageSize) break;
      if (from + profilePageSize >= 100_000) {
        res.status(503).json({ error: "רשימת המשתמשים גדולה מדי לטעינה כרגע" });
        return;
      }
    }

    const verifiedUserIds = new Set<string>();
    const perPage = 1_000;
    for (let page = 1; page <= 100; page += 1) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
      if (error) throw error;
      for (const user of data.users) {
        if (user.email_confirmed_at) verifiedUserIds.add(user.id);
      }
      if (data.users.length < perPage) break;
      if (page === 100) {
        res.status(503).json({ error: "רשימת המשתמשים גדולה מדי לטעינה כרגע" });
        return;
      }
    }

    const summary = summarizePwaInstallations(profiles, verifiedUserIds);
    const therapistIds = new Set(
      profiles
        .filter((profile) => profile.is_admin !== true && Boolean(profile.profession?.trim()))
        .map((profile) => profile.id),
    );
    const installations = profiles
      .filter((profile) => therapistIds.has(profile.id))
      .map((profile) => ({
        user_id: profile.id,
        pwaInstalledAt: profile.pwa_installed_at,
        pwaPlatform: profile.pwa_platform,
        pwaLastStandaloneAt: profile.pwa_last_standalone_at,
      }));

    res.status(200).set("Cache-Control", "no-store").json({ summary, installations });
  } catch (error: unknown) {
    req.log?.error({ err: error }, "Admin PWA installation metrics lookup failed");
    if (isDbConnectionError(error)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    res.status(503).json({ error: "לא ניתן לטעון נתוני התקנת אפליקציה כרגע" });
  }
});

export default router;
