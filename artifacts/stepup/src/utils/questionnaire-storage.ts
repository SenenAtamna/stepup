import type {
  DomainSection,
  FormQuestion,
  QuestionnaireStorageKey,
} from "@/utils/profession-form-config";

export type QuestionnaireStatusFormKey =
  | "sensory"
  | "motorGross"
  | "motorFine"
  | "social"
  | "cognitive"
  | "adl";

export type QuestionnaireNotesFormKey =
  | "sensoryNotes"
  | "motorGrossNotes"
  | "motorFineNotes"
  | "socialNotes"
  | "cognitiveNotes"
  | "adlNotes";

export const STATUS_FORM_KEY_BY_STORAGE: Record<
  QuestionnaireStorageKey,
  QuestionnaireStatusFormKey
> = {
  sensory: "sensory",
  motor_gross: "motorGross",
  motor_fine: "motorFine",
  social: "social",
  cognitive: "cognitive",
  adl: "adl",
};

export const NOTES_FORM_KEY_BY_STORAGE: Record<
  QuestionnaireStorageKey,
  QuestionnaireNotesFormKey
> = {
  sensory: "sensoryNotes",
  motor_gross: "motorGrossNotes",
  motor_fine: "motorFineNotes",
  social: "socialNotes",
  cognitive: "cognitiveNotes",
  adl: "adlNotes",
};

const QUESTION_MARKER = /^\[question:([a-z][a-z0-9_]+)\]\s+(.+)$/;
const CATEGORY_START_MARKER =
  /^\[category:([a-z][a-z0-9_]+(?::[a-z][a-z0-9_]+)?)\]$/;
const CATEGORY_END_MARKER = /^\[\/category\]$/;

function encodeQuestionAnswer(questionId: string, option: string): string {
  return `[question:${questionId}] ${option}`;
}

function decodeQuestionAnswer(
  entry: string,
): { questionId: string; option: string } | null {
  const match = entry.match(QUESTION_MARKER);
  return match ? { questionId: match[1], option: match[2] } : null;
}

/**
 * New questionnaire answers are newline-delimited because answer text may
 * itself contain commas. Existing comma-delimited profiles still load.
 */
export function parseStoredStatus(value?: string | null): string[] {
  const text = value?.trim();
  if (!text) return [];
  if (text.includes("[question:")) {
    return text.split(/\r?\n/).map((entry) => entry.trim()).filter(Boolean);
  }
  return text.split(", ").map((entry) => entry.trim()).filter(Boolean);
}

export function serializeStoredStatus(entries: readonly string[]): string {
  return entries.map((entry) => entry.trim()).filter(Boolean).join("\n");
}

/** Therapist-facing option text only — never the `[question:id]` storage marker. */
export function displayStoredStatusOptions(value?: string | null): string[] {
  return parseStoredStatus(value)
    .map((entry) => decodeQuestionAnswer(entry)?.option || entry)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function isQuestionOptionSelected(
  entries: readonly string[],
  question: FormQuestion,
  option: string,
): boolean {
  return entries.some((entry) => {
    const decoded = decodeQuestionAnswer(entry);
    return decoded
      ? decoded.questionId === question.id && decoded.option === option
      : entry === option;
  });
}

export function toggleQuestionOption(
  entries: readonly string[],
  question: FormQuestion,
  option: string,
): string[] {
  const selected = isQuestionOptionSelected(entries, question, option);
  const withoutCurrentQuestion = entries.filter((entry) => {
    const decoded = decodeQuestionAnswer(entry);
    if (decoded) {
      return question.answerType === "single"
        ? decoded.questionId !== question.id
        : !(decoded.questionId === question.id && decoded.option === option);
    }
    if (!question.options.includes(entry)) return true;
    return question.answerType === "multiple" && entry !== option;
  });

  if (selected) return withoutCurrentQuestion;
  return [
    ...withoutCurrentQuestion,
    encodeQuestionAnswer(question.id, option),
  ];
}

interface ParsedCategoryNotes {
  prefix: string;
  sections: Map<string, string>;
}

function getQualifiedCategoryKey(
  professionKey: string,
  categoryId: string,
): string {
  return `${professionKey}:${categoryId}`;
}

function parseCategoryNotes(value?: string | null): ParsedCategoryNotes {
  const prefix: string[] = [];
  const sections = new Map<string, string>();
  const lines = (value || "").split(/\r?\n/);
  let activeId: string | null = null;
  let activeLines: string[] = [];

  const flushActive = () => {
    if (!activeId) return;
    sections.set(activeId, activeLines.join("\n").trim());
    activeId = null;
    activeLines = [];
  };

  for (const line of lines) {
    const start = line.trim().match(CATEGORY_START_MARKER);
    if (start) {
      flushActive();
      activeId = start[1];
      continue;
    }
    if (activeId && CATEGORY_END_MARKER.test(line.trim())) {
      flushActive();
      continue;
    }
    if (activeId) activeLines.push(line);
    else if (line.trim()) prefix.push(line);
  }
  flushActive();

  return { prefix: prefix.join("\n").trim(), sections };
}

function serializeCategoryNotes(parsed: ParsedCategoryNotes): string {
  const parts: string[] = [];
  if (parsed.prefix) parts.push(parsed.prefix);
  for (const [categoryId, note] of parsed.sections) {
    if (!note.trim()) continue;
    parts.push(`[category:${categoryId}]\n${note.trim()}\n[/category]`);
  }
  return parts.join("\n\n");
}

export function isPrimaryNotesCategory(
  domains: readonly DomainSection[],
  index: number,
): boolean {
  const storageKey = domains[index]?.notesStorageKey;
  if (!storageKey) return false;
  return !domains
    .slice(0, index)
    .some((domain) => domain.notesStorageKey === storageKey);
}

export interface UnclassifiedHistoricalNote {
  categoryId: string;
  note: string;
}

/**
 * Notes written by the first marker format had a shared category ID but no
 * profession provenance. Keep them visible and copyable without silently
 * assigning them to whichever profession is currently selected.
 */
export function getUnclassifiedHistoricalNotes(
  storedNotes: string,
): UnclassifiedHistoricalNote[] {
  const parsed = parseCategoryNotes(storedNotes);
  return [...parsed.sections.entries()].flatMap(([key, note]) =>
    key.includes(":") || !note.trim()
      ? []
      : [{ categoryId: key, note }],
  );
}

export function getCategoryNote(
  storedNotes: string,
  professionKey: string,
  categoryId: string,
  isPrimary: boolean,
): string {
  const parsed = parseCategoryNotes(storedNotes);
  const qualifiedCategoryKey = getQualifiedCategoryKey(
    professionKey,
    categoryId,
  );
  if (parsed.sections.has(qualifiedCategoryKey)) {
    return parsed.sections.get(qualifiedCategoryKey) || "";
  }
  return isPrimary ? parsed.prefix : "";
}

export function setCategoryNote(
  storedNotes: string,
  professionKey: string,
  categoryId: string,
  value: string,
  isPrimary: boolean,
): string {
  const parsed = parseCategoryNotes(storedNotes);
  const qualifiedCategoryKey = getQualifiedCategoryKey(
    professionKey,
    categoryId,
  );
  if (isPrimary && !parsed.sections.has(qualifiedCategoryKey)) {
    parsed.prefix = "";
  }
  if (value.trim()) parsed.sections.set(qualifiedCategoryKey, value);
  else parsed.sections.delete(qualifiedCategoryKey);
  return serializeCategoryNotes(parsed);
}