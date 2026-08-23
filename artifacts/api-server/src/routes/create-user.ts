import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";
import { inviteAndProvisionUser, parseInviteUserBody } from "../lib/invite-user";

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

    const parsed = parseInviteUserBody(req.body);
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
      temporary_password: result.temporaryPassword,
    });
  } catch (err: any) {
    console.error("[create-user] unexpected error", err);
    if (isDbConnectionError(err)) {
      return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
    }
    return res.status(500).json({ error: err.message || "שגיאה בלתי צפויה" });
  }
});

export default router;
