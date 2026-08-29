export interface IepPdfChild {
  name: string;
  age?: number | string | null;
  diagnosis?: string | null;
}

export interface IepPdfData {
  childName: string;
  age?: number | string | null;
  diagnosis?: string | null;
  school_year?: unknown;
  summary?: unknown;
  strengths_and_successes?: unknown;
  present_level?: unknown;
  goals?: unknown;
  recommendations?: unknown;
  parent_recommendations?: unknown;
}

/**
 * Adapt a saved report into the same data contract used by the live IEP
 * generator. Optional fields intentionally remain optional for older reports.
 */
export function buildIepPdfData(
  reportContent: unknown,
  child: IepPdfChild,
): IepPdfData {
  const content =
    reportContent && typeof reportContent === "object"
      ? (reportContent as Record<string, unknown>)
      : {};

  return {
    childName: child.name,
    age: child.age,
    diagnosis: child.diagnosis,
    school_year: content.school_year,
    summary: content.summary,
    strengths_and_successes: content.strengths_and_successes,
    present_level: content.present_level,
    goals: content.goals,
    recommendations: content.recommendations,
    parent_recommendations: content.parent_recommendations,
  };
}

export function buildIepPdfFilename(childName: string, schoolYear?: unknown): string {
  const safeName =
    childName.trim().replace(/[\\/:*?"<>|]/g, "-") || "מטופל";
  const year = String(schoolYear ?? "").trim().replace(/[\\/:*?"<>|]/g, "-");
  return `תל"א_${safeName}${year ? `_${year}` : ""}.pdf`;
}