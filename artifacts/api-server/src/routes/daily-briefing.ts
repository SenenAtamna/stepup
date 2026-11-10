import { createClient } from "@supabase/supabase-js";
import { Router, type IRouter } from "express";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";
import {
  createDailyBriefingUnsubscribePage,
  getDailyBriefingSendHour,
  hashUnsubscribeToken,
} from "../lib/daily-briefing";

const router: IRouter = Router();
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

function clients(authHeader?: string) {
  const url = process.env.VITE_SUPABASE_URL ?? "";
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!url || !anonKey || !serviceRoleKey) throw new Error("missing supabase env");
  return {
    caller: authHeader
      ? createClient(url, anonKey, {
          global: { headers: { Authorization: authHeader } },
          auth: { persistSession: false, autoRefreshToken: false },
        })
      : null,
    admin: createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  };
}

router.get("/daily-briefing-preferences", async (req, res): Promise<void> => {
  try {
    const { caller, admin } = clients(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ error: "נדרשת התחברות לחשבון" });
      return;
    }
    const { data: { user }, error: authError } = await caller.auth.getUser();
    if (authError || !user) {
      res.status(401).json({ error: "נדרשת התחברות לחשבון" });
      return;
    }
    const { data, error } = await admin
      .from("daily_briefing_preferences")
      .select("enabled")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw error;
    res.status(200).set("Cache-Control", "no-store").json({
      enabled: data?.enabled !== false,
      sendHour: getDailyBriefingSendHour(),
    });
  } catch (error) {
    req.log.error({ error }, "[daily-briefing] preference read failed");
    if (isDbConnectionError(error)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    res.status(500).json({ error: "לא ניתן לטעון את העדפת התקציר כרגע" });
  }
});

router.put("/daily-briefing-preferences", async (req, res): Promise<void> => {
  try {
    const { caller, admin } = clients(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ error: "נדרשת התחברות לחשבון" });
      return;
    }
    const { data: { user }, error: authError } = await caller.auth.getUser();
    if (authError || !user) {
      res.status(401).json({ error: "נדרשת התחברות לחשבון" });
      return;
    }
    if (typeof req.body?.enabled !== "boolean") {
      res.status(400).json({ error: "יש לבחור אם לקבל תקציר יומי" });
      return;
    }
    const { error } = await admin
      .from("daily_briefing_preferences")
      .upsert({
        user_id: user.id,
        enabled: req.body.enabled,
        updated_at: new Date().toISOString(),
      }, { onConflict: "user_id" });
    if (error) throw error;
    res.status(200).set("Cache-Control", "no-store").json({
      enabled: req.body.enabled,
    });
  } catch (error) {
    req.log.error({ error }, "[daily-briefing] preference update failed");
    if (isDbConnectionError(error)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    res.status(500).json({ error: "לא ניתן לשמור את העדפת התקציר כרגע" });
  }
});

router.get("/daily-briefing-unsubscribe", (req, res): void => {
  const token = typeof req.query.token === "string" ? req.query.token : "";
  res
    .status(200)
    .set("Cache-Control", "no-store")
    .set("Referrer-Policy", "no-referrer")
    .type("html")
    .send(createDailyBriefingUnsubscribePage({
      token: TOKEN_PATTERN.test(token) ? token : "",
    }));
});

router.post("/daily-briefing-unsubscribe", async (req, res): Promise<void> => {
  try {
    const token = req.body?.token;
    if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) {
      res.status(400).type("html").send(createDailyBriefingUnsubscribePage({}));
      return;
    }
    const { admin } = clients();
    const { data, error } = await admin
      .from("daily_briefing_unsubscribe_tokens")
      .select("user_id")
      .eq("token_hash", hashUnsubscribeToken(token))
      .maybeSingle();
    if (error) throw error;
    if (data?.user_id) {
      const { error: updateError } = await admin
        .from("daily_briefing_preferences")
        .update({ enabled: false, updated_at: new Date().toISOString() })
        .eq("user_id", data.user_id);
      if (updateError) throw updateError;
    }
    res
      .status(200)
      .set("Cache-Control", "no-store")
      .set("Referrer-Policy", "no-referrer")
      .type("html")
      .send(createDailyBriefingUnsubscribePage({ completed: true }));
  } catch (error) {
    req.log.error({ error }, "[daily-briefing] unsubscribe failed");
    if (isDbConnectionError(error)) {
      res.status(503).type("html").send(createDailyBriefingUnsubscribePage({
        token: typeof req.body?.token === "string" ? req.body.token : "",
      }));
      return;
    }
    res.status(500).type("html").send(createDailyBriefingUnsubscribePage({
      token: typeof req.body?.token === "string" ? req.body.token : "",
    }));
  }
});

export default router;
