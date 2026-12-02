import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";
import { publicAppOrigin } from "../lib/public-app-url";
import {
  inviteAndProvisionUser,
  parseInviteUserBody,
  sendPasswordResetEmail,
} from "../lib/invite-user";
import { respondInternalError } from "../lib/http-errors";

const router: IRouter = Router();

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

    const supabaseCaller = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const {
      data: { user: caller },
    } = await supabaseCaller.auth.getUser();

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    let callerIsAdmin = false;
    if (caller) {
      const { data: callerProfile } = await supabaseAdmin
        .from("profiles")
        .select("is_admin")
        .eq("id", caller.id)
        .maybeSingle();
      callerIsAdmin = callerProfile?.is_admin === true;
    }

    if (!callerIsAdmin) {
      return res.status(403).json({
        error: "ההרשמה העצמית סגורה. לקבלת חשבון יש לפנות למנהל המערכת.",
      });
    }

    const parsed = parseInviteUserBody(req.body, { allowPassword: true, requirePassword: true });
    if (!parsed.ok) {
      return res.status(parsed.status).json({ error: parsed.error });
    }

    const result = await inviteAndProvisionUser(supabaseAdmin, parsed.value, {
      callerIsAdmin: true,
    });
    if ("error" in result) {
      return res.status(result.status).json({ error: result.error });
    }

    return res.status(200).json({
      success: true,
      user_id: result.userId,
      invited: true,
      emailed: result.emailed,
    });
  } catch (err: any) {
    console.error("[create-user] unexpected error", err);
    if (isDbConnectionError(err)) {
      return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
    }
    return respondInternalError(req, res, err, "שגיאה בלתי צפויה");
  }
});

router.post("/admin/reset-password", async (req, res) => {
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

    const userId = typeof req.body?.user_id === "string" ? req.body.user_id.trim() : "";
    if (!userId) return res.status(400).json({ error: "חסר מזהה משתמש" });

    const { data: targetData, error: targetError } =
      await adminClient.auth.admin.getUserById(userId);
    const targetUser = targetData?.user;
    if (targetError || !targetUser) {
      return res.status(404).json({ error: "המשתמש לא נמצא" });
    }
    if (!targetUser.email) {
      return res.status(400).json({ error: "למשתמש אין כתובת אימייל" });
    }

    const { data: linkData, error: linkError } = await adminClient.auth.admin.generateLink({
      type: "recovery",
      email: targetUser.email,
      options: {
        redirectTo: `${publicAppOrigin()}/auth?type=recovery`,
      },
    });
    const resetLink = linkData?.properties?.action_link;
    if (linkError || !resetLink) {
      console.error("[password-reset] failed to generate recovery link:", linkError?.message);
      return res.status(500).json({ error: "לא ניתן ליצור קישור לאיפוס סיסמה" });
    }

    const { data: targetProfile } = await adminClient
      .from("profiles")
      .select("full_name")
      .eq("id", userId)
      .maybeSingle();
    const sent = await sendPasswordResetEmail({
      email: targetUser.email,
      fullName: targetProfile?.full_name || targetUser.user_metadata?.full_name || "",
      resetLink,
      idempotencyKey: `${userId}-${Date.now()}`,
    });
    if (!sent) {
      return res.status(503).json({ error: "קישור האיפוס נוצר אך לא ניתן לשלוח את האימייל כרגע" });
    }

    return res.status(200).json({ success: true });
  } catch (err: any) {
    console.error("[password-reset] unexpected error", err);
    if (isDbConnectionError(err)) {
      return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
    }
    return respondInternalError(req, res, err, "שגיאה בשליחת קישור איפוס");
  }
});

router.post("/admin/reset-password-whatsapp", async (req, res): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    const supabaseUrl = process.env.VITE_SUPABASE_URL ?? "";
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
    const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? "";
    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      res.status(500).json({ error: "תצורת השרת חסרה" });
      return;
    }

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const {
      data: { user: caller },
    } = await callerClient.auth.getUser();
    if (!caller) {
      res.status(401).json({ error: "Invalid session" });
      return;
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: callerProfile, error: callerProfileError } = await adminClient
      .from("profiles")
      .select("is_admin")
      .eq("id", caller.id)
      .maybeSingle();
    if (callerProfileError) throw callerProfileError;
    if (callerProfile?.is_admin !== true) {
      res.status(403).json({ error: "הפעולה מותרת למנהלים בלבד" });
      return;
    }

    const userId = typeof req.body?.user_id === "string" ? req.body.user_id.trim() : "";
    if (!userId) {
      res.status(400).json({ error: "חסר מזהה משתמש" });
      return;
    }

    const { data: targetData, error: targetError } =
      await adminClient.auth.admin.getUserById(userId);
    const targetUser = targetData?.user;
    if (targetError || !targetUser) {
      res.status(404).json({ error: "המשתמש לא נמצא" });
      return;
    }
    if (!targetUser.email) {
      res.status(400).json({ error: "למשתמש אין כתובת אימייל" });
      return;
    }

    const { data: targetProfile, error: targetProfileError } = await adminClient
      .from("profiles")
      .select("full_name, phone")
      .eq("id", userId)
      .maybeSingle();
    if (targetProfileError) throw targetProfileError;

    const rawPhone = typeof targetProfile?.phone === "string" ? targetProfile.phone : "";
    const phone = rawPhone.trim().replace(/[\s\-().]/g, "");
    const validIsraeliPhone =
      /^\+972[1-9]\d{7,8}$/.test(phone) ||
      /^972[1-9]\d{7,8}$/.test(phone) ||
      /^0[1-9]\d{7,8}$/.test(phone);
    if (!validIsraeliPhone) {
      res.status(400).json({ error: "מספר הטלפון אינו תקין" });
      return;
    }

    const { data: linkData, error: linkError } = await adminClient.auth.admin.generateLink({
      type: "recovery",
      email: targetUser.email,
      options: {
        redirectTo: `${publicAppOrigin()}/auth?type=recovery`,
      },
    });
    const recoveryTokenHash = linkData?.properties?.hashed_token;
    if (linkError || !recoveryTokenHash) {
      req.log?.error({ err: linkError }, "Could not generate WhatsApp password recovery link");
      res.status(500).json({ error: "לא ניתן ליצור קישור לאיפוס סיסמה" });
      return;
    }
    const resetUrl = new URL("/auth?type=recovery", publicAppOrigin());
    resetUrl.hash = new URLSearchParams({ token_hash: recoveryTokenHash }).toString();

    const { error: auditError } = await adminClient.from("audit_log").insert({
      admin_id: caller.id,
      action: "reset_password_whatsapp",
      target_type: "profile",
      target_id: userId,
      details: { channel: "whatsapp" },
    });
    if (auditError) throw auditError;

    res.status(200).json({
      success: true,
      reset_link: resetUrl.toString(),
      phone: rawPhone,
      full_name: targetProfile?.full_name || targetUser.user_metadata?.full_name || "",
    });
  } catch (err: any) {
    req.log?.error({ err }, "Could not prepare WhatsApp password recovery");
    if (isDbConnectionError(err)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    res.status(500).json({ error: "לא ניתן ליצור קישור לאיפוס סיסמה" });
  }
});

export default router;
