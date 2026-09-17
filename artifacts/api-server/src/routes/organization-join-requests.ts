import { Router, type IRouter } from "express";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";

const router: IRouter = Router();

function envClients(authHeader: string) {
  const supabaseUrl = process.env.VITE_SUPABASE_URL ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? "";
  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    throw new Error("missing supabase env");
  }

  return {
    admin: createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
    caller: createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  };
}

async function getCallerContext(
  admin: SupabaseClient,
  caller: SupabaseClient,
) {
  const {
    data: { user },
  } = await caller.auth.getUser();
  if (!user) return { error: { status: 401, message: "Invalid session" } } as const;

  const { data: profile, error } = await admin
    .from("profiles")
    .select("id, full_name, email, phone, profession, organization_id, organization_role, is_admin")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw error;
  if (!profile) return { error: { status: 404, message: "הפרופיל לא נמצא" } } as const;

  return { user, profile } as const;
}

router.post("/organization-context", async (req, res) => {
  try {
    res.set("Cache-Control", "no-store, max-age=0");
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });
    const { admin, caller } = envClients(authHeader);
    const context = await getCallerContext(admin, caller);
    if (context.error) {
      return res.status(context.error.status).json({ error: context.error.message });
    }

    if (!context.profile.organization_id) {
      const { data: pendingRequest, error: pendingError } = await admin
        .from("join_requests")
        .select("id, institution, created_at, organization_id")
        .eq("user_id", context.user.id)
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (pendingError) throw pendingError;
      return res.status(200).json({
        organization: null,
        organization_role: context.profile.organization_role,
        pending_request: pendingRequest || null,
      });
    }

    const { data: organization, error } = await admin
      .from("organizations")
      .select("id, name, type, join_code")
      .eq("id", context.profile.organization_id)
      .maybeSingle();
    if (error) throw error;

    let managerSummary: {
      therapist_count: number;
      child_count: number;
    } | undefined;
    if (context.profile.organization_role === "manager") {
      const [membersResult, childrenResult] = await Promise.all([
        admin
          .from("profiles")
          .select("organization_role")
          .eq("organization_id", context.profile.organization_id),
        admin
          .from("children")
          .select("id", { count: "exact", head: true })
          .eq("organization_id", context.profile.organization_id),
      ]);
      if (membersResult.error) throw membersResult.error;
      if (childrenResult.error) throw childrenResult.error;
      managerSummary = {
        therapist_count: (membersResult.data || []).filter(
          (member) => member.organization_role !== "manager",
        ).length,
        child_count: childrenResult.count || 0,
      };
    }

    return res.status(200).json({
      organization: organization || null,
      organization_role: context.profile.organization_role,
      pending_request: null,
      ...(managerSummary ? { manager_summary: managerSummary } : {}),
    });
  } catch (error: any) {
    console.error("[organization-context] unexpected error", error);
    if (isDbConnectionError(error)) {
      return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
    }
    return res.status(500).json({ error: "שגיאה בטעינת פרטי הארגון" });
  }
});

router.post("/organization-join-requests", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });
    const { admin, caller } = envClients(authHeader);
    const context = await getCallerContext(admin, caller);
    if (context.error) {
      return res.status(context.error.status).json({ error: context.error.message });
    }

    const joinCode =
      typeof req.body?.join_code === "string"
        ? req.body.join_code.trim().toUpperCase()
        : "";
    if (!joinCode || !/^[A-Z0-9]{6,16}$/.test(joinCode)) {
      return res.status(400).json({ error: "יש להזין קוד חיבור תקין" });
    }
    if (context.profile.is_admin || context.profile.organization_role === "manager") {
      return res.status(403).json({ error: "מנהלי מערכת וארגונים אינם מצטרפים דרך בקשת מטפל" });
    }
    if (context.profile.organization_id) {
      return res.status(409).json({ error: "החשבון כבר משויך לארגון" });
    }

    const { data: organization, error: organizationError } = await admin
      .from("organizations")
      .select("id, name")
      .eq("join_code", joinCode)
      .maybeSingle();
    if (organizationError) throw organizationError;
    if (!organization) return res.status(404).json({ error: "קוד החיבור לא נמצא" });

    const { data: existing, error: existingError } = await admin
      .from("join_requests")
      .select("id, status")
      .eq("user_id", context.user.id)
      .eq("organization_id", organization.id)
      .eq("status", "pending")
      .maybeSingle();
    if (existingError) throw existingError;
    if (existing) return res.status(409).json({ error: "כבר קיימת בקשת הצטרפות ממתינה לארגון הזה" });

    const { data: request, error: insertError } = await admin
      .from("join_requests")
      .insert({
        full_name: context.profile.full_name || context.user.user_metadata?.full_name || "",
        email: context.user.email || context.profile.email || "",
        phone: context.profile.phone || null,
        profession: context.profile.profession || "מטפל/ת",
        institution: organization.name,
        organization_id: organization.id,
        user_id: context.user.id,
        status: "pending",
      })
      .select("id, status, organization_id")
      .single();
    if (insertError) throw insertError;

    return res.status(201).json({ success: true, request });
  } catch (error: any) {
    console.error("[organization-join-requests] request failed", error);
    if (isDbConnectionError(error)) {
      return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
    }
    return res.status(500).json({ error: "שגיאה בשליחת בקשת ההצטרפות" });
  }
});

router.post("/organization-manager/join-requests", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });
    const { admin, caller } = envClients(authHeader);
    const context = await getCallerContext(admin, caller);
    if (context.error) {
      return res.status(context.error.status).json({ error: context.error.message });
    }
    if (context.profile.organization_role !== "manager" || !context.profile.organization_id) {
      return res.status(403).json({ error: "הפעולה מותרת למנהל/ת הארגון בלבד" });
    }

    const action = typeof req.body?.action === "string" ? req.body.action : "list";
    const organizationId = context.profile.organization_id;

    if (action === "list") {
      const { data, error } = await admin
        .from("join_requests")
        .select("id, full_name, email, phone, profession, status, created_at, user_id, organization_id")
        .eq("organization_id", organizationId)
        .eq("status", "pending")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return res.status(200).json({ requests: data || [] });
    }

    const requestId =
      typeof req.body?.id === "string" ? req.body.id.trim() : "";
    if (!requestId || !["approve", "reject"].includes(action)) {
      return res.status(400).json({ error: "בקשת האישור אינה תקינה" });
    }

    const { data: request, error: requestError } = await admin
      .from("join_requests")
      .select("id, user_id, organization_id, status")
      .eq("id", requestId)
      .maybeSingle();
    if (requestError) throw requestError;
    if (!request || request.organization_id !== organizationId) {
      return res.status(404).json({ error: "בקשת ההצטרפות לא נמצאה בארגון שלך" });
    }
    if (request.status !== "pending") {
      return res.status(409).json({ error: "הבקשה כבר טופלה" });
    }

    if (action === "reject") {
      const { error } = await admin
        .from("join_requests")
        .update({
          status: "rejected",
          reviewed_at: new Date().toISOString(),
          reviewed_by: context.user.id,
        })
        .eq("id", requestId)
        .eq("organization_id", organizationId)
        .eq("status", "pending");
      if (error) throw error;
      return res.status(200).json({ success: true, status: "rejected" });
    }

    if (!request.user_id) {
      return res.status(400).json({ error: "לבקשה חסר משתמש מחובר" });
    }

    const { data: target, error: targetError } = await admin
      .from("profiles")
      .select("id, organization_id")
      .eq("id", request.user_id)
      .maybeSingle();
    if (targetError) throw targetError;
    if (!target) return res.status(404).json({ error: "המשתמש לא נמצא" });
    if (target.organization_id && target.organization_id !== organizationId) {
      return res.status(409).json({ error: "המשתמש כבר משויך לארגון אחר" });
    }

    const { error: profileError } = await admin
      .from("profiles")
      .update({ organization_id: organizationId })
      .eq("id", request.user_id)
      .is("organization_id", null);
    if (profileError) throw profileError;

    const { error: requestUpdateError } = await admin
      .from("join_requests")
      .update({
        status: "approved",
        reviewed_at: new Date().toISOString(),
        reviewed_by: context.user.id,
      })
      .eq("id", requestId)
      .eq("organization_id", organizationId)
      .eq("status", "pending");
    if (requestUpdateError) {
      await admin
        .from("profiles")
        .update({ organization_id: null })
        .eq("id", request.user_id)
        .eq("organization_id", organizationId);
      throw requestUpdateError;
    }

    return res.status(200).json({ success: true, status: "approved", user_id: request.user_id });
  } catch (error: any) {
    console.error("[organization-manager/join-requests] action failed", error);
    if (isDbConnectionError(error)) {
      return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
    }
    return res.status(500).json({ error: "שגיאה בטיפול בבקשת ההצטרפות" });
  }
});

export default router;