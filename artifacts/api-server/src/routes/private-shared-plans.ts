import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import type { PlanDocumentContent } from "@workspace/stepup-catalog/plan-documents";
import { getEducationalSetting, isEducationalSettingType } from "@workspace/stepup-catalog/educational-settings";
import { buildPrivateSharedPlanDocx } from "../lib/private-shared-plan-docx";
import { validatePrivateSharedPlanContent } from "../lib/private-shared-plan-validation";
import { logger } from "../lib/logger";

const router: IRouter = Router();
type AuthContext = {
  user: { id: string; email?: string };
  caller: any;
  admin: any;
};
type PlanType = "shared_tahi" | "shared_tala";
type PrivatePlanAccessRow = {
  id: string;
  child_id: string;
  collaborator_id: string;
  permission: "viewer" | "contributor";
  can_review: boolean;
  status: string;
  plan_id: string | null;
  invited_by?: string;
  created_at?: string;
  accepted_at?: string | null;
  declined_at?: string | null;
  revoked_at?: string | null;
  grant_source?: "invitation" | "instant_code";
};
type PrivatePlanRow = {
  [key: string]: unknown;
  id: string;
  child_id: string;
  school_year: string;
  plan_type: PlanType;
  period: string;
  status: string;
  setting_type: string;
  version: number;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  content: PlanDocumentContent;
  created_at?: string;
  updated_at?: string;
};
type PlanScopeRow = Pick<PrivatePlanRow, "id" | "school_year" | "plan_type" | "period" | "status">;
type PrivatePlanSettingRow = { school_year: string; setting_type: string; updated_at?: string };
type PrivatePlanContributionRow = { plan_id: string; contributor_id: string; plan_version?: number; updated_at?: string };
type PrivatePlanReviewHistoryRow = {
  id: string;
  plan_id: string;
  decision: string;
  reviewer_id: string;
  reviewer_name: string;
  reviewer_profession: string;
  note: string | null;
  reviewed_at: string;
};
type PrivatePlanProfileRow = { id: string; full_name: string | null; profession: string | null };
type PrivatePlanLockSnapshotRow = { plan_id: string; version: number; status: string };
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function authenticate(req: any): Promise<AuthContext | null> {
  const authorization = req.headers.authorization;
  const url = process.env.VITE_SUPABASE_URL;
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!authorization?.startsWith("Bearer ") || !url || !anonKey || !serviceKey) return null;
  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await caller.auth.getUser();
  if (error || !data.user) return null;
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { user: data.user, caller, admin };
}

async function childAccess(auth: AuthContext, childId: string, planId?: string) {
  const [{ data: child, error: childError }, { data: grant, error: grantError }] = await Promise.all([
    auth.admin.from("children").select("id, therapist_id, organization_id, name")
      .eq("id", childId).maybeSingle(),
    auth.admin.from("private_child_plan_access")
      .select("id, collaborator_id, permission, can_review, status, plan_id")
      .eq("child_id", childId).eq("collaborator_id", auth.user.id),
  ]);
  if (childError || grantError) throw new Error("private_plan_unavailable");
  if (!child || child.organization_id !== null) return null;
  const owner = child.therapist_id === auth.user.id;
  const grants = (grant ?? []) as PrivatePlanAccessRow[];
  const applicable = grants.filter((row) => row.status === "accepted"
    && (row.plan_id === null || (planId !== undefined && row.plan_id === planId)));
  const selectedGrant = (planId
    ? applicable.find((row) => row.plan_id === planId)
    : null) ?? applicable.find((row) => row.plan_id === null) ?? applicable[0] ?? null;
  return {
    child,
    owner,
    grant: selectedGrant,
    grants,
    canRead: owner || applicable.length > 0,
  };
}

function mapError(error: any) {
  const message = String(error?.message ?? "");
  const code = String(error?.code ?? "");
  if (code === "40001" || message.includes("version_conflict")) {
    return { status: 409, code: "private_plan_version_conflict", error: "המסמך השתנה מאז שפתחת אותו. טענו מחדש את הגרסה האחרונה לפני שמירה." };
  }
  if (code === "23505" || message.includes("duplicate_active")) {
    return { status: 409, code: "private_plan_duplicate_active", error: "כבר קיימת תוכנית פעילה לאותה שנה ותקופה." };
  }
  if (code === "42501" || message.includes("denied") || message.includes("teacher_required")) {
    return { status: 403, code: "private_plan_forbidden", error: "אין לך הרשאה לבצע פעולה זו, או שהגישה לתוכנית הוסרה." };
  }
  if (message.includes("two_contributors")) {
    return { status: 400, code: "private_plan_two_contributors_required", error: "לפני שליחה לבדיקה נדרשות תרומות משני משתתפים בעלי הרשאת עריכה שאישרו את השיתוף." };
  }
  if (message.includes("six_domains")) {
    return { status: 400, code: "private_tahi_six_domains_required", error: "בתח״י יש להציג כל אחד מששת תחומי התפקוד פעם אחת בלבד." };
  }
  if (message.includes("setting_unsupported")) {
    return { status: 409, code: "private_plan_setting_unsupported", error: "המסגרת לשנה הזו אינה תומכת בתוכנית שנבחרה. לא נבחרה תוכנית באופן אוטומטי." };
  }
  if (message.includes("not_editable")) {
    return { status: 409, code: "private_plan_not_editable", error: "לא ניתן לערוך תוכנית שנשלחה לבדיקה, אושרה או ננעלה." };
  }
  return { status: 503, code: "private_plan_unavailable", error: "התוכניות המשותפות אינן זמינות כרגע. יש לרענן ולנסות שוב." };
}

function validPlanType(value: unknown): value is PlanType {
  return value === "shared_tahi" || value === "shared_tala";
}

async function loadPlanForAuthorizedUser(auth: AuthContext, planId: string) {
  const { data: plan, error } = await auth.admin.from("private_shared_plans")
    .select("*").eq("id", planId).maybeSingle();
  if (error) throw error;
  if (!plan) return null;
  const access = await childAccess(auth, plan.child_id, plan.id);
  if (!access?.canRead) return null;
  return { plan, access };
}

router.get("/private-plans/settings", async (req, res) => {
  const auth = await authenticate(req);
  const childId = typeof req.query.childId === "string" ? req.query.childId : "";
  if (!auth) return res.status(401).json({ error: "יש להתחבר מחדש." });
  if (!uuidPattern.test(childId)) return res.status(400).json({ error: "מזהה ילד/ה אינו תקין." });
  try {
    const access = await childAccess(auth, childId);
    if (!access?.owner) return res.status(404).json({ error: "תיק הילד/ה לא נמצא." });
    const { data, error } = await auth.caller.rpc("list_private_child_educational_settings", { p_child_id: childId });
    if (error) throw error;
    return res.json({ settings: data ?? [] });
  } catch {
    return res.status(503).json({ error: "לא ניתן לטעון את המסגרות לשנות הלימודים כרגע." });
  }
});

router.put("/private-plans/settings", async (req, res) => {
  const auth = await authenticate(req);
  if (!auth) return res.status(401).json({ error: "יש להתחבר מחדש." });
  const childId = typeof req.body?.childId === "string" ? req.body.childId : "";
  const schoolYear = typeof req.body?.schoolYear === "string" ? req.body.schoolYear.trim() : "";
  const settingType = req.body?.settingType;
  if (!uuidPattern.test(childId) || !schoolYear || schoolYear.length > 30
      || (settingType !== null && !isEducationalSettingType(settingType))) {
    return res.status(400).json({ error: "יש לבחור שנת לימודים ומסגרת תקינות." });
  }
  const { data, error } = await auth.caller.rpc("set_private_child_educational_setting", {
    p_child_id: childId,
    p_school_year: schoolYear,
    p_setting_type: settingType,
  });
  if (error) {
    const mapped = mapError(error);
    return res.status(mapped.status).json(mapped);
  }
  return res.json({ setting: Array.isArray(data) ? data[0] : data });
});

router.get("/private-plans/access", async (req, res) => {
  const auth = await authenticate(req);
  const childId = typeof req.query.childId === "string" ? req.query.childId : "";
  if (!auth) return res.status(401).json({ error: "יש להתחבר מחדש." });
  if (!uuidPattern.test(childId)) return res.status(400).json({ error: "מזהה ילד/ה אינו תקין." });
  try {
    const access = await childAccess(auth, childId);
    if (!access?.owner) return res.status(404).json({ error: "תיק הילד/ה לא נמצא." });
    const { data: rows, error } = await auth.admin.from("private_child_plan_access")
      .select("id, collaborator_id, plan_id, permission, can_review, status, created_at, accepted_at, declined_at, revoked_at, grant_source")
      .eq("child_id", childId).order("created_at", { ascending: false });
    if (error) throw error;
    const accessRows = (rows ?? []) as PrivatePlanAccessRow[];
    const ids = accessRows.map((row) => row.collaborator_id);
    const planIds = [...new Set(accessRows
      .map((row) => row.plan_id)
      .filter((planId): planId is string => typeof planId === "string"))];
    const [{ data: profiles, error: profileError }, { data: plans, error: plansError }] = await Promise.all([
      ids.length
        ? auth.admin.from("profiles").select("id, full_name, profession").in("id", ids)
        : Promise.resolve({ data: [], error: null }),
      planIds.length
        ? auth.admin.from("private_shared_plans").select("id, plan_type, school_year, period").in("id", planIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (profileError || plansError) throw profileError ?? plansError;
    const profileRows = (profiles ?? []) as PrivatePlanProfileRow[];
    const planRows = (plans ?? []) as Array<Pick<PrivatePlanRow, "id" | "plan_type" | "school_year" | "period">>;
    const profileMap = new Map(profileRows.map((profile) => [profile.id, profile]));
    const planMap = new Map(planRows.map((plan) => [plan.id, plan]));
    return res.json({ access: accessRows.map((row) => ({
      ...row,
      collaborator: profileMap.get(row.collaborator_id) ?? null,
      plan: row.plan_id ? planMap.get(row.plan_id) ?? null : null,
    })) });
  } catch (error) {
    const rawCode = typeof error === "object" && error !== null && "code" in error
      ? error.code
      : null;
    const errorCode = typeof rawCode === "string" && /^[A-Z0-9_-]{1,20}$/.test(rawCode)
      ? rawCode
      : "unknown";
    logger.error(
      { code: errorCode, operationStep: "load_private_plan_access" },
      "Private plan access lookup failed",
    );
    return res.status(503).json({ error: "לא ניתן לטעון את הרשאות התוכנית כרגע." });
  }
});

router.post("/private-plans/access", async (req, res) => {
  const auth = await authenticate(req);
  if (!auth) return res.status(401).json({ error: "יש להתחבר מחדש." });
  const childId = typeof req.body?.childId === "string" ? req.body.childId : "";
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const permission = req.body?.permission;
  const canReview = req.body?.canReview === true;
  if (!uuidPattern.test(childId) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254
      || !["viewer", "contributor"].includes(permission) || (canReview && permission !== "contributor")) {
    return res.status(400).json({ error: "יש להזין כתובת תקינה והרשאה מתאימה." });
  }
  const access = await childAccess(auth, childId);
  if (!access?.owner) return res.status(404).json({ error: "תיק הילד/ה לא נמצא." });
  const { data: profile, error: profileError } = await auth.admin.from("profiles")
    .select("id").ilike("email", email).maybeSingle();
  if (profileError || !profile || profile.id === auth.user.id) {
    return res.status(404).json({ error: "לא נמצא חשבון StepUp מתאים לכתובת הזו." });
  }
  const { data, error } = await auth.caller.rpc("create_private_child_plan_invitation", {
    p_child_id: childId,
    p_collaborator_id: profile.id,
    p_permission: permission,
    p_can_review: canReview,
  });
  if (error) {
    const mapped = mapError(error);
    return res.status(mapped.status).json(mapped);
  }
  return res.status(201).json({ access: data, notice: "לא נשלח דוא״ל. המשתתף/ת יוכל/תוכל לאשר את השיתוף מתוך StepUp." });
});

router.delete("/private-plans/access/:accessId", async (req, res) => {
  const auth = await authenticate(req);
  if (!auth) return res.status(401).json({ error: "יש להתחבר מחדש." });
  if (!uuidPattern.test(req.params.accessId)) return res.status(400).json({ error: "מזהה שיתוף אינו תקין." });
  const { data, error } = await auth.caller.rpc("revoke_private_child_plan_access", { p_access_id: req.params.accessId });
  if (error || data !== true) return res.status(404).json({ error: "השיתוף לא נמצא או שכבר הוסר." });
  return res.json({ revoked: true });
});

router.get("/private-plans/invitations", async (req, res) => {
  const auth = await authenticate(req);
  if (!auth) return res.status(401).json({ error: "יש להתחבר מחדש." });
  try {
    const { data: invitations, error } = await auth.admin.from("private_child_plan_access")
      .select("id, child_id, permission, can_review, created_at, invited_by")
      .eq("collaborator_id", auth.user.id).eq("status", "pending")
      .order("created_at", { ascending: false });
    if (error) throw error;
    const childIds = [...new Set((invitations ?? []).map((row: any) => row.child_id))];
    const ownerIds = [...new Set((invitations ?? []).map((row: any) => row.invited_by))];
    const [{ data: children }, { data: profiles }] = await Promise.all([
      childIds.length ? auth.admin.from("children").select("id, name, therapist_id, organization_id").in("id", childIds) : Promise.resolve({ data: [] }),
      ownerIds.length ? auth.admin.from("profiles").select("id, full_name, profession").in("id", ownerIds) : Promise.resolve({ data: [] }),
    ]);
    const childrenById = new Map<string, any>((children ?? []).map((row: any) => [row.id, row]));
    const profilesById = new Map<string, any>((profiles ?? []).map((row: any) => [row.id, row]));
    return res.json({ invitations: (invitations ?? []).flatMap((invitation: any) => {
      const child = childrenById.get(invitation.child_id);
      if (!child || child.therapist_id !== invitation.invited_by || child.organization_id !== null) return [];
      return [{ ...invitation, child: { id: child.id, name: child.name }, inviter: profilesById.get(invitation.invited_by) ?? null }];
    }) });
  } catch {
    return res.status(503).json({ error: "לא ניתן לטעון הזמנות לתוכניות כרגע." });
  }
});

router.post("/private-plans/invitations/:accessId/accept", async (req, res) => {
  const auth = await authenticate(req);
  if (!auth) return res.status(401).json({ error: "יש להתחבר מחדש." });
  if (!uuidPattern.test(req.params.accessId)) return res.status(400).json({ error: "מזהה הזמנה אינו תקין." });
  const { data, error } = await auth.caller.rpc("accept_private_child_plan_invitation", {
    p_access_id: req.params.accessId,
  });
  if (error || data !== true) return res.status(404).json({ error: "ההזמנה אינה זמינה או שכבר טופלה." });
  return res.json({ accepted: true });
});

router.post("/private-plans/invitations/:accessId/decline", async (req, res) => {
  const auth = await authenticate(req);
  if (!auth) return res.status(401).json({ error: "יש להתחבר מחדש." });
  if (!uuidPattern.test(req.params.accessId)) return res.status(400).json({ error: "מזהה הזמנה אינו תקין." });
  const { data, error } = await auth.caller.rpc("decline_private_child_plan_invitation", {
    p_access_id: req.params.accessId,
  });
  if (error || data !== true) return res.status(404).json({ error: "ההזמנה אינה זמינה או שכבר טופלה." });
  return res.json({ declined: true });
});

router.get("/private-plans/shared", async (req, res) => {
  const auth = await authenticate(req);
  if (!auth) return res.status(401).json({ error: "יש להתחבר מחדש." });
  try {
    const { data: rows, error } = await auth.admin.from("private_child_plan_access")
      .select("id, child_id, plan_id, permission, can_review, status, invited_by, created_at, accepted_at, revoked_at, grant_source")
      .eq("collaborator_id", auth.user.id).in("status", ["pending", "accepted"])
      .order("created_at", { ascending: false });
    if (error) throw error;
    const sharedRows = (rows ?? []) as PrivatePlanAccessRow[];
    const childIds = [...new Set(sharedRows.map((row) => row.child_id))];
    const ownerIds = [...new Set(sharedRows.map((row) => row.invited_by).filter((id): id is string => Boolean(id)))];
    const [{ data: children }, { data: owners }] = await Promise.all([
      childIds.length ? auth.admin.from("children").select("id, name, therapist_id, organization_id").in("id", childIds) : Promise.resolve({ data: [] }),
      ownerIds.length ? auth.admin.from("profiles").select("id, full_name, profession").in("id", ownerIds) : Promise.resolve({ data: [] }),
    ]);
    const childRows = (children ?? []) as Array<{ id: string; name: string; therapist_id: string; organization_id: string | null }>;
    const ownerRows = (owners ?? []) as PrivatePlanProfileRow[];
    const childMap = new Map(childRows.map((child) => [child.id, child]));
    const ownerMap = new Map(ownerRows.map((owner) => [owner.id, owner]));
    const shares = [];
    for (const row of sharedRows) {
      const child = childMap.get(row.child_id);
      if (!child || child.organization_id !== null || child.therapist_id !== row.invited_by) continue;
      const [{ data: settings, error: settingsError }, { data: planScopes, error: planScopeError }] = row.status === "accepted"
        ? await Promise.all([
            auth.admin.from("private_child_educational_settings").select("school_year, setting_type")
              .eq("child_id", child.id).order("school_year", { ascending: false }),
            auth.admin.from("private_shared_plans").select("id, school_year, plan_type, period, status")
              .eq("child_id", child.id).neq("status", "archived"),
          ])
        : [{ data: [], error: null }, { data: [], error: null }];
      if (settingsError || planScopeError) throw settingsError ?? planScopeError;
      const settingRows = (settings ?? []) as PrivatePlanSettingRow[];
      const planScopeRows = ((planScopes ?? []) as PlanScopeRow[])
        .filter((plan) => !row.plan_id || plan.id === row.plan_id);
      const scopedPlan = row.plan_id
        ? planScopeRows.find((plan) => plan.id === row.plan_id) ?? null
        : null;
      if (row.plan_id && !scopedPlan) continue;
      const allowedYears = row.plan_id
        ? [scopedPlan?.school_year].filter((year): year is string => Boolean(year))
        : [
            ...settingRows.map((setting) => setting.school_year),
            ...planScopeRows.map((plan) => plan.school_year),
          ];
      shares.push({
        ...row,
        child: { id: child.id, name: child.name },
        inviter: ownerMap.get(row.invited_by) ?? null,
        sharedPlan: scopedPlan ? {
          id: scopedPlan.id,
          planType: scopedPlan.plan_type,
          schoolYear: scopedPlan.school_year,
          period: scopedPlan.period,
        } : null,
        schoolYears: [...new Set(allowedYears)].sort().reverse(),
      });
    }
    return res.json({ shares });
  } catch {
    return res.status(503).json({ error: "לא ניתן לטעון תוכניות משותפות כרגע." });
  }
});

router.get("/private-plans", async (req, res) => {
  const auth = await authenticate(req);
  const childId = typeof req.query.childId === "string" ? req.query.childId : "";
  const schoolYear = typeof req.query.schoolYear === "string" ? req.query.schoolYear.trim() : "";
  const requestedPlanId = typeof req.query.planId === "string" ? req.query.planId : "";
  if (!auth) return res.status(401).json({ error: "יש להתחבר מחדש." });
  if (!uuidPattern.test(childId) || !schoolYear || schoolYear.length > 30) {
    return res.status(400).json({ error: "יש לבחור ילד/ה ושנת לימודים תקינים." });
  }
  if (requestedPlanId && !uuidPattern.test(requestedPlanId)) {
    return res.status(400).json({ error: "מזהה תוכנית אינו תקין." });
  }
  try {
    const access = await childAccess(auth, childId, requestedPlanId || undefined);
    if (!access?.canRead) return res.status(404).json({ error: "אין גישה לתוכניות של הילד/ה הזה/ו." });
    const [{ data: settings, error: settingsError }, { data: plans, error: plansError }] = await Promise.all([
      auth.admin.from("private_child_educational_settings").select("school_year, setting_type, updated_at")
        .eq("child_id", childId).eq("school_year", schoolYear).maybeSingle(),
      auth.admin.from("private_shared_plans").select("*").eq("child_id", childId)
        .eq("school_year", schoolYear).neq("status", "archived")
        .order("period", { ascending: true }).order("created_at", { ascending: true }),
    ]);
    if (settingsError || plansError) throw settingsError ?? plansError;
    const planRows = ((plans ?? []) as PrivatePlanRow[])
      .filter((plan) => !requestedPlanId || plan.id === requestedPlanId);
    const grantRows = access.grants as PrivatePlanAccessRow[];
    const visiblePlans = planRows.filter((plan) => access.owner || grantRows.some((grant) =>
      grant.status === "accepted" && grant.collaborator_id === auth.user.id
        && (grant.plan_id === null || grant.plan_id === plan.id),
    ));
    if (requestedPlanId && !visiblePlans.some((plan) => plan.id === requestedPlanId)) {
      return res.status(404).json({ error: "התוכנית אינה זמינה או שהגישה אליה הוסרה." });
    }
    if (!access.owner && visiblePlans.length === 0) {
      return res.status(404).json({ error: "אין גישה לתוכניות של הילד/ה הזה/ו." });
    }
    const planIds = visiblePlans.map((plan) => plan.id);
    const lockedPlanIds = visiblePlans
      .filter((plan) => plan.status === "locked")
      .map((plan) => plan.id);
    const { data: lockSnapshots, error: lockSnapshotsError } = lockedPlanIds.length
      ? await auth.admin.from("private_shared_plan_versions")
          .select("plan_id, version, status").in("plan_id", lockedPlanIds)
      : { data: [], error: null };
    if (lockSnapshotsError) throw lockSnapshotsError;
    const snapshotRows = (lockSnapshots ?? []) as PrivatePlanLockSnapshotRow[];
    const previousStatusByVersion = new Map(
      snapshotRows.map((snapshot) => [`${snapshot.plan_id}:${snapshot.version}`, snapshot.status]),
    );
    const reviewStatusByPlanId = new Map(visiblePlans.map((plan) => {
      const status = plan.status === "locked"
        ? previousStatusByVersion.get(`${plan.id}:${plan.version - 1}`)
        : plan.status;
      return [plan.id, ["approved", "returned"].includes(status ?? "") ? status : null];
    }));
    const { data: contributionRows, error: contributionsError } = planIds.length
      ? await auth.admin.from("private_shared_plan_contributions")
          .select("plan_id, contributor_id, plan_version, updated_at").in("plan_id", planIds)
      : { data: [], error: null };
    const { data: reviewHistoryRows, error: reviewHistoryError } = planIds.length
      ? await auth.admin.from("private_shared_plan_review_history")
          .select("id, plan_id, decision, reviewer_id, reviewer_name, reviewer_profession, note, reviewed_at")
          .in("plan_id", planIds)
          .order("reviewed_at", { ascending: false })
          .order("id", { ascending: false })
      : { data: [], error: null };
    if (contributionsError || reviewHistoryError) throw contributionsError ?? reviewHistoryError;
    const contributorRows = (contributionRows ?? []) as PrivatePlanContributionRow[];
    const reviewRows = (reviewHistoryRows ?? []) as PrivatePlanReviewHistoryRow[];
    const contributors = [...new Set(contributorRows.map((row) => row.contributor_id))];
    const { data: allAcceptedTeam, error: teamError } = await auth.admin.from("private_child_plan_access")
      .select("collaborator_id, plan_id").eq("child_id", childId).eq("status", "accepted").eq("permission", "contributor");
    if (teamError) throw teamError;
    const acceptedTeam = ((allAcceptedTeam ?? []) as Array<{ collaborator_id: string; plan_id: string | null }>).filter((row) =>
      row.plan_id === null || planIds.includes(row.plan_id),
    );
    const teamIds = [...new Set([
      access.child.therapist_id,
      ...acceptedTeam.map((row) => row.collaborator_id),
    ])];
    const reviewerIds = visiblePlans
      .filter((plan) => reviewStatusByPlanId.get(plan.id) && plan.reviewed_by)
      .map((plan) => plan.reviewed_by);
    const profileIds = [...new Set([...contributors, ...teamIds, ...reviewerIds])];
    const { data: profiles, error: profilesError } = profileIds.length
      ? await auth.admin.from("profiles").select("id, full_name, profession").in("id", profileIds)
      : { data: [], error: null };
    if (profilesError) throw profilesError;
    const profileRows = (profiles ?? []) as PrivatePlanProfileRow[];
    const byId = new Map(profileRows.map((profile) => [profile.id, profile]));
    const grantForPlan = (planId: string) => grantRows.find((grant) =>
      grant.status === "accepted" && grant.collaborator_id === auth.user.id && grant.plan_id === planId,
    ) ?? grantRows.find((grant) =>
      grant.status === "accepted" && grant.collaborator_id === auth.user.id && grant.plan_id === null,
    ) ?? null;
    const selectedGrant = requestedPlanId ? grantForPlan(requestedPlanId) : access.grant;
    return res.json({
      child: { id: access.child.id, name: access.child.name },
      owner: access.owner,
      permission: access.owner ? "owner" : selectedGrant?.permission,
      canReview: access.owner ? false : selectedGrant?.can_review === true,
      canCreate: access.owner || grantRows.some((grant) =>
        grant.status === "accepted" && grant.collaborator_id === auth.user.id
          && grant.plan_id === null && grant.permission === "contributor",
      ),
      teamMembers: teamIds.map((id) => ({
        id,
        profile: byId.get(id) ?? null,
      })),
      setting: settings ?? null,
      plans: visiblePlans.map((plan) => {
        const planGrant = grantForPlan(plan.id);
        return ({
        ...plan,
        canEdit: (access.owner || planGrant?.permission === "contributor")
          && ["draft", "returned"].includes(plan.status)
          && plan.setting_type === settings?.setting_type,
        canManage: access.owner,
        canReview: !access.owner && planGrant?.permission === "contributor"
          && planGrant.can_review === true,
        reviewStatus: reviewStatusByPlanId.get(plan.id) ?? null,
        reviewer: reviewStatusByPlanId.get(plan.id) && plan.reviewed_by
          ? byId.get(plan.reviewed_by) ?? null
          : null,
        reviewHistory: reviewRows
          .filter((row) => row.plan_id === plan.id)
          .map((row) => ({
            ...row,
            reviewer: {
              id: row.reviewer_id,
              full_name: row.reviewer_name,
              profession: row.reviewer_profession,
            },
          })),
        contributors: contributorRows
          .filter((row) => row.plan_id === plan.id)
          .map((row) => ({ ...row, profile: byId.get(row.contributor_id) ?? null })),
      }); }),
    });
  } catch {
    return res.status(503).json({ error: "לא ניתן לטעון את התוכניות כרגע." });
  }
});

router.post("/private-plans", async (req, res) => {
  const auth = await authenticate(req);
  if (!auth) return res.status(401).json({ error: "יש להתחבר מחדש." });
  const body = req.body ?? {};
  const childId = typeof body.childId === "string" ? body.childId : "";
  const schoolYear = typeof body.schoolYear === "string" ? body.schoolYear.trim() : "";
  const settingType = body.settingType;
  const planType = body.planType;
  const period = body.period;
  const status = body.status;
  const expectedVersion = body.expectedVersion;
  const planId = body.planId == null ? null : body.planId;
  if (!uuidPattern.test(childId) || !schoolYear || schoolYear.length > 30
      || !isEducationalSettingType(settingType) || !validPlanType(planType)
      || !["beginning", "mid", "end"].includes(period)
      || !["draft", "submitted"].includes(status)
      || !Number.isInteger(expectedVersion) || expectedVersion < 0
      || (planId !== null && (typeof planId !== "string" || !uuidPattern.test(planId)))) {
    return res.status(400).json({ error: "פרטי התוכנית אינם תקינים." });
  }
  const contentResult = validatePrivateSharedPlanContent(planType, status, body.content);
  if (!contentResult.ok) return res.status(400).json({ error: contentResult.error });
  const { data, error } = await auth.caller.rpc("save_private_shared_plan", {
    p_child_id: childId,
    p_plan_id: planId,
    p_school_year: schoolYear,
    p_setting_type: settingType,
    p_period: period,
    p_plan_type: planType,
    p_content: contentResult.content,
    p_status: status,
    p_expected_version: expectedVersion,
  });
  if (error) {
    const mapped = mapError(error);
    return res.status(mapped.status).json(mapped);
  }
  return res.json({ plan: Array.isArray(data) ? data[0] : data });
});

router.post("/private-plans/:planId/review", async (req, res) => {
  const auth = await authenticate(req);
  if (!auth) return res.status(401).json({ error: "יש להתחבר מחדש." });
  const decision = req.body?.decision;
  const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
  if (!uuidPattern.test(req.params.planId) || !["approve", "return"].includes(decision)
      || note.length > 2000 || (decision === "return" && !note)) {
    return res.status(400).json({ error: "בהחזרה לתיקון יש לצרף הערה קצרה." });
  }
  const { data, error } = await auth.caller.rpc("review_private_shared_plan", {
    p_plan_id: req.params.planId,
    p_decision: decision,
    p_note: note,
  });
  if (error) {
    const mapped = mapError(error);
    return res.status(mapped.status).json(mapped);
  }
  return res.json({ plan: Array.isArray(data) ? data[0] : data });
});

router.post("/private-plans/:planId/lock", async (req, res) => {
  const auth = await authenticate(req);
  if (!auth) return res.status(401).json({ error: "יש להתחבר מחדש." });
  if (!uuidPattern.test(req.params.planId)) return res.status(400).json({ error: "מזהה תוכנית אינו תקין." });
  const { data, error } = await auth.caller.rpc("lock_private_shared_plan", { p_plan_id: req.params.planId });
  if (error || data !== true) return res.status(404).json({ error: "לא ניתן לנעול את התוכנית או שאין הרשאה." });
  return res.json({ locked: true });
});

router.delete("/private-plans/:planId", async (req, res) => {
  const auth = await authenticate(req);
  if (!auth) return res.status(401).json({ error: "יש להתחבר מחדש." });
  if (!uuidPattern.test(req.params.planId)) return res.status(400).json({ error: "מזהה תוכנית אינו תקין." });
  const { data, error } = await auth.caller.rpc("delete_private_shared_plan", { p_plan_id: req.params.planId });
  if (error || data !== true) return res.status(404).json({ error: "לא ניתן למחוק את התוכנית או שאין הרשאה." });
  return res.json({ deleted: true });
});

router.get("/private-plans/:planId/docx", async (req, res) => {
  const auth = await authenticate(req);
  if (!auth) return res.status(401).json({ error: "יש להתחבר מחדש." });
  if (!uuidPattern.test(req.params.planId)) return res.status(400).json({ error: "מזהה תוכנית אינו תקין." });
  try {
    const loaded = await loadPlanForAuthorizedUser(auth, req.params.planId);
    if (!loaded) return res.status(404).json({ error: "התוכנית אינה זמינה או שהגישה אליה הוסרה." });
    const { plan, access } = loaded;
    const [{ data: contributionRows }, { data: acceptedTeam }] = await Promise.all([
      auth.admin.from("private_shared_plan_contributions").select("contributor_id").eq("plan_id", plan.id),
      auth.admin.from("private_child_plan_access").select("collaborator_id, plan_id")
        .eq("child_id", plan.child_id).eq("status", "accepted").eq("permission", "contributor"),
    ]);
    const contributorIds = [...new Set((contributionRows ?? []).map((row: any) => row.contributor_id))];
    const scopedTeamRows = (acceptedTeam ?? []) as Array<{ collaborator_id: string; plan_id: string | null }>;
    const teamIds = [...new Set([
      access.child.therapist_id,
      ...scopedTeamRows
        .filter((row) => row.plan_id === null || row.plan_id === plan.id)
        .map((row) => row.collaborator_id),
    ])];
    const shouldIncludeReview = ["approved", "returned"].includes(plan.status) && Boolean(plan.reviewed_by);
    const profileIds = [...new Set([
      ...contributorIds,
      ...teamIds,
      ...(shouldIncludeReview ? [plan.reviewed_by] : []),
    ])];
    const { data: profiles } = profileIds.length
      ? await auth.admin.from("profiles").select("id, full_name, profession").in("id", profileIds)
      : { data: [] };
    const profileMap = new Map((profiles ?? []).map((profile: any) => [profile.id, profile]));
    const contributors = contributorIds.map((id) => profileMap.get(id)).filter(Boolean);
    const reviewer: any = shouldIncludeReview ? profileMap.get(plan.reviewed_by) : null;
    const buffer = await buildPrivateSharedPlanDocx({
      planType: plan.plan_type,
      childName: access.child.name,
      schoolYear: plan.school_year,
      settingLabel: getEducationalSetting(plan.setting_type)?.label ?? "לא צוינה מסגרת",
      period: plan.period,
      status: plan.status,
      version: plan.version,
      content: plan.content as PlanDocumentContent,
      contributors: contributors.map((profile: any) => ({
        name: profile.full_name ?? "איש/אשת צוות",
        profession: profile.profession,
      })),
      reviewer: reviewer ? {
        name: reviewer.full_name ?? "איש/אשת צוות",
        profession: reviewer.profession,
      } : null,
      reviewedAt: shouldIncludeReview ? plan.reviewed_at : null,
      reviewNote: plan.review_note,
      teamMembers: teamIds.map((id) => {
        const profile: any = profileMap.get(id);
        return { id, name: profile?.full_name ?? profile?.profession ?? "איש/אשת צוות" };
      }),
    });
    const filename = `StepUp-${plan.plan_type}-${plan.school_year}-v${plan.version}.docx`;
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
    return res.send(buffer);
  } catch {
    return res.status(503).json({ error: "לא ניתן להפיק את קובץ Word כרגע." });
  }
});

export default router;
