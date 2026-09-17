export interface ProfessionalProfile {
  profession?: string | null;
  idNumber?: string | null;
  birthDate?: string | null;
  licenseNumber?: string | null;
  institution?: string | null;
  organizationRole?: string | null;
  isAdmin?: boolean | null;
}

/** A therapist cannot use the dashboard until these report-facing details exist. */
export function needsProfessionalProfileCompletion(profile: ProfessionalProfile | null): boolean {
  // Organization managers use the school/clinic workspace and are not
  // therapists. Their profile intentionally has no clinical license details.
  if (profile?.organizationRole === "manager" && !profile?.isAdmin) return false;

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