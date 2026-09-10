export const PAYMENT_METHODS = [
  { value: "bit", label: "BIT" },
  { value: "bank_transfer", label: "העברה בנקאית" },
] as const;

export const PAYMENT_STATUSES = [
  { value: "unpaid", label: "טרם שולם" },
  { value: "pending", label: "ממתין לאישור" },
  { value: "paid", label: "שולם" },
] as const;

export const SUBSCRIPTION_STATUSES = [
  { value: "free", label: "חינם — מטופל אחד" },
  { value: "trial", label: "תקופת ניסיון" },
  { value: "active", label: "פעיל" },
  { value: "expired", label: "פג תוקף (חסום)" },
  { value: "cancelled", label: "מבוטל (חסום)" },
] as const;

export const SETTING_KEYS = {
  trialDays: "trial_days",
  trialChildLimit: "trial_child_limit",
  monthlyPricePerTherapist: "monthly_price_per_therapist",
  yearlyPricePerTherapist: "yearly_price_per_therapist",
  paymentInstructions: "payment_instructions",
  termsText: "terms_text",
} as const;

export const DEFAULT_TRIAL_DAYS = 14;
export const DEFAULT_TRIAL_CHILD_LIMIT = 1;
export const DEFAULT_FREE_CHILD_LIMIT = 1;
export const DEFAULT_MONTHLY_PRICE_PER_THERAPIST = 49;
export const DEFAULT_YEARLY_PRICE_PER_THERAPIST = 490;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number]["value"];
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]["value"];
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number]["value"];

export function paymentMethodLabel(value?: string | null): string {
  return PAYMENT_METHODS.find((m) => m.value === value)?.label || "לא צוין";
}

export function paymentStatusLabel(value?: string | null): string {
  return PAYMENT_STATUSES.find((s) => s.value === value)?.label || "לא צוין";
}

export function subscriptionStatusLabel(value?: string | null): string {
  return SUBSCRIPTION_STATUSES.find((s) => s.value === value)?.label || value || "לא צוין";
}

export function defaultExpiryDate(trialDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + Math.max(1, trialDays));
  return d.toISOString().slice(0, 10);
}

export function isExpiringSoon(expiresAt?: string | null, withinDays = 14): boolean {
  if (!expiresAt) return false;
  const expires = new Date(expiresAt);
  if (Number.isNaN(expires.getTime())) return false;
  const now = new Date();
  const limit = new Date();
  limit.setDate(now.getDate() + withinDays);
  return expires >= now && expires <= limit;
}

export function normalizePhone(value: string): string {
  return value.trim().replace(/[\s\-().]/g, "");
}

export function isValidPhone(value: string): boolean {
  const n = normalizePhone(value);
  if (/^\+972[1-9]\d{7,8}$/.test(n)) return true;
  if (/^0[1-9]\d{7,8}$/.test(n)) return true;
  return false;
}

export function isExpired(expiresAt?: string | null, status?: string | null): boolean {
  if (status === "expired" || status === "cancelled" || status === "canceled") return true;
  if (!expiresAt) return false;
  const expires = new Date(expiresAt);
  if (Number.isNaN(expires.getTime())) return false;
  return expires < new Date();
}
