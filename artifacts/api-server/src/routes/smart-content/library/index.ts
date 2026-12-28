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
import { COMPREHENSIVE_GOALS_BANK_V2 } from "./generated/comprehensive-goals-bank";
import { IEP_FORMAT_A } from "./generated/iep-format-a";
import { IEP_FORMAT_B } from "./generated/iep-format-b";
import { GOALS_AND_OBJECTIVES_BANK } from "./generated/goals-bank";
import { REPORT_TEMPLATE_SLP } from "./generated/report-slp";
import { REPORT_TEMPLATE_EMOTIONAL } from "./generated/report-emotional";
import { REPORT_TEMPLATE_BEHAVIOR_ANALYST } from "./generated/report-behavior-analyst";
import { REPORT_TEMPLATE_CLASS_TEACHER } from "./generated/report-class-teacher";
import { REPORT_TEMPLATE_PHYSIO } from "./generated/report-physio";
import { PROFESSION_QUESTIONNAIRES } from "./generated/profession-questionnaires";
import { PROFESSION_SESSION_NOTE_TEMPLATES } from "./generated/profession-session-note-templates";
import { PROFESSION_CLINICAL_DECISION_ENGINE } from "./generated/profession-clinical-decision-engine";
import { KINDERGARTEN_TEACHER_GOAL_BANK } from "./generated/kindergarten-teacher-goal-bank";
import {
  CUSTOM_DIAGNOSIS_IMPACT_OPTIONS,
  CUSTOM_DIAGNOSIS_IMPACT_TEXT,
  customDiagnosisImpactQuestionId,
} from "@workspace/stepup-catalog/custom-diagnosis-question";
import type { AgeBand, DiagnosisCluster } from "../../../lib/diagnosis";

export {
  GOAL_DRAFTING_GUIDELINES,
  IEP_PRINCIPLES,
  IEP_FORMAT_A,
  IEP_FORMAT_B,
  GOALS_AND_OBJECTIVES_BANK,
  COMPREHENSIVE_GOALS_BANK_V2,
  IMPROVEMENT_FEEDBACK_17_08,
  PROFESSION_QUESTIONNAIRES,
  PROFESSION_SESSION_NOTE_TEMPLATES,
  PROFESSION_CLINICAL_DECISION_ENGINE,
  KINDERGARTEN_TEACHER_GOAL_BANK,
};

export interface LibraryProfessionGoalBankItem {
  readonly id: string;
  readonly profession: string;
  readonly category: string;
  readonly base_goal: string;
  readonly indicators: readonly string[];
  readonly strategies: readonly string[];
  readonly accommodations: readonly string[];
  readonly objectives: readonly string[];
  readonly suggestedObjectives: readonly string[];
  readonly objective_success_criteria?: readonly string[];
  readonly age_min: number;
  readonly age_max: number;
  readonly timeline: string;
  readonly goal_group_id: string;
  readonly overarching_goal: string;
}

/**
 * The kindergarten teacher bank is a separate, approved source, not a clinical
 * decision-engine profession and not a database fallback. Age is required so
 * an unknown or out-of-range child profile cannot receive these goals.
 * `null` means this helper does not own the requested profession; an empty
 * array means it is the kindergarten role but no age-eligible goals exist.
 */
export function getLibraryProfessionGoalBank(
  profession: string,
  age?: number | null,
): LibraryProfessionGoalBankItem[] | null {
  const normalized = profession.trim().toLocaleLowerCase("he-IL");
  const isKindergartenTeacher =
    normalized === "kindergarten_teacher" ||
    normalized.includes("גננ") ||
    normalized.includes("kindergarten teacher");
  if (!isKindergartenTeacher) return null;
  if (typeof age !== "number" || !Number.isFinite(age)) return [];

  const bank = KINDERGARTEN_TEACHER_GOAL_BANK as unknown as {
    goals: Array<{
      id: string;
      profession: string;
      domain: string;
      goal_group_id: string;
      overarching_goal: string;
      min_age: number;
      max_age: number;
      goal: string;
      objectives: string[];
      objective_success_criteria?: string[];
      indicators: string[];
      strategies: string[];
      accommodations: string[];
      timeline: string;
    }>;
  };
  return bank.goals
    .filter((goal) => age >= goal.min_age && age <= goal.max_age)
    .map((goal) => ({
      id: goal.id,
      profession: "גננת",
      category: goal.domain,
      base_goal: goal.overarching_goal || goal.goal,
      indicators: [...goal.objectives, ...(goal.objective_success_criteria ?? []), ...goal.indicators],
      strategies: [
        ...goal.strategies,
        ...goal.accommodations.map((accommodation) => `התאמה: ${accommodation}`),
      ],
      accommodations: [...goal.accommodations],
      objectives: [...new Set([...goal.objectives, goal.goal])],
      suggestedObjectives: [goal.goal],
      objective_success_criteria: [...(goal.objective_success_criteria ?? [])],
      age_min: goal.min_age,
      age_max: goal.max_age,
      timeline: goal.timeline,
      goal_group_id: goal.goal_group_id,
      overarching_goal: goal.overarching_goal,
    }));
}

export interface LibraryQuestionnaireQuestion {
  readonly id: string;
  readonly text: string;
  readonly answerType: "single" | "multiple";
  readonly storageKey:
    | "sensory"
    | "motor_gross"
    | "motor_fine"
    | "social"
    | "cognitive"
    | "adl";
  readonly options: readonly string[];
  readonly ageBands?: readonly AgeBand[];
  readonly diagnosisClusters?: readonly DiagnosisCluster[];
}

export interface LibraryQuestionnaireCategory {
  readonly id: string;
  readonly label: string;
  readonly labelEn: string;
  readonly notesStorageKey: LibraryQuestionnaireQuestion["storageKey"];
  readonly questions: readonly LibraryQuestionnaireQuestion[];
}

export interface LibraryProfessionQuestionnaire {
  readonly key: string;
  readonly professionLabel: string;
  readonly aliases: readonly string[];
  readonly categories: readonly LibraryQuestionnaireCategory[];
}

const questionnaireLibrary = PROFESSION_QUESTIONNAIRES as unknown as Record<
  string,
  LibraryProfessionQuestionnaire
>;

const QUESTIONNAIRE_KEY_BY_NORMALIZED_PROFESSION: Record<string, string> = {
  "ריפוי בעיסוק": "occupational_therapist",
  "קלינאית תקשורת": "speech_language_pathologist",
  "חינוך (חינוך מיוחד)": "class_teacher",
  "מנתח/ת התנהגות": "behavior_analyst",
  "טיפול רגשי": "emotional_therapist",
  "פיזיותרפיה": "physical_therapist",
};

/**
 * Returns only the selected profession's questionnaire. Unknown roles receive
 * the neutral developmental fallback, never another discipline's examples.
 */
export function getLibraryProfessionQuestionnaire(
  normalizedProfession: string,
): LibraryProfessionQuestionnaire {
  const mappedKey = QUESTIONNAIRE_KEY_BY_NORMALIZED_PROFESSION[normalizedProfession];
  if (mappedKey) return questionnaireLibrary[mappedKey];

  // Profiles store the client's labels (for example "קלינאות תקשורת"), so match
  // the same keys and aliases the client uses to pick its questionnaire.
  const value = normalizedProfession.trim().toLocaleLowerCase("he-IL");
  const match = Object.values(questionnaireLibrary).find((questionnaire) =>
    questionnaire.key === value
    || questionnaire.aliases.some((alias) => value.includes(alias.toLocaleLowerCase("he-IL"))),
  );
  return match ?? questionnaireLibrary.generic;
}

/**
 * The questionnaire as therapists fill it in: library questions plus the
 * free-text diagnosis question the client adds to every domain.
 */
export function getProfileQuestionnaire(
  profession: string,
): LibraryProfessionQuestionnaire {
  const questionnaire = getLibraryProfessionQuestionnaire(profession);
  return {
    ...questionnaire,
    categories: questionnaire.categories.map((category) => ({
      ...category,
      questions: [
        ...category.questions,
        {
          id: customDiagnosisImpactQuestionId(category.id),
          text: CUSTOM_DIAGNOSIS_IMPACT_TEXT,
          answerType: "multiple" as const,
          storageKey: category.notesStorageKey,
          options: CUSTOM_DIAGNOSIS_IMPACT_OPTIONS,
        },
      ],
    })),
  };
}

/**
 * The domain that older unmarked values in a storage column belong to: the
 * first domain using it for notes, otherwise (motor_fine) the first writing to it.
 */
export function findStorageOwner(
  questionnaire: LibraryProfessionQuestionnaire,
  storageKey: string,
): LibraryQuestionnaireCategory | undefined {
  return questionnaire.categories.find((category) => category.notesStorageKey === storageKey)
    ?? questionnaire.categories.find((category) =>
      category.questions.some((question) => question.storageKey === storageKey));
}

export interface LibrarySessionNoteTemplate {
  readonly key: string;
  readonly professionLabel: string;
  readonly aliases: readonly string[];
  readonly content: string;
}

const sessionNoteTemplateLibrary =
  PROFESSION_SESSION_NOTE_TEMPLATES as unknown as Record<
    string,
    LibrarySessionNoteTemplate
  >;

/**
 * Returns only the selected profession's session-note template. Unknown roles
 * receive the neutral fallback, never another discipline's guidance.
 */
export function getLibrarySessionNoteTemplate(
  normalizedProfession: string,
): LibrarySessionNoteTemplate {
  const key = QUESTIONNAIRE_KEY_BY_NORMALIZED_PROFESSION[normalizedProfession];
  return sessionNoteTemplateLibrary[key] || sessionNoteTemplateLibrary.generic;
}

export interface LibraryClinicalActivity {
  readonly name: string;
  readonly age_group: string;
  readonly materials: string;
  readonly goal: string;
  readonly variations?: Readonly<Record<string, string>>;
}

export interface LibraryClinicalDomain {
  readonly domain_id: string;
  readonly domain_name: string;
  readonly triggers: readonly string[];
  readonly activities: readonly LibraryClinicalActivity[];
  readonly scaffolding: {
    readonly if_too_hard: string;
    readonly if_too_easy: string;
  };
  readonly environmental_adaptations: readonly string[];
  readonly ai_decision_rule: string;
}

export interface LibraryClinicalProfessionKnowledge {
  readonly key: string;
  readonly profession_label: string;
  readonly clinical_domains: readonly LibraryClinicalDomain[];
}

const clinicalDecisionEngineLibrary =
  PROFESSION_CLINICAL_DECISION_ENGINE as unknown as Record<
    string,
    LibraryClinicalProfessionKnowledge
  >;

const NEUTRAL_CLINICAL_FALLBACK: LibraryClinicalProfessionKnowledge = {
  key: "generic",
  profession_label: "הכנה כללית",
  clinical_domains: [],
};

/**
 * Returns only the source knowledge for the normalized profession. The empty
 * fallback is deliberate: an unknown role must never receive another
 * profession's activities, terminology, or clinical rules.
 */
export function getLibraryClinicalDecisionEngine(
  normalizedProfession: string,
  age?: number,
): LibraryClinicalProfessionKnowledge {
  const professionKey = QUESTIONNAIRE_KEY_BY_NORMALIZED_PROFESSION[normalizedProfession];
  const key =
    normalizedProfession === "טיפול רגשי" &&
    typeof age === "number" &&
    Number.isFinite(age) &&
    age >= 13 &&
    age <= 18
      ? "emotional_therapist_adolescent"
      : professionKey;
  const selected = clinicalDecisionEngineLibrary[key];
  if (!selected) return NEUTRAL_CLINICAL_FALLBACK;
  return {
    key,
    profession_label: selected.profession_label,
    clinical_domains: selected.clinical_domains,
  };
}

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

const STRENGTH_TERMS =
  /חוזק|חוזקות|הצלח|מסוגל|יכולת|יכולות|עניין|תחומי עניין|יוזמ|עצמא|נקודות אור|משאב|מוטיבציה|שיתוף פעולה/;

function selectStrengthSuccessLines(...sources: string[]): string {
  const selected = new Set<string>();
  for (const source of sources) {
    for (const rawLine of source.split(/\r?\n/)) {
      const line = rawLine.replace(/^[-*#\s]+/, "").trim();
      const isDeficitCounterexample =
        /❌|במקום:|לא מסוגל|נכשל|סובל[הת]? מ/.test(line);
      if (
        !isDeficitCounterexample &&
        line.length >= 24 &&
        line.length <= 220 &&
        STRENGTH_TERMS.test(line)
      ) {
        selected.add(line);
      }
      if (selected.size >= 3) break;
    }
    if (selected.size >= 3) break;
  }
  return [...selected].join("\n");
}

/**
 * Concise cross-flow contract for visible strength/success writing. The
 * supporting excerpts are selected from the generated copies of the user's
 * professional md/ library rather than from generic model knowledge.
 */
export const STRENGTHS_SUCCESS_GROUNDING = `=== חוזקות והצלחות — חוזה כתיבה משותף המבוסס על ספריית המסמכים המקצועית ===
- פתח/י בחוזקות, תחומי עניין, יכולות קיימות, יוזמה, עצמאות והשתתפות מוצלחת שיש להן עדות מפורשת בנתונים.
- ציין/י גם תמיכות, התאמות או תנאים שסייעו להצלחה, כאשר הם מתועדים.
- הפרד/י בבירור בין הצלחה שנצפתה במפגש לבין חוזקה יציבה שדווחה בפרופיל.
- אין להסיק או להמציא הצלחה, תכונת אופי או יכולת. כשאין עדות חיובית מספקת, יש להחזיר רשימה קצרה יותר או ריקה.

קטעים רלוונטיים שנבחרו ממסמכי המקור:
${selectStrengthSuccessLines(
  IMPROVEMENT_FEEDBACK_17_08,
  IEP_FORMAT_B,
  REPORT_TEMPLATE_CLASS_TEACHER,
)}`;

/**
 * Official profession-specific summary-report templates, keyed by the
 * normalized profession strings produced by normalizeProfession().
 * Professions without an uploaded template (e.g. ריפוי בעיסוק)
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

/**
 * Comprehensive goals-and-objectives bank V2 (בנק מטרות ויעדים מקיף — גיל רך
 * ויסודי): maps each normalized profession to its own section of the bank.
 * Professions without a matching section (e.g. פיזיותרפיה, טיפול רגשי)
 * intentionally have no entry — callers must omit the bank for them.
 */
const GOALS_BANK_V2_SECTION_TITLES: Record<string, string> = {
  "ריפוי בעיסוק": "## 1. ריפוי בעיסוק",
  "קלינאית תקשורת": "## 2. קלינאות תקשורת",
  "חינוך (חינוך מיוחד)": "## 3. חינוך מיוחד",
  "מנתח/ת התנהגות": "## 4. ניתוח התנהגות",
};

/**
 * Strips rigid measurement clauses ("ב-X מתוך Y ...", "בדיוק של N%",
 * "ב-N% מ...") from prompt-visible bank text so the source examples cannot
 * contradict the 17.08 writing rules that forbid formulaic metrics.
 * The md/ source file stays verbatim; only the prompt copy is sanitized.
 */
function sanitizeBankMetrics(text: string): string {
  return text
    .replace(/,?\s*ב-?\s?\d+\s+מתוך\s+\d+[^.\n]*/g, "")
    .replace(/,?\s*בדיוק(?:\s+מרבית)?\s+של\s+(?:לפחות\s+)?\d+%[^.\n]*/g, "")
    .replace(/,?\s*ברמת דיוק של\s+\d+%[^.\n]*/g, "")
    .replace(/,?\s*ב-\d+%\s+מ[^.,\n]*/g, "")
    .replace(/ {2,}/g, " ")
    .replace(/ \./g, ".");
}

/**
 * Returns the profession-specific section of the comprehensive goals bank V2,
 * sanitized for prompt use, or undefined when the profession has no section.
 */
export function getGoalsBankV2Section(normalizedProfession: string): string | undefined {
  const title = GOALS_BANK_V2_SECTION_TITLES[normalizedProfession];
  if (!title) return undefined;
  const start = COMPREHENSIVE_GOALS_BANK_V2.indexOf(title);
  if (start === -1) return undefined;
  const rest = COMPREHENSIVE_GOALS_BANK_V2.slice(start);
  const nextHeader = rest.indexOf("\n## ", title.length);
  const section = nextHeader === -1 ? rest : rest.slice(0, nextHeader);
  return sanitizeBankMetrics(section.trim());
}
