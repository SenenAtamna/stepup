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
export const REDACTED_TOKEN = "[REDACTED]";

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

// Israeli national ID — 9 consecutive digits (no separators).
const ID_BARE_RE = /\b\d{9}\b/g;

// ID written in additional real-world formats: an ID keyword (HE "תעודת זהות" /
// "מספר זהות" / "ת.ז" / 'ת"ז' / EN "ID") followed by a digit group that may carry
// separators or a prefix (e.g. "ת.ז 12-345678-9", "ID number 123-456-789"). A short
// non-digit gap is allowed so an intervening word ("מספר") doesn't defeat the anchor;
// only the digits are redacted, the keyword stays for context.
const ID_KEYWORD_RE =
  /(תעודת\s*זהות|מספר\s*זהות|מס['׳]\s*זהות|ת\s*['׳"]\s*ז\.?|ת\s*\.\s*ז\.?|\bID(?:\s*(?:number|no\.?|#))?)([^\d\n]{0,15}?)(\d[\d.\-/]{5,12}\d)/gi;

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
  /(?<![\u0590-\u05FF])([בלמשהו]{0,2}(?:אימא|אמא|אבא|סבתא|סבא|דודה|דוד|אחות))\s+([\u0590-\u05FF]{2,12})(?![\u0590-\u05FF])/g;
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

  // 1) Structured identifiers — order matters (email, then phone, then IDs:
  //    keyword-anchored formats first, then bare 9-digit IDs).
  out = out.replace(EMAIL_RE, EMAIL_TOKEN);
  out = out.replace(PHONE_RE, PHONE_TOKEN);
  out = out.replace(ID_KEYWORD_RE, (_m, kw, gap) => `${kw}${gap}${ID_TOKEN}`);
  out = out.replace(ID_BARE_RE, ID_TOKEN);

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
      out = out.replace(new RegExp(escapeRegExp(value), "gi"), REDACTED_TOKEN);
    }
  }

  return out;
}

// Record fields that may hold a known related-person name or contact detail
// (parent / guardian / sibling / emergency contact). The patient record schema may
// not currently include these, but when any are present their exact values are
// redacted verbatim wherever they appear in free text — record-driven redaction
// that complements the pattern-based relative/contact matching above.
const KNOWN_IDENTIFIER_FIELDS = [
  "parent_name", "parent_names", "parents_name", "guardian_name", "guardians_name",
  "mother_name", "father_name", "mom_name", "dad_name",
  "sibling_name", "sibling_names", "brother_name", "sister_name", "caregiver_name",
  "contact_name", "emergency_contact", "emergency_contact_name",
  "parent_phone", "parents_phone", "guardian_phone", "contact_phone", "emergency_phone",
  "parent_email", "guardian_email", "contact_email",
  "phone", "email", "address", "home_address",
];

/**
 * Collects known related-person / contact identifier values from a patient record
 * so they can be passed as `RedactionContext.extraValues` and scrubbed verbatim.
 * Reads string and string-array fields only; ignores empty/non-string values.
 */
export function collectKnownIdentifiers(record: any): string[] {
  if (!record || typeof record !== "object") return [];
  const out: string[] = [];
  for (const field of KNOWN_IDENTIFIER_FIELDS) {
    const value = record[field];
    if (typeof value === "string" && value.trim().length >= 2) {
      out.push(value.trim());
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === "string" && item.trim().length >= 2) {
          out.push(item.trim());
        }
      }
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
