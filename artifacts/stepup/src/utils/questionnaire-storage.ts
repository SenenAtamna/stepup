import { getDomainEvidenceQuestions } from "@/utils/profession-form-config";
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
const QUESTION_NOTE_START_MARKER = /^\[question-note:([^\]\r\n]+)\]$/;
const QUESTION_NOTE_END_MARKER = /^\[\/question-note\]$/;
const SELECTED_DOMAINS_MARKER = /^\[stepup:selected-domains:v1\]\s*(.*)$/;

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

interface StoredQuestionNote {
  questionText: string;
  note: string;
}

interface ParsedQuestionNotes {
  text: string;
  notes: Map<string, StoredQuestionNote>;
}

function stripStructuralNewlines(value: string): string {
  return value.replace(/^\n+|\n+$/g, "");
}

function parseQuestionNotes(value?: string | null): ParsedQuestionNotes {
  const textLines: string[] = [];
  const notes = new Map<string, StoredQuestionNote>();
  const lines = (value || "").split(/\r?\n/);
  let activeId: string | null = null;
  let activeStartLine = "";
  let activeLines: string[] = [];

  const preserveUnclosedBlock = () => {
    if (!activeId) return;
    textLines.push(activeStartLine, ...activeLines);
    activeId = null;
    activeStartLine = "";
    activeLines = [];
  };

  for (const line of lines) {
    const start = line.trim().match(QUESTION_NOTE_START_MARKER);
    if (start) {
      preserveUnclosedBlock();
      activeId = start[1];
      activeStartLine = line;
      activeLines = [];
      continue;
    }
    if (activeId && QUESTION_NOTE_END_MARKER.test(line.trim())) {
      const [questionLine = "", ...noteLines] = activeLines;
      notes.set(activeId, {
        questionText: questionLine.startsWith("שאלה: ")
          ? questionLine.slice("שאלה: ".length)
          : "",
        note: stripStructuralNewlines(noteLines.join("\n")),
      });
      activeId = null;
      activeStartLine = "";
      activeLines = [];
      continue;
    }
    if (activeId) activeLines.push(line);
    else textLines.push(line);
  }

  preserveUnclosedBlock();
  return { text: stripStructuralNewlines(textLines.join("\n")), notes };
}

function serializeQuestionNotes(parsed: ParsedQuestionNotes): string {
  const blocks = [...parsed.notes.entries()]
    .filter(([, value]) => value.note.length > 0)
    .map(([questionId, value]) => [
      `[question-note:${questionId}]`,
      `שאלה: ${value.questionText}`,
      value.note,
      "[/question-note]",
    ].join("\n"));
  return [parsed.text, ...blocks].filter((value) => value.length > 0).join("\n\n");
}

/** Return the editable general note, excluding the individually saved question notes. */
export function getQuestionNotesText(storedText: string): string {
  return parseQuestionNotes(storedText).text;
}

export function hasQuestionnaireNoteContent(storedText: string): boolean {
  const parsed = parseQuestionNotes(storedText);
  return Boolean(parsed.text.trim()) || [...parsed.notes.values()].some((entry) => entry.note.trim());
}

/** Replace the general note while retaining independently saved question notes. */
export function setQuestionNotesText(storedText: string, value: string): string {
  const parsed = parseQuestionNotes(storedText);
  parsed.text = value;
  return serializeQuestionNotes(parsed);
}

export function getQuestionNote(storedText: string, questionId: string): string {
  return parseQuestionNotes(storedText).notes.get(questionId)?.note || "";
}

export function setQuestionNote(
  storedText: string,
  questionId: string,
  questionText: string,
  value: string,
): string {
  const parsed = parseQuestionNotes(storedText);
  if (value.length > 0) {
    parsed.notes.set(questionId, { questionText, note: value });
  } else {
    parsed.notes.delete(questionId);
  }
  return serializeQuestionNotes(parsed);
}

/** Trim editable note text at persistence boundaries, not on each keystroke. */
export function trimQuestionNotesForSave(storedText: string): string {
  const parsed = parseQuestionNotes(storedText);
  parsed.text = parsed.text.trim();
  parsed.notes = new Map(
    [...parsed.notes.entries()].flatMap(([questionId, value]) => {
      const note = value.note.trim();
      return note ? [[questionId, { ...value, note }] as const] : [];
    }),
  );
  return serializeQuestionNotes(parsed);
}

export function appendClinicalNoteHeading(current: string, heading: string): string {
  if (current.includes(heading)) return current;
  const separator = current.length === 0 || current.endsWith("\n") ? "" : "\n";
  return `${current}${separator}${heading} `;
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
  selectedDomainIds: string[] | null;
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
  let selectedDomainIds: string[] | null = null;
  const lines = (value || "").split(/\r?\n/);
  let activeId: string | null = null;
  let activeLines: string[] = [];

  const flushActive = () => {
    if (!activeId) return;
    sections.set(activeId, stripStructuralNewlines(activeLines.join("\n")));
    activeId = null;
    activeLines = [];
  };

  for (const line of lines) {
    const selectedDomains = line.trim().match(SELECTED_DOMAINS_MARKER);
    if (selectedDomains) {
      selectedDomainIds = selectedDomains[1]
        .split(",")
        .map((item) => item.trim())
        .filter((item) => /^[a-z][a-z0-9_]*$/.test(item));
      continue;
    }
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

  return {
    prefix: stripStructuralNewlines(prefix.join("\n")),
    sections,
    selectedDomainIds,
  };
}

function serializeCategoryNotes(parsed: ParsedCategoryNotes): string {
  const parts: string[] = [];
  if (parsed.selectedDomainIds !== null) {
    parts.push(`[stepup:selected-domains:v1] ${parsed.selectedDomainIds.join(",")}`);
  }
  if (parsed.prefix.length > 0) parts.push(parsed.prefix);
  for (const [categoryId, note] of parsed.sections) {
    if (note.length === 0) continue;
    parts.push(`[category:${categoryId}]\n${note}\n[/category]`);
  }
  return parts.join("\n\n");
}

/** Versioned selection metadata stored beside notes without a schema change. */
export function getSelectedDomainIdsFromNotes(storedNotes: string): string[] | null {
  return parseCategoryNotes(storedNotes).selectedDomainIds;
}

export function setSelectedDomainIdsInNotes(
  storedNotes: string,
  domainIds: readonly string[],
): string {
  const parsed = parseCategoryNotes(storedNotes);
  parsed.selectedDomainIds = [...new Set(domainIds.filter((id) => /^[a-z][a-z0-9_]*$/.test(id)))];
  return serializeCategoryNotes(parsed);
}

/** Remove internal selection metadata before rendering, exporting, or prompting. */
export function stripQuestionnaireMetadata(storedNotes: string): string {
  const parsed = parseCategoryNotes(storedNotes);
  parsed.selectedDomainIds = null;
  return serializeCategoryNotes(parsed);
}

export function hasDomainClinicalEvidence(
  domain: DomainSection,
  statusEntries: readonly string[],
  domainNote: string,
  allowLegacyStatus = true,
): boolean {
  const containsQuestionMarker = statusEntries.some((entry) => entry.includes("[question:"));
  const answerEntries = allowLegacyStatus
    ? statusEntries
    : statusEntries.filter((entry) => decodeQuestionAnswer(entry) !== null);
  const hasAnswer = getDomainEvidenceQuestions(domain).some((question) =>
    question.options.some((option) => isQuestionOptionSelected(answerEntries, question, option)),
  );
  const hasLegacyStatus = allowLegacyStatus
    && !containsQuestionMarker
    && statusEntries.some((entry) => entry.trim().length > 0);
  return hasAnswer || hasLegacyStatus || Boolean(domainNote.trim());
}

/**
 * Answers are saved under each question's storage key, which can differ from
 * the domain's notes key (for example fine-motor answers under motor function).
 * A key that no domain uses for notes (motor_fine) belongs to the first domain
 * that writes to it, including its older unmarked values.
 */
export function getDomainStatusEntries(
  domain: DomainSection,
  domains: readonly DomainSection[],
  getEntries: (storageKey: QuestionnaireStorageKey) => readonly string[],
): string[] {
  const questions = getDomainEvidenceQuestions(domain);
  const secondaryKeys = [...new Set(questions.map((question) => question.storageKey))]
    .filter((key) => key !== domain.notesStorageKey);
  return [
    ...getEntries(domain.notesStorageKey),
    ...secondaryKeys.flatMap((key) => {
      const ownsKey = !domains.some((item) => item.notesStorageKey === key)
        && domains.find((item) => item.questions.some((q) => q.storageKey === key))?.id === domain.id;
      return getEntries(key).filter((entry) => {
        const decoded = decodeQuestionAnswer(entry);
        return decoded
          ? questions.some((question) => question.id === decoded.questionId)
          : ownsKey;
      });
    }),
  ];
}

export function inferSelectedDomainIds(
  domains: readonly DomainSection[],
  getEntries: (storageKey: QuestionnaireStorageKey) => readonly string[],
  getNote: (domain: DomainSection, index: number) => string,
): string[] {
  return domains.flatMap((domain, index) =>
    hasDomainClinicalEvidence(
      domain,
      getDomainStatusEntries(domain, domains, getEntries),
      getNote(domain, index),
      isPrimaryNotesCategory(domains, index),
    )
      ? [domain.id]
      : [],
  );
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
  return getQuestionNotesText(
    getStoredCategoryNote(storedNotes, professionKey, categoryId, isPrimary),
  );
}

function getStoredCategoryNote(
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

export function getCategoryQuestionNote(
  storedNotes: string,
  professionKey: string,
  categoryId: string,
  isPrimary: boolean,
  questionId: string,
): string {
  return getQuestionNote(
    getStoredCategoryNote(storedNotes, professionKey, categoryId, isPrimary),
    questionId,
  );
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
  const currentNote = parsed.sections.get(qualifiedCategoryKey)
    ?? (isPrimary ? parsed.prefix : "");
  const updatedNote = setQuestionNotesText(currentNote, value);
  return setStoredCategoryNote(
    storedNotes,
    professionKey,
    categoryId,
    updatedNote,
    isPrimary,
  );
}

function setStoredCategoryNote(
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
  if (value.length > 0) parsed.sections.set(qualifiedCategoryKey, value);
  else parsed.sections.delete(qualifiedCategoryKey);
  return serializeCategoryNotes(parsed);
}

/** Trim category and nested question notes only when writing a profile. */
export function trimCategoryNotesForSave(storedNotes: string): string {
  const parsed = parseCategoryNotes(storedNotes);
  parsed.prefix = trimQuestionNotesForSave(parsed.prefix).trim();
  const trimmedSections = new Map<string, string>();
  for (const [categoryId, note] of parsed.sections) {
    const trimmedNote = trimQuestionNotesForSave(note).trim();
    if (trimmedNote) trimmedSections.set(categoryId, trimmedNote);
  }
  parsed.sections = trimmedSections;
  return serializeCategoryNotes(parsed);
}

export function setCategoryQuestionNote(
  storedNotes: string,
  professionKey: string,
  categoryId: string,
  isPrimary: boolean,
  questionId: string,
  questionText: string,
  value: string,
): string {
  const currentNote = getStoredCategoryNote(
    storedNotes,
    professionKey,
    categoryId,
    isPrimary,
  );
  return setStoredCategoryNote(
    storedNotes,
    professionKey,
    categoryId,
    setQuestionNote(currentNote, questionId, questionText, value),
    isPrimary,
  );
}