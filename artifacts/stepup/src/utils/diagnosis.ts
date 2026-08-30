export const AUTISM_DIAGNOSIS_DISPLAY_LABEL = "עם הרצף האוטיסטי";

function autismTermPattern(): RegExp {
  return /(?:\bASD\b|autism(?:\s+spectrum\s+disorder)?|(?:עם|על)?\s*ה?רצף\s+ה?אוטיסט(?:יות|ים|ית|י)?|ה?ספקטרום\s+ה?אוטיסט(?:יות|ים|ית|י)?|אוטיזם|אוטיסט(?:יות|ים|ית|י)?)/gi;
}

/**
 * Keeps the stored diagnosis untouched while using the requested,
 * respectful wording anywhere the diagnosis is shown to a therapist or in
 * an exported document.
 */
export function normalizeDiagnosisForDisplay(value: unknown): string {
  const diagnosis = String(value ?? "").trim();
  if (!diagnosis) return "";

  return diagnosis
    .replace(autismTermPattern(), AUTISM_DIAGNOSIS_DISPLAY_LABEL)
    .replace(/עם\s+עם הרצף האוטיסטי/g, "עם הרצף האוטיסטי")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Normalize legacy/generated report text without changing its JSON shape. */
export function normalizeAutismWording<T>(value: T): T {
  if (typeof value === "string") {
    return normalizeDiagnosisForDisplay(value) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeAutismWording(item)) as T;
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        normalizeAutismWording(item),
      ]),
    ) as T;
  }
  return value;
}