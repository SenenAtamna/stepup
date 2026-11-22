import { createHash } from "node:crypto";
import { Router, type IRouter } from "express";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";

const router: IRouter = Router();

router.use("/email-marketing-preferences", (_req, res, next) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
  next();
});

function createClients(authHeader?: string): {
  admin: SupabaseClient;
  caller: SupabaseClient | null;
} {
  const url = process.env.VITE_SUPABASE_URL ?? "";
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!url || !anonKey || !serviceRoleKey) throw new Error("missing supabase env");

  return {
    admin: createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
    caller: authHeader
      ? createClient(url, anonKey, {
          global: { headers: { Authorization: authHeader } },
          auth: { persistSession: false, autoRefreshToken: false },
        })
      : null,
  };
}

async function getAuthenticatedUser(caller: SupabaseClient | null) {
  if (!caller) return null;
  const {
    data: { user },
    error,
  } = await caller.auth.getUser();
  if (error) return null;
  return user;
}

router.get("/email-marketing-preferences", async (req, res): Promise<void> => {
  try {
    const { admin, caller } = createClients(req.headers.authorization);
    const user = await getAuthenticatedUser(caller);
    if (!user) {
      res.status(401).json({ error: "נדרשת התחברות לחשבון" });
      return;
    }

    const { data, error } = await admin
      .from("email_marketing_preferences")
      .select("is_subscribed")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw error;

    res.status(200).set("Cache-Control", "no-store").json({
      subscribed: data?.is_subscribed === true,
      preferenceSet: data !== null,
    });
  } catch (error) {
    req.log?.error(
      {
        errorName: error instanceof Error ? error.name : "UnknownError",
        errorCode:
          error && typeof error === "object" && "code" in error
            ? String((error as { code?: unknown }).code ?? "read_failed")
            : "read_failed",
      },
      "[email-marketing] preference read failed",
    );
    if (isDbConnectionError(error)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    res.status(500).json({ error: "לא ניתן לטעון את העדפת הדיוור כרגע" });
  }
});

router.put("/email-marketing-preferences", async (req, res): Promise<void> => {
  try {
    const { admin, caller } = createClients(req.headers.authorization);
    const user = await getAuthenticatedUser(caller);
    if (!user) {
      res.status(401).json({ error: "נדרשת התחברות לחשבון" });
      return;
    }

    const subscribed = req.body?.subscribed;
    if (typeof subscribed !== "boolean") {
      res.status(400).json({ error: "יש לבחור אם לקבל עדכונים במייל" });
      return;
    }
    if (subscribed && !user.email_confirmed_at) {
      res.status(403).json({ error: "יש לאמת את כתובת האימייל לפני ההרשמה לעדכונים" });
      return;
    }

    const { data: existing, error: readError } = await admin
      .from("email_marketing_preferences")
      .select("is_subscribed, consented_at, consent_source, unsubscribed_at")
      .eq("user_id", user.id)
      .maybeSingle();
    if (readError) throw readError;

    const now = new Date().toISOString();
    const preference = {
      user_id: user.id,
      is_subscribed: subscribed,
      consented_at: subscribed ? now : existing?.consented_at ?? null,
      consent_source: subscribed
        ? "profile_settings"
        : existing?.consent_source ?? null,
      unsubscribed_at: subscribed
        ? null
        : existing?.is_subscribed
          ? now
          : existing?.unsubscribed_at ?? null,
      updated_at: now,
    };
    const { data: savedPreference, error: updateError } = await admin
      .from("email_marketing_preferences")
      .upsert(preference, { onConflict: "user_id" })
      .select("is_subscribed, unsubscribed_at")
      .single();
    if (updateError) throw updateError;
    if (
      !savedPreference ||
      savedPreference.is_subscribed !== subscribed ||
      (subscribed && savedPreference.unsubscribed_at !== null)
    ) {
      throw new Error("preference_write_not_confirmed");
    }

    res.status(200).set("Cache-Control", "no-store").json({
      subscribed: savedPreference.is_subscribed === true,
      preferenceSet: true,
    });
  } catch (error) {
    req.log?.error(
      {
        errorName: error instanceof Error ? error.name : "UnknownError",
        errorCode:
          error && typeof error === "object" && "code" in error
            ? String((error as { code?: unknown }).code ?? "update_failed")
            : "update_failed",
      },
      "[email-marketing] preference update failed",
    );
    if (isDbConnectionError(error)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    res.status(500).json({ error: "לא ניתן לשמור את העדפת הדיוור כרגע" });
  }
});

router.post("/email-marketing-unsubscribe", async (req, res): Promise<void> => {
  try {
    // The personal footer link uses the body token; RFC 8058 mail-client
    // unsubscribe actions send the same token in the query string via POST.
    const token = req.body?.token ?? req.query.token;
    if (
      typeof token !== "string" ||
      token.length < 32 ||
      token.length > 128 ||
      !/^[A-Za-z0-9_-]+$/.test(token)
    ) {
      res.status(400).json({ error: "קישור ההסרה אינו תקין" });
      return;
    }

    const { admin } = createClients();
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const { data: tokenRow, error: tokenError } = await admin
      .from("email_marketing_unsubscribe_tokens")
      .select("user_id")
      .eq("token_hash", tokenHash)
      .maybeSingle();
    if (tokenError) throw tokenError;

    if (tokenRow?.user_id) {
      const now = new Date().toISOString();
      const { error: updateError } = await admin
        .from("email_marketing_preferences")
        .update({
          is_subscribed: false,
          unsubscribed_at: now,
          updated_at: now,
        })
        .eq("user_id", tokenRow.user_id);
      if (updateError) throw updateError;
    }

    // Keep the response the same for valid and invalid tokens to avoid
    // revealing whether a specific user is subscribed.
    res.status(200).json({ success: true });
  } catch (error) {
    req.log?.error(
      {
        errorName: error instanceof Error ? error.name : "UnknownError",
        errorCode:
          error && typeof error === "object" && "code" in error
            ? String((error as { code?: unknown }).code ?? "unsubscribe_failed")
            : "unsubscribe_failed",
      },
      "[email-marketing] unsubscribe failed",
    );
    if (isDbConnectionError(error)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    res.status(500).json({ error: "לא ניתן להשלים את ההסרה כרגע" });
  }
});

export default router;
