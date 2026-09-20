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

  const { data: memberships, error: membershipsError } = await admin
    .from("organization_memberships")
    .select("organization_id, organization_role, status, created_at")
    .eq("user_id", user.id)
    .eq("status", "approved")
    .order("created_at", { ascending: true });
  if (membershipsError) throw membershipsError;

  const legacyMembership =
    profile.organization_id &&
    !(memberships || []).some((membership) => membership.organization_id === profile.organization_id)
      ? [{
          organization_id: profile.organization_id,
          organization_role: profile.organization_role === "manager" ? "manager" : "therapist",
          status: "approved",
          created_at: null,
        }]
      : [];

  return { user, profile, memberships: [...(memberships || []), ...legacyMembership] } as const;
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

    const { data: pendingRequests, error: pendingError } = await admin
      .from("join_requests")
      .select("id, institution, created_at, organization_id, status")
      .eq("user_id", context.user.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false });
    if (pendingError) throw pendingError;

    const membershipOrganizationIds = context.memberships.map((membership) => membership.organization_id);
    const { data: organizationRows, error: organizationsError } = context.profile.is_admin
      ? await admin
          .from("organizations")
          .select("id, name, type, join_code")
          .order("name", { ascending: true })
      : membershipOrganizationIds.length
        ? await admin
            .from("organizations")
            .select("id, name, type, join_code")
            .in("id", membershipOrganizationIds)
        : { data: [] as Array<{ id: string; name: string; type: string | null; join_code: string | null }>, error: null };
    if (organizationsError) throw organizationsError;
    const organizations = (organizationRows || []).map((organization) => ({
      ...organization,
      organization_role:
        context.memberships.find((membership) => membership.organization_id === organization.id)
          ?.organization_role || null,
    }));

    const requestedOrganizationId =
      typeof req.body?.organization_id === "string" ? req.body.organization_id.trim() : "";
    let activeOrganizationId =
      context.profile.organization_id &&
      ((organizations || []).some((organization) => organization.id === context.profile.organization_id)
        ? context.profile.organization_id
        : null);

    if (requestedOrganizationId) {
      const requestedMembership = context.memberships.find(
        (membership) => membership.organization_id === requestedOrganizationId,
      );
      if (!context.profile.is_admin && !requestedMembership) {
        return res.status(403).json({ error: "אין לך הרשאה לארגון שנבחר" });
      }
      if (context.profile.is_admin) {
        const { data: requestedOrganization, error: requestedOrganizationError } = await admin
          .from("organizations")
          .select("id")
          .eq("id", requestedOrganizationId)
          .maybeSingle();
        if (requestedOrganizationError) throw requestedOrganizationError;
        if (!requestedOrganization) return res.status(404).json({ error: "הארגון שנבחר לא נמצא" });
      }
      activeOrganizationId = requestedOrganizationId;
    }

    const activeMembership = context.memberships.find(
      (membership) => membership.organization_id === activeOrganizationId,
    );
    if (requestedOrganizationId && activeOrganizationId && activeOrganizationId !== context.profile.organization_id) {
      const { error: activeProfileError } = await admin
        .from("profiles")
        .update({
          organization_id: activeOrganizationId,
          organization_role: context.profile.is_admin
            ? context.profile.organization_role
            : activeMembership?.organization_role || "therapist",
        })
        .eq("id", context.user.id);
      if (activeProfileError) throw activeProfileError;
      context.profile.organization_id = activeOrganizationId;
      if (!context.profile.is_admin) {
        context.profile.organization_role = activeMembership?.organization_role || "therapist";
      }
    }

    const organization = (organizations || []).find(
      (item) => item.id === activeOrganizationId,
    ) || null;

    let organizationPatients: Array<{
      id: string;
      name: string;
      age: number;
      class_name: string;
      status: string;
      updated_at: string;
    }> = [];
    const canViewAllPatients =
      Boolean(context.profile.is_admin) || activeMembership?.organization_role === "manager";
    if (activeOrganizationId) {
      const { data: patientRows, error: patientsError } = await admin
        .from("school_clinic_children")
        .select("id, name, age, class_name, status, updated_at")
        .eq("organization_id", activeOrganizationId)
        .order("updated_at", { ascending: false });
      if (patientsError) throw patientsError;

      if (canViewAllPatients) {
        organizationPatients = patientRows || [];
      } else {
        const { data: assignedRows, error: assignmentsError } = await admin
          .from("school_clinic_child_assignments")
          .select("child_id")
          .eq("organization_id", activeOrganizationId)
          .eq("therapist_id", context.user.id)
          .eq("status", "פעילה");
        if (assignmentsError) throw assignmentsError;
        const assignedIds = new Set((assignedRows || []).map((row) => row.child_id));
        organizationPatients = (patientRows || []).filter((patient) => assignedIds.has(patient.id));
      }
    }

    let managerSummary: { therapist_count: number; child_count: number } | undefined;
    if (activeOrganizationId && (activeMembership?.organization_role === "manager" || context.profile.is_admin)) {
      const [membersResult, childrenResult] = await Promise.all([
        admin
          .from("organization_memberships")
          .select("organization_role")
          .eq("organization_id", activeOrganizationId)
          .eq("status", "approved"),
        admin
          .from("children")
          .select("id", { count: "exact", head: true })
          .eq("organization_id", activeOrganizationId),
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
      organization,
      organizations: organizations || [],
      active_organization_id: activeOrganizationId,
      organization_role: activeMembership?.organization_role || context.profile.organization_role,
      pending_request: (pendingRequests || [])[0] || null,
      pending_requests: pendingRequests || [],
      organization_patients: organizationPatients,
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

router.post("/organization-leave", async (req, res) => {
  try {
    res.set("Cache-Control", "no-store, max-age=0");
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });
    const { admin, caller } = envClients(authHeader);
    const context = await getCallerContext(admin, caller);
    if (context.error) {
      return res.status(context.error.status).json({ error: context.error.message });
    }
    const requestedOrganizationId =
      typeof req.body?.organization_id === "string"
        ? req.body.organization_id.trim()
        : "";
    const organizationId = requestedOrganizationId || context.profile.organization_id || "";
    if (!organizationId) {
      return res.status(400).json({ error: "אין ארגון פעיל לניתוק" });
    }

    const membership = context.memberships.find(
      (item) => item.organization_id === organizationId,
    );
    if (!membership) {
      return res.status(403).json({ error: "המשתמש אינו משויך לארגון הזה" });
    }
    if (membership.organization_role === "manager") {
      return res.status(403).json({ error: "מנהל/ת ארגון לא יכול/ה להתנתק ללא העברת הניהול" });
    }

    const { error: assignmentsError } = await admin
      .from("school_clinic_child_assignments")
      .delete()
      .eq("organization_id", organizationId)
      .eq("therapist_id", context.user.id)
      .eq("status", "פעילה");
    if (assignmentsError) throw assignmentsError;

    const { error: membershipError } = await admin
      .from("organization_memberships")
      .delete()
      .eq("user_id", context.user.id)
      .eq("organization_id", organizationId);
    if (membershipError) throw membershipError;

    const remainingMembership = context.memberships.find(
      (item) =>
        item.organization_id !== organizationId,
    );
    if (context.profile.organization_id === organizationId) {
      const { error: profileError } = await admin
        .from("profiles")
        .update({
          organization_id: remainingMembership?.organization_id || null,
          organization_role: remainingMembership?.organization_role || null,
        })
        .eq("id", context.user.id);
      if (profileError) throw profileError;
    }

    return res.status(200).json({
      success: true,
      active_organization_id:
        context.profile.organization_id === organizationId
          ? remainingMembership?.organization_id || null
          : context.profile.organization_id,
    });
  } catch (error: any) {
    console.error("[organization-leave] unexpected error", error);
    if (isDbConnectionError(error)) {
      return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
    }
    return res.status(500).json({ error: "שגיאה בהתנתקות מהארגון" });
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
    const { data: organization, error: organizationError } = await admin
      .from("organizations")
      .select("id, name")
      .eq("join_code", joinCode)
      .maybeSingle();
    if (organizationError) throw organizationError;
    if (!organization) return res.status(404).json({ error: "קוד החיבור לא נמצא" });

    if (context.memberships.some((membership) => membership.organization_id === organization.id)) {
      return res.status(409).json({ error: "החשבון כבר משויך לארגון הזה" });
    }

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
    const requestedOrganizationId =
      typeof req.body?.organization_id === "string" ? req.body.organization_id.trim() : "";
    const managerMembership = context.memberships.find(
      (membership) =>
        membership.organization_id === (requestedOrganizationId || context.profile.organization_id) &&
        membership.organization_role === "manager",
    );
    if (!context.profile.is_admin && !managerMembership) {
      return res.status(403).json({ error: "הפעולה מותרת למנהל/ת הארגון בלבד" });
    }

    const action = typeof req.body?.action === "string" ? req.body.action : "list";
    const organizationId = requestedOrganizationId || context.profile.organization_id;
    if (!organizationId) {
      return res.status(400).json({ error: "חסר ארגון פעיל" });
    }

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
    const { data: existingMembership, error: membershipLookupError } = await admin
      .from("organization_memberships")
      .select("user_id")
      .eq("user_id", request.user_id)
      .eq("organization_id", organizationId)
      .eq("status", "approved")
      .maybeSingle();
    if (membershipLookupError) throw membershipLookupError;
    if (existingMembership) {
      return res.status(409).json({ error: "המשתמש כבר משויך לארגון הזה" });
    }

    const { error: membershipError } = await admin
      .from("organization_memberships")
      .upsert({
        user_id: request.user_id,
        organization_id: organizationId,
        organization_role: "therapist",
        status: "approved",
        approved_at: new Date().toISOString(),
        approved_by: context.user.id,
      }, { onConflict: "user_id,organization_id" });
    if (membershipError) throw membershipError;

    if (!target.organization_id) {
      const { error: profileError } = await admin
        .from("profiles")
        .update({ organization_id: organizationId, organization_role: "therapist" })
        .eq("id", request.user_id)
        .is("organization_id", null);
      if (profileError) throw profileError;
    }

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
    if (requestUpdateError) throw requestUpdateError;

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