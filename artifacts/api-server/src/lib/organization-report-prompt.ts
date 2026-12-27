type OrganizationReportType = "summary" | "parent_snapshot";

function isKindergartenTeacher(profession: unknown): boolean {
  return typeof profession === "string"
    && /(?:kindergarten_teacher|גננ[תים])/iu.test(profession.trim());
}

function stripDiagnosisFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripDiagnosisFields);
  if (!value || typeof value !== "object") return value;

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !/(?:diagnos|medical.?condition|clinical.?condition)/i.test(key))
      .map(([key, nested]) => [key, stripDiagnosisFields(nested)]),
  );
}

export function sanitizeOrganizationReportClinicalProfile(
  value: unknown,
  profession: unknown,
): Record<string, unknown> {
  const profile = value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  return isKindergartenTeacher(profession)
    ? stripDiagnosisFields(profile) as Record<string, unknown>
    : profile;
}

export function buildOrganizationReportUserPrompt(
  type: OrganizationReportType,
  organizationData: Record<string, unknown>,
): string {
  const child = organizationData.child && typeof organizationData.child === "object"
    ? organizationData.child as Record<string, unknown>
    : {};
  const safeData = {
    ...organizationData,
    clinicalProfile: sanitizeOrganizationReportClinicalProfile(
      organizationData.clinicalProfile,
      child.profession,
    ),
  };
  const reportName = type === "parent_snapshot" ? "עדכון להורים" : "סיכום טיפול";
  return `הפק/י ${reportName} בעברית על בסיס רשומות הארגון בלבד. אין להוסיף מידע שלא מופיע בנתונים.\n<organization_records_json>\n${JSON.stringify(safeData)}\n</organization_records_json>`;
}
