import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ALLOWED_PROFESSION_LABELS,
  defaultExpiryIso,
  isAllowedPaymentMethod,
  isAllowedPaymentStatus,
  isAllowedProfession,
  isAllowedSubscription,
  isValidPhone,
  normalizePhone,
  isValidEmail,
  parseEmail,
  parseOptionalString,
} from "./admin-catalog";
import { generateTemporaryPassword, sendWelcomeEmail } from "./welcome-email";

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
}

export function parseInviteUserBody(
  body: Record<string, unknown> | null | undefined,
  options: { requireProfession?: boolean } = {},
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

  if (typeof raw.password === "string" && raw.password.length > 0) {
    return {
      ok: false,
      status: 400,
      error: "אין לשלוח סיסמה מהלקוח. המערכת יוצרת סיסמה זמנית ושולחת אותה במייל.",
    };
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
    if (!profession || !isAllowedProfession(profession)) {
      return {
        ok: false,
        status: 400,
        error: `יש לבחור מקצוע מהרשימה: ${ALLOWED_PROFESSION_LABELS.join(", ")}`,
      };
    }
  }

  const subscription_status = isAllowedSubscription(requestedSubscription)
    ? requestedSubscription
    : "trial";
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
    },
  };
}

export async function fetchTrialDays(admin: SupabaseClient): Promise<number> {
  const { data } = await admin
    .from("system_settings")
    .select("value")
    .eq("key", "trial_days")
    .maybeSingle();
  const parsed = Number(data?.value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 14;
}

export function profileFieldsFromInvite(
  input: InviteUserInput,
  options: { trialDays: number; isAdmin: boolean },
) {
  const expires =
    input.subscription_expires_at ||
    (input.subscription_status === "trial" ? defaultExpiryIso(options.trialDays) : null);

  return {
    full_name: input.full_name,
    id_number: input.id_number || null,
    profession: input.profession || null,
    license_number: input.license_number || null,
    institution: input.institution || null,
    organization_id: options.isAdmin ? input.organization_id : null,
    subscription_status: input.subscription_status,
    subscription_expires_at: expires,
    payment_method: input.payment_method,
    payment_status: input.payment_status,
    payment_notes: input.payment_notes,
    phone: input.phone || null,
    is_admin: options.isAdmin && input.is_admin,
  };
}

export async function inviteAndProvisionUser(
  admin: SupabaseClient,
  input: InviteUserInput,
  options: { callerIsAdmin: boolean },
): Promise<
  | { userId: string; emailed: boolean; temporaryPassword: string }
  | { error: string; status: number }
> {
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

  const trialDays = await fetchTrialDays(admin);
  const profileValues = profileFieldsFromInvite(input, {
    trialDays,
    isAdmin: options.callerIsAdmin,
  });
  const temporaryPassword = generateTemporaryPassword();

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: input.email,
    password: temporaryPassword,
    email_confirm: true,
    user_metadata: {
      full_name: input.full_name,
      id_number: input.id_number || null,
      is_admin: profileValues.is_admin,
      subscription_status: profileValues.subscription_status,
    },
  });

  if (createError || !created?.user) {
    const message = createError?.message || "שגיאה ביצירת משתמש";
    if (/already|registered|exists/i.test(message)) {
      return { error: "משתמש עם אימייל זה כבר קיים", status: 409 };
    }
    return { error: message, status: 500 };
  }
  const userId = created.user.id;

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
    console.warn("[invite-user] optional profile columns not updated:", extrasError.message);
  }

  const mailed = await sendWelcomeEmail({
    fullName: input.full_name,
    email: input.email,
    password: temporaryPassword,
  });
  if (!mailed.ok) {
    console.warn("[invite-user] welcome email was not sent:", mailed.error);
  }

  return {
    userId,
    emailed: mailed.ok,
    temporaryPassword,
  };
}
