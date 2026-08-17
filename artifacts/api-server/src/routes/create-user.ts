import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";

const router: IRouter = Router();

// ── Lightweight in-memory rate limiter ────────────────────────────────────────
// This endpoint is backed by the service-role key and is reachable by anonymous
// public self-signup, so we cap requests per IP to blunt abuse. Fixed window,
// pruned lazily; adequate for the single-process api-server at this scale.
const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_MS = 60_000;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  if (rateBuckets.size > 5000) {
    for (const [key, bucket] of rateBuckets) {
      if (bucket.resetAt <= now) rateBuckets.delete(key);
    }
  }
  const bucket = rateBuckets.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }
  bucket.count += 1;
  return bucket.count > RATE_LIMIT_MAX;
}

const ALLOWED_SUBSCRIPTIONS = ["trial", "active", "expired", "cancelled"];

router.post("/create-user", async (req, res) => {
  try {
    const ip =
      (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ||
      req.ip ||
      "unknown";
    if (isRateLimited(ip)) {
      return res
        .status(429)
        .json({ error: "יותר מדי בקשות, אנא נסה שוב מאוחר יותר" });
    }

    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const supabaseUrl = process.env.VITE_SUPABASE_URL ?? "";
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
    const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? "";

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      console.error("[create-user] missing supabase env config");
      return res.status(500).json({ error: "תצורת השרת חסרה" });
    }

    // Identify the caller (if any) using the forwarded token against an anon client.
    const supabaseCaller = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const {
      data: { user: caller },
    } = await supabaseCaller.auth.getUser();

    // Service-role client: privileged island, created only inside this handler,
    // never exported or used by other routes.
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Server-side admin check — never trust a client-sent is_admin flag.
    let callerIsAdmin = false;
    if (caller) {
      const { data: callerProfile } = await supabaseAdmin
        .from("profiles")
        .select("is_admin")
        .eq("id", caller.id)
        .maybeSingle();
      callerIsAdmin = callerProfile?.is_admin === true;
    }

    // Public self-signup is disabled: only admins may create accounts.
    // (The web app no longer shows a הרשמה tab; this guard enforces it
    // server-side. To re-enable self-signup, remove this check and restore
    // the signup tab in stepup/src/pages/Auth.tsx.)
    if (!callerIsAdmin) {
      return res.status(403).json({
        error: "ההרשמה העצמית סגורה. לקבלת חשבון יש לפנות למנהל המערכת.",
      });
    }

    const body = req.body || {};
    const id_number =
      typeof body.id_number === "string" ? body.id_number.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const full_name =
      typeof body.full_name === "string" ? body.full_name.trim() : "";
    const profession =
      typeof body.profession === "string" ? body.profession.trim() : "";
    const license_number =
      typeof body.license_number === "string" ? body.license_number.trim() : "";
    const institution =
      typeof body.institution === "string" ? body.institution.trim() : "";
    const organization_id = body.organization_id || null;
    const requestedSubscription =
      typeof body.subscription_status === "string"
        ? body.subscription_status
        : "";
    const requestedIsAdmin = body.is_admin === true;
    const userEmail =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

    if ((!id_number && !userEmail) || !password || !full_name) {
      return res.status(400).json({ error: "חסרים שדות חובה" });
    }
    if (password.length < 6) {
      return res
        .status(400)
        .json({ error: "הסיסמה חייבת להכיל לפחות 6 תווים" });
    }

    // Only admins may set elevated flags; everyone else gets safe defaults.
    const effectiveIsAdmin = callerIsAdmin && requestedIsAdmin;
    const effectiveSubscriptionStatus =
      callerIsAdmin && ALLOWED_SUBSCRIPTIONS.includes(requestedSubscription)
        ? requestedSubscription
        : "trial";
    const effectiveOrganizationId = callerIsAdmin ? organization_id : null;

    const email = userEmail ? userEmail : `${id_number}@stepupapp.co`;

    if (id_number) {
      const { data: existingUsers, error: existingError } = await supabaseAdmin
        .from("profiles")
        .select("id")
        .eq("id_number", id_number);

      if (existingError) {
        console.error(
          "[create-user] error checking existing user",
          existingError,
        );
        if (isDbConnectionError(existingError)) {
          return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
        }
        return res.status(500).json({ error: "שגיאה בבדיקת משתמש קיים" });
      }

      if (existingUsers && existingUsers.length > 0) {
        return res
          .status(409)
          .json({ error: "משתמש עם מספר זהות זה כבר קיים" });
      }
    }

    const { data: authData, error: authError } =
      await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name,
          id_number: id_number || null,
          is_admin: effectiveIsAdmin,
          subscription_status: effectiveSubscriptionStatus,
        },
      });

    if (authError || !authData.user) {
      console.error("[create-user] auth error", authError);
      if (authError && isDbConnectionError(authError)) {
        return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      }
      return res
        .status(500)
        .json({ error: authError?.message || "שגיאה ביצירת משתמש" });
    }

    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .update({
        full_name,
        id_number: id_number || null,
        profession: profession || null,
        license_number: license_number || null,
        institution: institution || null,
        organization_id: effectiveOrganizationId,
        subscription_status: effectiveSubscriptionStatus,
        is_admin: effectiveIsAdmin,
      })
      .eq("id", authData.user.id);

    if (profileError) {
      console.error(
        "[create-user] profile update error, rolling back auth user",
        profileError,
      );
      // Roll back so we don't leave an orphaned auth account without a profile.
      try {
        await supabaseAdmin.auth.admin.deleteUser(authData.user.id);
      } catch (delErr) {
        console.error("[create-user] rollback deleteUser failed", delErr);
      }
      return res
        .status(500)
        .json({ error: "שגיאה בעדכון פרופיל המשתמש" });
    }

    return res.status(200).json({ success: true, user_id: authData.user.id });
  } catch (err: any) {
    console.error("[create-user] unexpected error", err);
    if (isDbConnectionError(err)) {
      return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
    }
    return res.status(500).json({ error: err.message || "שגיאה בלתי צפויה" });
  }
});

export default router;
