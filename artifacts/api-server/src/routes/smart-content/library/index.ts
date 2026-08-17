// Document library for AI grounding — official Israeli special-education
// templates uploaded by the user (md/ at the repo root), staged as generated
// TS modules by scripts/generate-library.mjs.
//
// Adding a future document (e.g. an OT report template):
//   1. Drop the .md file under md/<role>/.
//   2. Add a MANIFEST entry in scripts/generate-library.mjs and re-run it.
//   3. Map the export here (e.g. into REPORT_TEMPLATE_LIBRARY).
import { GOAL_DRAFTING_GUIDELINES } from "./generated/goal-drafting-guidelines";
import { IEP_PRINCIPLES } from "./generated/iep-principles";
import { IMPROVEMENT_FEEDBACK_17_08 } from "./generated/improvement-feedback";
import { IEP_FORMAT_A } from "./generated/iep-format-a";
import { IEP_FORMAT_B } from "./generated/iep-format-b";
import { GOALS_AND_OBJECTIVES_BANK } from "./generated/goals-bank";
import { REPORT_TEMPLATE_SLP } from "./generated/report-slp";
import { REPORT_TEMPLATE_EMOTIONAL } from "./generated/report-emotional";
import { REPORT_TEMPLATE_BEHAVIOR_ANALYST } from "./generated/report-behavior-analyst";
import { REPORT_TEMPLATE_CLASS_TEACHER } from "./generated/report-class-teacher";
import { REPORT_TEMPLATE_PHYSIO } from "./generated/report-physio";

export {
  GOAL_DRAFTING_GUIDELINES,
  IEP_PRINCIPLES,
  IEP_FORMAT_A,
  IEP_FORMAT_B,
  GOALS_AND_OBJECTIVES_BANK,
  IMPROVEMENT_FEEDBACK_17_08,
};

/**
 * Combined grounding material for תל"א (IEP) generation:
 * official תל"א principles, goal-drafting/phrasing guidelines, and the two
 * official structured formats (א' + ב') as reference examples.
 * Informs content quality only — the output stays in the existing 5-section
 * JSON shape consumed by the Word export.
 */
export const IEP_LIBRARY_GROUNDING = `=== עקרונות לכתיבת תל"א (מסמך רשמי) ===
${IEP_PRINCIPLES}

=== הנחיות לניסוח מטרות לכתיבת תל"א (מסמך רשמי) ===
${GOAL_DRAFTING_GUIDELINES}

=== פורמט תל"א א' — תבנית רשמית (דוגמת מבנה ותוכן) ===
${IEP_FORMAT_A}

=== פורמט תל"א ב' — תבנית רשמית (דוגמת מבנה ותוכן) ===
${IEP_FORMAT_B}

=== נקודות לשיפור והנחיות ניסוח מחייבות (משוב 17.08 — גובר על כל דוגמה סותרת לעיל) ===
${IMPROVEMENT_FEEDBACK_17_08}`;

/**
 * Official profession-specific summary-report templates, keyed by the
 * normalized profession strings produced by normalizeProfession().
 * Professions without an uploaded template (e.g. ריפוי בעיסוק, פיזיותרפיה)
 * intentionally have no entry — callers fall back to existing guidance.
 */
const REPORT_TEMPLATE_LIBRARY: Record<string, string> = {
  "קלינאית תקשורת": REPORT_TEMPLATE_SLP,
  "טיפול רגשי": REPORT_TEMPLATE_EMOTIONAL,
  "מנתח/ת התנהגות": REPORT_TEMPLATE_BEHAVIOR_ANALYST,
  "חינוך (חינוך מיוחד)": REPORT_TEMPLATE_CLASS_TEACHER,
  "פיזיותרפיה": REPORT_TEMPLATE_PHYSIO,
};

/** Returns the official report template for a normalized profession, if one exists in the library. */
export function getLibraryReportTemplate(normalizedProfession: string): string | undefined {
  return REPORT_TEMPLATE_LIBRARY[normalizedProfession];
}
