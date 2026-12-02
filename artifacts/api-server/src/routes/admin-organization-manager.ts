import { randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";
import {
  inviteAndProvisionUser,
  parseInviteUserBody,
} from "../lib/invite-user";
import { isEducationalSettingTypeList } from "@workspace/stepup-catalog/educational-settings";
import { respondInternalError } from "../lib/http-errors";

const router: IRouter = Router();

router.post("/admin/create-organization-manager", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });

    const supabaseUrl = process.env.VITE_SUPABASE_URL ?? "";
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
    const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? "";
    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      return res.status(500).json({ error: "תצורת השרת חסרה" });
    }

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const {
      data: { user: caller },
    } = await callerClient.auth.getUser();
    if (!caller) return res.status(401).json({ error: "Invalid session" });

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: callerProfile } = await adminClient
      .from("profiles")
      .select("is_admin")
      .eq("id", caller.id)
      .maybeSingle();
    if (!callerProfile?.is_admin) {
      return res.status(403).json({ error: "הפעולה מותרת למנהלים בלבד" });
    }

    const organizationId =
      typeof req.body?.organization_id === "string"
        ? req.body.organization_id.trim()
        : "";
    if (!organizationId) {
      return res.status(400).json({ error: "חסר מזהה ארגון" });
    }

    const { data: organization, error: organizationError } = await adminClient
      .from("organizations")
      .select("id, name, join_code, type")
      .eq("id", organizationId)
      .maybeSingle();
    if (organizationError) throw organizationError;
    if (!organization) {
      return res.status(404).json({ error: "הארגון לא נמצא" });
    }

    const enabledSettingTypes = req.body?.enabled_setting_types;
    if (organization.type === "school" && !isEducationalSettingTypeList(enabledSettingTypes)) {
      return res.status(400).json({
        error: "יש לבחור לפחות מסגרת חינוכית אחת לגן או לבית הספר",
        code: "educational_setting_required",
      });
    }

    let joinCode = organization.join_code as string | null;
    if (!joinCode) {
      joinCode = randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
      const { error: joinCodeError } = await adminClient
        .from("organizations")
        .update({ join_code: joinCode })
        .eq("id", organization.id);
      if (joinCodeError) throw joinCodeError;
    }

    const parsed = parseInviteUserBody(
      {
        email: req.body?.email,
        full_name: req.body?.full_name,
        phone: req.body?.phone,
        id_number: "",
        profession: "מנהל/ת ארגון",
        license_number: "",
        institution: organization.name,
        organization_id: organization.id,
        subscription_status: "clinic",
        subscription_expires_at: null,
        payment_method: null,
        payment_status: "unpaid",
        payment_notes: null,
        is_admin: false,
        password: req.body?.initial_password,
      },
      { requireProfession: false, allowPassword: true, requirePassword: true },
    );
    if (!parsed.ok) {
      return res.status(parsed.status).json({ error: parsed.error });
    }

    const provisioned = await inviteAndProvisionUser(adminClient, parsed.value, {
      callerIsAdmin: true,
      forcePasswordChange: true,
    });
    if ("error" in provisioned) {
      return res.status(provisioned.status).json({ error: provisioned.error });
    }

    const { error: roleError } = await adminClient
      .from("profiles")
      .update({ organization_role: "manager" })
      .eq("id", provisioned.userId);
    if (roleError) {
      try {
        await adminClient.auth.admin.deleteUser(provisioned.userId);
      } catch {
        // Best-effort cleanup if the profile role could not be stored.
      }
      return res.status(500).json({ error: "שגיאה בהגדרת הרשאות מנהל/ת הארגון" });
    }

    const { error: membershipError } = await adminClient
      .from("organization_memberships")
      .upsert({
        user_id: provisioned.userId,
        organization_id: organization.id,
        organization_role: "manager",
        status: "approved",
        approved_at: new Date().toISOString(),
      }, { onConflict: "user_id,organization_id" });
    if (membershipError) {
      try {
        await adminClient.auth.admin.deleteUser(provisioned.userId);
      } catch {
        // Best-effort cleanup if the membership could not be stored.
      }
      return res.status(500).json({ error: "שגיאה בשיוך מנהל/ת הארגון לארגון" });
    }

    if (organization.type === "school") {
      const { error: educationalSettingsError } = await adminClient.rpc(
        "set_organization_educational_settings",
        {
          p_organization_id: organization.id,
          p_actor_id: provisioned.userId,
          p_enabled_setting_types: enabledSettingTypes,
        },
      );
      if (educationalSettingsError) {
        req.log.error({ err: educationalSettingsError }, "Failed to save initial organization educational settings");
        return res.status(500).json({
          error: "הארגון ומנהל/ת הארגון נוצרו, אך שמירת המסגרות נכשלה. יש להגדיר אותן לפני שיוך ילדים.",
          code: "educational_settings_not_saved",
        });
      }
    }

    return res.status(200).json({
      success: true,
      user_id: provisioned.userId,
      emailed: provisioned.emailed,
      organization_id: organization.id,
      join_code: joinCode,
    });
  } catch (error: any) {
    console.error("[admin/create-organization-manager] unexpected error", error);
    if (isDbConnectionError(error)) {
      return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
    }
    return respondInternalError(req, res, error, "שגיאה ביצירת מנהל/ת הארגון");
  }
});

export default router;