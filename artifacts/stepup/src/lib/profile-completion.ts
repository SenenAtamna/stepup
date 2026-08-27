export interface ProfessionalProfile {
  profession?: string | null;
  idNumber?: string | null;
  birthDate?: string | null;
  licenseNumber?: string | null;
  institution?: string | null;
}

/** A therapist cannot use the dashboard until these report-facing details exist. */
export function needsProfessionalProfileCompletion(profile: ProfessionalProfile | null): boolean {
  const isBlank = (value: string | null | undefined) => !value?.trim();
  return Boolean(
    profile &&
    (isBlank(profile.profession) ||
      isBlank(profile.idNumber) ||
      isBlank(profile.birthDate) ||
      isBlank(profile.licenseNumber) ||
      isBlank(profile.institution)),
  );
}