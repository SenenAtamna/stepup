/**
 * Therapist-facing Hebrew labels for stored technical values.
 * English tokens stay in the database / AI JSON; the UI never shows them.
 */

const STATUS_HE: Record<string, string> = {
  not_started: "טרם התחיל",
  in_progress: "בתהליך",
  achieved: "הושגה",
  progressing: "מתקדם",
  stagnant: "ללא שינוי משמעותי",
  not_addressed: "עדיין לא טופלה",
  good: "במגמת שיפור",
  moderate: "התקדמות מתונה",
  concerning: "דורש תשומת לב",
  critical: "דורש תשומת לב",
  warning: "לתשומת לב",
  info: "מידע",
  progress: "סיכום טיפול",
  stagnation: "ללא שינוי",
  achievement: "הישג",
  suggestion: "הצעה",
  fallback: "חלקי",
  general: "כללי",
  unknown: "",
};

const REPORT_KIND_HE: Record<string, string> = {
  iep: 'תל"א',
  iep_archive: 'תל"א (היסטוריה)',
  progress: "סיכום טיפול",
  summary: "סיכום טיפול",
  alert: "התראה",
  parent_snapshot: "עדכון להורים",
  treatment_summary: "סיכום טיפול",
};

const ASCII_TOKEN = /^[a-z0-9_+\-./ ()]+$/i;

export function hebrewStatus(value?: string | null): string {
  if (!value) return "";
  const trimmed = String(value).trim();
  if (!trimmed) return "";
  const mapped = STATUS_HE[trimmed.toLowerCase().replace(/\s+/g, "_")];
  if (mapped) return mapped;
  if (ASCII_TOKEN.test(trimmed)) return "";
  return trimmed;
}

export function hebrewReportKind(
  type?: string | null,
  contentKind?: string | null,
): string {
  const fromContent = contentKind
    ? REPORT_KIND_HE[contentKind] || hebrewStatus(contentKind)
    : "";
  if (fromContent) return fromContent;
  if (!type) return "מסמך";
  return REPORT_KIND_HE[type] || hebrewStatus(type) || "מסמך";
}

export function hebrewCategory(value?: string | null): string {
  return hebrewStatus(value);
}

export function isTechnicalEnglish(value?: string | null): boolean {
  if (!value) return false;
  const trimmed = String(value).trim();
  if (!trimmed) return false;
  if (STATUS_HE[trimmed.toLowerCase().replace(/\s+/g, "_")]) return true;
  return ASCII_TOKEN.test(trimmed) && /[a-z]/i.test(trimmed);
}
