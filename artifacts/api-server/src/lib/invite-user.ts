import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isEmailDeliveryDisabled, sendEmailViaProvider } from "./email-delivery";
import {
  ALLOWED_PROFESSION_LABELS,
  isAllowedPaymentMethod,
  isAllowedPaymentStatus,
  isAllowedProfession,
  isAllowedSelfSignupProfession,
  isAllowedSubscription,
  isValidPhone,
  normalizePhone,
  isValidEmail,
  parseEmail,
  parseOptionalString,
  DEFAULT_FREE_CHILD_LIMIT,
} from "./admin-catalog";
import { publicAppOrigin } from "./public-app-url";
import { buildEmailBrandHeader, buildEmailDocument } from "./email-brand";
import {
  buildPwaInstallGuideEmailHtml,
  PWA_INSTALL_GUIDE_EMAIL_TEXT,
} from "./pwa-install-guide-email";
import type { SignupAttribution } from "./signup-attribution";
import { issueSignupVerificationToken } from "./signup-verification-token";

export interface InviteUserInput {
  email: string;
  full_name: string;
  phone: string;
  profession: string;
  id_number: string;
  license_number: string;
  institution: string;
  organization_id: string | null;
  subscription_status: string;
  subscription_expires_at: string | null;
  payment_method: string | null;
  payment_status: string;
  payment_notes: string | null;
  is_admin: boolean;
  password?: string;
}

export function parseInviteUserBody(
  body: Record<string, unknown> | null | undefined,
  options: {
    requireProfession?: boolean;
    allowPassword?: boolean;
    requirePassword?: boolean;
    allowKindergartenTeacher?: boolean;
  } = {},
): { ok: true; value: InviteUserInput } | { ok: false; error: string; status: number } {
  const raw = body || {};
  const email = parseEmail(raw.email);
  const full_name = parseOptionalString(raw.full_name);
  const phoneRaw = parseOptionalString(raw.phone);
  const phone = phoneRaw ? normalizePhone(phoneRaw) : "";
  const profession = parseOptionalString(raw.profession);
  const id_number = parseOptionalString(raw.id_number);
  const license_number = parseOptionalString(raw.license_number);
  const institution = parseOptionalString(raw.institution);
  const organization_id =
    typeof raw.organization_id === "string" && raw.organization_id.trim()
      ? raw.organization_id.trim()
      : null;
  const requestedSubscription = parseOptionalString(raw.subscription_status);
  const requestedPaymentMethod = parseOptionalString(raw.payment_method);
  const requestedPaymentStatus = parseOptionalString(raw.payment_status);
  const payment_notes = parseOptionalString(raw.payment_notes) || null;
  const expiresRaw = parseOptionalString(raw.subscription_expires_at);

  const password = typeof raw.password === "string" ? raw.password : "";
  if (password && !options.allowPassword) {
    return {
      ok: false,
      status: 400,
      error: "אין לשלוח סיסמה במסלול זה.",
    };
  }
  if (options.requirePassword && !password) {
    return { ok: false, status: 400, error: "יש להגדיר סיסמה למשתמש" };
  }
  if (options.allowPassword && password.length > 0 && password.length < 8) {
    return { ok: false, status: 400, error: "הסיסמה חייבת להכיל לפחות 8 תווים" };
  }

  if (!email || !full_name) {
    return { ok: false, status: 400, error: "יש למלא שם מלא ואימייל לכניסה" };
  }
  if (!isValidEmail(email)) {
    return { ok: false, status: 400, error: "כתובת האימייל אינה תקינה" };
  }
  if (phone && !isValidPhone(phone)) {
    return { ok: false, status: 400, error: "מספר הטלפון אינו תקין. הזינו מספר ישראלי, למשל 050-1234567" };
  }
  if (options.requireProfession !== false) {
    const professionAllowed = profession && (
      isAllowedProfession(profession) ||
      (options.allowKindergartenTeacher === true && isAllowedSelfSignupProfession(profession) && profession === "גננת")
    );
    if (!professionAllowed) {
      return {
        ok: false,
        status: 400,
        error: `יש לבחור מקצוע מהרשימה: ${ALLOWED_PROFESSION_LABELS.join(", ")}`,
      };
    }
  }

  const subscription_status = isAllowedSubscription(requestedSubscription)
    ? requestedSubscription
    : "free";
  const payment_method = isAllowedPaymentMethod(requestedPaymentMethod)
    ? requestedPaymentMethod
    : null;
  const payment_status = isAllowedPaymentStatus(requestedPaymentStatus)
    ? requestedPaymentStatus
    : "unpaid";

  return {
    ok: true,
    value: {
      email,
      full_name,
      phone,
      profession,
      id_number,
      license_number,
      institution,
      organization_id,
      subscription_status,
      subscription_expires_at: expiresRaw || null,
      payment_method,
      payment_status,
      payment_notes,
      is_admin: raw.is_admin === true,
      ...(password ? { password } : {}),
    },
  };
}

export function inviteRedirectTo(): string {
  return `${publicAppOrigin()}/auth?type=invite`;
}

export function permanentFreeAccountFields(): Pick<
  InviteUserInput,
  "subscription_status" | "subscription_expires_at" | "payment_method" | "payment_status" | "payment_notes"
> {
  return {
    subscription_status: "free",
    subscription_expires_at: null,
    payment_method: null,
    payment_status: "unpaid",
    payment_notes: null,
  };
}

/** Paste into Supabase Auth → Emails → Invite user if a legacy invitation is needed. */
export const SUPABASE_INVITE_EMAIL_SUBJECT = "החשבון החינמי שלך ב‑StepUp אושר";

export const SUPABASE_INVITE_EMAIL_HTML = buildEmailDocument(`
   ${buildEmailBrandHeader("https://stepupapp.co")}
   <h1 style="margin:0 0 16px;color:#2563eb;font-size:28px;">החשבון החינמי שלך ב‑StepUp אושר</h1>
  <p style="font-size:17px;line-height:1.7;">שלום {{ .Data.full_name }},</p>
   <p style="font-size:16px;line-height:1.7;">החשבון שלך ב‑StepUp אושר והוא מוכן לשימוש ללא תשלום.</p>
   <p style="font-size:16px;line-height:1.7;">החשבון כולל שימוש עבור עד ${DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים, ללא מועד תפוגה וללא חיוב.</p>
   <p style="font-size:16px;line-height:1.7;">כדי להשלים את ההצטרפות, לחצו על הכפתור ובחרו סיסמה אישית.</p>
   <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:28px auto;">
     <tr><td align="center" bgcolor="#3b82f6" style="padding:14px 28px;border-radius:8px;background:#3b82f6;">
       <a href="{{ .ConfirmationURL }}" style="display:block;color:#ffffff;text-decoration:none;font-size:17px;font-weight:bold;">השלמת ההצטרפות ובחירת סיסמה</a>
     </td></tr>
   </table>
    ${buildPwaInstallGuideEmailHtml()}
  <p style="font-size:14px;line-height:1.6;color:#64748b;">אם לא ציפית לקבל הזמנה זו, אפשר להתעלם מההודעה.</p>
`);

export const BAN_DURATION_BLOCKED = "876000h";
export const BAN_DURATION_CLEAR = "none";

export function buildWelcomeEmail() {
  const link = `${publicAppOrigin()}/auth`;
  return {
     subject: "החשבון החינמי שלך ב‑StepUp אושר",
      text: `החשבון החינמי שלך ב‑StepUp אושר.\n\nאפשר להשתמש בחשבון עבור עד ${DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים, ללא תשלום וללא מועד תפוגה.\n\nלכניסה למערכת:\n${link}\n\nיש להשתמש בפרטי הכניסה שהגדרתם.\n\n${PWA_INSTALL_GUIDE_EMAIL_TEXT}\n\nאם לא ביקשת להצטרף ל‑StepUp, אפשר להתעלם מהודעה זו.`,
    html: buildEmailDocument(`
       ${buildEmailBrandHeader()}
       <h1 style="margin:0 0 16px;color:#2563eb;font-size:28px;">החשבון החינמי שלך ב‑StepUp אושר</h1>
      <p style="font-size:17px;line-height:1.7;">שלום,</p>
       <p style="font-size:16px;line-height:1.7;">החשבון שלך אושר לשימוש חינמי וקבוע עבור עד ${DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים, ללא חיוב.</p>
        <p style="font-size:16px;line-height:1.7;">היכנסו עם פרטי הכניסה שהגדרתם.</p>
      <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:28px auto;">
        <tr><td align="center" bgcolor="#3b82f6" style="padding:14px 28px;border-radius:8px;background:#3b82f6;">
          <a href="${link}" style="display:block;color:#ffffff;text-decoration:none;font-size:17px;font-weight:bold;">כניסה ל‑StepUp</a>
        </td></tr>
      </table>
       ${buildPwaInstallGuideEmailHtml()}
      <p style="font-size:14px;line-height:1.6;color:#64748b;">אם לא ביקשת להצטרף ל‑StepUp, אפשר להתעלם מהודעה זו.</p>
    `),
  };
}

export function buildPasswordResetEmail(input: {
  fullName: string;
  resetLink: string;
}) {
  const fullName = input.fullName.trim();
  const textGreeting = fullName
    ? `שלום ${fullName},`
    : "שלום,";
  const htmlGreeting = fullName
    ? `שלום ${escapeHtml(input.fullName.trim())},`
    : "שלום,";
  return {
    subject: "איפוס הסיסמה שלך ב‑StepUp",
    text: `${textGreeting}

קיבלנו בקשה לאיפוס הסיסמה שלך ב‑StepUp.
לחצו על הקישור הבא כדי לבחור סיסמה חדשה:
${input.resetLink}

אם לא ביקשת לאפס את הסיסמה, אפשר להתעלם מהודעה זו.`,
    html: buildEmailDocument(`
       ${buildEmailBrandHeader()}
       <h1 style="margin:0 0 16px;color:#2563eb;font-size:28px;">איפוס סיסמה ב‑StepUp</h1>
      <p style="font-size:17px;line-height:1.7;">${htmlGreeting}</p>
      <p style="font-size:16px;line-height:1.7;">קיבלנו בקשה לאיפוס הסיסמה שלך ב‑StepUp.</p>
      <p style="font-size:16px;line-height:1.7;">לחצו על הכפתור כדי לבחור סיסמה חדשה:</p>
      <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:28px auto;">
        <tr><td align="center" bgcolor="#3b82f6" style="padding:14px 28px;border-radius:8px;background:#3b82f6;">
          <a href="${escapeHtml(input.resetLink)}" style="display:block;color:#ffffff;text-decoration:none;font-size:17px;font-weight:bold;">בחירת סיסמה חדשה</a>
        </td></tr>
      </table>
      <p style="font-size:14px;line-height:1.6;color:#64748b;">אם לא ביקשת לאפס את הסיסמה, אפשר להתעלם מהודעה זו.</p>
    `),
  };
}

export async function sendPasswordResetEmail(input: {
  email: string;
  fullName: string;
  resetLink: string;
  idempotencyKey: string;
}): Promise<boolean> {
  if (isEmailDeliveryDisabled()) {
    return false;
  }
  if (!process.env.MAIL_FROM) {
    return false;
  }
  try {
    const response = await sendEmailViaProvider({
      method: "POST",
      headers: { "Idempotency-Key": `password-reset/${input.idempotencyKey}` },
      body: {
        from: process.env.MAIL_FROM,
        to: [input.email],
        ...buildPasswordResetEmail(input),
      },
    }, { timeoutMs: 8_000 });
    if (!response.ok) return false;
    return true;
  } catch {
    return false;
  }
}

export function buildSignupNotificationEmail(input: {
  full_name: string;
  email: string;
  phone: string;
  profession: string;
  notes?: string | null;
}) {
  const subject = `בקשת הצטרפות חדשה ל‑StepUp — ${input.full_name}`;
  const notes = input.notes?.trim() || "לא נמסרו הערות";
  return {
    subject,
    text: `התקבלה בקשת הצטרפות חדשה ל‑StepUp.

שם: ${input.full_name}
אימייל: ${input.email}
טלפון: ${input.phone || "לא נמסר"}
מקצוע: ${input.profession}
הערות: ${notes}

יש להיכנס למערכת כדי לבדוק ולאשר את הבקשה.`,
    html: buildEmailDocument(`
       ${buildEmailBrandHeader()}
       <h1 style="margin:0 0 16px;color:#2563eb;font-size:26px;">בקשת הצטרפות חדשה ל‑StepUp</h1>
      <p style="font-size:16px;line-height:1.7;">התקבלה בקשת הצטרפות חדשה וממתינה לבדיקה.</p>
      <table style="width:100%;border-collapse:collapse;font-size:16px;line-height:1.7;">
        <tr><td style="padding:6px 0;font-weight:bold;">שם</td><td style="padding:6px 0;">${escapeHtml(input.full_name)}</td></tr>
        <tr><td style="padding:6px 0;font-weight:bold;">אימייל</td><td style="padding:6px 0;direction:ltr;text-align:left;">${escapeHtml(input.email)}</td></tr>
        <tr><td style="padding:6px 0;font-weight:bold;">טלפון</td><td style="padding:6px 0;direction:ltr;text-align:left;">${escapeHtml(input.phone || "לא נמסר")}</td></tr>
        <tr><td style="padding:6px 0;font-weight:bold;">מקצוע</td><td style="padding:6px 0;">${escapeHtml(input.profession)}</td></tr>
        <tr><td style="padding:6px 0;font-weight:bold;">הערות</td><td style="padding:6px 0;">${escapeHtml(notes)}</td></tr>
      </table>
      <p style="font-size:14px;line-height:1.6;color:#64748b;">יש להיכנס למערכת כדי לבדוק ולאשר את הבקשה.</p>
    `),
  };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] || character);
}

export async function sendSignupNotificationEmail(input: {
  requestId: string;
  full_name: string;
  email: string;
  phone: string;
  profession: string;
  notes?: string | null;
}): Promise<boolean> {
  if (isEmailDeliveryDisabled()) {
    console.warn("[join-request] email delivery is disabled for this test run");
    return false;
  }
  const recipient = process.env.ADMIN_NOTIFICATION_EMAIL;
  if (!process.env.MAIL_FROM || !recipient) {
    console.warn("[join-request] signup notification email is not configured");
    return false;
  }
  try {
    const response = await sendEmailViaProvider({
      method: "POST",
      headers: { "Idempotency-Key": `signup-notification/${input.requestId}` },
      body: {
        from: process.env.MAIL_FROM,
        to: [recipient],
        ...buildSignupNotificationEmail(input),
      },
    });
    if (!response.ok) throw new Error(`provider status ${response.status}`);
    return true;
  } catch (error: any) {
    console.error("[join-request] signup notification email failed:", error?.message || error);
    return false;
  }
}

export async function sendWelcomeEmail(email: string, idempotencyKey: string): Promise<boolean> {
  if (isEmailDeliveryDisabled()) {
    console.warn("[invite-user] email delivery is disabled for this test run");
    return false;
  }
  if (!process.env.MAIL_FROM) {
    console.warn("[invite-user] MAIL_FROM is not configured; welcome email was not sent");
    return false;
  }
  try {
    const response = await sendEmailViaProvider({
      method: "POST",
      headers: { "Idempotency-Key": `welcome/${idempotencyKey}` },
      body: { from: process.env.MAIL_FROM, to: [email], ...buildWelcomeEmail() },
    });
    if (!response.ok) throw new Error(`provider status ${response.status}`);
    return true;
  } catch (error: any) {
    console.error("[invite-user] welcome email failed:", error?.message || error);
    return false;
  }
}

const SIGNUP_VERIFICATION_EMAIL_TIMEOUT_MS = 8_000;

export type SignupVerificationEmailResult =
  | { sent: true; provider: "resend" }
  | {
      sent: false;
      provider: "supabase_auth" | "resend";
      errorCode: string;
      statusCode?: number;
    };

function safeProviderErrorCode(error: unknown, fallback: string): string {
  if (!error || typeof error !== "object") return fallback;
  const record = error as Record<string, unknown>;
  const candidate =
    typeof record.code === "string"
      ? record.code
      : typeof record.name === "string"
        ? record.name
        : "";
  return /^[A-Za-z0-9_.-]{1,64}$/.test(candidate) ? candidate : fallback;
}

function providerStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const status = (error as Record<string, unknown>).status;
  return typeof status === "number" && Number.isInteger(status) ? status : undefined;
}

async function resendErrorCode(response: { json(): Promise<unknown> }): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (body && typeof body === "object") {
      return safeProviderErrorCode(body, "resend_request_failed");
    }
  } catch {
    // Provider response bodies are not logged; status remains useful on its own.
  }
  return "resend_request_failed";
}

export function buildSignupVerificationEmail(actionLink: string) {
  const subject = "ברוכים הבאים ל‑StepUp — אימות כתובת האימייל שלך";
  return {
    subject,
    text: `ברוכים הבאים ל‑StepUp.\n\nכדי לאמת את כתובת האימייל ולהפעיל את החשבון, לחצו על הקישור:\n${actionLink}\n\nהחשבון החינמי כולל עד ${DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים ללא הגבלת זמן.\n\nאם לא ביקשת להצטרף, אפשר להתעלם מההודעה.`,
    html: buildEmailDocument(`
      ${buildEmailBrandHeader()}
      <h1 style="margin:0 0 16px;color:#2563eb;font-size:28px;">ברוכים הבאים ל‑StepUp</h1>
      <p style="font-size:17px;line-height:1.7;">שמחים שהצטרפת אלינו.</p>
      <p style="font-size:16px;line-height:1.7;">כדי לאמת את כתובת האימייל ולהפעיל את החשבון, לחצו על הכפתור:</p>
      <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:28px auto;">
        <tr><td align="center" bgcolor="#3b82f6" style="padding:14px 28px;border-radius:8px;background:#3b82f6;">
          <a href="${escapeHtml(actionLink)}" style="display:block;color:#ffffff;text-decoration:none;font-size:17px;font-weight:bold;">אימות כתובת האימייל והפעלת החשבון</a>
        </td></tr>
      </table>
      <p style="font-size:14px;line-height:1.6;color:#64748b;">החשבון החינמי כולל עד ${DEFAULT_FREE_CHILD_LIMIT} מטופלים פעילים ללא הגבלת זמן.</p>
      <p style="font-size:14px;line-height:1.6;color:#64748b;">אם לא ביקשת להצטרף ל‑StepUp, אפשר להתעלם מההודעה.</p>
    `),
  };
}

/**
 * Issue an app-signed, single-use signup verification link and deliver it
 * through the existing Resend connector. Only safe provider codes/statuses
 * leave this boundary; email addresses and action links are never logged.
 */
export async function sendSignupVerificationEmail(
  admin: SupabaseClient,
  email: string,
  idempotencyKey: string = randomUUID(),
  suppliedUserId?: string,
): Promise<SignupVerificationEmailResult> {
  if (!process.env.MAIL_FROM) {
    return {
      sent: false,
      provider: "resend",
      errorCode: "mail_from_missing",
    };
  }
  if (isEmailDeliveryDisabled()) {
    return {
      sent: false,
      provider: "resend",
      errorCode: "email_delivery_disabled",
    };
  }

  try {
    let userId = suppliedUserId;
    if (!userId) {
      const { data: profiles, error: profileError } = await admin
        .from("profiles")
        .select("id")
        .eq("email", email.trim().toLowerCase())
        .limit(2);
      if (profileError || profiles?.length !== 1 || !profiles[0]?.id) {
        return {
          sent: false,
          provider: "supabase_auth",
          errorCode: "signup_user_lookup_failed",
        };
      }
      userId = profiles[0].id;
    }
    if (!userId) {
      return {
        sent: false,
        provider: "supabase_auth",
        errorCode: "signup_user_lookup_failed",
      };
    }

    const { data: userData, error: userError } =
      await admin.auth.admin.getUserById(userId);
    const user = userData?.user;
    if (
      userError ||
      !user ||
      user.email?.trim().toLowerCase() !== email.trim().toLowerCase()
    ) {
      return {
        sent: false,
        provider: "supabase_auth",
        errorCode: "signup_user_lookup_failed",
      };
    }
    if (user.email_confirmed_at) {
      return {
        sent: false,
        provider: "supabase_auth",
        errorCode: "signup_already_verified",
      };
    }

    const issuedToken = issueSignupVerificationToken(user.id);
    const { error: metadataUpdateError } = await admin.auth.admin.updateUserById(
      user.id,
      {
        app_metadata: {
          ...(user.app_metadata ?? {}),
          signup_verify_nonce: issuedToken.nonce,
          signup_verify_exp: issuedToken.expiresAt,
        },
      },
    );
    if (metadataUpdateError) {
      return {
        sent: false,
        provider: "supabase_auth",
        errorCode: "signup_verification_token_persist_failed",
      };
    }

    const verificationLink = `${publicAppOrigin()}/auth?${new URLSearchParams({
      type: "signup",
      verify_token: issuedToken.token,
    }).toString()}`;
    const response = await sendEmailViaProvider(
      {
        method: "POST",
        headers: { "Idempotency-Key": `signup-verification/${idempotencyKey}` },
        body: {
          from: process.env.MAIL_FROM,
          to: [email],
          ...buildSignupVerificationEmail(verificationLink),
        },
      },
      { timeoutMs: SIGNUP_VERIFICATION_EMAIL_TIMEOUT_MS },
    );
    if (!response.ok) {
      return {
        sent: false,
        provider: "resend",
        statusCode: response.status,
        errorCode: await resendErrorCode(response),
      };
    }
    return { sent: true, provider: "resend" };
  } catch (error) {
    return {
      sent: false,
      provider: "resend",
      errorCode: safeProviderErrorCode(error, "verification_delivery_failed"),
      ...(providerStatusCode(error) !== undefined
        ? { statusCode: providerStatusCode(error) }
        : {}),
    };
  }
}

export async function createPendingTherapist(
  admin: SupabaseClient,
  input: {
    email: string;
    full_name: string;
    phone: string;
    profession: string;
    license_number: string;
    institution: string;
    password: string;
  },
): Promise<{ userId: string } | { error: string; status: number }> {
  const { data, error } = await admin.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    ban_duration: BAN_DURATION_BLOCKED,
    user_metadata: {
      full_name: input.full_name,
      profession: input.profession,
      pending_join_request: true,
    },
  } as any);
  if (error || !data?.user) {
    const message = error?.message || "שגיאה ביצירת החשבון";
    if (/already|registered|exists/i.test(message)) {
      return { error: "כבר קיים חשבון עם אימייל זה", status: 409 };
    }
    return { error: message, status: 500 };
  }

  const { error: profileError } = await admin
    .from("profiles")
    .update({
      full_name: input.full_name,
      email: input.email,
      phone: input.phone || null,
      profession: input.profession || null,
      license_number: input.license_number || null,
      institution: input.institution || null,
      subscription_status: "free",
      subscription_expires_at: null,
      payment_status: "unpaid",
      is_admin: false,
    })
    .eq("id", data.user.id);
  if (profileError) {
    try {
      await admin.auth.admin.deleteUser(data.user.id);
    } catch {
      // best-effort rollback
    }
    return { error: "שגיאה ביצירת פרופיל המשתמש", status: 500 };
  }
  return { userId: data.user.id };
}

export async function activatePendingTherapist(
  admin: SupabaseClient,
  userId: string,
  input: InviteUserInput,
): Promise<{ userId: string; emailed: boolean } | { error: string; status: number }> {
  // Pending accounts come from the public join flow. Never trust stale
  // subscription/payment fields when the manager activates one.
  const profileValues = profileFieldsFromInvite(
    { ...input, ...permanentFreeAccountFields() },
    { isAdmin: true },
  );
  const { email, payment_method, payment_status, payment_notes, phone, ...coreProfile } = {
    ...profileValues,
    email: input.email,
    phone: input.phone || null,
  };
  const { error: profileError } = await admin.from("profiles").update(coreProfile).eq("id", userId);
  if (profileError) return { error: "שגיאה בעדכון פרופיל המשתמש", status: 500 };

  const { error: extrasError } = await admin
    .from("profiles")
    .update({ email, payment_method, payment_status, payment_notes, phone })
    .eq("id", userId);
  if (extrasError) {
    console.warn("[invite-user] optional profile columns not updated:", extrasError.message);
  }

  const { error: authError } = await admin.auth.admin.updateUserById(userId, {
    ban_duration: BAN_DURATION_CLEAR,
    user_metadata: {
      full_name: input.full_name,
      pending_join_request: false,
    },
  });
  if (authError) return { error: "שגיאה בהפעלת חשבון המשתמש", status: 500 };
  return { userId, emailed: false };
}

/**
 * Convert legacy trial profiles to the permanent free entitlement without
 * touching children, sessions, documents, or billing history.
 *
 * The profile IDs are deliberately supplied by the caller instead of querying
 * every trial profile. This keeps the one-time migration reviewable and safe
 * to rerun in an environment that may contain unrelated trial records.
 */
export async function normalizeLegacyTrialProfiles(
  admin: SupabaseClient,
  profileIds: readonly string[],
): Promise<number> {
  return (await normalizeLegacyTrialProfilesWithIds(admin, profileIds)).length;
}

export interface LegacyTrialMigrationResult {
  profileIds: string[];
  changedCount: number;
}

export interface LegacyTrialProfileEntitlement {
  id: string;
  subscription_status: string | null;
  subscription_expires_at: string | null;
  payment_method: string | null;
  payment_status: string | null;
  payment_notes: string | null;
}

export type LegacyTrialExpirationFilter = "all" | "expired" | "active" | "none";

export interface LegacyTrialPreviewOptions {
  page?: number;
  pageSize?: number;
  profileIdSearch?: string;
  paymentStatus?: string;
  paymentMethod?: string;
  expirationFilter?: LegacyTrialExpirationFilter;
}

export interface LegacyTrialPreviewPage {
  profiles: LegacyTrialProfileEntitlement[];
  totalCount: number;
  scopeCount: number;
  page: number;
  pageSize: number;
}

export function parseLegacyTrialProfileIds(
  rawProfileIds: string | null | undefined,
): string[] {
  return [...new Set(
    (rawProfileIds ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  )];
}

/**
 * Read the entitlement fields for an explicitly scoped set of profiles.
 * Passing no IDs is intentionally a no-op rather than a query for every trial.
 */
export async function previewLegacyTrialProfiles(
  admin: SupabaseClient,
  profileIds: readonly string[],
): Promise<LegacyTrialProfileEntitlement[]> {
  if (profileIds.length === 0) return [];
  const { data, error } = await admin
    .from("profiles")
    .select(
      "id, subscription_status, subscription_expires_at, payment_method, payment_status, payment_notes",
    )
    .in("id", [...new Set(profileIds.map((id) => id.trim()).filter(Boolean))]);
  if (error) throw error;
  return (data ?? []) as LegacyTrialProfileEntitlement[];
}

function escapeIlikeSearch(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

function applyLegacyTrialScope(
  query: any,
  profileIds: readonly string[],
  options: LegacyTrialPreviewOptions,
) {
  const scopedProfileIds = [...new Set(profileIds.map((id) => id.trim()).filter(Boolean))];
  if (scopedProfileIds.length) {
    query = query.in("id", scopedProfileIds);
  } else {
    query = query.eq("subscription_status", "trial");
  }

  const profileIdSearch = options.profileIdSearch?.trim();
  if (profileIdSearch) {
    query = query.ilike("id", `%${escapeIlikeSearch(profileIdSearch)}%`);
  }

  if (options.paymentStatus && options.paymentStatus !== "all") {
    query =
      options.paymentStatus === "__none__"
        ? query.is("payment_status", null)
        : query.eq("payment_status", options.paymentStatus);
  }

  if (options.paymentMethod && options.paymentMethod !== "all") {
    query =
      options.paymentMethod === "__none__"
        ? query.is("payment_method", null)
        : query.eq("payment_method", options.paymentMethod);
  }

  const expirationFilter = options.expirationFilter ?? "all";
  if (expirationFilter === "none") {
    query = query.is("subscription_expires_at", null);
  } else if (expirationFilter === "expired") {
    query = query.not("subscription_expires_at", "is", null)
      .lte("subscription_expires_at", new Date().toISOString());
  } else if (expirationFilter === "active") {
    query = query.not("subscription_expires_at", "is", null)
      .gt("subscription_expires_at", new Date().toISOString());
  }

  return query;
}

/**
 * Read one bounded, filtered page of entitlement fields. Counts are returned
 * separately so the browser can render pagination without loading the full
 * review scope.
 */
export async function previewLegacyTrialProfilesPage(
  admin: SupabaseClient,
  profileIds: readonly string[],
  options: LegacyTrialPreviewOptions = {},
): Promise<LegacyTrialPreviewPage> {
  const scopedProfileIds = [...new Set(profileIds.map((id) => id.trim()).filter(Boolean))];
  const page = Number.isInteger(options.page) && (options.page as number) > 0 ? (options.page as number) : 1;
  const pageSize =
    Number.isInteger(options.pageSize) && (options.pageSize as number) > 0
      ? Math.min(options.pageSize as number, 500)
      : 50;
  if (scopedProfileIds.length === 0 && profileIds.length > 0) {
    return { profiles: [], totalCount: 0, scopeCount: 0, page, pageSize };
  }

  const filteredQuery = applyLegacyTrialScope(
    admin
      .from("profiles")
      .select(
        "id, subscription_status, subscription_expires_at, payment_method, payment_status, payment_notes",
        { count: "exact" },
      ),
    scopedProfileIds,
    options,
  );
  const { data, error, count } = await filteredQuery
    .order("id", { ascending: true })
    .range((page - 1) * pageSize, page * pageSize - 1);
  if (error) throw error;

  const scopeQuery = applyLegacyTrialScope(
    admin.from("profiles").select("id", { count: "exact", head: true }),
    scopedProfileIds,
    {},
  );
  const { count: scopeCount, error: scopeError } = await scopeQuery;
  if (scopeError) throw scopeError;

  return {
    profiles: (data ?? []) as LegacyTrialProfileEntitlement[],
    totalCount: count ?? (data ?? []).length,
    scopeCount: scopeCount ?? count ?? (data ?? []).length,
    page,
    pageSize,
  };
}

/**
 * Update only the explicitly scoped trial profiles and return the exact rows
 * that changed. The status predicate is part of the update, so a rerun is
 * idempotent and a non-trial profile can never be converted accidentally.
 */
export async function normalizeLegacyTrialProfilesWithIds(
  admin: SupabaseClient,
  profileIds: readonly string[],
): Promise<string[]> {
  const scopedProfileIds = [...new Set(profileIds.map((id) => id.trim()).filter(Boolean))];
  if (scopedProfileIds.length === 0) return [];

  const { data, error } = await admin
    .from("profiles")
    .update({
      subscription_status: "free",
      subscription_expires_at: null,
      payment_method: null,
      payment_status: "unpaid",
      payment_notes: null,
      updated_at: new Date().toISOString(),
    })
    .eq("subscription_status", "trial")
    .in("id", scopedProfileIds)
    .select("id");
  if (error) throw error;
  return (data ?? []).map((profile) => profile.id as string);
}

/**
 * Run the one-time startup migration using the explicitly configured scope.
 *
 * Keeping the environment parsing next to the normalizer makes the startup
 * contract testable without booting the whole API server or querying every
 * trial profile.
 */
export async function runStartupLegacyTrialMigration(
  admin: SupabaseClient,
  rawProfileIds = process.env["LEGACY_TRIAL_PROFILE_IDS"],
): Promise<LegacyTrialMigrationResult> {
  const profileIds = parseLegacyTrialProfileIds(rawProfileIds);

  return {
    profileIds,
    changedCount: await normalizeLegacyTrialProfiles(admin, profileIds),
  };
}

/** Keep the free patient policy and published admin-managed prices canonical. */
export async function enforcePermanentFreePolicy(admin: SupabaseClient): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await admin.from("system_settings").upsert(
    [
      { key: "free_child_limit", value: String(DEFAULT_FREE_CHILD_LIMIT), updated_at: now },
      { key: "monthly_price_per_therapist", value: "49", updated_at: now },
      { key: "yearly_price_per_therapist", value: "490", updated_at: now },
    ],
    { onConflict: "key" },
  );
  if (error) throw error;
}

export function profileFieldsFromInvite(
  input: InviteUserInput,
  options: { isAdmin: boolean },
) {
  // Self-signup is never allowed to choose its own entitlement. Keeping this
  // rule here (rather than only in the public route) protects every future
  // caller that provisions a non-admin user.
  const selfSignup = !options.isAdmin;
  const requestedStatus = input.subscription_status === "trial" ? "free" : input.subscription_status;
  const subscriptionStatus = selfSignup ? "free" : requestedStatus;
  const expires = selfSignup || subscriptionStatus === "free"
    ? null
    : input.subscription_expires_at;

  return {
    full_name: input.full_name,
    id_number: input.id_number || null,
    profession: input.profession || null,
    license_number: input.license_number || null,
    institution: input.institution || null,
    organization_id: options.isAdmin ? input.organization_id : null,
    subscription_status: subscriptionStatus,
    subscription_expires_at: expires,
    payment_method: selfSignup ? null : input.payment_method,
    payment_status: selfSignup ? "unpaid" : input.payment_status,
    payment_notes: selfSignup ? null : input.payment_notes,
    phone: input.phone || null,
    is_admin: options.isAdmin && input.is_admin,
  };
}

export async function inviteAndProvisionUser(
  admin: SupabaseClient,
  input: InviteUserInput,
  options: {
    callerIsAdmin: boolean;
    forcePasswordChange?: boolean;
    sendWelcomeMessage?: boolean;
    signupAttribution?: SignupAttribution;
  },
): Promise<{ userId: string; emailed: boolean } | { error: string; status: number }> {
  if (input.id_number) {
    const { data: existingUsers, error: existingError } = await admin
      .from("profiles")
      .select("id")
      .eq("id_number", input.id_number);
    if (existingError) {
      return { error: "שגיאה בבדיקת משתמש קיים", status: 500 };
    }
    if (existingUsers && existingUsers.length > 0) {
      return { error: "משתמש עם מספר זהות זה כבר קיים", status: 409 };
    }
  }

  const { data: existingByEmail, error: emailLookupError } = await admin
    .from("profiles")
    .select("id")
    .eq("email", input.email);
  if (!emailLookupError && existingByEmail && existingByEmail.length > 0) {
    return { error: "משתמש עם אימייל זה כבר קיים", status: 409 };
  }

  const profileValues = profileFieldsFromInvite(input, {
    isAdmin: options.callerIsAdmin,
  });
  let userId: string;
  let emailed = true;
  if (input.password) {
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: input.email,
      password: input.password,
      // Only administrator-driven provisioning may skip proving email
      // ownership. Keep the safe default here, not just in the public route.
      email_confirm: options.callerIsAdmin,
      user_metadata: {
        full_name: input.full_name,
        id_number: input.id_number || null,
        is_admin: profileValues.is_admin,
        subscription_status: profileValues.subscription_status,
        ...(options.forcePasswordChange ? { must_change_password: true } : {}),
        ...(options.signupAttribution
          ? { signup_attribution: options.signupAttribution }
          : {}),
      },
    } as any);
    if (createError || !created?.user) {
      const message = createError?.message || "שגיאה ביצירת חשבון המשתמש";
      if (/already|registered|exists/i.test(message)) {
        return { error: "משתמש עם אימייל זה כבר קיים", status: 409 };
      }
      if (!options.callerIsAdmin) {
        const code = typeof createError?.code === "string" ? createError.code : "";
        if (/weak_password/i.test(code) || /password.*(weak|short|at least)/i.test(message)) {
          return { error: "הסיסמה אינה עומדת בדרישות. יש לבחור סיסמה חזקה יותר.", status: 400 };
        }
        if (/invalid_email|email_address_invalid/i.test(code) || /invalid email/i.test(message)) {
          return { error: "כתובת האימייל אינה תקינה. בדקו אותה ונסו שוב.", status: 400 };
        }
        if (/rate.?limit|too many requests|429/i.test(`${code} ${message}`)) {
          return { error: "נשלחו יותר מדי בקשות בזמן קצר. המתינו מעט ונסו שוב.", status: 429 };
        }
        return { error: "לא ניתן ליצור את החשבון כרגע. הפרטים נשמרו רק אם התקבלה הודעת הצלחה; אפשר לנסות שוב.", status: 503 };
      }
      return { error: message, status: 500 };
    }
    userId = created.user.id;
    if (options.sendWelcomeMessage !== false) {
      emailed = await sendWelcomeEmail(input.email, userId);
    } else {
      emailed = false;
    }
  } else {
    const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(
      input.email,
      {
        data: {
          full_name: input.full_name,
          id_number: input.id_number || null,
          is_admin: profileValues.is_admin,
          subscription_status: profileValues.subscription_status,
          ...(options.signupAttribution
            ? { signup_attribution: options.signupAttribution }
            : {}),
        },
        redirectTo: inviteRedirectTo(),
      },
    );
    if (inviteError || !invited?.user) {
      const message = inviteError?.message || "שגיאה בשליחת הזמנה";
      if (/already|registered|exists/i.test(message)) {
        return { error: "משתמש עם אימייל זה כבר קיים", status: 409 };
      }
      return { error: message, status: 500 };
    }
    userId = invited.user.id;
  }

  const { email, payment_method, payment_status, payment_notes, phone, ...coreProfile } = {
    ...profileValues,
    email: input.email,
    phone: input.phone || null,
  };

  const { error: profileError } = await admin
    .from("profiles")
    .update(coreProfile)
    .eq("id", userId);

  if (profileError) {
    try {
      await admin.auth.admin.deleteUser(userId);
    } catch {
      // rollback best-effort
    }
    return { error: "שגיאה בעדכון פרופיל המשתמש", status: 500 };
  }

  const { error: extrasError } = await admin
    .from("profiles")
    .update({ email, payment_method, payment_status, payment_notes, phone })
    .eq("id", userId);
  if (extrasError) {
    // A self-signup must never be reported as successful with an unknown
    // payment state. The setup SQL creates these columns, so fail closed if
    // the live schema is not ready and remove the just-created Auth user.
    try {
      await admin.auth.admin.deleteUser(userId);
    } catch {
      // best-effort rollback
    }
    return { error: "שגיאה בשמירת נתוני התשלום של המשתמש", status: 500 };
  }

  return { userId, emailed };
}
