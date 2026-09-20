import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";

const router: IRouter = Router();

router.post("/admin/force-delete-organization", async (req, res): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    const organizationId =
      typeof req.body?.organization_id === "string" ? req.body.organization_id.trim() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!authHeader) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    if (!organizationId) {
      res.status(400).json({ error: "חסר מזהה ארגון" });
      return;
    }
    if (!password) {
      res.status(400).json({ error: "יש להזין את סיסמת המנהל/ת" });
      return;
    }

    const supabaseUrl = process.env.VITE_SUPABASE_URL ?? "";
    const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? "";
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      res.status(500).json({ error: "תצורת השרת חסרה" });
      return;
    }

    const caller = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const passwordVerifier = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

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
    if (callerProfileError) throw callerProfileError;
    if (callerProfile?.is_admin !== true) {
      res.status(403).json({ error: "הפעולה מותרת למנהלים בלבד" });
      return;
    }

    if (!callerUser.email) {
      res.status(400).json({ error: "לחשבון המנהל/ת אין כתובת אימייל לאימות הסיסמה" });
      return;
    }

    const { error: passwordError } = await passwordVerifier.auth.signInWithPassword({
      email: callerUser.email,
      password,
    });
    if (passwordError) {
      res.status(401).json({ error: "סיסמת המנהל/ת שגויה" });
      return;
    }

    const { data: organization, error: organizationError } = await admin
      .from("organizations")
      .select("id, name")
      .eq("id", organizationId)
      .maybeSingle();
    if (organizationError) throw organizationError;
    if (!organization) {
      res.status(404).json({ error: "הארגון לא נמצא" });
      return;
    }

    // Keep user accounts, but clear the legacy active-organization pointer
    // before deleting the organization so the profiles foreign key is valid.
    const { error: profileResetError } = await admin
      .from("profiles")
      .update({ organization_id: null, organization_role: null })
      .eq("organization_id", organizationId);
    if (profileResetError) throw profileResetError;

    const { error: deleteError } = await admin
      .from("organizations")
      .delete()
      .eq("id", organizationId);
    if (deleteError) throw deleteError;

    const { error: auditError } = await admin.from("audit_log").insert({
      admin_id: callerUser.id,
      action: "force_delete_organization",
      target_type: "organization",
      target_id: organizationId,
      details: {
        name: organization.name,
        password_reauthenticated: true,
      },
    });
    if (auditError) {
      req.log.warn(
        { organizationId, error: auditError.message },
        "Organization deleted but audit entry could not be written",
      );
    }

    res.status(200).json({
      success: true,
      organization_id: organizationId,
    });
  } catch (error: any) {
    req.log.error({ err: error }, "Admin organization force deletion failed");
    if (isDbConnectionError(error)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    res.status(500).json({ error: error?.message || "מחיקת הארגון נכשלה" });
  }
});

export default router;