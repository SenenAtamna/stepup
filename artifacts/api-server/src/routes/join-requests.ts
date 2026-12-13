import { createHash, randomUUID } from "node:crypto";
import { Router, type IRouter, type Request } from "express";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { authorizeAdminCaller } from "../middleware/auth";
import { isDbConnectionError, DB_UNAVAILABLE_HEBREW } from "../lib/db-error";
import { parseJoinRequestBody, parseOptionalString } from "../lib/admin-catalog";
import {
  activatePendingTherapist,
  inviteAndProvisionUser,
  parseInviteUserBody,
  permanentFreeAccountFields,
  sendSignupVerificationEmail,
  sendWelcomeEmail,
  type SignupVerificationEmailResult,
} from "../lib/invite-user";
import { publicAppOrigin } from "../lib/public-app-url";
import { respondWithInternalError } from "../lib/http-errors";
import { parseSignupAttribution } from "../lib/signup-attribution";
import {
  internalIdentityEmail,
  isValidEmailIdentifier,
  normalizeEmail,
  normalizeIdentityNumber,
} from "../lib/auth-identifiers";

const router: IRouter = Router();

const RATE_LIMIT_MAX = 8;
const RATE_LIMIT_WINDOW_MS = 60_000;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
const SIGNUP_EMAIL_LIMIT = 3;
const SIGNUP_EMAIL_WINDOW_MS = 60 * 60_000;
const RESEND_EMAIL_COOLDOWN_MS = 60_000;
const RESEND_IP_LIMIT = 5;
const resendRateBuckets = new Map<string, { count: number; resetAt: number }>();
let lastRateBucketSweepAt = 0;
let lastResendBucketSweepAt = 0;
const SIGNUP_ALERT_WINDOW_DAYS = 30;
const SIGNUP_ALERT_LIMIT = 50;
const SIGNUP_ALERT_STATE_ACTIONS = [
  "signup_alert_reviewed",
  "signup_alert_dismissed",
] as const;

function sweepRateBuckets(
  buckets: Map<string, { count: number; resetAt: number }>,
  now: number,
): void {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

function isRateLimited(
  key: string,
  maxRequests = RATE_LIMIT_MAX,
  windowMs = RATE_LIMIT_WINDOW_MS,
): boolean {
  const now = Date.now();
  if (now - lastRateBucketSweepAt >= 30_000 || rateBuckets.size >= 5000) {
    sweepRateBuckets(rateBuckets, now);
    lastRateBucketSweepAt = now;
  }
  if (!rateBuckets.has(key) && rateBuckets.size >= 5000) return true;
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  bucket.count += 1;
  return bucket.count > maxRequests;
}

function consumeResendLimit(
  key: string,
  maxRequests: number,
): { limited: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  if (now - lastResendBucketSweepAt >= 30_000 || resendRateBuckets.size >= 5000) {
    sweepRateBuckets(resendRateBuckets, now);
    lastResendBucketSweepAt = now;
  }
  if (!resendRateBuckets.has(key) && resendRateBuckets.size >= 5000) {
    return { limited: true, retryAfterSeconds: Math.ceil(RESEND_EMAIL_COOLDOWN_MS / 1000) };
  }
  const bucket = resendRateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    resendRateBuckets.set(key, {
      count: 1,
      resetAt: now + RESEND_EMAIL_COOLDOWN_MS,
    });
    return { limited: false, retryAfterSeconds: 0 };
  }
  if (bucket.count >= maxRequests) {
    return {
      limited: true,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }
  bucket.count += 1;
  return { limited: false, retryAfterSeconds: 0 };
}

function clientIp(req: Request): string {
  return req.ip || "unknown";
}

function hashedEmailKey(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

function envClients(authHeader?: string) {
  const supabaseUrl = process.env.VITE_SUPABASE_URL ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? "";
  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    throw new Error("missing supabase env");
  }
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const caller = authHeader
    ? createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } },
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;
  return { admin, caller };
}

async function attemptSignupVerificationEmail(
  admin: SupabaseClient,
  email: string,
  idempotencyKey?: string,
  restorePassword?: { userId: string; password: string },
): Promise<SignupVerificationEmailResult> {
  try {
    return restorePassword
      ? await sendSignupVerificationEmail(admin, email, idempotencyKey, restorePassword)
      : await sendSignupVerificationEmail(admin, email, idempotencyKey);
  } catch {
    return {
      sent: false,
      provider: "resend",
      errorCode: "verification_delivery_failed",
    };
  }
}

router.post("/join-request", async (req, res) => {
  try {
    if (isRateLimited(clientIp(req))) {
      res.setHeader("Retry-After", String(Math.ceil(RATE_LIMIT_WINDOW_MS / 1000)));
      return res.status(429).json({ error: "בוצעו יותר מדי בקשות. נסו שוב בעוד מספר דקות." });
    }

    const parsed = parseJoinRequestBody(req.body);
    if (!parsed.ok) {
      return res.status(400).json({ error: parsed.error });
    }
    const {
      email,
      full_name,
      phone,
      service_updates_consent,
      email_marketing_consent,
      profession,
      notes,
      password,
    } = parsed.value;
    const rawBody = req.body as Record<string, unknown> | null;
    const signupAttribution = parseSignupAttribution(
      rawBody?.signup_attribution,
    );
    const signupKey = `signup:${clientIp(req)}:${hashedEmailKey(email)}`;
    if (isRateLimited(signupKey, SIGNUP_EMAIL_LIMIT, SIGNUP_EMAIL_WINDOW_MS)) {
      res.setHeader("Retry-After", String(Math.ceil(SIGNUP_EMAIL_WINDOW_MS / 1000)));
      return res.status(429).json({ error: "בוצעו יותר מדי בקשות לכתובת הזו. נסו שוב בעוד מספר דקות." });
    }

    const { admin } = envClients();
    const { data: existingPending } = await admin
      .from("join_requests")
      .select("id")
      .eq("email", email)
      .eq("status", "pending")
      .limit(1);

    if (existingPending && existingPending.length > 0) {
      return res.status(409).json({ error: "כבר קיימת בקשת הצטרפות ממתינה לאימייל זה" });
    }

    const inviteParsed = parseInviteUserBody({
      email,
      full_name,
      phone,
      profession,
      id_number: "",
      license_number: "",
      institution: "",
      organization_id: null,
       subscription_status: "free",
      subscription_expires_at: null,
      payment_method: null,
      payment_status: "unpaid",
      payment_notes: null,
      is_admin: false,
      password,
    }, {
      allowPassword: true,
      requirePassword: true,
      allowKindergartenTeacher: true,
    });
    if (!inviteParsed.ok) return res.status(inviteParsed.status).json({ error: inviteParsed.error });

    const provisioned = await inviteAndProvisionUser(admin, inviteParsed.value, {
      // Public signup leaves the account unconfirmed until the email owner
      // follows the confirmation link.
      callerIsAdmin: false,
      sendWelcomeMessage: false,
      ...(signupAttribution ? { signupAttribution } : {}),
    });
    if ("error" in provisioned) return res.status(provisioned.status).json({ error: provisioned.error });

    const { data: contactProfile, error: contactUpdateError } = await admin
      .from("profiles")
      .update({
        phone: phone || null,
        service_updates_consent,
      })
      .eq("id", provisioned.userId)
      .select("id")
      .maybeSingle();
    if (contactUpdateError || !contactProfile) {
      req.log?.error(
        {
          provider: "supabase",
          errorCode: "signup_contact_preferences_persist_failed",
          statusCode: 500,
        },
        "Could not persist signup contact preferences",
      );
      try {
        await admin.auth.admin.deleteUser(provisioned.userId);
      } catch {
        // best-effort rollback; an unconfirmed account cannot sign in
      }
      return res.status(500).json({ error: "לא ניתן לשמור את פרטי הקשר כרגע. נסו שוב מאוחר יותר." });
    }

    if (email_marketing_consent) {
      const consentedAt = new Date().toISOString();
      const { error: marketingPreferenceError } = await admin
        .from("email_marketing_preferences")
        .upsert({
          user_id: provisioned.userId,
          is_subscribed: true,
          consented_at: consentedAt,
          consent_source: "signup",
          unsubscribed_at: null,
          updated_at: consentedAt,
        }, { onConflict: "user_id" });
      if (marketingPreferenceError) {
        req.log?.error(
          {
            provider: "supabase",
            errorCode: "signup_email_consent_persist_failed",
            statusCode: 500,
          },
          "Could not persist signup email marketing consent",
        );
        try {
          await admin.auth.admin.deleteUser(provisioned.userId);
        } catch {
          // Best-effort rollback; this account cannot sign in until confirmation.
        }
        return res.status(500).json({
          error: "לא ניתן לשמור את בחירת עדכוני המייל כרגע. נסו שוב מאוחר יותר.",
        });
      }
    }

    const reviewedAt = new Date().toISOString();
    const { data: insertedRequest, error } = await admin
      .from("join_requests")
      .insert({
        full_name,
        email,
        phone: phone || null,
        profession,
        institution: null,
        license_number: null,
        notes: notes || null,
        user_id: provisioned.userId,
        status: "approved",
        reviewed_at: reviewedAt,
      })
      .select("id")
      .single();

    if (error) {
      const statusCode = isDbConnectionError(error) ? 503 : 500;
      req.log?.error(
        {
          provider: "supabase",
          errorCode: isDbConnectionError(error)
            ? "join_request_database_unavailable"
            : "join_request_insert_failed",
          statusCode,
        },
        "Signup request persistence failed",
      );
      try {
        await admin.auth.admin.deleteUser(provisioned.userId);
      } catch {
        // best-effort rollback
      }
      if (statusCode === 503) {
        return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      }
      return res.status(500).json({ error: "לא ניתן להשלים את ההרשמה כרגע. נסו שוב מאוחר יותר." });
    }

    // Reserve the cooldown before dispatching so the user cannot race a second
    // confirmation request while the Resend call is in progress.
    consumeResendLimit(`email:${hashedEmailKey(email)}`, 1);
    const emailDelivery = await attemptSignupVerificationEmail(
      admin,
      email,
      insertedRequest.id,
      { userId: provisioned.userId, password },
    );
    if (!emailDelivery.sent && emailDelivery.errorCode === "signup_password_restore_failed") {
      let cleanupFailed = false;
      try {
        const { error: requestDeleteError } = await admin
          .from("join_requests")
          .delete()
          .eq("id", insertedRequest.id);
        if (requestDeleteError) cleanupFailed = true;
      } catch {
        cleanupFailed = true;
      }
      try {
        const { error: userDeleteError } = await admin.auth.admin.deleteUser(
          provisioned.userId,
        );
        if (userDeleteError) cleanupFailed = true;
      } catch {
        cleanupFailed = true;
      }
      req.log?.error(
        {
          provider: "supabase_auth",
          errorCode: cleanupFailed
            ? "signup_password_restore_cleanup_failed"
            : "signup_password_restore_failed",
          statusCode: 503,
        },
        "Public signup password restoration failed",
      );
      return res.status(503).json({
        error: "לא ניתן להשלים את ההרשמה כרגע. נסו שוב מאוחר יותר.",
      });
    }
    if (!emailDelivery.sent) {
      req.log?.warn(
        {
          provider: emailDelivery.provider,
          errorCode: emailDelivery.errorCode,
          ...(emailDelivery.statusCode !== undefined
            ? { statusCode: emailDelivery.statusCode }
            : {}),
        },
        "Signup verification email delivery failed",
      );
    }

    res.status(200).json({
      success: true,
      status: "approved",
      emailConfirmationRequired: true,
      emailConfirmationPending: !emailDelivery.sent,
      emailConfirmationSent: emailDelivery.sent,
      user_id: provisioned.userId,
      emailed: emailDelivery.sent,
    });
    return;
  } catch (error: unknown) {
    const statusCode = isDbConnectionError(error) ? 503 : 500;
    req.log?.error(
      {
        provider: "supabase",
        errorCode: isDbConnectionError(error)
          ? "signup_database_unavailable"
          : "signup_request_failed",
        statusCode,
      },
      "Public signup request failed",
    );
    if (statusCode === 503) {
      return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
    }
    return res.status(500).json({ error: "לא ניתן להשלים את ההרשמה כרגע. נסו שוב מאוחר יותר." });
  }
});

router.post("/resend-confirmation", async (req, res): Promise<void> => {
  const rawIdentifier =
    typeof req.body?.identifier === "string"
      ? req.body.identifier
      : typeof req.body?.email === "string"
        ? req.body.email
        : "";
  const emailIdentifier = normalizeEmail(rawIdentifier);
  const identityNumber = normalizeIdentityNumber(rawIdentifier);
  if (!isValidEmailIdentifier(emailIdentifier) && !identityNumber) {
    res.status(400).json({ error: "יש להזין כתובת אימייל או מספר זהות תקינים" });
    return;
  }
  const requestKey = identityNumber ?? emailIdentifier;

  const ipLimit = consumeResendLimit(`ip:${clientIp(req)}`, RESEND_IP_LIMIT);
  const emailLimit = consumeResendLimit(`email:${hashedEmailKey(requestKey)}`, 1);
  if (ipLimit.limited || emailLimit.limited) {
    const retryAfterSeconds = Math.max(
      ipLimit.retryAfterSeconds,
      emailLimit.retryAfterSeconds,
    );
    res.setHeader("Retry-After", String(retryAfterSeconds));
    res.status(429).json({
      error: `כבר התקבלה בקשת אימות לאחרונה. נסו שוב בעוד ${retryAfterSeconds} שניות.`,
      retryAfterSeconds,
    });
    return;
  }

  try {
    const { admin } = envClients();
    let email = emailIdentifier;
    let profile: { id: string } | null = null;
    let profileError: unknown = null;
    if (identityNumber) {
      const { data: profiles, error } = await admin
        .from("profiles")
        .select("id, email")
        .eq("id_number", identityNumber)
        .limit(2);
      profileError = error;
      if (!error && profiles?.length === 1) {
        profile = { id: profiles[0].id };
        email = typeof profiles[0].email === "string" && profiles[0].email.includes("@")
          ? normalizeEmail(profiles[0].email)
          : internalIdentityEmail(identityNumber);
      } else if (!error && (!profiles || profiles.length === 0)) {
        email = internalIdentityEmail(identityNumber);
        const fallback = await admin
          .from("profiles")
          .select("id")
          .eq("email", email)
          .maybeSingle();
        profile = fallback.data;
        profileError = fallback.error;
      }
    } else {
      const lookup = await admin
        .from("profiles")
        .select("id")
        .eq("email", email)
        .maybeSingle();
      profile = lookup.data;
      profileError = lookup.error;
    }
    if (profileError) {
      req.log?.warn(
        { provider: "supabase", errorCode: "signup_profile_lookup_failed" },
        "Confirmation email resend could not be completed",
      );
    } else if (profile?.id) {
      const { data: authData, error: authError } =
        await admin.auth.admin.getUserById(profile.id);
      if (authError) {
        req.log?.warn(
          { provider: "supabase_auth", errorCode: "signup_user_lookup_failed" },
          "Confirmation email resend could not be completed",
        );
      } else if (
        authData.user &&
        !authData.user.email_confirmed_at &&
        authData.user.email?.trim().toLowerCase() === email
      ) {
        const emailDelivery = await attemptSignupVerificationEmail(
          admin,
          email,
          randomUUID(),
        );
        if (!emailDelivery.sent) {
          req.log?.warn(
            {
              provider: emailDelivery.provider,
              errorCode: emailDelivery.errorCode,
              ...(emailDelivery.statusCode !== undefined
                ? { statusCode: emailDelivery.statusCode }
                : {}),
            },
            "Confirmation email resend failed",
          );
        }
      }
    }

    res.status(200).json({
      success: true,
      cooldownSeconds: RESEND_EMAIL_COOLDOWN_MS / 1000,
      message:
        "אם ניתן לשלוח אימות לכתובת הזו, ההודעה תגיע בקרוב. בדקו גם בתיקיית הספאם.",
    });
  } catch (error) {
    req.log?.warn(
      {
        provider: "resend",
        errorCode: "confirmation_resend_failed",
      },
      "Confirmation email resend request failed",
    );
    res.status(200).json({
      success: true,
      cooldownSeconds: RESEND_EMAIL_COOLDOWN_MS / 1000,
      message:
        "אם ניתן לשלוח אימות לכתובת הזו, ההודעה תגיע בקרוב. בדקו גם בתיקיית הספאם.",
    });
  }
});

router.get("/admin/signup-alerts", async (req, res): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    const { admin, caller } = envClients(authHeader);
    const gate = await authorizeAdminCaller(admin, caller, {
      invalidSession: "Invalid session",
    });
    if (!gate.ok) {
      res.status(gate.status).json({ error: gate.error });
      return;
    }

    const cutoff = new Date(
      Date.now() - SIGNUP_ALERT_WINDOW_DAYS * 24 * 60 * 60 * 1000,
    ).toISOString();
    const last24HoursCutoff = new Date(
      Date.now() - 24 * 60 * 60 * 1000,
    ).toISOString();
    const countSignupRequests = async (createdAfter?: string) => {
      let query = admin
        .from("join_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "approved")
        .not("user_id", "is", null);
      if (createdAfter) query = query.gte("created_at", createdAfter);
      return query;
    };
    const [totalCount, last30DaysCount, last24HoursCount] = await Promise.all([
      countSignupRequests(),
      countSignupRequests(cutoff),
      countSignupRequests(last24HoursCutoff),
    ]);
    if (totalCount.error || last30DaysCount.error || last24HoursCount.error) {
      req.log?.error(
        {
          errors: [
            totalCount.error,
            last30DaysCount.error,
            last24HoursCount.error,
          ].filter(Boolean),
        },
        "Could not load signup totals",
      );
      res.status(500).json({ error: "לא ניתן לטעון את ספירת ההרשמות כרגע" });
      return;
    }

    const { data: requests, error } = await admin
      .from("join_requests")
      .select("id, user_id, full_name, profession, status, created_at")
      .eq("status", "approved")
      .not("user_id", "is", null)
      .gte("created_at", cutoff)
      .order("created_at", { ascending: false })
      .limit(SIGNUP_ALERT_LIMIT);
    if (error) {
      res.status(500).json({ error: "לא ניתן לטעון התראות הרשמה כרגע" });
      return;
    }

    const requestIds = (requests || []).map((request) => request.id);
    const alertStateByRequestId = new Map<string, "reviewed" | "dismissed">();
    if (requestIds.length > 0) {
      const { data: stateRows, error: stateError } = await admin
        .from("audit_log")
        .select("target_id, action")
        .eq("target_type", "signup_alert")
        .in("target_id", requestIds)
        .in("action", [...SIGNUP_ALERT_STATE_ACTIONS])
        .gte("created_at", cutoff)
        .order("created_at", { ascending: false });
      if (stateError) {
        res.status(500).json({ error: "לא ניתן לטעון התראות הרשמה כרגע" });
        return;
      }

      for (const row of stateRows || []) {
        if (alertStateByRequestId.has(row.target_id)) continue;
        alertStateByRequestId.set(
          row.target_id,
          row.action === "signup_alert_dismissed" ? "dismissed" : "reviewed",
        );
      }
    }

    const userIds = (requests || [])
      .map((request) => request.user_id)
      .filter((userId): userId is string => Boolean(userId));
    const contactByUserId = new Map<
      string,
      { phone: string | null; service_updates_consent: boolean }
    >();
    if (userIds.length > 0) {
      const { data: contactProfiles, error: contactError } = await admin
        .from("profiles")
        .select("id, phone, service_updates_consent")
        .in("id", userIds);
      if (contactError) {
        req.log?.warn({ err: contactError }, "Could not load signup WhatsApp preferences");
      } else {
        for (const profile of contactProfiles || []) {
          contactByUserId.set(profile.id, {
            phone: typeof profile.phone === "string" ? profile.phone : null,
            service_updates_consent: profile.service_updates_consent === true,
          });
        }
      }
    }

    const signupAlerts = await Promise.all(
      (requests || []).map(async (request) => {
        const userId = request.user_id;
        if (!userId) return null;
        const contact = contactByUserId.get(userId);

        let user: {
          email_confirmed_at?: string | null;
          user_metadata?: unknown;
        } | null = null;
        try {
          const { data, error: authError } = await admin.auth.admin.getUserById(userId);
          if (authError) {
            req.log?.warn({ userId }, "Could not load signup email verification status");
            return {
              id: request.id,
              user_id: userId,
              full_name: request.full_name,
              profession: request.profession,
              status: request.status,
              created_at: request.created_at,
              alert_state: alertStateByRequestId.get(request.id) ?? null,
              verification_status: "unavailable" as const,
            };
          }
          user = data.user;
        } catch (authError) {
          req.log?.warn({ userId, err: authError }, "Could not load signup email verification status");
          return {
            id: request.id,
            user_id: userId,
            full_name: request.full_name,
            profession: request.profession,
            status: request.status,
            created_at: request.created_at,
            alert_state: alertStateByRequestId.get(request.id) ?? null,
            verification_status: "unavailable" as const,
          };
        }

        const emailConfirmedAt = user?.email_confirmed_at;
        const signupAttribution = parseSignupAttribution(
          user?.user_metadata &&
            typeof user.user_metadata === "object" &&
            !Array.isArray(user.user_metadata)
            ? (user.user_metadata as Record<string, unknown>).signup_attribution
            : undefined,
        );
        return {
          id: request.id,
          user_id: userId,
          full_name: request.full_name,
          profession: request.profession,
          status: request.status,
          created_at: request.created_at,
          alert_state: alertStateByRequestId.get(request.id) ?? null,
          whatsapp_allowed: Boolean(
            contact?.service_updates_consent &&
            contact.phone &&
            /^(?:\+972|972|0)[1-9][0-9]{7,8}$/.test(contact.phone.replace(/[\s\-().]/g, "")),
          ),
          verification_status: user
            ? emailConfirmedAt
              ? "verified"
              : "awaiting_verification"
            : "unavailable",
          ...(signupAttribution ? { signupAttribution } : {}),
        };
      }),
    );

    res.status(200).json({
      requests: signupAlerts.filter((request) => request !== null),
      summary: {
        total: totalCount.count ?? 0,
        last30Days: last30DaysCount.count ?? 0,
        last24Hours: last24HoursCount.count ?? 0,
      },
    });
  } catch (err: any) {
    req.log?.error({ err }, "Could not load admin signup alerts");
    res.status(500).json({ error: "לא ניתן לטעון התראות הרשמה כרגע" });
  }
});

router.post("/admin/signup-alerts/verification-whatsapp", async (req, res): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    const { admin, caller } = envClients(authHeader);
    const gate = await authorizeAdminCaller(admin, caller, {
      invalidSession: "Invalid session",
    });
    if (!gate.ok) {
      res.status(gate.status).json({ error: gate.error });
      return;
    }

    const requestId = parseOptionalString(req.body?.request_id);
    if (!requestId || requestId.length > 80) {
      res.status(400).json({ error: "יש לבחור בקשת הצטרפות תקינה" });
      return;
    }

    const cutoff = new Date(
      Date.now() - SIGNUP_ALERT_WINDOW_DAYS * 24 * 60 * 60 * 1000,
    ).toISOString();
    const { data: request, error: requestError } = await admin
      .from("join_requests")
      .select("id, user_id, created_at")
      .eq("id", requestId)
      .eq("status", "approved")
      .not("user_id", "is", null)
      .gte("created_at", cutoff)
      .maybeSingle();
    if (requestError) throw requestError;
    if (!request?.user_id) {
      res.status(404).json({ error: "בקשת ההצטרפות לא נמצאה" });
      return;
    }

    const { data: authData, error: authError } =
      await admin.auth.admin.getUserById(request.user_id);
    const targetUser = authData?.user;
    if (authError || !targetUser?.email) {
      res.status(404).json({ error: "חשבון המטפל/ת לא נמצא" });
      return;
    }
    if (targetUser.email_confirmed_at) {
      res.status(409).json({ error: "כתובת האימייל כבר אומתה" });
      return;
    }

    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("full_name, phone, service_updates_consent")
      .eq("id", request.user_id)
      .maybeSingle();
    if (profileError) throw profileError;
    const phone = typeof profile?.phone === "string" ? profile.phone.trim() : "";
    const normalizedPhone = phone.replace(/[\s\-().]/g, "");
    if (profile?.service_updates_consent !== true || !/^(?:\+972|972|0)[1-9][0-9]{7,8}$/.test(normalizedPhone)) {
      res.status(403).json({ error: "אין מספר טלפון תקין או הסכמה לקבלת הודעות שירות בוואטסאפ" });
      return;
    }

    const rateLimit = consumeResendLimit(
      `signup-whatsapp:${request.user_id}`,
      1,
    );
    if (rateLimit.limited) {
      res.setHeader("Retry-After", String(rateLimit.retryAfterSeconds));
      res.status(429).json({
        error: `אפשר להכין הודעת אימות נוספת בעוד ${rateLimit.retryAfterSeconds} שניות.`,
        retryAfterSeconds: rateLimit.retryAfterSeconds,
      });
      return;
    }

    const emailDelivery = await attemptSignupVerificationEmail(
      admin,
      targetUser.email,
      requestId,
    );
    if (!emailDelivery.sent) {
      req.log?.warn(
        {
          provider: emailDelivery.provider,
          errorCode: emailDelivery.errorCode,
          ...(emailDelivery.statusCode !== undefined
            ? { statusCode: emailDelivery.statusCode }
            : {}),
        },
        "Could not resend signup verification email",
      );
      res.status(503).json({ error: "לא ניתן לשלוח קישור אימות כרגע" });
      return;
    }

    const { error: auditError } = await admin.from("audit_log").insert({
      admin_id: gate.userId,
      action: "signup_verification_reminder_email_sent",
      target_type: "signup_alert",
      target_id: requestId,
      details: { follow_up_channel: "whatsapp_draft" },
    });
    if (auditError) throw auditError;

    res.status(200).json({
      success: true,
      app_url: `${publicAppOrigin()}/auth`,
      phone,
      full_name: profile?.full_name || targetUser.user_metadata?.full_name || "",
    });
  } catch (error: unknown) {
    const statusCode = isDbConnectionError(error) ? 503 : 500;
    req.log?.error(
      {
        provider: isDbConnectionError(error) ? "supabase" : "resend",
        errorCode: isDbConnectionError(error)
          ? "signup_verification_database_unavailable"
          : "signup_verification_reminder_failed",
        statusCode,
      },
      "Could not prepare signup verification WhatsApp message",
    );
    if (statusCode === 503) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    res.status(500).json({ error: "לא ניתן להכין הודעת אימות כרגע" });
  }
});

router.post("/admin/signup-alerts", async (req, res): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    const { admin, caller } = envClients(authHeader);
    const gate = await authorizeAdminCaller(admin, caller, {
      invalidSession: "Invalid session",
    });
    if (!gate.ok) {
      res.status(gate.status).json({ error: gate.error });
      return;
    }

    const id = parseOptionalString(req.body?.id);
    const action = parseOptionalString(req.body?.action);
    if (!id || id.length > 80 || (action !== "review" && action !== "dismiss")) {
      res.status(400).json({ error: "יש לבחור התראת הרשמה ופעולה תקינה" });
      return;
    }

    const cutoff = new Date(
      Date.now() - SIGNUP_ALERT_WINDOW_DAYS * 24 * 60 * 60 * 1000,
    ).toISOString();
    const { data: request, error: requestError } = await admin
      .from("join_requests")
      .select("id")
      .eq("id", id)
      .eq("status", "approved")
      .not("user_id", "is", null)
      .gte("created_at", cutoff)
      .maybeSingle();
    if (requestError) throw requestError;
    if (!request) {
      res.status(404).json({ error: "התראת ההרשמה לא נמצאה" });
      return;
    }

    const { error: auditError } = await admin.from("audit_log").insert({
      admin_id: gate.userId,
      action: action === "review" ? "signup_alert_reviewed" : "signup_alert_dismissed",
      target_type: "signup_alert",
      target_id: id,
      details: { state: action === "review" ? "reviewed" : "dismissed" },
    });
    if (auditError) throw auditError;

    res.status(200).json({
      success: true,
      alert_state: action === "review" ? "reviewed" : "dismissed",
    });
  } catch (err: any) {
    req.log?.error({ err }, "Could not update admin signup alert");
    if (isDbConnectionError(err)) {
      res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
      return;
    }
    res.status(500).json({ error: "לא ניתן לעדכן את התראת ההרשמה כרגע" });
  }
});

router.post("/admin/join-requests", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });

    const { admin, caller } = envClients(authHeader);
    const gate = await authorizeAdminCaller(admin, caller, {
      invalidSession: "Invalid session",
    });
    if (!gate.ok) return res.status(gate.status).json({ error: gate.error });

    const action = parseOptionalString(req.body?.action) || "list";

    if (action === "list") {
      const { data, error } = await admin
        .from("join_requests")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) {
        return respondWithInternalError(req, res, error);
      }
      const requests = await Promise.all(
        (data || []).map(async (request) => {
          if (!request.user_id) return request;

          try {
            const { data: authData, error: authError } =
              await admin.auth.admin.getUserById(request.user_id);
            if (authError) {
              req.log?.warn(
                { userId: request.user_id },
                "Could not load join request email verification status",
              );
              return { ...request, verification_status: "unavailable" as const };
            }

            const user = authData.user;
            return {
              ...request,
              verification_status: !user
                ? "unavailable" as const
                : user.email_confirmed_at
                  ? "verified" as const
                  : "awaiting_verification" as const,
            };
          } catch (authError) {
            req.log?.warn(
              { userId: request.user_id, err: authError },
              "Could not load join request email verification status",
            );
            return { ...request, verification_status: "unavailable" as const };
          }
        }),
      );
      return res.status(200).json({ requests });
    }

    const id = parseOptionalString(req.body?.id);
    if (!id) return res.status(400).json({ error: "חסר מזהה בקשה" });

    const { data: request, error: fetchError } = await admin
      .from("join_requests")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (fetchError || !request) {
      return res.status(404).json({ error: "הבקשה לא נמצאה" });
    }

    if (action === "reject") {
      const { error } = await admin
        .from("join_requests")
        .update({
          status: "rejected",
          reviewed_at: new Date().toISOString(),
          reviewed_by: gate.userId,
        })
        .eq("id", id);
      if (error) return respondWithInternalError(req, res, error);
      if (request.user_id) {
        try {
          await admin.auth.admin.deleteUser(request.user_id);
        } catch (deleteError: any) {
          console.warn("[admin/join-requests] rejected account cleanup failed:", deleteError?.message || deleteError);
        }
      }
      return res.status(200).json({ success: true });
    }

    if (action === "approve") {
      if (request.status !== "pending") {
        return res.status(409).json({ error: "הבקשה כבר טופלה" });
      }

      const parsed = parseInviteUserBody({
        email: request.email,
        full_name: request.full_name,
        phone: request.phone,
        profession: request.profession,
         license_number: req.body?.license_number,
         institution: req.body?.institution,
        organization_id: req.body?.organization_id,
         // Public join requests are permanently free. Approval must not turn
         // the account into a paid/trial subscription based on stale client
         // fields or an old admin form.
         ...permanentFreeAccountFields(),
        is_admin: false,
      });
      if (!parsed.ok) {
        return res.status(parsed.status).json({ error: parsed.error });
      }

      const result = request.user_id
        ? await activatePendingTherapist(admin, request.user_id, parsed.value)
        : await inviteAndProvisionUser(admin, parsed.value, { callerIsAdmin: true });
      if ("error" in result) {
        return res.status(result.status).json({ error: result.error });
      }

      const { error } = await admin
        .from("join_requests")
        .update({
          status: "approved",
          reviewed_at: new Date().toISOString(),
          reviewed_by: gate.userId,
          user_id: result.userId,
        })
        .eq("id", id);
      if (error) {
        console.warn("[join-request] approved user but failed to update request", error);
      }

      const emailed = request.user_id
        ? await sendWelcomeEmail(request.email, request.id)
        : result.emailed;

      return res.status(200).json({
        success: true,
        user_id: result.userId,
        invited: !request.user_id,
        emailed,
      });
    }

    return res.status(400).json({ error: "פעולה לא מוכרת" });
  } catch (err: any) {
    console.error("[admin/join-requests] unexpected error", err);
    if (isDbConnectionError(err)) {
      return res.status(503).json({ error: DB_UNAVAILABLE_HEBREW, code: "db_unavailable" });
    }
    return respondWithInternalError(req, res, err);
  }
});

export default router;
