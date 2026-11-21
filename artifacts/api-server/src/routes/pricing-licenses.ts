import { Router, type IRouter } from "express";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";

const router: IRouter = Router();

const PLAN_TYPES = ["personal", "team", "institutional"] as const;
const BILLING_CYCLES = ["monthly", "annual"] as const;
const LICENSE_STATUSES = ["active", "trial", "expired", "suspended"] as const;
const MEMBER_ROLES = ["org_admin", "member"] as const;
const CANCELLATION_TYPES = ["subscription", "transaction"] as const;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type PlanInput = {
  id?: string;
  name: string;
  plan_type: (typeof PLAN_TYPES)[number];
  price_incl_vat: number;
  billing_cycle: (typeof BILLING_CYCLES)[number];
  max_seats: number | null;
  max_children: number | null;
  features: string[];
  is_active: boolean;
};

type LicenseInput = {
  id?: string;
  organization_id: string;
  institution_identifier: string | null;
  plan_id: string;
  seat_limit: number;
  starts_at: string;
  expires_at: string | null;
  status: (typeof LICENSE_STATUSES)[number];
  dpa_accepted: boolean;
};

function makeAdminClient(): SupabaseClient {
  const url = process.env.VITE_SUPABASE_URL ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!url || !serviceRoleKey) throw new Error("missing supabase server configuration");
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function makeCallerClient(authHeader: string): SupabaseClient {
  const url = process.env.VITE_SUPABASE_URL ?? "";
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? "";
  if (!url || !anonKey) throw new Error("missing supabase client configuration");
  return createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function getUser(req: import("express").Request) {
  const header = req.headers.authorization;
  if (!header) return null;
  const caller = makeCallerClient(header);
  const { data, error } = await caller.auth.getUser();
  return error ? null : data.user ?? null;
}

async function isAdmin(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("profiles")
    .select("is_admin")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return data?.is_admin === true;
}

function validNullableLimit(value: unknown): value is number | null {
  return value === null || (Number.isInteger(value) && Number(value) > 0);
}

function parsePlan(value: unknown): PlanInput | null {
  if (!value || typeof value !== "object") return null;
  const plan = value as Record<string, unknown>;
  if (
    typeof plan.name !== "string" ||
    !plan.name.trim() ||
    plan.name.trim().length > 120 ||
    !PLAN_TYPES.includes(plan.plan_type as (typeof PLAN_TYPES)[number]) ||
    typeof plan.price_incl_vat !== "number" ||
    !Number.isFinite(plan.price_incl_vat) ||
    plan.price_incl_vat < 0 ||
    plan.price_incl_vat > 10_000_000 ||
    !BILLING_CYCLES.includes(plan.billing_cycle as (typeof BILLING_CYCLES)[number]) ||
    !validNullableLimit(plan.max_seats) ||
    !validNullableLimit(plan.max_children) ||
    !Array.isArray(plan.features) ||
    plan.features.length > 100 ||
    !plan.features.every((item) => typeof item === "string" && item.length <= 300) ||
    typeof plan.is_active !== "boolean"
  ) {
    return null;
  }
  if (plan.id !== undefined && (typeof plan.id !== "string" || !UUID_RE.test(plan.id))) return null;
  return {
    ...(typeof plan.id === "string" ? { id: plan.id } : {}),
    name: plan.name.trim(),
    plan_type: plan.plan_type as PlanInput["plan_type"],
    price_incl_vat: plan.price_incl_vat,
    billing_cycle: plan.billing_cycle as PlanInput["billing_cycle"],
    max_seats: plan.max_seats,
    max_children: plan.max_children,
    features: (plan.features as string[]).map((feature) => feature.trim()).filter(Boolean),
    is_active: plan.is_active,
  };
}

function parseLicense(value: unknown): LicenseInput | null {
  if (!value || typeof value !== "object") return null;
  const license = value as Record<string, unknown>;
  const dateOnly = (value: unknown): value is string => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  };
  if (
    typeof license.organization_id !== "string" ||
    !UUID_RE.test(license.organization_id) ||
    !(license.institution_identifier === undefined || license.institution_identifier === null || (typeof license.institution_identifier === "string" && license.institution_identifier.trim().length <= 120)) ||
    typeof license.plan_id !== "string" ||
    !UUID_RE.test(license.plan_id) ||
    !Number.isInteger(license.seat_limit) ||
    Number(license.seat_limit) < 1 ||
    Number(license.seat_limit) > 1_000_000 ||
    !dateOnly(license.starts_at) ||
    !(license.expires_at === null || dateOnly(license.expires_at)) ||
    !LICENSE_STATUSES.includes(license.status as (typeof LICENSE_STATUSES)[number]) ||
    typeof license.dpa_accepted !== "boolean"
  ) {
    return null;
  }
  if (
    license.expires_at &&
    new Date(`${String(license.expires_at)}T00:00:00Z`).getTime() <
      new Date(`${String(license.starts_at)}T00:00:00Z`).getTime()
  ) {
    return null;
  }
  if (license.id !== undefined && (typeof license.id !== "string" || !UUID_RE.test(license.id))) return null;
  return {
    ...(typeof license.id === "string" ? { id: license.id } : {}),
    organization_id: license.organization_id,
    institution_identifier:
      typeof license.institution_identifier === "string"
        ? license.institution_identifier.trim() || null
        : null,
    plan_id: license.plan_id,
    seat_limit: Number(license.seat_limit),
    starts_at: license.starts_at as string,
    expires_at: license.expires_at as string | null,
    status: license.status as LicenseInput["status"],
    dpa_accepted: license.dpa_accepted,
  };
}

function jsonFeatures(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export function isLicenseAssignmentEligible(
  license: {
    status: string;
    starts_at: string;
    expires_at: string | null;
  },
  planIsActive: boolean,
  today = new Date().toISOString().slice(0, 10),
): boolean {
  return (
    planIsActive &&
    ["active", "trial"].includes(license.status) &&
    license.starts_at <= today &&
    (!license.expires_at || license.expires_at >= today)
  );
}

async function loadConsoleState(admin: SupabaseClient) {
  const [visibilityResult, plansResult, licensesResult, organizationsResult, usersResult] =
    await Promise.all([
      admin.from("system_settings").select("value").eq("key", "public_pricing_visible").maybeSingle(),
      admin.from("pricing_plans").select("*").order("created_at", { ascending: false }),
      admin.from("institutional_licenses").select("*").order("created_at", { ascending: false }),
      admin.from("organizations").select("id, name").order("name"),
      admin.from("profiles").select("id, full_name, email, is_admin").eq("is_admin", false).order("full_name").limit(500),
    ]);
  for (const result of [visibilityResult, plansResult, licensesResult, organizationsResult, usersResult]) {
    if (result.error) throw result.error;
  }

  const licenses = licensesResult.data ?? [];
  const licenseIds = licenses.map((license: any) => license.id);
  const membersResult = licenseIds.length
    ? await admin
        .from("organization_members")
        .select("id, organization_id, license_id, user_id, role, status")
        .in("license_id", licenseIds)
        .order("created_at", { ascending: true })
    : { data: [], error: null };
  if (membersResult.error) throw membersResult.error;

  const members = membersResult.data ?? [];
  const memberUserIds = [...new Set(members.map((member: any) => member.user_id))];
  const memberProfilesResult = memberUserIds.length
    ? await admin.from("profiles").select("id, full_name, email").in("id", memberUserIds)
    : { data: [], error: null };
  if (memberProfilesResult.error) throw memberProfilesResult.error;

  const planRows = plansResult.data ?? [];
  const planById = new Map(planRows.map((plan: any) => [plan.id, plan]));
  const organizationById = new Map((organizationsResult.data ?? []).map((organization: any) => [organization.id, organization]));
  const profileById = new Map((memberProfilesResult.data ?? []).map((profile: any) => [profile.id, profile]));
  const membersByLicense = new Map<string, any[]>();
  for (const member of members as any[]) {
    const list = membersByLicense.get(member.license_id) ?? [];
    list.push(member);
    membersByLicense.set(member.license_id, list);
  }

  return {
    public_pricing_visible: visibilityResult.data?.value === "true",
    plans: planRows.map((plan: any) => ({
      id: plan.id,
      name: plan.name,
      plan_type: plan.plan_type,
      price_incl_vat: Number(plan.price_incl_vat),
      billing_cycle: plan.billing_cycle,
      max_seats: plan.max_seats == null ? null : Number(plan.max_seats),
      max_children: plan.max_children == null ? null : Number(plan.max_children),
      features: jsonFeatures(plan.features),
      is_active: plan.is_active === true,
    })),
    licenses: licenses.map((license: any) => ({
      id: license.id,
      organization_id: license.organization_id,
      organization_name: organizationById.get(license.organization_id)?.name ?? "מוסד לא זמין",
      institution_identifier: license.institution_identifier ?? null,
      plan_id: license.plan_id,
      plan_name: planById.get(license.plan_id)?.name ?? "מסלול לא זמין",
      seat_limit: Number(license.seat_limit),
      used_seats: (membersByLicense.get(license.id) ?? []).filter((member) => member.status === "active").length,
      starts_at: license.starts_at,
      expires_at: license.expires_at,
      status:
        license.status !== "suspended" &&
        license.expires_at &&
        license.expires_at < new Date().toISOString().slice(0, 10)
          ? "expired"
          : license.status,
      dpa_accepted_at: license.dpa_accepted_at,
      members: (membersByLicense.get(license.id) ?? []).map((member) => {
        const profile = profileById.get(member.user_id);
        return {
          user_id: member.user_id,
          full_name: profile?.full_name ?? null,
          email: profile?.email ?? null,
          role: member.role,
          status: member.status,
        };
      }),
    })),
    organizations: (organizationsResult.data ?? []).map((organization: any) => ({
      id: organization.id,
      name: organization.name,
    })),
    users: (usersResult.data ?? []).map((profile: any) => ({
      id: profile.id,
      full_name: profile.full_name ?? null,
      email: profile.email ?? null,
    })),
  };
}

async function requireAdmin(req: any, res: any) {
  try {
    const admin = makeAdminClient();
    const user = await getUser(req);
    if (!user) {
      res.status(401).json({ error: "נדרשת התחברות לחשבון" });
      return null;
    }
    if (!(await isAdmin(admin, user.id))) {
      res.status(403).json({ error: "הפעולה מותרת למנהל/ת המערכת בלבד" });
      return null;
    }
    return { admin, user };
  } catch (error) {
    req.log?.error({ err: error }, "Pricing-license admin authorization failed");
    res.status(isDbConnectionError(error) ? 503 : 500).json({
      error: isDbConnectionError(error) ? DB_UNAVAILABLE_HEBREW : "לא ניתן לאמת הרשאות מנהל",
      ...(isDbConnectionError(error) ? { code: "db_unavailable" } : {}),
    });
    return null;
  }
}

router.get("/pricing-plans", async (req, res): Promise<void> => {
  try {
    const admin = makeAdminClient();
    const { data: setting, error: settingError } = await admin
      .from("system_settings")
      .select("value")
      .eq("key", "public_pricing_visible")
      .maybeSingle();
    if (settingError) throw settingError;
    if (setting?.value !== "true") {
      res.status(200).set("Cache-Control", "no-store").json({ visible: false, plans: [] });
      return;
    }
    const { data, error } = await admin
      .from("pricing_plans")
      .select("id, name, plan_type, price_incl_vat, billing_cycle, max_seats, max_children, features")
      .eq("is_active", true)
      .order("price_incl_vat", { ascending: true });
    if (error) throw error;
    res.status(200).set("Cache-Control", "no-store").json({
      visible: true,
      plans: (data ?? []).map((plan: any) => ({
        ...plan,
        price_incl_vat: Number(plan.price_incl_vat),
        features: jsonFeatures(plan.features),
      })),
    });
  } catch (error) {
    req.log?.error({ err: error }, "Public pricing catalog read failed");
    res.status(isDbConnectionError(error) ? 503 : 500).json({
      error: isDbConnectionError(error) ? DB_UNAVAILABLE_HEBREW : "לא ניתן לטעון את המחירון",
      ...(isDbConnectionError(error) ? { code: "db_unavailable" } : {}),
    });
  }
});

router.get("/admin/pricing-license-console", async (req, res): Promise<void> => {
  const context = await requireAdmin(req, res);
  if (!context) return;
  try {
    res.status(200).set("Cache-Control", "no-store").json({
      state: await loadConsoleState(context.admin),
    });
  } catch (error) {
    req.log?.error({ err: error }, "Pricing-license console read failed");
    res.status(isDbConnectionError(error) ? 503 : 500).json({
      error: isDbConnectionError(error) ? DB_UNAVAILABLE_HEBREW : "לא ניתן לטעון את נתוני התמחור והרישיונות",
      ...(isDbConnectionError(error) ? { code: "db_unavailable" } : {}),
    });
  }
});

router.post("/admin/pricing-license-console", async (req, res): Promise<void> => {
  const context = await requireAdmin(req, res);
  if (!context) return;
  const { admin, user } = context;
  try {
    const action = req.body?.action;
    if (action === "set_visibility") {
      if (typeof req.body?.visible !== "boolean") {
        res.status(400).json({ error: "ערך החשיפה אינו תקין" });
        return;
      }
      const { error } = await admin.from("system_settings").upsert(
        {
          key: "public_pricing_visible",
          value: String(req.body.visible),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "key" },
      );
      if (error) throw error;
    } else if (action === "save_plan") {
      const plan = parsePlan(req.body?.plan);
      if (!plan) {
        res.status(400).json({ error: "פרטי המסלול אינם תקינים" });
        return;
      }
      const values = {
        name: plan.name,
        plan_type: plan.plan_type,
        price_incl_vat: plan.price_incl_vat,
        billing_cycle: plan.billing_cycle,
        max_seats: plan.max_seats,
        max_children: plan.max_children,
        features: plan.features,
        is_active: plan.is_active,
        updated_at: new Date().toISOString(),
      };
      const result = plan.id
        ? await admin.from("pricing_plans").update(values).eq("id", plan.id).select("id").maybeSingle()
        : await admin.from("pricing_plans").insert({ ...values, created_by: user.id }).select("id").single();
      if (result.error) throw result.error;
      if (!result.data) {
        res.status(404).json({ error: "המסלול לא נמצא" });
        return;
      }
    } else if (action === "save_license") {
      const license = parseLicense(req.body?.license);
      if (!license) {
        res.status(400).json({ error: "פרטי הרישיון אינם תקינים" });
        return;
      }
      const [organizationResult, planResult] = await Promise.all([
        admin.from("organizations").select("id").eq("id", license.organization_id).maybeSingle(),
        admin.from("pricing_plans").select("id, plan_type, is_active, max_seats").eq("id", license.plan_id).maybeSingle(),
      ]);
      if (organizationResult.error) throw organizationResult.error;
      if (planResult.error) throw planResult.error;
      if (!organizationResult.data) {
        res.status(404).json({ error: "המוסד לא נמצא" });
        return;
      }
      if (
        !planResult.data ||
        planResult.data.plan_type !== "institutional" ||
        (!license.id && planResult.data.is_active !== true)
      ) {
        res.status(400).json({ error: "יש לבחור מסלול מוסדי פעיל" });
        return;
      }
      if (planResult.data.max_seats != null && license.seat_limit > Number(planResult.data.max_seats)) {
        res.status(400).json({ error: "מכסת הרישיון אינה יכולה לעלות על מכסת המסלול" });
        return;
      }
      if (license.id) {
        const { data, error } = await admin.rpc("admin_update_institutional_license", {
          p_license_id: license.id,
          p_institution_identifier: license.institution_identifier,
          p_plan_id: license.plan_id,
          p_seat_limit: license.seat_limit,
          p_starts_at: license.starts_at,
          p_expires_at: license.expires_at,
          p_status: license.status,
          p_dpa_accepted: license.dpa_accepted,
          p_updated_by: user.id,
        });
        if (error) {
          if (error.message?.includes("license_seat_limit_below_usage")) {
            res.status(409).json({ error: "המכסה אינה יכולה להיות נמוכה ממספר המשתמשים המשויכים" });
            return;
          }
          if (error.message?.includes("license_plan_inactive")) {
            res.status(409).json({ error: "יש לבחור מסלול מוסדי פעיל" });
            return;
          }
          if (error.message?.includes("license_not_found")) {
            res.status(404).json({ error: "הרישיון לא נמצא" });
            return;
          }
          throw error;
        }
        if (!data) {
          res.status(404).json({ error: "הרישיון לא נמצא" });
          return;
        }
      } else {
        const values = {
          organization_id: license.organization_id,
          institution_identifier: license.institution_identifier,
          plan_id: license.plan_id,
          seat_limit: license.seat_limit,
          starts_at: license.starts_at,
          expires_at: license.expires_at,
          status: license.status,
          dpa_accepted_at: license.dpa_accepted ? new Date().toISOString() : null,
          created_by: user.id,
          updated_by: user.id,
        };
        const { data, error } = await admin
          .from("institutional_licenses")
          .insert(values)
          .select("id")
          .single();
        if (error) throw error;
        if (!data) {
          res.status(500).json({ error: "פתיחת הרישיון לא הושלמה" });
          return;
        }
      }
    } else if (action === "add_member") {
      const licenseId = req.body?.license_id;
      const userId = req.body?.user_id;
      const role = req.body?.role;
      if (
        typeof licenseId !== "string" ||
        !UUID_RE.test(licenseId) ||
        typeof userId !== "string" ||
        !UUID_RE.test(userId) ||
        !MEMBER_ROLES.includes(role)
      ) {
        res.status(400).json({ error: "פרטי שיוך המשתמש אינם תקינים" });
        return;
      }
      const { data: licenseRecord, error: licenseError } = await admin
        .from("institutional_licenses")
        .select("id, plan_id, seat_limit, starts_at, expires_at, status")
        .eq("id", licenseId)
        .maybeSingle();
      if (licenseError) throw licenseError;
      if (!licenseRecord) {
        res.status(404).json({ error: "הרישיון לא נמצא" });
        return;
      }
      const { data: planRecord, error: planError } = await admin
        .from("pricing_plans")
        .select("plan_type, is_active, max_seats")
        .eq("id", licenseRecord.plan_id)
        .maybeSingle();
      if (planError) throw planError;
      if (planRecord?.plan_type !== "institutional" || !planRecord.is_active) {
        res.status(409).json({ error: "מסלול הרישיון אינו פעיל", code: "license_plan_inactive" });
        return;
      }
      if (!isLicenseAssignmentEligible(licenseRecord, true)) {
        res.status(409).json({ error: "לא ניתן להוסיף משתמש לרישיון שאינו בתוקף", code: "license_inactive" });
        return;
      }
      if (
        planRecord.max_seats != null &&
        Number(licenseRecord.seat_limit) > Number(planRecord.max_seats)
      ) {
        res.status(409).json({ error: "מכסת הרישיון חורגת ממכסת המסלול", code: "license_exceeds_plan_seats" });
        return;
      }
      const { data: target, error: targetError } = await admin
        .from("profiles")
        .select("id")
        .eq("id", userId)
        .maybeSingle();
      if (targetError) throw targetError;
      if (!target) {
        res.status(404).json({ error: "המשתמש לא נמצא" });
        return;
      }
      const { error } = await admin.rpc("admin_add_institutional_license_member", {
        p_license_id: licenseId,
        p_user_id: userId,
        p_role: role,
        p_added_by: user.id,
      });
      if (error) {
        if (error.message?.includes("license_seat_limit_reached")) {
          res.status(409).json({ error: "מכסת המקומות ברישיון מלאה", code: "license_seat_limit_reached" });
          return;
        }
        if (error.message?.includes("license_inactive") || error.message?.includes("license_plan_inactive")) {
          res.status(409).json({ error: "לא ניתן להוסיף משתמש לרישיון שאינו בתוקף", code: "license_inactive" });
          return;
        }
        if (error.message?.includes("license_not_found")) {
          res.status(404).json({ error: "הרישיון לא נמצא" });
          return;
        }
        if (error.message?.includes("license_exceeds_plan_seats")) {
          res.status(409).json({ error: "מכסת הרישיון חורגת ממכסת המסלול", code: "license_exceeds_plan_seats" });
          return;
        }
        throw error;
      }
    } else if (action === "remove_member") {
      const licenseId = req.body?.license_id;
      const userId = req.body?.user_id;
      if (
        typeof licenseId !== "string" ||
        !UUID_RE.test(licenseId) ||
        typeof userId !== "string" ||
        !UUID_RE.test(userId)
      ) {
        res.status(400).json({ error: "פרטי שיוך המשתמש אינם תקינים" });
        return;
      }
      const { data, error } = await admin
        .from("organization_members")
        .update({ status: "removed", updated_at: new Date().toISOString() })
        .eq("license_id", licenseId)
        .eq("user_id", userId)
        .eq("status", "active")
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        res.status(404).json({ error: "המשתמש אינו משויך לרישיון" });
        return;
      }
    } else {
      res.status(400).json({ error: "פעולה לא מוכרת" });
      return;
    }

    res.status(200).set("Cache-Control", "no-store").json({
      success: true,
      state: await loadConsoleState(admin),
    });
  } catch (error) {
    req.log?.error({ err: error, action: req.body?.action }, "Pricing-license console mutation failed");
    res.status(isDbConnectionError(error) ? 503 : 500).json({
      error: isDbConnectionError(error) ? DB_UNAVAILABLE_HEBREW : "לא ניתן לשמור את השינויים כרגע",
      ...(isDbConnectionError(error) ? { code: "db_unavailable" } : {}),
    });
  }
});

router.get("/admin/cancellation-requests", async (req, res): Promise<void> => {
  const context = await requireAdmin(req, res);
  if (!context) return;
  try {
    const { data: requests, error } = await context.admin
      .from("subscription_cancellation_requests")
      .select("id, user_id, organization_id, request_type, details, status, requested_at, resolved_at, admin_notes")
      .order("requested_at", { ascending: false })
      .limit(200);
    if (error) throw error;
    const userIds = [...new Set((requests ?? []).map((request: any) => request.user_id).filter(Boolean))];
    const { data: profiles, error: profilesError } = userIds.length
      ? await context.admin.from("profiles").select("id, full_name, email").in("id", userIds)
      : { data: [], error: null };
    if (profilesError) throw profilesError;
    const profileById = new Map((profiles ?? []).map((profile: any) => [profile.id, profile]));
    res.status(200).set("Cache-Control", "no-store").json({
      requests: (requests ?? []).map((request: any) => ({
        ...request,
        full_name: profileById.get(request.user_id)?.full_name ?? null,
        email: profileById.get(request.user_id)?.email ?? null,
      })),
    });
  } catch (error) {
    req.log?.error({ err: error }, "Admin cancellation request list failed");
    res.status(isDbConnectionError(error) ? 503 : 500).json({
      error: isDbConnectionError(error) ? DB_UNAVAILABLE_HEBREW : "לא ניתן לטעון את בקשות הביטול",
      ...(isDbConnectionError(error) ? { code: "db_unavailable" } : {}),
    });
  }
});

router.post("/admin/cancellation-requests", async (req, res): Promise<void> => {
  const context = await requireAdmin(req, res);
  if (!context) return;
  try {
    const requestId = req.body?.request_id;
    const status = req.body?.status;
    const adminNotes = req.body?.admin_notes;
    if (
      typeof requestId !== "string" ||
      !UUID_RE.test(requestId) ||
      !["processing", "completed", "rejected"].includes(status) ||
      (adminNotes !== undefined && adminNotes !== null && (typeof adminNotes !== "string" || adminNotes.length > 4000))
    ) {
      res.status(400).json({ error: "פרטי עדכון בקשת הביטול אינם תקינים" });
      return;
    }
    const terminal = status === "completed" || status === "rejected";
    const { data, error } = await context.admin
      .from("subscription_cancellation_requests")
      .update({
        status,
        admin_notes: typeof adminNotes === "string" ? adminNotes.trim() || null : null,
        resolved_at: terminal ? new Date().toISOString() : null,
        resolved_by: context.user.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", requestId)
      .in("status", ["pending", "processing"])
      .select("id, status, requested_at, resolved_at")
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      res.status(404).json({ error: "הבקשה לא נמצאה או שכבר טופלה" });
      return;
    }
    res.status(200).json({
      request: data,
      subscription_changed: false,
      message: "הסטטוס עודכן; לא בוצע שינוי אוטומטי במנוי או בתשלום.",
    });
  } catch (error) {
    req.log?.error({ err: error }, "Admin cancellation request update failed");
    res.status(isDbConnectionError(error) ? 503 : 500).json({
      error: isDbConnectionError(error) ? DB_UNAVAILABLE_HEBREW : "לא ניתן לעדכן את בקשת הביטול",
      ...(isDbConnectionError(error) ? { code: "db_unavailable" } : {}),
    });
  }
});

router.get("/account/license-status", async (req, res): Promise<void> => {
  try {
    const user = await getUser(req);
    if (!user) {
      res.status(401).json({ error: "נדרשת התחברות לחשבון" });
      return;
    }
    const admin = makeAdminClient();
    const [profileResult, memberResult, pendingResult] = await Promise.all([
      admin
        .from("profiles")
        .select("is_admin, payment_exempt, subscription_status, subscription_expires_at, payment_status")
        .eq("id", user.id)
        .maybeSingle(),
      admin
        .from("organization_members")
        .select("organization_id, license_id, role, status")
        .eq("user_id", user.id)
        .eq("status", "active"),
      admin
        .from("subscription_cancellation_requests")
        .select("id, request_type, requested_at, status")
        .eq("user_id", user.id)
        .in("status", ["pending", "processing"])
        .order("requested_at", { ascending: false })
        .limit(1),
    ]);
    for (const result of [profileResult, memberResult, pendingResult]) {
      if (result.error) throw result.error;
    }
    const memberships = memberResult.data ?? [];
    const licenseIds = memberships.map((item: any) => item.license_id);
    const [licensesResult, organizationsResult] = licenseIds.length
      ? await Promise.all([
          admin
            .from("institutional_licenses")
            .select("id, organization_id, plan_id, seat_limit, starts_at, expires_at, status, dpa_accepted_at, pricing_plans(name)")
            .in("id", licenseIds),
          admin.from("organizations").select("id, name").in("id", [...new Set(memberships.map((item: any) => item.organization_id))]),
        ])
      : [{ data: [], error: null }, { data: [], error: null }];
    if (licensesResult.error) throw licensesResult.error;
    if (organizationsResult.error) throw organizationsResult.error;
    const orgById = new Map((organizationsResult.data ?? []).map((item: any) => [item.id, item.name]));
    const membershipByLicense = new Map(memberships.map((item: any) => [item.license_id, item]));
    const today = new Date().toISOString().slice(0, 10);
    const institutional = (licensesResult.data ?? []).map((license: any) => {
      const membership = membershipByLicense.get(license.id);
      const effectiveStatus =
        license.status !== "suspended" && license.expires_at && license.expires_at < today
          ? "expired"
          : license.status;
      const dateActive = license.starts_at <= today && (!license.expires_at || license.expires_at >= today);
      return {
        license_id: license.id,
        organization_id: license.organization_id,
        organization_name: orgById.get(license.organization_id) ?? "מוסד לא זמין",
        plan_name: license.pricing_plans?.name ?? "מסלול מוסדי",
        role: membership?.role ?? "member",
        status: effectiveStatus,
        active: ["active", "trial"].includes(effectiveStatus) && dateActive,
        starts_at: license.starts_at,
        expires_at: license.expires_at,
        dpa_accepted: Boolean(license.dpa_accepted_at),
      };
    });
    res.status(200).set("Cache-Control", "no-store").json({
      personal: {
        status: profileResult.data?.subscription_status ?? "unknown",
        expires_at: profileResult.data?.subscription_expires_at ?? null,
        payment_exempt: profileResult.data?.payment_exempt === true,
        payment_status: profileResult.data?.payment_status ?? null,
      },
      is_admin: profileResult.data?.is_admin === true,
      institutional,
      pending_cancellation: pendingResult.data?.[0] ?? null,
    });
  } catch (error) {
    req.log?.error({ err: error }, "Account license status read failed");
    res.status(isDbConnectionError(error) ? 503 : 500).json({
      error: isDbConnectionError(error) ? DB_UNAVAILABLE_HEBREW : "לא ניתן לטעון את סטטוס הרישיון",
      ...(isDbConnectionError(error) ? { code: "db_unavailable" } : {}),
    });
  }
});

router.post("/account/cancellation-requests", async (req, res): Promise<void> => {
  try {
    const user = await getUser(req);
    if (!user) {
      res.status(401).json({ error: "נדרשת התחברות לחשבון" });
      return;
    }
    const requestType = req.body?.request_type;
    const details = req.body?.details;
    if (
      !CANCELLATION_TYPES.includes(requestType) ||
      (details !== undefined && details !== null && (typeof details !== "string" || details.length > 2000))
    ) {
      res.status(400).json({ error: "פרטי בקשת הביטול אינם תקינים" });
      return;
    }
    const admin = makeAdminClient();
    const { data: pending, error: pendingError } = await admin
      .from("subscription_cancellation_requests")
      .select("id, request_type, requested_at, status")
      .eq("user_id", user.id)
      .eq("request_type", requestType)
      .in("status", ["pending", "processing"])
      .order("requested_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (pendingError) throw pendingError;
    if (pending) {
      res.status(200).set("Cache-Control", "no-store").json({ request: pending, already_pending: true });
      return;
    }
    const { data, error } = await admin
      .from("subscription_cancellation_requests")
      .insert({
        user_id: user.id,
        request_type: requestType,
        details: typeof details === "string" ? details.trim() || null : null,
      })
      .select("id, request_type, requested_at, status")
      .single();
    if (error?.code === "23505") {
      const { data: existing, error: rereadError } = await admin
        .from("subscription_cancellation_requests")
        .select("id, request_type, requested_at, status")
        .eq("user_id", user.id)
        .eq("request_type", requestType)
        .in("status", ["pending", "processing"])
        .order("requested_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (rereadError) throw rereadError;
      if (existing) {
        res.status(200).set("Cache-Control", "no-store").json({ request: existing, already_pending: true });
        return;
      }
    }
    if (error) throw error;
    res.status(201).set("Cache-Control", "no-store").json({ request: data, already_pending: false });
  } catch (error) {
    req.log?.error({ err: error }, "Cancellation request creation failed");
    res.status(isDbConnectionError(error) ? 503 : 500).json({
      error: isDbConnectionError(error) ? DB_UNAVAILABLE_HEBREW : "לא ניתן לתעד את בקשת הביטול",
      ...(isDbConnectionError(error) ? { code: "db_unavailable" } : {}),
    });
  }
});

export default router;
