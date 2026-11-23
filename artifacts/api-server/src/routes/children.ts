import { randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import { getFreeChildLimitMessage } from "@workspace/stepup-catalog";
import { isEducationalSettingType } from "@workspace/stepup-catalog/educational-settings";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";
import { FREE_CHILD_LIMIT } from "../lib/child-access";

const router: IRouter = Router();

export function parseCreateChildBody(
  body: unknown,
): { ok: true; value: { name: string; age: number; gender: string; organizationId?: string } } | {
  ok: false;
  error: string;
} {
  const raw = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  const age = Number(raw.age);
  const gender =
    typeof raw.gender === "string" && raw.gender.trim()
      ? raw.gender.trim()
      : "זכר";
  const organizationId =
    typeof raw.organization_id === "string" && raw.organization_id.trim()
      ? raw.organization_id.trim()
      : null;

  if (!name || name.length > 200) {
    return { ok: false, error: "יש להזין שם מטופל תקין" };
  }
  if (!Number.isInteger(age) || age <= 0 || age > 150) {
    return { ok: false, error: "נא להזין גיל תקין" };
  }
  return organizationId
    ? { ok: true, value: { name, age, gender, organizationId } }
    : { ok: true, value: { name, age, gender } };
}

export function parseUpdateChildBody(
  body: unknown,
): { ok: true; value: { name: string; age: number; gender: string; organizationId: string | null } } | {
  ok: false;
  error: string;
} {
  const parsed = parseCreateChildBody(body);
  if (!parsed.ok) return parsed;
  const raw = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const organizationId =
    typeof raw.organization_id === "string" && raw.organization_id.trim()
      ? raw.organization_id.trim()
      : null;
  return { ok: true, value: { ...parsed.value, organizationId } };
}

function makeCaller(authHeader: string) {
  const url = process.env.VITE_SUPABASE_URL ?? "";
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? "";
  if (!url || !anonKey) throw new Error("missing supabase env");
  return createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Child creation is deliberately server-mediated. The database RPC locks the
 * therapist profile before counting and inserting, so two simultaneous
 * requests cannot both pass the free-account limit.
 */
router.post("/children", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });

    const caller = makeCaller(authHeader);
    const {
      data: { user },
      error: userError,
    } = await caller.auth.getUser();
    if (userError || !user) return res.status(401).json({ error: "Invalid session" });

    const parsed = parseCreateChildBody(req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const { name, age, gender, organizationId } = parsed.value;

    if (organizationId) {
      const { data: profile, error: profileError } = await caller
        .from("profiles")
        .select("is_admin, organization_id, organization_role")
        .eq("id", user.id)
        .maybeSingle();
      if (profileError) throw profileError;
      const { data: managerMembership, error: membershipError } = await caller
        .from("organization_memberships")
        .select("organization_id")
        .eq("user_id", user.id)
        .eq("organization_id", organizationId)
        .eq("status", "approved")
        .eq("organization_role", "manager")
        .maybeSingle();
      if (membershipError) throw membershipError;
      const isLegacyManager =
        profile?.organization_id === organizationId && profile?.organization_role === "manager";
      if (!managerMembership && !isLegacyManager) {
        return res.status(403).json({
          error: "רק מנהל/ת הארגון יכול/ה ליצור מטופל/ת במסגרת הארגון.",
          code: "organization_manager_required",
        });
      }
    }

    const childId = randomUUID();
    const rpcArgs: Record<string, unknown> = {
      p_child_id: childId,
      p_name: name,
      p_age: age,
      p_gender: gender,
    };
    if (organizationId) rpcArgs.p_organization_id = organizationId;
    const rawSettingType = req.body?.educationalSettingType;
    const settingType = isEducationalSettingType(rawSettingType) ? rawSettingType : null;
    if (rawSettingType != null && rawSettingType !== "" && !settingType) {
      return res.status(400).json({ error: "מסגרת חינוכית אינה תקינה." });
    }
    const schoolYear =
      typeof req.body?.educationalSettingSchoolYear === "string"
        ? req.body.educationalSettingSchoolYear.trim()
        : null;
    if (settingType && (!schoolYear || schoolYear.length > 30)) {
      return res.status(400).json({ error: "יש לבחור שנת לימודים תקינה למסגרת." });
    }
    const createFunction = organizationId || !settingType
      ? "create_child_for_current_user"
      : "create_private_child_with_setting";
    const createArgs = organizationId || !settingType
      ? rpcArgs
      : {
          ...rpcArgs,
          p_school_year: settingType ? schoolYear : null,
          p_setting_type: settingType,
        };
    const { data, error } = await caller.rpc(createFunction, createArgs);

    if (error) {
      const message = error.message || "";
      if (message.includes("child_limit_reached")) {
        return res.status(409).json({
          error: getFreeChildLimitMessage(FREE_CHILD_LIMIT),
          code: "child_limit_reached",
        });
      }
      if (message.includes("subscription_inactive")) {
        return res.status(403).json({
          error: "המנוי אינו פעיל. יש לפנות למנהל המערכת.",
          code: "subscription_inactive",
        });
      }
      if (message.includes("child_organization_not_allowed")) {
        return res.status(403).json({
          error: "אפשר לשייך מטופל רק לארגון שבו החשבון חבר/ה.",
          code: "child_organization_not_allowed",
        });
      }
      if (message.includes("create_child_for_current_user") || message.includes("create_private_child_with_setting")) {
        return res.status(503).json({
          error: "מסד הנתונים אינו כולל עדיין את מנגנון מגבלת המטופלים. יש להריץ את קוד ה-SQL המעודכן.",
          code: "child_creation_not_configured",
        });
      }
      if (isDbConnectionError(error)) {
        return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      }
      console.error("[children] create failed:", message);
      return res.status(500).json({ error: "שגיאה בשמירת המטופל" });
    }

    const child = Array.isArray(data) ? data[0] : data;
    return res.status(201).json({ success: true, child: child || { id: childId } });
  } catch (err: any) {
    console.error("[children] unexpected error:", err);
    if (isDbConnectionError(err)) {
      return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
    }
    return res.status(500).json({ error: "שגיאה בלתי צפויה ביצירת המטופל" });
  }
});

router.patch("/children/:childId", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });

    const caller = makeCaller(authHeader);
    const {
      data: { user },
      error: userError,
    } = await caller.auth.getUser();
    if (userError || !user) return res.status(401).json({ error: "Invalid session" });

    const parsed = parseUpdateChildBody(req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const childId = typeof req.params.childId === "string" ? req.params.childId.trim() : "";
    if (!childId) return res.status(400).json({ error: "מזהה מטופל חסר" });

    const { data: profile, error: profileError } = await caller
      .from("profiles")
      .select("organization_id, organization_role, is_admin")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError) throw profileError;
    if (!profile) return res.status(404).json({ error: "הפרופיל לא נמצא" });

    if (parsed.value.organizationId) {
      const { data: membership, error: membershipError } = await caller
        .from("organization_memberships")
        .select("organization_id, organization_role")
        .eq("user_id", user.id)
        .eq("organization_id", parsed.value.organizationId)
        .eq("status", "approved")
        .maybeSingle();
      if (membershipError) throw membershipError;
      const isLegacyManager =
        profile.organization_id === parsed.value.organizationId
        && profile.organization_role === "manager";
      if ((!membership || membership.organization_role !== "manager") && !isLegacyManager) {
        return res.status(403).json({
          error: "רק מנהל/ת הארגון יכול/ה לשייך מטופל/ת למסגרת הארגון.",
          code: "organization_manager_required",
        });
      }
    }

    const { data, error } = await caller
      .from("children")
      .update({
        name: parsed.value.name,
        age: parsed.value.age,
        gender: parsed.value.gender,
        organization_id: parsed.value.organizationId,
      })
      .eq("id", childId)
      .eq("therapist_id", user.id)
      .select("id, name, age, gender, organization_id")
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ error: "המטופל לא נמצא או שאינו שייך לחשבון" });
    return res.status(200).json({ success: true, child: data });
  } catch (err: any) {
    console.error("[children] update failed:", err);
    if (isDbConnectionError(err)) {
      return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
    }
    return res.status(500).json({ error: "שגיאה בעדכון המטופל" });
  }
});

export default router;