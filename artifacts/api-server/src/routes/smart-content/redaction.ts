/**
 * PHI redaction egress guard.
 *
 * Pure helpers applied to text IMMEDIATELY before it is sent to the AI provider,
 * so that patient-identifying details never leave the system regardless of which
 * client path triggered the generation. These functions are intentionally pure
 * (no I/O) so they can be unit-tested in isolation.
 *
 * Design notes:
 * - The patient name is replaced with a restorable token ([PATIENT_NAME]) so the
 *   therapist still sees the real name in generated reports after restoration.
 * - All other categories (email / phone / id / dob / address / relative) are
 *   replaced with neutral, non-restorable tokens — they must never reappear in
 *   user-facing output.
 * - Dates are NOT blanket-redacted: session dates carry clinical value. Only a
 *   date that directly follows a birth keyword is treated as a date of birth.
 */

export const PATIENT_NAME_TOKEN = "[PATIENT_NAME]";
export const ID_TOKEN = "[PATIENT_ID]";
export const EMAIL_TOKEN = "[EMAIL]";
export const PHONE_TOKEN = "[PHONE]";
export const DOB_TOKEN = "[DOB]";
export const ADDRESS_TOKEN = "[ADDRESS]";
export const RELATIVE_TOKEN = "[RELATIVE]";

export interface RedactionContext {
  /** The patient's real name — redacted to a restorable [PATIENT_NAME] token. */
  patientName?: string | null;
  /** Extra exact strings to redact verbatim (e.g. stored contact fields). */
  extraValues?: Array<string | null | undefined>;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Email addresses.
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

// Israeli / international phone numbers (+972 or a leading 0, optional separators).
const PHONE_RE = /(?:\+972[-\s.]?|\b0)\d(?:[-\s.]?\d){7,9}\b/g;

// Israeli national ID — 9 consecutive digits.
const ID_RE = /\b\d{9}\b/g;

// Date of birth: a calendar date that follows a birth keyword (HE/EN), allowing a
// short non-digit gap (e.g. "נולד בתאריך 12/03/2019"). The intervening digit-free
// gap prevents bridging to an unrelated later date. Only the date is redacted; the
// keyword stays for clinical context.
const DOB_RE =
  /(תאריך\s*לידה|ת\.?\s*לידה|נולד[הות]?|יום\s*הולדת|date of birth|DOB|born)([^\d\n]{0,12}?)((?:\d{1,2}[./-]){2}\d{2,4})/gi;

// Street addresses: a street/address keyword followed by up to ~40 chars
// (until sentence punctuation or a newline).
const ADDRESS_RE =
  /(רחוב|רח['׳]|שדרות|שד['׳]|דרך|סמטה|מען|כתובת)\s+[^\n.,;:]{1,40}/g;

// Relative names: a relationship keyword immediately followed by a plausible
// given-name token. Conservative on purpose — common follow-on words are skipped
// to avoid eating clinical narrative (Hebrew has no casing to detect names).
const RELATIVE_RE =
  /(אימא|אמא|אבא|סבתא|סבא|דודה|דוד|אחות)\s+([\u0590-\u05FF]{2,12})/g;
const RELATIVE_STOPWORDS = new Set([
  "של", "שלה", "שלו", "שלהם", "היא", "הוא", "הם", "הן", "לא", "כן", "מאוד",
  "מספרת", "מספר", "מדווחת", "מדווח", "אמרה", "אמר", "ביקשה", "ביקש", "רוצה",
  "ציינה", "ציין", "טוענת", "טוען", "חושבת", "חושב", "שמה", "שם", "וגם", "אבל",
  "כי", "עם", "אצל", "בבית", "בבוקר", "מגיעה", "מגיע", "נוכחת", "נוכח",
]);

/**
 * Redacts PHI from a single string. Structured identifiers are always scrubbed
 * (so the guard works even if a caller forgets to pass context); the patient name
 * and any extra known values are scrubbed when provided in `ctx`.
 */
export function redactText(text: string, ctx: RedactionContext = {}): string {
  if (!text || typeof text !== "string") return text;
  let out = text;

  // 1) Structured identifiers — order matters (email, then phone, then bare ID).
  out = out.replace(EMAIL_RE, EMAIL_TOKEN);
  out = out.replace(PHONE_RE, PHONE_TOKEN);
  out = out.replace(ID_RE, ID_TOKEN);

  // 2) Keyword-anchored date of birth (redact only the date, keep the keyword).
  out = out.replace(DOB_RE, (_m, kw, sep) => `${kw}${sep}${DOB_TOKEN}`);

  // 3) Street addresses.
  out = out.replace(ADDRESS_RE, (_m, kw) => `${kw} ${ADDRESS_TOKEN}`);

  // 4) Relative names (skip common follow-on words to limit over-redaction).
  out = out.replace(RELATIVE_RE, (m, kw, nameTok) =>
    RELATIVE_STOPWORDS.has(nameTok) ? m : `${kw} ${RELATIVE_TOKEN}`,
  );

  // 5) Exact patient name (restorable token) + any extra known identifier values.
  const patientName = (ctx.patientName || "").trim();
  if (patientName.length >= 2) {
    out = out.replace(
      new RegExp(escapeRegExp(patientName), "gi"),
      PATIENT_NAME_TOKEN,
    );
  }
  for (const raw of ctx.extraValues || []) {
    const value = (raw || "").trim();
    if (value.length >= 2) {
      out = out.replace(new RegExp(escapeRegExp(value), "gi"), "[REDACTED]");
    }
  }

  return out;
}

/**
 * Restores the real patient name into AI output (replacing [PATIENT_NAME]) so the
 * therapist sees the real name. Deep-walks strings/arrays/objects. Other redacted
 * tokens are intentionally NOT restored. Safe to call on already-restored values.
 */
export function restorePatientName<T>(value: T, realName?: string | null): T {
  const name = (realName || "").trim();
  if (!name) return value;
  const walk = (v: any): any => {
    if (typeof v === "string") return v.split(PATIENT_NAME_TOKEN).join(name);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      const out: Record<string, any> = {};
      for (const k of Object.keys(v)) out[k] = walk(v[k]);
      return out;
    }
    return v;
  };
  return walk(value) as T;
}
