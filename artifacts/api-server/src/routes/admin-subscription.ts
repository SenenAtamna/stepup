/**
 * Admin-only subscription management.
 *
 * POST /api/admin/update-subscription
 *   Updates a therapist's subscription_status in profiles AND syncs the
 *   Supabase Auth ban flag so that ALL Supabase direct-access is blocked for
 *   expired/cancelled users — not just API routes.
 *
 *   When a user's status is set to 'expired' or 'cancelled' their auth user
 *   record is banned via `auth.admin.updateUserById({ ban_duration })`.
 *   Supabase rejects every PostgREST / Storage / Auth API call from a banned
 *   user, even if their JWT has not yet expired. Admins and payment_exempt
 *   users are never banned.
 *
 * POST /api/admin/sync-blocked-users
 *   One-shot endpoint: syncs the ban flag for every therapist whose current
 *   profile status is expired/cancelled (catches users that were blocked before
 *   this feature was deployed). Safe to call multiple times.
 */
import { Router, type IRouter } from "express";
import { createClient } from "@supabase/supabase-js";
import { isSubscriptionBlocked, isSubscriptionExpired } from "../lib/subscription";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";
import {
  isAllowedPaymentMethod,
  isAllowedPaymentStatus,
  isAllowedMultiPatientUpgradePlan,
  isAllowedMultiPatientUpgradeRequestStatus,
} from "../lib/admin-catalog";
import {
  normalizeLegacyTrialProfilesWithIds,
  parseLegacyTrialProfileIds,
  previewLegacyTrialProfilesPage,
} from "../lib/invite-user";
import { respondInternalError } from "../lib/http-errors";
import { safeErrorType } from "../lib/safe-structured-logging";

const router: IRouter = Router();

type UpgradeRequestStatus = "pending" | "approved" | "rejected" | "resolved";

type UpgradeRequestDecision = {
  id: string;
  request_id: string;
  acted_by: string | null;
  acted_by_name: string | null;
  acted_at: string;
  prior_status: UpgradeRequestStatus;
  new_status: UpgradeRequestStatus;
  admin_notes: string | null;
};

type LegacyTrialCleanupAuditDetails = {
  profile_ids?: unknown;
  changed_profile_ids?: unknown;
  changed_count?: unknown;
  executed_at?: unknown;
};

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function normalizeLegacyTrialCleanupHistory(rows: Array<{
  id?: string | null;
  details?: unknown;
  created_at?: string | null;
}>) {
  return rows.map((row) => {
    const details =
      row.details && typeof row.details === "object"
        ? row.details as LegacyTrialCleanupAuditDetails
        : {};
    const profileIds = stringArray(details.profile_ids);
    const changedProfileIds = stringArray(details.changed_profile_ids);
    const changedCount =
      typeof details.changed_count === "number" && Number.isFinite(details.changed_count)
        ? details.changed_count
        : changedProfileIds.length;

    return {
      id: row.id ?? null,
      profile_ids: profileIds,
      changed_profile_ids: changedProfileIds,
      changed_count: changedCount,
      executed_at:
        typeof details.executed_at === "string"
          ? details.executed_at
          : row.created_at ?? null,
    };
  });
}

function authClients(authHeader: string) {
  return {
    adminClient: makeAdminClient(),
    callerClient: makeCallerClient(authHeader),
  };
}

async function getCaller(
  callerClient: ReturnType<typeof makeCallerClient>,
) {
  const {
    data: { user },
    error,
  } = await callerClient.auth.getUser();
  if (error || !user) return null;
  return user;
}

async function isAdmin(
  adminClient: ReturnType<typeof makeAdminClient>,
  userId: string,
) {
  const { data, error } = await adminClient
    .from("profiles")
    .select("is_admin")
    .eq("id", userId)
    .maybeSingle();
  return !error && Boolean(data?.is_admin);
}

function upgradeRequestStatusLabel(status: UpgradeRequestStatus) {
  return status;
}

async function loadUpgradeRequestDecisions(
  adminClient: ReturnType<typeof makeAdminClient>,
  requestIds: string[],
) {
  const decisionsByRequestId = new Map<string, UpgradeRequestDecision[]>();
  if (!requestIds.length) return decisionsByRequestId;

  const { data, error } = await adminClient
    .from("multi_patient_upgrade_request_decision_history")
    .select(
      "id, request_id, acted_by, acted_by_name, acted_at, prior_status, new_status, admin_notes",
    )
    .in("request_id", requestIds)
    .order("acted_at", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw error;

  for (const decision of (data ?? []) as UpgradeRequestDecision[]) {
    const requestDecisions = decisionsByRequestId.get(decision.request_id) ?? [];
    requestDecisions.push(decision);
    decisionsByRequestId.set(decision.request_id, requestDecisions);
  }

  return decisionsByRequestId;
}

// ── Ban duration (effectively permanent; far future so it survives token TTL) ──
// Supabase supports "Xh", "Xm" etc. Using a very large window makes it durable
// across re-logins. "none" removes the ban.
const BAN_DURATION_BLOCKED = "876000h"; // 100 years
const BAN_DURATION_CLEAR = "none";

function makeAdminClient() {
  const url = process.env.VITE_SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!url || !key) throw new Error("missing supabase env");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function makeCallerClient(authHeader: string) {
  const url = process.env.VITE_SUPABASE_URL ?? "";
  const anon = process.env.VITE_SUPABASE_ANON_KEY ?? "";
  return createClient(url, anon, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Returns true when profile fields indicate the user should be auth-banned.
 * Mirrors isSubscriptionBlocked but also considers payment_exempt/is_admin.
 */
function shouldBan(profile: {
  subscription_status?: string | null;
  payment_exempt?: boolean | null;
  is_admin?: boolean | null;
  subscription_expires_at?: string | null;
}) {
  return isSubscriptionBlocked(profile);
}

export function addCalendarMonths(value: string | null | undefined, months: number): string {
  const base =
    value && !isSubscriptionExpired(value)
      ? /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? new Date(`${value}T12:00:00.000Z`)
        : new Date(value)
      : new Date();
  const safeBase = Number.isNaN(base.getTime()) ? new Date() : base;
  const originalDay = safeBase.getUTCDate();
  const result = new Date(safeBase);
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(originalDay, lastDay));
  return result.toISOString();
}

export function requiresPaymentConfirmation(
  extensionMonths: number | null,
  paymentExempt: boolean,
  paymentStatus: string,
): boolean {
  return Boolean(extensionMonths) && !paymentExempt && paymentStatus !== "paid";
}

/**
 * Apply or remove the Supabase Auth ban for a single user.
 */
async function syncAuthBan(
  adminClient: ReturnType<typeof makeAdminClient>,
  userId: string,
  banIt: boolean,
): Promise<void> {
  const { error } = await adminClient.auth.admin.updateUserById(userId, {
    ban_duration: banIt ? BAN_DURATION_BLOCKED : BAN_DURATION_CLEAR,
  });
  if (error) {
    console.error(`[admin-subscription] syncAuthBan(${userId}, ${banIt}) failed:`, error.message);
    throw error;
  }
}

// ── POST /api/admin/update-subscription ──────────────────────────────────────
router.post("/admin/update-subscription", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });

    const adminClient = makeAdminClient();
    const callerClient = makeCallerClient(authHeader);

    // Identify caller
    const { data: { user: caller } } = await callerClient.auth.getUser();
    if (!caller) return res.status(401).json({ error: "Invalid session" });

    // Verify caller is a DB-backed admin (not user_metadata)
    const { data: callerProfile } = await adminClient
      .from("profiles")
      .select("is_admin")
      .eq("id", caller.id)
      .maybeSingle();
    if (!callerProfile?.is_admin) {
      return res.status(403).json({ error: "הפעולה מותרת למנהלים בלבד" });
    }

    const { user_id, subscription_status, subscription_expires_at, extend_months, payment_exempt,
      payment_exempt_reason, payment_exempt_until, is_admin: targetIsAdmin,
      payment_method, payment_status, payment_notes } = req.body || {};

    if (!user_id || typeof user_id !== "string") {
      return res.status(400).json({ error: "user_id required" });
    }
    const ALLOWED_STATUSES = ["free", "active", "expired", "cancelled"];
    if (!ALLOWED_STATUSES.includes(subscription_status)) {
      return res.status(400).json({ error: "Invalid subscription_status" });
    }
    const parsedExtensionMonths =
      extend_months === undefined || extend_months === null || extend_months === ""
        ? null
        : Number(extend_months);
    if (
      parsedExtensionMonths !== null &&
      (!Number.isInteger(parsedExtensionMonths) || parsedExtensionMonths < 1 || parsedExtensionMonths > 36)
    ) {
      return res.status(400).json({ error: "יש להזין מספר חודשים בין 1 ל-36" });
    }

    // Fetch target profile to check exemptions (and keep old values for rollback)
    const { data: targetProfile, error: profileFetchError } = await adminClient
      .from("profiles")
      .select(
        "id, is_admin, payment_exempt, subscription_status, subscription_expires_at, payment_exempt_reason, payment_exempt_until, payment_method, payment_status, payment_notes",
      )
      .eq("id", user_id)
      .maybeSingle();

    if (profileFetchError || !targetProfile) {
      return res.status(404).json({ error: "User not found" });
    }

    const nextSubscriptionStatus = parsedExtensionMonths ? "active" : subscription_status;
    const nextExpiry = parsedExtensionMonths
      ? addCalendarMonths(targetProfile.subscription_expires_at, parsedExtensionMonths)
      : subscription_expires_at || null;
    const nextPaymentExempt = payment_exempt ?? Boolean(targetProfile.payment_exempt);
    const nextTargetIsAdmin = targetIsAdmin ?? Boolean(targetProfile.is_admin);

    // Compute effective ban state using the NEW values
    const effectiveProfile = {
      subscription_status: nextSubscriptionStatus,
      subscription_expires_at: nextExpiry,
      payment_exempt: nextPaymentExempt,
      is_admin: nextTargetIsAdmin,
    };
    const ban = shouldBan(effectiveProfile);
    const syncBan = user_id !== caller.id; // never ban the calling admin

    // ── Ordered, compensating profile+ban transition ─────────────────────────
    // Supabase has no cross-service transaction (profiles table + Auth admin),
    // so we order operations to always FAIL CLOSED and compensate on partial
    // failure:
    //   • Blocking (ban): apply the auth ban FIRST. If the profile update then
    //     fails, roll the ban back (best effort) and report the error — the
    //     user is never left "active in profile but banned" silently, and
    //     never "expired in profile but unbanned".
    //   • Unblocking (unban): update the profile FIRST, then remove the ban.
    //     If the unban fails, roll the profile back to its old values (best
    //     effort) — the user stays consistently blocked rather than being
    //     marked active while still banned.
    if (
      payment_method !== undefined &&
      payment_method !== null &&
      payment_method !== "" &&
      !isAllowedPaymentMethod(String(payment_method))
    ) {
      return res.status(400).json({ error: "אופן תשלום לא תקין" });
    }
    if (
      payment_status !== undefined &&
      payment_status !== null &&
      !isAllowedPaymentStatus(String(payment_status))
    ) {
      return res.status(400).json({ error: "סטטוס תשלום לא תקין" });
    }

    const nextPaymentMethod =
      payment_method === "" || payment_method == null
        ? null
        : payment_method !== undefined
          ? payment_method
          : targetProfile.payment_method;
    const nextPaymentStatus =
      payment_status && isAllowedPaymentStatus(String(payment_status))
        ? payment_status
        : targetProfile.payment_status ?? "unpaid";
    if (requiresPaymentConfirmation(parsedExtensionMonths, nextPaymentExempt, nextPaymentStatus)) {
      return res.status(400).json({
        error: "יש לסמן תשלום שהתקבל לפני הארכת הגישה",
        code: "payment_confirmation_required",
      });
    }

    const newProfileValues = {
      subscription_status: nextSubscriptionStatus,
      subscription_expires_at: nextExpiry,
      payment_exempt: nextPaymentExempt,
      payment_exempt_reason: payment_exempt_reason || null,
      payment_exempt_until: payment_exempt_until || null,
      payment_method: nextPaymentMethod,
      payment_status: nextPaymentStatus,
      payment_notes: payment_notes || null,
      is_admin: nextTargetIsAdmin,
    };
    const oldProfileValues = {
      subscription_status: targetProfile.subscription_status,
      subscription_expires_at: targetProfile.subscription_expires_at,
      payment_exempt: targetProfile.payment_exempt,
      payment_exempt_reason: targetProfile.payment_exempt_reason,
      payment_exempt_until: targetProfile.payment_exempt_until,
      payment_method: targetProfile.payment_method,
      payment_status: targetProfile.payment_status,
      payment_notes: targetProfile.payment_notes,
      is_admin: targetProfile.is_admin,
    };

    if (ban && syncBan) {
      // Ban first — fail before touching the profile if the ban cannot be applied.
      try {
        await syncAuthBan(adminClient, user_id, true);
      } catch (banErr: any) {
        req.log?.error({ code: "auth_ban_failed", err: safeErrorType(banErr) }, "Auth ban sync failed");
        return res.status(502).json({
          error: "חסימת המשתמש נכשלה — הסטטוס לא עודכן",
          code: "auth_ban_failed",
        });
      }
    }

    // Update profile
    const { error: updateError } = await adminClient
      .from("profiles")
      .update(newProfileValues)
      .eq("id", user_id);

    if (updateError) {
      // Compensate: if we just banned the user, remove the ban so state stays
      // consistent with the (unchanged) profile.
      if (ban && syncBan) {
        try {
          await syncAuthBan(adminClient, user_id, false);
        } catch (rollbackErr: any) {
          console.error(
            `[admin-subscription] ban rollback failed for ${user_id}:`,
            rollbackErr?.message,
          );
        }
      }
      if (isDbConnectionError(updateError)) {
        return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      }
      return respondInternalError(req, res, updateError);
    }

    if (!ban && syncBan) {
      // Unban after the profile update. On failure, roll the profile back so
      // the user is not marked active while still auth-banned.
      try {
        await syncAuthBan(adminClient, user_id, false);
      } catch (unbanErr: any) {
        req.log?.error({ code: "auth_unban_failed", err: safeErrorType(unbanErr) }, "Auth unban sync failed");
        const { error: rollbackError } = await adminClient
          .from("profiles")
          .update(oldProfileValues)
          .eq("id", user_id);
        if (rollbackError) {
          console.error(
            `[admin-subscription] profile rollback failed for ${user_id}:`,
            rollbackError.message,
          );
        }
        return res.status(502).json({
          error: "שחרור החסימה נכשל — הסטטוס לא עודכן",
          code: "auth_unban_failed",
        });
      }
    }

    // The profile transition and billing history are not one Supabase
    // transaction. Treat a history failure as a failed update and compensate
    // the profile/auth state instead of telling the admin payment was saved
    // when the audit trail was not.
    const { error: billingError } = await adminClient.from("billing_history").insert({
      therapist_id: user_id,
      action_type: "subscription_change",
      old_value: targetProfile.subscription_status ?? null,
      new_value: nextSubscriptionStatus,
      notes: [
        nextPaymentExempt ? `פטור: ${payment_exempt_reason ?? ""}` : "",
        nextPaymentMethod ? `תשלום: ${nextPaymentMethod}` : "",
        parsedExtensionMonths ? `הארכה: ${parsedExtensionMonths} חודשים` : "",
        payment_notes || "",
      ].filter(Boolean).join(" | ") || undefined,
    });
    if (billingError) {
      console.error("[admin-subscription] billing_history insert failed; rolling back:", billingError.message);
      const { error: profileRollbackError } = await adminClient
        .from("profiles")
        .update(oldProfileValues)
        .eq("id", user_id);
      if (profileRollbackError) {
        console.error("[admin-subscription] billing rollback failed:", profileRollbackError.message);
      }
      if (syncBan) {
        try {
          await syncAuthBan(adminClient, user_id, shouldBan(oldProfileValues));
        } catch (authRollbackError: any) {
          console.error("[admin-subscription] auth rollback failed:", authRollbackError?.message);
        }
      }
      if (isDbConnectionError(billingError)) {
        return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      }
      return res.status(500).json({
        error: "שמירת היסטוריית החיוב נכשלה — השינויים בוטלו",
        code: "billing_history_failed",
      });
    }

    return res.status(200).json({
      success: true,
      user_id,
      subscription_status: nextSubscriptionStatus,
      subscription_expires_at: nextExpiry,
      auth_banned: ban,
    });
  } catch (err: any) {
    console.error("[admin-subscription] update-subscription error:", err);
    if (isDbConnectionError(err)) {
      return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
    }
    return respondInternalError(req, res, err, "שגיאה בלתי צפויה");
  }
});

/**
 * POST /api/upgrade-requests
 *
 * Therapists use this endpoint to create and view their multi-patient upgrade
 * request. The server, rather than the browser, captures the current
 * entitlement so the audit record cannot be forged.
 */
router.post("/upgrade-requests", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });

    const { adminClient, callerClient } = authClients(authHeader);
    const caller = await getCaller(callerClient);
    if (!caller) return res.status(401).json({ error: "Invalid session" });

    const action = req.body?.action || "list";
    if (action === "list") {
      const { data, error } = await adminClient
        .from("multi_patient_upgrade_requests")
        .select("*")
        .eq("therapist_id", caller.id)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return res.status(200).json({ requests: data ?? [] });
    }

    if (action !== "create") {
      return res.status(400).json({ error: "פעולה לא מוכרת" });
    }

    const plan = typeof req.body?.plan === "string" ? req.body.plan : "";
    if (!isAllowedMultiPatientUpgradePlan(plan)) {
      return res.status(400).json({ error: "יש לבחור מסלול חודשי או שנתי" });
    }

    const { data: existing, error: existingError } = await adminClient
      .from("multi_patient_upgrade_requests")
      .select("*")
      .eq("therapist_id", caller.id)
      .eq("status", "pending")
      .maybeSingle();
    if (existingError) throw existingError;
    if (existing) {
      return res.status(409).json({
        error: "כבר קיימת בקשה ממתינה",
        request: existing,
        code: "pending_request_exists",
      });
    }

    const { data: profile, error: profileError } = await adminClient
      .from("profiles")
      .select(
        "subscription_status, subscription_expires_at, payment_exempt, is_admin, payment_status",
      )
      .eq("id", caller.id)
      .maybeSingle();
    if (profileError || !profile) {
      return res.status(404).json({ error: "פרופיל המטפל לא נמצא" });
    }

    const { data: request, error } = await adminClient
      .from("multi_patient_upgrade_requests")
      .insert({
        therapist_id: caller.id,
        plan,
        status: "pending",
        current_subscription_status: profile.subscription_status ?? "free",
        current_subscription_expires_at: profile.subscription_expires_at ?? null,
        current_payment_exempt: Boolean(profile.payment_exempt),
        current_is_admin: Boolean(profile.is_admin),
        current_payment_status: profile.payment_status ?? "unpaid",
      })
      .select("*")
      .single();
    if (error) throw error;

    return res.status(201).json({ request });
  } catch (err: any) {
    console.error("[upgrade-requests] create/list error:", err);
    if (isDbConnectionError(err)) {
      return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
    }
    if (err?.code === "23505") {
      return res.status(409).json({
        error: "כבר קיימת בקשה ממתינה",
        code: "pending_request_exists",
      });
    }
    return respondInternalError(req, res, err, "שגיאה בטעינת בקשות ההרחבה");
  }
});

/**
 * POST /api/admin/multi-patient-upgrade-requests
 *
 * Admins can list the queue and move a request through pending → approved or
 * rejected → resolved. Approval only records the decision; activation remains
 * the existing manual subscription operation.
 */
router.post("/admin/multi-patient-upgrade-requests", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });

    const { adminClient, callerClient } = authClients(authHeader);
    const caller = await getCaller(callerClient);
    if (!caller) return res.status(401).json({ error: "Invalid session" });
    if (!(await isAdmin(adminClient, caller.id))) {
      return res.status(403).json({ error: "הפעולה מותרת למנהלים בלבד" });
    }

    const action = req.body?.action || "list";
    if (action === "list") {
      const { data: requests, error } = await adminClient
        .from("multi_patient_upgrade_requests")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;

      const ids = [...new Set((requests ?? []).map((request) => request.therapist_id))];
      const { data: profiles, error: profilesError } = ids.length
        ? await adminClient
            .from("profiles")
            .select("id, full_name, profession")
            .in("id", ids)
        : { data: [], error: null };
      if (profilesError) throw profilesError;

      const profileById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
      const decisionsByRequestId = await loadUpgradeRequestDecisions(
        adminClient,
        (requests ?? []).map((request) => request.id),
      );
      return res.status(200).json({
        requests: (requests ?? []).map((request) => ({
          ...request,
          therapist_name: profileById.get(request.therapist_id)?.full_name ?? "מטפל/ת ללא שם",
          therapist_profession: profileById.get(request.therapist_id)?.profession ?? "",
          decision_history: decisionsByRequestId.get(request.id) ?? [],
        })),
      });
    }

    if (action !== "update") {
      return res.status(400).json({ error: "פעולה לא מוכרת" });
    }

    const requestId = typeof req.body?.id === "string" ? req.body.id : "";
    const status = typeof req.body?.status === "string" ? req.body.status : "";
    if (!requestId || !isAllowedMultiPatientUpgradeRequestStatus(status)) {
      return res.status(400).json({ error: "בקשה או סטטוס אינם תקינים" });
    }

    const { data: request, error: requestError } = await adminClient
      .from("multi_patient_upgrade_requests")
      .select("id, status")
      .eq("id", requestId)
      .maybeSingle();
    if (requestError) throw requestError;
    if (!request) return res.status(404).json({ error: "הבקשה לא נמצאה" });

    const currentStatus = request.status as UpgradeRequestStatus;
    const validTransition =
      (currentStatus === "pending" && (status === "approved" || status === "rejected")) ||
      ((currentStatus === "approved" || currentStatus === "rejected") && status === "resolved");
    if (!validTransition) {
      return res.status(409).json({ error: `לא ניתן לשנות מסטטוס ${upgradeRequestStatusLabel(currentStatus)}` });
    }

    const notes =
      typeof req.body?.admin_notes === "string"
        ? req.body.admin_notes.trim().slice(0, 2000)
        : null;
    const { data: updated, error: updateError } = await adminClient.rpc(
      "admin_update_multi_patient_upgrade_request",
      {
        p_request_id: requestId,
        p_expected_status: currentStatus,
        p_new_status: status,
        p_admin_notes: notes,
        p_reviewed_by: caller.id,
      },
    );
    if (updateError) throw updateError;

    const mutation = Array.isArray(updated) ? updated[0] : updated;
    if (!mutation || mutation.outcome === "not_found") {
      return res.status(404).json({ error: "הבקשה לא נמצאה" });
    }
    if (mutation.outcome === "conflict") {
      return res.status(409).json({ error: "הבקשה עודכנה על ידי מנהל אחר. רעננו את הרשימה." });
    }

    const { data: updatedRequest, error: updatedRequestError } = await adminClient
      .from("multi_patient_upgrade_requests")
      .select("*")
      .eq("id", requestId)
      .single();
    if (updatedRequestError) throw updatedRequestError;

    const decisionsByRequestId = await loadUpgradeRequestDecisions(adminClient, [requestId]);
    return res.status(200).json({
      request: {
        ...updatedRequest,
        decision_history: decisionsByRequestId.get(requestId) ?? [],
      },
    });
  } catch (err: any) {
    console.error("[admin/upgrade-requests] error:", err);
    if (isDbConnectionError(err)) {
      return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
    }
    return respondInternalError(req, res, err, "שגיאה בניהול בקשת ההרחבה");
  }
});

// ── POST /api/admin/sync-blocked-users ───────────────────────────────────────
// Syncs auth ban flags for ALL therapists to match their current profile status.
// Idempotent; safe to call multiple times. Called once on startup by index.ts
// and also available as an admin-triggered REST endpoint.
router.post("/admin/sync-blocked-users", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });

    const adminClient = makeAdminClient();
    const callerClient = makeCallerClient(authHeader);

    const { data: { user: caller } } = await callerClient.auth.getUser();
    if (!caller) return res.status(401).json({ error: "Invalid session" });

    const { data: callerProfile } = await adminClient
      .from("profiles")
      .select("is_admin")
      .eq("id", caller.id)
      .maybeSingle();
    if (!callerProfile?.is_admin) {
      return res.status(403).json({ error: "הפעולה מותרת למנהלים בלבד" });
    }

    await runSyncAllProfiles(adminClient);
    return res.status(200).json({ success: true });
  } catch (err: any) {
    console.error("[admin-subscription] sync-blocked-users error:", err);
    return respondInternalError(req, res, err, "שגיאה בסנכרון");
  }
});

/**
 * POST /api/admin/legacy-trial-migration
 *
 * action=preview:
 *   Reads the explicitly supplied scope, or the configured environment scope.
 *   With no scope it lists current trial candidates for operator review only.
 *
 * action=execute:
 *   Updates only profile_ids from the request, or the non-empty
 *   LEGACY_TRIAL_PROFILE_IDS environment variable. An empty scope is rejected
 *   rather than being interpreted as "all trial profiles".
 */
router.post("/admin/legacy-trial-migration", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });

    const adminClient = makeAdminClient();
    const callerClient = makeCallerClient(authHeader);
    const { data: { user: caller } } = await callerClient.auth.getUser();
    if (!caller) return res.status(401).json({ error: "Invalid session" });

    const { data: callerProfile } = await adminClient
      .from("profiles")
      .select("is_admin")
      .eq("id", caller.id)
      .maybeSingle();
    if (!callerProfile?.is_admin) {
      return res.status(403).json({ error: "הפעולה מותרת למנהלים בלבד" });
    }

    const action = req.body?.action || "preview";
    if (action === "history") {
      const { data: auditRows, error: auditError } = await adminClient
        .from("audit_log")
        .select("id, details, created_at")
        .eq("action", "legacy_trial_migration")
        .order("created_at", { ascending: false })
        .limit(100);
      if (auditError) throw auditError;

      return res.status(200).set("Cache-Control", "no-store").json({
        action: "history",
        runs: normalizeLegacyTrialCleanupHistory(auditRows ?? []),
      });
    }

    const hasRequestScope = Object.prototype.hasOwnProperty.call(req.body ?? {}, "profile_ids");
    let scopedProfileIds: string[];
    let scopeSource: "request" | "environment" | "trial_candidates";

    if (hasRequestScope) {
      if (!Array.isArray(req.body.profile_ids) || req.body.profile_ids.some(
        (id: unknown) => typeof id !== "string",
      )) {
        return res.status(400).json({
          error: "יש להעביר רשימת מזהי פרופילים תקינה",
          code: "invalid_legacy_trial_scope",
        });
      }
      scopedProfileIds = parseLegacyTrialProfileIds(req.body.profile_ids.join(","));
      scopeSource = "request";
    } else {
      scopedProfileIds = parseLegacyTrialProfileIds(process.env["LEGACY_TRIAL_PROFILE_IDS"]);
      scopeSource = "environment";
    }

    if (action === "preview") {
      const rawPage = req.body?.page ?? 1;
      const rawPageSize = req.body?.page_size ?? 50;
      const page = Number(rawPage);
      const pageSize = Number(rawPageSize);
      if (
        !Number.isInteger(page) ||
        page < 1 ||
        !Number.isInteger(pageSize) ||
        pageSize < 1 ||
        pageSize > 500
      ) {
        return res.status(400).json({
          error: "מספר העמוד או גודל העמוד אינם תקינים",
          code: "invalid_legacy_trial_pagination",
        });
      }

      const profileIdSearch =
        typeof req.body?.profile_id_search === "string"
          ? req.body.profile_id_search.trim().slice(0, 100)
          : undefined;
      const paymentStatusValue = req.body?.payment_status ?? req.body?.payment_status_filter;
      const paymentStatus =
        typeof paymentStatusValue === "string"
          ? paymentStatusValue.trim().slice(0, 100)
          : undefined;
      const paymentMethodValue = req.body?.payment_method ?? req.body?.payment_method_filter;
      const paymentMethod =
        typeof paymentMethodValue === "string"
          ? paymentMethodValue.trim().slice(0, 100)
          : undefined;
      const expirationFilter = req.body?.expiration_filter ?? "all";
      if (!["all", "expired", "active", "none"].includes(expirationFilter)) {
        return res.status(400).json({
          error: "מסנן תוקף אינו תקין",
          code: "invalid_legacy_trial_expiration_filter",
        });
      }

      const preview = hasRequestScope && scopedProfileIds.length === 0
        ? {
            profiles: [],
            totalCount: 0,
            scopeCount: 0,
            page,
            pageSize,
          }
        : await previewLegacyTrialProfilesPage(adminClient, scopedProfileIds, {
            page,
            pageSize,
            profileIdSearch,
            paymentStatus,
            paymentMethod,
            expirationFilter,
          });

      const profileIds = preview.profiles.map((profile) => profile.id);
      return res.status(200).json({
        action: "preview",
        scope_source: scopedProfileIds.length
          ? scopeSource
          : hasRequestScope
            ? "request"
            : "trial_candidates",
        profile_ids: profileIds,
        profiles: preview.profiles,
        count: preview.totalCount,
        total_count: preview.totalCount,
        scope_count: preview.scopeCount,
        page: preview.page,
        page_size: preview.pageSize,
        page_count: Math.max(1, Math.ceil(preview.totalCount / preview.pageSize)),
        warning: scopedProfileIds.length
          ? undefined
          : "התצוגה אינה טווח ביצוע; יש להעביר מזהים מפורשים או להגדיר LEGACY_TRIAL_PROFILE_IDS לפני ביצוע",
      });
    }

    if (action !== "execute") {
      return res.status(400).json({
        error: "פעולה לא מוכרת",
        code: "invalid_legacy_trial_migration_action",
      });
    }

    if (scopedProfileIds.length === 0) {
      return res.status(400).json({
        error: "ביצוע מחייב רשימת מזהי פרופילים מפורשת או LEGACY_TRIAL_PROFILE_IDS לא ריק",
        code: "legacy_trial_scope_required",
      });
    }

    const changedProfileIds = await normalizeLegacyTrialProfilesWithIds(
      adminClient,
      scopedProfileIds,
    );
    const executedAt = new Date().toISOString();

    const { error: auditError } = await adminClient.from("audit_log").insert({
      admin_id: caller.id,
      action: "legacy_trial_migration",
      target_type: "subscription",
      target_id: null,
      details: {
        scope_source: scopeSource,
        profile_ids: scopedProfileIds,
        changed_profile_ids: changedProfileIds,
        changed_count: changedProfileIds.length,
        executed_at: executedAt,
      },
    });
    if (auditError) {
      console.error(
        "[admin-subscription] legacy trial migration audit insert failed:",
        auditError.message,
      );
      return res.status(500).json({
        error: "שמירת תיעוד מיגרציית חשבונות הניסיון נכשלה",
        code: "legacy_trial_audit_failed",
      });
    }

    return res.status(200).json({
      action: "execute",
      scope_source: scopeSource,
      profile_ids: scopedProfileIds,
      changed_profile_ids: changedProfileIds,
      changed_count: changedProfileIds.length,
      executed_at: executedAt,
    });
  } catch (err: any) {
    console.error("[admin-subscription] legacy-trial-migration error:", err);
    if (isDbConnectionError(err)) {
      return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
    }
    return respondInternalError(req, res, err, "שגיאה בסקירת מיגרציית חשבונות הניסיון");
  }
});

/**
 * Exported so server startup can call it without HTTP round-trip.
 * Reads all profiles and syncs auth ban flag for each.
 */
export async function runSyncAllProfiles(
  adminClient?: ReturnType<typeof makeAdminClient>,
): Promise<void> {
  const client = adminClient ?? makeAdminClient();
  const { data: profiles, error } = await client
    .from("profiles")
    .select("id, subscription_status, payment_exempt, is_admin, subscription_expires_at");

  if (error || !profiles) {
    console.error("[admin-subscription] runSyncAllProfiles: failed to fetch profiles:", error);
    return;
  }

  const ops = profiles.map(async (p) => {
    const ban = shouldBan(p);
    try {
      await syncAuthBan(client, p.id, ban);
    } catch {
      // non-fatal; log already emitted inside syncAuthBan
    }
  });

  await Promise.allSettled(ops);
  console.log(`[admin-subscription] synced auth ban for ${profiles.length} users`);
}

export default router;
