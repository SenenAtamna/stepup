import type { DiagnosisStatus } from "@/utils/diagnosis";
import type { DomainSection } from "@/utils/profession-form-config";
import { hasQuestionnaireNoteContent } from "@/utils/questionnaire-storage";

export type OrganizationClinicalProfileContent = {
  diagnosis: string;
  diagnosisStatus?: DiagnosisStatus;
  selectedDomainIds?: string[];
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
  diagnosisStatus: "none",
  selectedDomainIds: [],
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
  domains?: readonly DomainSection[],
): boolean {
  const hasContext = Boolean(
    content.background.trim()
    || content.strengths.trim()
    || content.adaptations.trim(),
  );
  if (!hasContext) return false;
  if (content.selectedDomainIds !== undefined) {
    if (!content.selectedDomainIds.length || !domains) return false;
    const selected = domains.filter((domain) => content.selectedDomainIds?.includes(domain.id));
    if (selected.length !== content.selectedDomainIds.length) return false;
    return selected.every((domain) =>
      domain.questions.some((question) =>
        (content.answers[question.id] || []).some((answer) => answer.trim()),
      ) || hasQuestionnaireNoteContent(content.notes[domain.id] || ""),
    );
  }
  const hasFunctionalDetail = Object.values(content.answers)
    .some((values) => values.some((value) => value.trim()))
    || Object.values(content.notes).some((note) => note.trim());
  return hasFunctionalDetail;
}
