export type OrganizationClinicalProfileContent = {
  diagnosis: string;
  background: string;
  answers: Record<string, string[]>;
  notes: Record<string, string>;
  strengths: string;
  adaptations: string;
};

export type OrganizationClinicalProfile = {
  id: string;
  childId: string;
  therapistId: string;
  therapistName: string;
  profession: string;
  content: OrganizationClinicalProfileContent;
  updatedAt: string;
  isComplete: boolean;
};

export const emptyOrganizationClinicalProfile = (): OrganizationClinicalProfileContent => ({
  diagnosis: "",
  background: "",
  answers: {},
  notes: {},
  strengths: "",
  adaptations: "",
});

export function hasOrganizationClinicalProfileDetails(
  content: OrganizationClinicalProfileContent,
): boolean {
  return Boolean(
    content.diagnosis.trim()
    || content.background.trim()
    || content.strengths.trim()
    || content.adaptations.trim()
    || Object.values(content.answers).some((values) => values.length > 0)
    || Object.values(content.notes).some((note) => note.trim()),
  );
}

export function isOrganizationClinicalProfileComplete(
  content: OrganizationClinicalProfileContent,
): boolean {
  const hasFunctionalDetail = Object.values(content.answers)
    .some((values) => values.some((value) => value.trim()))
    || Object.values(content.notes).some((note) => note.trim());
  const hasContext = Boolean(
    content.background.trim()
    || content.strengths.trim()
    || content.adaptations.trim(),
  );
  return hasFunctionalDetail && hasContext;
}
