export interface OrganizationMembershipIdentity {
  organizationId?: string | null;
  organizationRole?: string | null;
}

export interface ProfessionalProfile {
  profession?: string | null;
  idNumber?: string | null;
  birthDate?: string | null;
  licenseNumber?: string | null;
  institution?: string | null;
  organizationRole?: string | null;
  organizationId?: string | null;
  isAdmin?: boolean | null;
  memberships?: OrganizationMembershipIdentity[] | null;
}

export function resolveWorkspaceIdentity(profile: {
  isAdmin?: boolean | null;
  organizationRole?: string | null;
  organizationId?: string | null;
  memberships?: OrganizationMembershipIdentity[] | null;
} | null) {
  const memberships = (profile?.memberships || []).flatMap((membership) => {
    const organizationId = membership.organizationId?.trim();
    const organizationRole = membership.organizationRole?.trim();
    return organizationId && organizationRole ? [{ organizationId, organizationRole }] : [];
  });
  const managerMembership = profile?.isAdmin
    ? undefined
    : memberships.find((membership) => membership.organizationRole === "manager");
  const organizationRole = profile?.organizationRole?.trim()
    || (profile?.isAdmin
      ? undefined
      : managerMembership?.organizationRole || memberships[0]?.organizationRole)
    || undefined;
  const organizationId = profile?.organizationId?.trim()
    || managerMembership?.organizationId
    || memberships[0]?.organizationId
    || undefined;
  return { organizationRole, organizationId, memberships };
}

/** A therapist cannot use the dashboard until these report-facing details exist. */
export function needsProfessionalProfileCompletion(profile: ProfessionalProfile | null): boolean {
  // Organization managers use the school/clinic workspace and are not
  // therapists. Their profile intentionally has no clinical license details.
  // An approved manager membership counts even when the profile role is blank.
  const identity = resolveWorkspaceIdentity(profile);
  if (identity.organizationRole === "manager" && !profile?.isAdmin) return false;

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