import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";
import { parseTherapistProfileUpdate } from "../lib/admin-catalog";
import { respondWithInternalError } from "../lib/http-errors";
import { getAuthenticatedContext, requireAuth } from "../middleware/auth";

const router: IRouter = Router();

function createProfileAdminClient() {
  const url = process.env.VITE_SUPABASE_URL?.trim() ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!url || !serviceRoleKey) throw new Error("חסרה תצורת שרת לעדכון הפרופיל");

  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Update only the caller's personal and professional profile fields. */
router.post("/profile", requireAuth, async (req, res) => {
  try {
    const { user } = getAuthenticatedContext(req);
    const admin = createProfileAdminClient();

    const parsed = parseTherapistProfileUpdate(req.body);
    if (!parsed.ok) return res.status(parsed.status).json({ error: parsed.error });

    const { data, error } = await admin
      .from("profiles")
      .update({
        ...parsed.value,
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id)
      .select("id, full_name, id_number, birth_date, profession, license_number, institution, phone, service_updates_consent, service_updates_consent_at")
      .maybeSingle();

    if (error) return res.status(500).json({ error: "שגיאה בעדכון הפרופיל" });
    if (!data) return res.status(404).json({ error: "פרופיל המשתמש לא נמצא" });
    return res.status(200).json({ success: true, profile: data });
  } catch (err: unknown) {
    console.error("[profile] unexpected error", err);
    if (isDbConnectionError(err)) {
      return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
    }
    return respondWithInternalError(req, res, err);
  }
});

export default router;