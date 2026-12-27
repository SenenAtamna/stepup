export type ClinicalAgeSource = "stored_age" | "birth_date" | "unavailable";

export interface ClinicalAgeResolution {
  age: number | null;
  source: ClinicalAgeSource;
}

export function normalizeClinicalAge(age: unknown): number | null {
  if (typeof age === "number") {
    return Number.isFinite(age) && age >= 0 && age <= 120 ? age : null;
  }
  if (typeof age !== "string") return null;
  const normalized = age.trim().replace(",", ".");
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 120 ? parsed : null;
}

function ageAtDateOfBirth(value: unknown, today: Date): number | null {
  if (typeof value !== "string") return null;
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const birthDate = new Date(Date.UTC(year, month - 1, day));
  if (
    birthDate.getUTCFullYear() !== year ||
    birthDate.getUTCMonth() !== month - 1 ||
    birthDate.getUTCDate() !== day
  ) {
    return null;
  }

  let age = today.getUTCFullYear() - year;
  if (
    today.getUTCMonth() < month - 1 ||
    (today.getUTCMonth() === month - 1 && today.getUTCDate() < day)
  ) {
    age -= 1;
  }
  return age >= 0 && age <= 120 ? age : null;
}

/**
 * Prefer a valid stored age, then resolve a supported ISO birth-date alias.
 * Blank input is never treated as age zero.
 */
export function resolveClinicalAgeFromProfile(
  child: unknown,
  today = new Date(),
): ClinicalAgeResolution {
  if (!child || typeof child !== "object" || Array.isArray(child)) {
    return { age: null, source: "unavailable" };
  }
  const profile = child as Record<string, unknown>;
  const storedAge = normalizeClinicalAge(profile.age);
  if (storedAge !== null) return { age: storedAge, source: "stored_age" };

  for (const field of [
    "birth_date",
    "birthDate",
    "date_of_birth",
    "dateOfBirth",
    "dob",
  ]) {
    const age = ageAtDateOfBirth(profile[field], today);
    if (age !== null) return { age, source: "birth_date" };
  }
  return { age: null, source: "unavailable" };
}
