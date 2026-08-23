import { HELPER_LIBRARY, type HelperDocument } from "@/generated/helper-library";
import { getProfessionFormConfig } from "@/utils/profession-form-config";

/** Filled class-teacher IEP examples that include identifiable student text. */
const EXAMPLE_STUDENT_DOC_IDS = new Set(["iep_format_a", "iep_format_b"]);

export type HelperCategoryFilter = "all" | "questionnaire" | "guidelines";

export function questionnaireProfessionKey(docId: string): string | null {
  const prefix = "iep_questions_";
  if (!docId.startsWith(prefix)) return null;
  return docId.slice(prefix.length);
}

/**
 * Helper docs a therapist should actually see: their own IEP questionnaire
 * (or the generic fallback) plus shared writing guidance. Other professions'
 * questionnaires and filled student-example תל"א formats stay hidden.
 */
export function helpersForTherapist(profession?: string | null): HelperDocument[] {
  const key = getProfessionFormConfig(profession).professionKey;
  return HELPER_LIBRARY.filter((doc) => {
    if (EXAMPLE_STUDENT_DOC_IDS.has(doc.id)) return false;
    const questionKey = questionnaireProfessionKey(doc.id);
    if (!questionKey) return true;
    return questionKey === key;
  });
}

export function helperCategoryFilter(doc: HelperDocument): Exclude<HelperCategoryFilter, "all"> {
  return doc.id.startsWith("iep_questions_") ? "questionnaire" : "guidelines";
}

export function groupHelpersByCategory(docs: HelperDocument[]): Array<{
  category: string;
  docs: HelperDocument[];
}> {
  const order: string[] = [];
  const buckets = new Map<string, HelperDocument[]>();
  for (const doc of docs) {
    if (!buckets.has(doc.category)) {
      buckets.set(doc.category, []);
      order.push(doc.category);
    }
    buckets.get(doc.category)!.push(doc);
  }
  return order.map((category) => ({ category, docs: buckets.get(category)! }));
}

export function searchHelpers(docs: HelperDocument[], term: string): HelperDocument[] {
  const q = term.trim();
  if (!q) return docs;
  return docs.filter(
    (doc) =>
      doc.title.includes(q) ||
      doc.category.includes(q) ||
      doc.markdown.includes(q),
  );
}
