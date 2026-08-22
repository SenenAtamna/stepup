export const ALLOWED_PROFESSION_LABELS = [
  "ריפוי בעיסוק",
  "קלינאות תקשורת",
  "חינוך מיוחד",
  "ניתוח התנהגות",
  "טיפול רגשי",
  "פיזיותרפיה",
] as const;

export const ALLOWED_SUBSCRIPTIONS = ["trial", "active", "expired", "cancelled"] as const;
export const ALLOWED_PAYMENT_METHODS = ["bit", "bank_transfer"] as const;
export const ALLOWED_PAYMENT_STATUSES = ["unpaid", "pending", "paid"] as const;

export const DEFAULT_TRIAL_DAYS = 14;
export const DEFAULT_TRIAL_CHILD_LIMIT = 3;

export type ProfessionLabel = (typeof ALLOWED_PROFESSION_LABELS)[number];

export function isAllowedProfession(value: string): value is ProfessionLabel {
  return (ALLOWED_PROFESSION_LABELS as readonly string[]).includes(value);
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

export function defaultExpiryIso(trialDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + Math.max(1, trialDays));
  return d.toISOString();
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

export function parseJoinRequestBody(
  body: Record<string, unknown> | null | undefined,
): { ok: true; value: { full_name: string; email: string; profession: string; institution: string; license_number: string; notes: string } } | { ok: false; error: string } {
  const raw = body || {};
  const email = parseEmail(raw.email);
  const full_name = parseOptionalString(raw.full_name);
  const profession = parseOptionalString(raw.profession);
  if (!email || !full_name || !profession) {
    return { ok: false, error: "יש למלא שם, אימייל ומקצוע" };
  }
  if (!isValidEmail(email)) {
    return { ok: false, error: "כתובת האימייל אינה תקינה" };
  }
  if (!isAllowedProfession(profession)) {
    return { ok: false, error: "יש לבחור מקצוע מהרשימה" };
  }
  return {
    ok: true,
    value: {
      full_name,
      email,
      profession,
      institution: parseOptionalString(raw.institution),
      license_number: parseOptionalString(raw.license_number),
      notes: parseOptionalString(raw.notes),
    },
  };
}
