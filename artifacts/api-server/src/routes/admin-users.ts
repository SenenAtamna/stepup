import { Router, type IRouter } from "express";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { authorizeAdminCaller } from "../middleware/auth";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";
import { respondWithInternalError } from "../lib/http-errors";
import { parseSignupAttribution } from "../lib/signup-attribution";
import { publicAppOrigin } from "../lib/public-app-url";
import {
  issueSignupVerificationToken,
  signSignupVerificationToken,
} from "../lib/signup-verification-token";

const router: IRouter = Router();
const VERIFICATION_RATE_LIMIT = 5;
const VERIFICATION_RATE_WINDOW_MS = 60_000;
const verificationRateBuckets = new Map<string, { count: number; resetAt: number }>();
const SIGNUP_VERIFICATION_MIN_REMAINING_MS = 2 * 60 * 60_000;

function consumeVerificationRateLimit(key: string): number {
  const now = Date.now();
  if (verificationRateBuckets.size > 2_000) {
    for (const [bucketKey, bucket] of verificationRateBuckets) {
      if (bucket.resetAt <= now) verificationRateBuckets.delete(bucketKey);
    }
  }
  const bucket = verificationRateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    verificationRateBuckets.set(key, {
      count: 1,
      resetAt: now + VERIFICATION_RATE_WINDOW_MS,
    });
    return 0;
  }
  bucket.count += 1;
  return bucket.count > VERIFICATION_RATE_LIMIT
    ? Math.max(1, Math.ceil((bucket.resetAt - now) / 1_000))
    : 0;
}

function normalizeIsraeliPhone(phone: unknown): string | null {
  if (typeof phone !== "string") return null;
  const compact = phone.trim().replace(/[\s\-().]/g, "");
  if (/^\+972[1-9]\d{7,8}$/.test(compact)) return compact.slice(1);
  if (/^972[1-9]\d{7,8}$/.test(compact)) return compact;
  if (/^0[1-9]\d{7,8}$/.test(compact)) return `972${compact.slice(1)}`;
  return null;
}

function parseUserId(value: unknown): string | null {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    ? value
    : null;
}

function getVerificationUrl(token: string): string {
  return `${publicAppOrigin()}/auth?type=signup&verify_token=${encodeURIComponent(token)}`;
}

router.get("/admin/users/verification-status", async (req, res): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const { caller, admin } = makeClients(authHeader);
    const gate = await authorizeAdminCaller(admin, caller, {
      invalidSession: "Invalid session",
    });
    if (!gate.ok) {
      res.status(gate.status).json({ error: gate.error });
      return;
    }

    const { data: profiles, error: profilesError } = await admin
      .from("profiles")
      .select("id, service_updates_consent");
    if (profilesError) {
      respondWithInternalError(req, res, profilesError);
      return;
    }
    const consentByUserId = new Map(
      (profiles ?? []).map((profile) => [
        profile.id,
        profile.service_updates_consent === true,
      ]),
    );
    const statuses: Array<{
      user_id: string;
      email_verified: boolean;
      has_whatsapp_consent: boolean;
    }> = [];
    const perPage = 1_000;
    let page = 1;
    let hasMore = true;
    while (hasMore && page <= 100) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
      if (error) {
        req.log?.error({ err: error }, "Could not load admin email verification statuses");
        res.status(503).json({ error: "לא ניתן לטעון את סטטוסי האימות כרגע" });
        return;
      }
      statuses.push(
        ...data.users.map((user) => ({
          user_id: user.id,
          email_verified: Boolean(user.email_confirmed_at),
          has_whatsapp_consent: consentByUserId.get(user.id) === true,
        })),
      );
      hasMore = data.users.length === perPage;
      page += 1;
    }
    if (hasMore) {
      res.status(503).json({ error: "רשימת המשתמשים גדולה מדי לטעינה כרגע" });
      return;
    }
    res.status(200).json({ statuses });
  } catch (err: unknown) {
    req.log?.error({ err }, "Admin email verification status lookup failed");
    if (isDbConnectionError(err)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    respondWithInternalError(req, res, err);
  }
});

router.post("/admin/users/:userId/verification-link", async (req, res): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const { caller, admin } = makeClients(authHeader);
    const gate = await authorizeAdminCaller(admin, caller, {
      invalidSession: "Invalid session",
    });
    if (!gate.ok) {
      res.status(gate.status).json({ error: gate.error });
      return;
    }

    const userId = parseUserId(req.params.userId);
    if (!userId) {
      res.status(400).json({ error: "מזהה המשתמש אינו תקין" });
      return;
    }
    const retryAfterSeconds = consumeVerificationRateLimit(
      `link:${gate.userId}:${userId}`,
    );
    if (retryAfterSeconds > 0) {
      res.setHeader("Retry-After", String(retryAfterSeconds));
      res.status(429).json({
        error: "נוצרו יותר מדי קישורי אימות. נסו שוב בעוד דקה.",
        retryAfterSeconds,
      });
      return;
    }

    const { data: userData, error: userError } = await admin.auth.admin.getUserById(userId);
    const user = userData?.user;
    if (userError || !user) {
      res.status(404).json({ error: "המשתמש לא נמצא" });
      return;
    }
    if (user.email_confirmed_at) {
      res.status(409).json({ error: "כתובת האימייל כבר אומתה" });
      return;
    }
    if (!user.email) {
      res.status(400).json({ error: "למשתמש אין כתובת אימייל לאימות" });
      return;
    }

    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("full_name, phone, service_updates_consent")
      .eq("id", userId)
      .maybeSingle();
    if (profileError) {
      respondWithInternalError(req, res, profileError);
      return;
    }

    const now = Date.now();
    const appMetadata =
      user.app_metadata && typeof user.app_metadata === "object"
        ? user.app_metadata
        : {};
    const existingNonce = appMetadata.signup_verify_nonce;
    const existingExpiry = Number(appMetadata.signup_verify_exp);
    const canPreserveExisting =
      typeof existingNonce === "string" &&
      existingNonce.trim().length > 0 &&
      Number.isSafeInteger(existingExpiry) &&
      existingExpiry >= now + SIGNUP_VERIFICATION_MIN_REMAINING_MS;

    let nonce: string;
    let expiresAt: number;
    let token: string;
    if (canPreserveExisting) {
      nonce = existingNonce;
      expiresAt = existingExpiry;
      token = signSignupVerificationToken(userId, nonce, expiresAt);
    } else {
      const issued = issueSignupVerificationToken(userId, now);
      nonce = issued.nonce;
      expiresAt = issued.expiresAt;
      token = issued.token;
      const { error: metadataError } = await admin.auth.admin.updateUserById(userId, {
        app_metadata: {
          ...appMetadata,
          signup_verify_nonce: nonce,
          signup_verify_exp: expiresAt,
        },
      });
      if (metadataError) {
        req.log?.error(
          { userId, errorCode: "signup_verification_metadata_update_failed" },
          "Could not save admin-generated signup verification token",
        );
        res.status(503).json({ error: "לא ניתן ליצור קישור אימות כרגע" });
        return;
      }
    }

    const { error: auditError } = await admin.from("audit_log").insert({
      admin_id: gate.userId,
      action: "signup_verification_link_generated",
      target_type: "profile",
      target_id: userId,
      details: {
        expires_at: new Date(expiresAt).toISOString(),
        reused_existing_nonce: canPreserveExisting,
      },
    });
    if (auditError) {
      req.log?.error(
        { userId, errorCode: "signup_verification_link_audit_failed" },
        "Could not audit admin-generated signup verification link",
      );
      res.status(503).json({ error: "לא ניתן לתעד את יצירת הקישור כרגע" });
      return;
    }

    res.status(200).json({
      verificationUrl: getVerificationUrl(token),
      expiresAt: new Date(expiresAt).toISOString(),
      phone: normalizeIsraeliPhone(profile?.phone),
      hasWhatsappConsent: profile?.service_updates_consent === true,
    });
  } catch (err: unknown) {
    req.log?.error(
      { errorCode: "admin_signup_verification_link_failed" },
      "Could not create admin signup verification link",
    );
    if (isDbConnectionError(err)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    respondWithInternalError(req, res, err);
  }
});

router.post("/admin/users/:userId/verify-email-manually", async (req, res): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const { caller, admin } = makeClients(authHeader);
    const gate = await authorizeAdminCaller(admin, caller, {
      invalidSession: "Invalid session",
    });
    if (!gate.ok) {
      res.status(gate.status).json({ error: gate.error });
      return;
    }

    const userId = parseUserId(req.params.userId);
    if (!userId) {
      res.status(400).json({ error: "מזהה המשתמש אינו תקין" });
      return;
    }
    const retryAfterSeconds = consumeVerificationRateLimit(
      `manual:${gate.userId}:${userId}`,
    );
    if (retryAfterSeconds > 0) {
      res.setHeader("Retry-After", String(retryAfterSeconds));
      res.status(429).json({
        error: "נשלחו יותר מדי בקשות אימות. נסו שוב בעוד דקה.",
        retryAfterSeconds,
      });
      return;
    }

    const { data: userData, error: userError } = await admin.auth.admin.getUserById(userId);
    const user = userData?.user;
    if (userError || !user) {
      res.status(404).json({ error: "המשתמש לא נמצא" });
      return;
    }
    if (user.email_confirmed_at) {
      res.status(409).json({ error: "כתובת האימייל כבר אומתה" });
      return;
    }
    if (!user.email) {
      res.status(400).json({ error: "למשתמש אין כתובת אימייל לאימות" });
      return;
    }

    const appMetadata =
      user.app_metadata && typeof user.app_metadata === "object"
        ? user.app_metadata
        : {};
    const { error: updateError } = await admin.auth.admin.updateUserById(userId, {
      email_confirm: true,
      app_metadata: {
        ...appMetadata,
        signup_verify_nonce: null,
        signup_verify_exp: null,
      },
    });
    if (updateError) {
      req.log?.error(
        { userId, errorCode: "manual_signup_verification_update_failed" },
        "Could not manually verify signup email",
      );
      res.status(503).json({ error: "לא ניתן לאמת את כתובת האימייל כרגע" });
      return;
    }

    const { error: auditError } = await admin.from("audit_log").insert({
      admin_id: gate.userId,
      action: "signup_email_verified_manually",
      target_type: "profile",
      target_id: userId,
      details: { verified_at: new Date().toISOString() },
    });
    if (auditError) {
      req.log?.error(
        { userId, errorCode: "manual_signup_verification_audit_failed" },
        "Could not audit manual signup email verification",
      );
      res.status(503).json({ error: "לא ניתן לתעד את האימות כרגע" });
      return;
    }

    const { data: signupRequest, error: requestError } = await admin
      .from("join_requests")
      .select("id")
      .eq("user_id", userId)
      .eq("status", "approved")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (requestError) {
      req.log?.warn(
        { userId, errorCode: "signup_alert_review_lookup_failed" },
        "Could not mark manually verified signup alert as reviewed",
      );
    } else if (signupRequest?.id) {
      const { error: alertAuditError } = await admin.from("audit_log").insert({
        admin_id: gate.userId,
        action: "signup_alert_reviewed",
        target_type: "signup_alert",
        target_id: signupRequest.id,
        details: { state: "reviewed", reason: "email_verified_manually" },
      });
      if (alertAuditError) {
        req.log?.warn(
          { userId, errorCode: "signup_alert_review_audit_failed" },
          "Could not mark manually verified signup alert as reviewed",
        );
      }
    }

    res.status(200).json({ success: true, email_verified: true });
  } catch (err: unknown) {
    req.log?.error(
      { errorCode: "manual_signup_verification_failed" },
      "Could not manually verify signup email",
    );
    if (isDbConnectionError(err)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    respondWithInternalError(req, res, err);
  }
});

function makeClients(authHeader: string): {
  caller: SupabaseClient;
  admin: SupabaseClient;
} {
  const url = process.env.VITE_SUPABASE_URL ?? "";
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

  if (!url || !anonKey || !serviceRoleKey) {
    throw new Error("missing supabase env");
  }

  return {
    caller: createClient(url, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    }),
    admin: createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  };
}

router.get("/admin/user-attributions", async (req, res): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    const { caller, admin } = makeClients(authHeader);
    const gate = await authorizeAdminCaller(admin, caller, {
      invalidSession: "Invalid session",
    });
    if (!gate.ok) {
      res.status(gate.status).json({ error: gate.error });
      return;
    }

    const attributions: Array<{
      user_id: string;
      signupAttribution: NonNullable<ReturnType<typeof parseSignupAttribution>>;
    }> = [];
    const perPage = 1000;
    let page = 1;
    let hasMore = true;

    while (hasMore && page <= 100) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
      if (error) {
        req.log.error({ err: error }, "Could not load signup attribution metadata");
        res.status(500).json({ error: "לא ניתן לטעון מקורות הגעה כרגע" });
        return;
      }

      for (const user of data.users) {
        const userMetadata = user.user_metadata;
        const rawAttribution =
          userMetadata &&
          typeof userMetadata === "object" &&
          !Array.isArray(userMetadata)
            ? (userMetadata as Record<string, unknown>).signup_attribution
            : undefined;
        const signupAttribution = parseSignupAttribution(rawAttribution);
        if (signupAttribution) {
          attributions.push({ user_id: user.id, signupAttribution });
        }
      }

      hasMore = data.users.length === perPage;
      page += 1;
    }

    if (hasMore) {
      req.log.warn("User attribution listing reached its pagination limit");
      res.status(503).json({ error: "רשימת המשתמשים גדולה מדי לטעינה כרגע" });
      return;
    }

    res.status(200).json({ attributions });
  } catch (err: unknown) {
    req.log.error({ err }, "Admin user attribution lookup failed");
    if (isDbConnectionError(err)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    respondWithInternalError(req, res, err);
  }
});

/**
 * Deletes a user through Supabase Auth so the database's ON DELETE CASCADE
 * rules clean up the profile and owned records consistently.
 *
 * The caller is checked against the database profile, not user metadata.
 * Self-deletion is rejected to prevent an admin from locking themselves out.
 */
router.post("/admin/delete-user", async (req, res): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    const { caller, admin } = makeClients(authHeader);
    const {
      data: { user: callerUser },
      error: callerError,
    } = await caller.auth.getUser();

    if (callerError || !callerUser) {
      res.status(401).json({ error: "Invalid session" });
      return;
    }

    const { data: callerProfile, error: callerProfileError } = await admin
      .from("profiles")
      .select("is_admin")
      .eq("id", callerUser.id)
      .maybeSingle();

    if (callerProfileError) {
      if (isDbConnectionError(callerProfileError)) {
        res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
        return;
      }
      res.status(500).json({ error: "לא ניתן לאמת הרשאות מנהל" });
      return;
    }

    if (callerProfile?.is_admin !== true) {
      res.status(403).json({ error: "הפעולה מותרת למנהלים בלבד" });
      return;
    }

    const userId =
      typeof req.body?.user_id === "string" ? req.body.user_id.trim() : "";
    if (!userId) {
      res.status(400).json({ error: "חסר מזהה משתמש" });
      return;
    }

    if (userId === callerUser.id) {
      res.status(400).json({ error: "לא ניתן למחוק את חשבון המנהל המחובר" });
      return;
    }

    const { data: targetData, error: targetError } =
      await admin.auth.admin.getUserById(userId);
    if (targetError || !targetData?.user) {
      res.status(404).json({ error: "המשתמש לא נמצא" });
      return;
    }

    const targetProfile = await admin
      .from("profiles")
      .select("full_name, email")
      .eq("id", userId)
      .maybeSingle();
    if (targetProfile.error && !isDbConnectionError(targetProfile.error)) {
      res.status(500).json({ error: "לא ניתן לטעון את פרטי המשתמש למחיקה" });
      return;
    }
    if (targetProfile.error) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }

    const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
    if (deleteError) {
      respondWithInternalError(req, res, deleteError);
      return;
    }

    const { error: auditError } = await admin.from("audit_log").insert({
      admin_id: callerUser.id,
      action: "delete_user",
      target_type: "profile",
      target_id: userId,
      details: {
        name: targetProfile.data?.full_name || targetData.user.user_metadata?.full_name || "",
        email: targetProfile.data?.email || targetData.user.email || "",
      },
    });
    if (auditError) {
      req.log.warn(
        { targetId: userId, error: auditError.message },
        "User deleted but audit entry could not be written",
      );
    }

    res.status(200).json({ success: true, user_id: userId });
  } catch (err: any) {
    req.log.error({ err }, "Admin user deletion failed");
    if (isDbConnectionError(err)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    respondWithInternalError(req, res, err);
  }
});

export default router;