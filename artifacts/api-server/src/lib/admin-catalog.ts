export { DEFAULT_FREE_CHILD_LIMIT } from "@workspace/stepup-catalog";

export const ALLOWED_PROFESSION_LABELS = [
  "ריפוי בעיסוק",
  "קלינאות תקשורת",
  "חינוך מיוחד",
  "ניתוח התנהגות",
  "טיפול רגשי",
  "פיזיותרפיה",
] as const;

export const SELF_SIGNUP_PROFESSION_LABELS = [
  ...ALLOWED_PROFESSION_LABELS,
  "גננת",
] as const;

export const ALLOWED_SUBSCRIPTIONS = ["free", "active", "expired", "cancelled"] as const;
export const ALLOWED_PAYMENT_METHODS = ["bit", "bank_transfer"] as const;
export const ALLOWED_PAYMENT_STATUSES = ["unpaid", "pending", "paid"] as const;
export const MULTI_PATIENT_UPGRADE_PLANS = ["monthly", "annual"] as const;
export const MULTI_PATIENT_UPGRADE_REQUEST_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "resolved",
] as const;

export type ProfessionLabel = (typeof ALLOWED_PROFESSION_LABELS)[number];

export function isAllowedProfession(value: string): value is ProfessionLabel {
  return (ALLOWED_PROFESSION_LABELS as readonly string[]).includes(value);
}

export function isAllowedSelfSignupProfession(
  value: string,
): value is (typeof SELF_SIGNUP_PROFESSION_LABELS)[number] {
  return (SELF_SIGNUP_PROFESSION_LABELS as readonly string[]).includes(value);
}

export function isAllowedSubscription(value: string): boolean {
  return (ALLOWED_SUBSCRIPTIONS as readonly string[]).includes(value);
}

export function isAllowedPaymentMethod(value: string): boolean {
  return (ALLOWED_PAYMENT_METHODS as readonly string[]).includes(value);
}

export function isAllowedPaymentStatus(value: string): boolean {
  return (ALLOWED_PAYMENT_STATUSES as readonly string[]).includes(value);
}

export function isAllowedMultiPatientUpgradePlan(value: string): boolean {
  return (MULTI_PATIENT_UPGRADE_PLANS as readonly string[]).includes(value);
}

export function isAllowedMultiPatientUpgradeRequestStatus(value: string): boolean {
  return (MULTI_PATIENT_UPGRADE_REQUEST_STATUSES as readonly string[]).includes(value);
}

export function parseOptionalString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function parseEmail(value: unknown): string {
  return parseOptionalString(value).toLowerCase();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(value: string): boolean {
  return EMAIL_RE.test(value);
}

/** Strip spaces, dashes and parentheses so 050-123-4567 and +972 50... compare the same. */
export function normalizePhone(value: string): string {
  return value.trim().replace(/[\s\-().]/g, "");
}

/** Israeli mobile/landline (0X…) or +972, 9–10 national digits. */
export function isValidPhone(value: string): boolean {
  const n = normalizePhone(value);
  if (/^\+972[1-9]\d{7,8}$/.test(n)) return true;
  if (/^0[1-9]\d{7,8}$/.test(n)) return true;
  return false;
}

export function parseJoinRequestBody(
  body: Record<string, unknown> | null | undefined,
): { ok: true; value: { full_name: string; email: string; phone: string; service_updates_consent: boolean; email_marketing_consent: boolean; profession: string; notes: string; password: string } } | { ok: false; error: string } {
  const raw = body || {};
  const email = parseEmail(raw.email);
  const full_name = parseOptionalString(raw.full_name);
  const phone = normalizePhone(parseOptionalString(raw.phone));
  const service_updates_consent = raw.service_updates_consent === true;
  const email_marketing_consent = raw.email_marketing_consent === true;
  const profession = parseOptionalString(raw.profession);
  const password = typeof raw.password === "string" ? raw.password : "";
  if (!email || !full_name || !profession || !password) {
    return { ok: false, error: "יש למלא שם, אימייל, מקצוע וסיסמה" };
  }
  if (!isValidEmail(email)) {
    return { ok: false, error: "כתובת האימייל אינה תקינה" };
  }
  if (phone && !isValidPhone(phone)) {
    return { ok: false, error: "מספר הטלפון אינו תקין. הזינו מספר ישראלי, למשל 050-1234567" };
  }
  if (
    Object.prototype.hasOwnProperty.call(raw, "service_updates_consent") &&
    typeof raw.service_updates_consent !== "boolean"
  ) {
    return { ok: false, error: "בחירת עדכוני השירות אינה תקינה" };
  }
  if (
    Object.prototype.hasOwnProperty.call(raw, "email_marketing_consent") &&
    typeof raw.email_marketing_consent !== "boolean"
  ) {
    return { ok: false, error: "בחירת עדכוני המייל אינה תקינה" };
  }
  if (!isAllowedSelfSignupProfession(profession)) {
    return { ok: false, error: "יש לבחור מקצוע מהרשימה" };
  }
  if (password.length < 8) {
    return { ok: false, error: "הסיסמה חייבת להכיל לפחות 8 תווים" };
  }
  return {
    ok: true,
    value: {
      full_name,
      email,
      phone,
      service_updates_consent,
      email_marketing_consent,
      profession,
      notes: parseOptionalString(raw.notes),
      password,
    },
  };
}

const THERAPIST_PROFILE_FIELDS = [
  "full_name",
  "id_number",
  "birth_date",
  "profession",
  "license_number",
  "institution",
] as const;
const THERAPIST_CONTACT_FIELDS = ["phone", "service_updates_consent"] as const;

const ADMIN_MANAGED_PROFILE_FIELDS = [
  "organization_id",
  "subscription_status",
  "subscription_expires_at",
  "payment_method",
  "payment_status",
  "payment_notes",
  "payment_exempt",
  "payment_exempt_reason",
  "payment_exempt_until",
  "is_admin",
] as const;

export type TherapistProfileUpdate =
  Record<(typeof THERAPIST_PROFILE_FIELDS)[number], string> &
  Partial<{ phone: string | null; service_updates_consent: boolean }>;

/**
 * Profile information a therapist is allowed to maintain for themself.
 * Subscription, payment, organization, and privilege fields are deliberately
 * rejected rather than silently ignored so a client cannot mistake them for
 * editable self-service fields.
 */
export function parseTherapistProfileUpdate(
  body: unknown,
): { ok: true; value: TherapistProfileUpdate } | { ok: false; error: string; status: number } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, status: 400, error: "פרטי הפרופיל אינם תקינים" };
  }

  const raw = body as Record<string, unknown>;
  if (ADMIN_MANAGED_PROFILE_FIELDS.some((field) => Object.prototype.hasOwnProperty.call(raw, field))) {
    return {
      ok: false,
      status: 403,
      error: "שדות מנוי, תשלום וארגון מנוהלים על ידי מנהל המערכת בלבד",
    };
  }
  if (Object.keys(raw).some((field) =>
    !THERAPIST_PROFILE_FIELDS.includes(field as typeof THERAPIST_PROFILE_FIELDS[number]) &&
    !THERAPIST_CONTACT_FIELDS.includes(field as typeof THERAPIST_CONTACT_FIELDS[number])
  )) {
    return { ok: false, status: 400, error: "נשלח שדה פרופיל שאינו נתמך" };
  }

  const value = {
    full_name: parseOptionalString(raw.full_name),
    id_number: parseOptionalString(raw.id_number),
    birth_date: parseOptionalString(raw.birth_date),
    profession: parseOptionalString(raw.profession),
    license_number: parseOptionalString(raw.license_number),
    institution: parseOptionalString(raw.institution),
  };

  if (!value.full_name) {
    return { ok: false, status: 400, error: "יש למלא שם מלא" };
  }
  if (!value.profession || !isAllowedSelfSignupProfession(value.profession)) {
    return {
      ok: false,
      status: 400,
      error: `יש לבחור מקצוע מהרשימה: ${SELF_SIGNUP_PROFESSION_LABELS.join(", ")}`,
    };
  }
  if (value.birth_date) {
    const parsedBirthDate = new Date(`${value.birth_date}T00:00:00Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(value.birth_date) ||
      Number.isNaN(parsedBirthDate.getTime()) ||
      parsedBirthDate.toISOString().slice(0, 10) !== value.birth_date
    ) {
      return { ok: false, status: 400, error: "תאריך הלידה אינו תקין" };
    }
  }

  const result: TherapistProfileUpdate = { ...value };
  if (Object.prototype.hasOwnProperty.call(raw, "phone")) {
    if (typeof raw.phone !== "string" && raw.phone !== null) {
      return { ok: false, status: 400, error: "מספר הטלפון אינו תקין" };
    }
    const phone = normalizePhone(typeof raw.phone === "string" ? raw.phone : "");
    if (phone && !isValidPhone(phone)) {
      return { ok: false, status: 400, error: "מספר הטלפון אינו תקין. הזינו מספר ישראלי, למשל 050-1234567" };
    }
    result.phone = phone || null;
  }
  if (Object.prototype.hasOwnProperty.call(raw, "service_updates_consent")) {
    if (typeof raw.service_updates_consent !== "boolean") {
      return { ok: false, status: 400, error: "בחירת עדכוני השירות אינה תקינה" };
    }
    result.service_updates_consent = raw.service_updates_consent;
  }

  return { ok: true, value: result };
}
