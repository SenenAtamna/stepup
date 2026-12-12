import { Router, type IRouter } from "express";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { authorizeAdminCaller } from "../middleware/auth";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";
import { respondWithInternalError } from "../lib/http-errors";
import { parseSignupAttribution } from "../lib/signup-attribution";

const router: IRouter = Router();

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