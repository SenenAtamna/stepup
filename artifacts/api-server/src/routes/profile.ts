import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";
import { parseTherapistProfileUpdate } from "../lib/admin-catalog";

const router: IRouter = Router();

function clients(authHeader: string) {
  const url = process.env.VITE_SUPABASE_URL ?? "";
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!url || !anonKey || !serviceRoleKey) throw new Error("missing supabase env");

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

/** Update only the caller's personal and professional profile fields. */
router.post("/profile", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });

    const { caller, admin } = clients(authHeader);
    const {
      data: { user },
      error: userError,
    } = await caller.auth.getUser();
    if (userError || !user) return res.status(401).json({ error: "Invalid session" });

    const parsed = parseTherapistProfileUpdate(req.body);
    if (!parsed.ok) return res.status(parsed.status).json({ error: parsed.error });

    const contactFields = Object.prototype.hasOwnProperty.call(parsed.value, "service_updates_consent")
      ? {
          service_updates_consent: parsed.value.service_updates_consent,
          service_updates_consent_at: parsed.value.service_updates_consent
            ? new Date().toISOString()
            : null,
        }
      : {};
    const { data, error } = await admin
      .from("profiles")
      .update({
        ...parsed.value,
        ...contactFields,
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id)
      .select("id, full_name, id_number, birth_date, profession, license_number, institution, phone, service_updates_consent, service_updates_consent_at")
      .maybeSingle();

    if (error) return res.status(500).json({ error: "שגיאה בעדכון הפרופיל" });
    if (!data) return res.status(404).json({ error: "פרופיל המשתמש לא נמצא" });
    return res.status(200).json({ success: true, profile: data });
  } catch (err: any) {
    console.error("[profile] unexpected error", err);
    if (isDbConnectionError(err)) {
      return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
    }
    return res.status(500).json({ error: err.message || "שגיאה בלתי צפויה" });
  }
});

export default router;