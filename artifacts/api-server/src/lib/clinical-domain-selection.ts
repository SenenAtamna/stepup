import { getLibraryProfessionQuestionnaire } from "../routes/smart-content/library";

const SELECTED_DOMAINS_MARKER = /^\[stepup:selected-domains:v1\]\s*(.*)$/;
const CONFIRMED_DIAGNOSIS_PREFIX = /^אבחנה רשמית:\s*/;
const EVALUATION_DIAGNOSIS_PREFIX = /^בבירור אבחוני:\s*/;

export type StructuredDiagnosisStatus = "confirmed" | "in_evaluation" | "none";

export function parsePrivateDiagnosis(value: unknown): {
  status: StructuredDiagnosisStatus;
  details: string;
} {
  const raw = typeof value === "string" ? value.trim() : "";
  if (/^(ללא אבחנה רשמית|אין אבחנה|ללא אבחנה)$/i.test(raw)) {
    return { status: "none", details: "" };
  }
  const confirmed = raw.match(CONFIRMED_DIAGNOSIS_PREFIX);
  if (confirmed) return { status: "confirmed", details: raw.slice(confirmed[0].length).trim() };
  const evaluation = raw.match(EVALUATION_DIAGNOSIS_PREFIX);
  if (evaluation) return { status: "in_evaluation", details: raw.slice(evaluation[0].length).trim() };
  return { status: raw ? "in_evaluation" : "none", details: raw };
}

export function isFormallyConfirmedAsd(value: unknown): boolean {
  const diagnosis = parsePrivateDiagnosis(value);
  if (diagnosis.status !== "confirmed" || !diagnosis.details) return false;
  if (/(?:חשד|נשלל|שלילה|ללא|אין|לא אובחן|לא מאובחן|בבירור|בהערכה|ייתכן|יתכן|אפשרות)/i.test(diagnosis.details)) {
    return false;
  }
  return /(?:\bASD\b|autism(?:\s+spectrum\s+disorder)?|אוטיז|אוטיסט|רצף.{0,12}אוטיסט|ספקטרום.{0,12}אוטיסט)/i.test(diagnosis.details);
}

const STORAGE_FIELDS = {
  sensory: ["sensory_status", "sensory_notes"],
  motor_gross: ["motor_gross_status", "motor_gross_notes"],
  motor_fine: ["motor_fine_status", "motor_fine_notes"],
  social: ["social_status", "social_notes"],
  cognitive: ["cognitive_status", "cognitive_notes"],
  adl: ["adl_status", "adl_notes"],
} as const;

export function readSelectedDomainIdsFromProfile(
  child: Record<string, unknown>,
): string[] | null {
  const rawNotes = typeof child.sensory_notes === "string" ? child.sensory_notes : "";
  for (const line of rawNotes.split(/\r?\n/)) {
    const match = line.trim().match(SELECTED_DOMAINS_MARKER);
    if (!match) continue;
    return [...new Set(match[1]
      .split(",")
      .map((value) => value.trim())
      .filter((value) => /^[a-z][a-z0-9_]*$/.test(value)))];
  }
  return null;
}

export function stripPrivateQuestionnaireMetadata(value: unknown): string {
  if (typeof value !== "string") return "";
  const withoutQuestionNotes = value.replace(
    /\[question-note:[^\]\r\n]+\]\s*\n([\s\S]*?)\n\[\/question-note\]/g,
    (_block, body: string) => body.split(/\r?\n/).slice(1).join("\n"),
  );
  return withoutQuestionNotes.split(/\r?\n/).flatMap((line) => {
    const trimmed = line.trim();
    if (SELECTED_DOMAINS_MARKER.test(trimmed)) return [];
    if (/^\[\/?category(?::[^\]]+)?\]$/.test(trimmed)) return [];
    if (/^\[\/?question-note(?::[^\]]+)?\]$/.test(trimmed)) return [];
    const answer = trimmed.match(/^\[question:[a-z][a-z0-9_]*\]\s+(.+)$/);
    return [answer ? answer[1] : line];
  }).join("\n").trim();
}

export function hasQuestionnaireNoteContent(value: unknown): boolean {
  if (typeof value !== "string" || !value.trim()) return false;
  const questionNotes: string[] = [];
  const withoutQuestionNotes = value.replace(
    /\[question-note:[^\]\r\n]+\]\s*\n([\s\S]*?)\n\[\/question-note\]/g,
    (_block, body: string) => {
      const [, ...noteLines] = body.split(/\r?\n/);
      const note = noteLines.join("\n").trim();
      if (note) questionNotes.push(note);
      return "";
    },
  );
  return Boolean(withoutQuestionNotes.trim() || questionNotes.length);
}

export function parseQuestionnaireNoteBlocks(value: unknown): {
  domainNote: string;
  questionNotes: Array<{ questionId: string; questionText: string | null; note: string }>;
} {
  const source = typeof value === "string" ? value : "";
  const questionNotes: Array<{
    questionId: string;
    questionText: string | null;
    note: string;
  }> = [];
  const domainNote = source.replace(
    /^\[question-note:([a-z][a-z0-9_]*)\][ \t]*\r?\n([\s\S]*?)\r?\n\[\/question-note\][ \t]*$/gm,
    (_block, questionId: string, body: string) => {
      const lines = body.split(/\r?\n/);
      const firstLine = lines[0] || "";
      const questionText = firstLine.match(/^שאלה:\s*(.*)$/)?.[1]?.trim() || null;
      const note = lines.slice(1).join("\n").trim();
      if (note) questionNotes.push({ questionId, questionText, note });
      return "";
    },
  );
  return {
    domainNote: domainNote.trim(),
    questionNotes,
  };
}

function parseNotes(value: string): { prefix: string; sections: Map<string, string> } {
  const prefix: string[] = [];
  const sections = new Map<string, string>();
  let activeId: string | null = null;
  let activeLines: string[] = [];
  const flush = () => {
    if (!activeId) return;
    sections.set(activeId, activeLines.join("\n").trim());
    activeId = null;
    activeLines = [];
  };

  for (const line of value.split(/\r?\n/)) {
    if (SELECTED_DOMAINS_MARKER.test(line.trim())) continue;
    const start = line.trim().match(/^\[category:([a-z][a-z0-9_]+)(?::([a-z][a-z0-9_]+))?\]$/);
    if (start) {
      flush();
      activeId = start[2] ? `${start[1]}:${start[2]}` : `legacy:${start[1]}`;
      continue;
    }
    if (activeId && /^\[\/category\]$/.test(line.trim())) {
      flush();
      continue;
    }
    if (activeId) activeLines.push(line);
    else if (line.trim()) prefix.push(line);
  }
  flush();
  return { prefix: prefix.join("\n").trim(), sections };
}

function domainEvidence(
  child: Record<string, unknown>,
  profession: string,
  domainId: string,
): { validDomain: boolean; hasEvidence: boolean } {
  const questionnaire = getLibraryProfessionQuestionnaire(profession);
  const domainIndex = questionnaire.categories.findIndex((domain) => domain.id === domainId);
  const domain = questionnaire.categories[domainIndex];
  if (!domain) return { validDomain: false, hasEvidence: false };

  const [statusField, notesField] = STORAGE_FIELDS[domain.notesStorageKey];
  const status = typeof child[statusField] === "string" ? child[statusField] as string : "";
  const note = typeof child[notesField] === "string" ? child[notesField] as string : "";
  const knownAnswers = new Set(
    domain.questions.flatMap((question) =>
      question.options.map((option) => `${question.id}\u0000${option}`),
    ),
  );
  const selectedAnswers = status.split(/\r?\n/).flatMap((entry) => {
    const match = entry.trim().match(/^\[question:([a-z][a-z0-9_]+)\]\s+(.+)$/);
    return match && knownAnswers.has(`${match[1]}\u0000${match[2]}`) ? [match[0]] : [];
  });

  const parsedNotes = parseNotes(note);
  const categoryKey = `${questionnaire.key}:${domain.id}`;
  const categoryNote = parsedNotes.sections.get(categoryKey)
    || (questionnaire.categories
      .slice(0, domainIndex)
      .every((previous) => previous.notesStorageKey !== domain.notesStorageKey)
      ? parsedNotes.prefix
      : "");
  const hasLegacyStatus =
    !status.includes("[question:") &&
    Boolean(status.trim()) &&
    questionnaire.categories
      .slice(0, domainIndex)
      .every((previous) => previous.notesStorageKey !== domain.notesStorageKey);

  return {
    validDomain: true,
    hasEvidence:
      selectedAnswers.length > 0 ||
      hasQuestionnaireNoteContent(categoryNote) ||
      hasLegacyStatus,
  };
}

export function inferSelectedDomainIdsFromProfile(
  child: Record<string, unknown>,
  profession: string,
): string[] {
  const questionnaire = getLibraryProfessionQuestionnaire(profession);
  return questionnaire.categories.flatMap((domain) =>
    domainEvidence(child, profession, domain.id).hasEvidence ? [domain.id] : [],
  );
}

export function resolveSelectedDomainIdsFromProfile(
  child: Record<string, unknown>,
  profession: string,
): string[] {
  return readSelectedDomainIdsFromProfile(child)
    ?? inferSelectedDomainIdsFromProfile(child, profession);
}

export function hasCompleteSelectedDomains(
  child: Record<string, unknown>,
  profession: string,
  selectedDomainIds: readonly string[],
): boolean {
  if (selectedDomainIds.length === 0) return false;
  const questionnaire = getLibraryProfessionQuestionnaire(profession);
  if (new Set(selectedDomainIds).size !== selectedDomainIds.length) return false;
  if (selectedDomainIds.some((id) => !questionnaire.categories.some((domain) => domain.id === id))) {
    return false;
  }
  return selectedDomainIds.every((id) => domainEvidence(child, profession, id).hasEvidence);
}

export function resolveSelectedDomainCompletion(
  child: Record<string, unknown>,
  profession: string,
): { selectedDomainIds: string[]; missingDomainIds: string[] } {
  const questionnaire = getLibraryProfessionQuestionnaire(profession);
  const validDomainIds = new Set(questionnaire.categories.map((domain) => domain.id));
  const explicitSelection = readSelectedDomainIdsFromProfile(child);
  const prunedExplicitSelection = [...new Set(
    explicitSelection?.filter((id) => validDomainIds.has(id)) ?? [],
  )];
  const shouldInferSelection = explicitSelection === null
    || (explicitSelection.length > 0 && prunedExplicitSelection.length === 0);
  const selectedDomainIds = shouldInferSelection
    ? inferSelectedDomainIdsFromProfile(child, profession)
    : prunedExplicitSelection;

  return {
    selectedDomainIds,
    missingDomainIds: selectedDomainIds.filter(
      (id) => !domainEvidence(child, profession, id).hasEvidence,
    ),
  };
}

export function hasLegacyFunctionalProfile(child: Record<string, unknown>): boolean {
  return [
    "sensory_status",
    "motor_gross_status",
    "motor_fine_status",
    "social_status",
    "cognitive_status",
    "adl_status",
  ].filter((field) => typeof child[field] === "string" && Boolean((child[field] as string).trim())).length >= 3;
}

export function hasPrivateProfileFunctionalEvidence(
  child: Record<string, unknown>,
  profession: string,
): boolean {
  const explicitSelection = readSelectedDomainIdsFromProfile(child);
  if (explicitSelection !== null) {
    return hasCompleteSelectedDomains(child, profession, explicitSelection);
  }
  return hasLegacyFunctionalProfile(child);
}

export function filterChildProfileToSelectedDomains<T extends Record<string, unknown>>(
  child: T,
  profession: string,
  selectedDomainIds: readonly string[],
): T {
  const filtered: Record<string, unknown> = { ...child };
  const questionnaire = getLibraryProfessionQuestionnaire(profession);
  const selected = new Set(selectedDomainIds);
  const selectedQuestionIds = new Set(
    questionnaire.categories
      .filter((domain) => selected.has(domain.id))
      .flatMap((domain) => domain.questions.map((question) => question.id)),
  );
  const selectedStorageKeys = new Set(
    questionnaire.categories
      .filter((domain) => selected.has(domain.id))
      .map((domain) => domain.notesStorageKey),
  );
  const selectedCategoryKeys = new Set(
    questionnaire.categories
      .filter((domain) => selected.has(domain.id))
      .map((domain) => `${questionnaire.key}:${domain.id}`),
  );

  for (const [storageKey, [statusField, notesField]] of Object.entries(STORAGE_FIELDS)) {
    if (!selectedStorageKeys.has(storageKey as keyof typeof STORAGE_FIELDS)) {
      filtered[statusField] = null;
      filtered[notesField] = null;
      continue;
    }
    const rawStatus = typeof child[statusField] === "string" ? child[statusField] as string : "";
    const primarySelected = questionnaire.categories.find((domain) =>
      domain.notesStorageKey === storageKey,
    );
    filtered[statusField] = rawStatus.includes("[question:")
      ? rawStatus.split(/\r?\n/).filter((entry) => {
          const match = entry.trim().match(/^\[question:([a-z][a-z0-9_]+)\]\s+(.+)$/);
          return Boolean(match && selectedQuestionIds.has(match[1]));
        }).join("\n") || null
      : primarySelected && selected.has(primarySelected.id)
        ? rawStatus || null
        : null;
    const parsedNotes = parseNotes(typeof child[notesField] === "string" ? child[notesField] as string : "");
    const selectedNotes: string[] = [];
    if (primarySelected && selected.has(primarySelected.id) && parsedNotes.prefix) {
      selectedNotes.push(parsedNotes.prefix);
    }
    for (const [categoryKey, note] of parsedNotes.sections) {
      if (selectedCategoryKeys.has(categoryKey) && note) {
        selectedNotes.push(`[category:${categoryKey}]\n${note}\n[/category]`);
      }
    }
    filtered[notesField] = selectedNotes.join("\n\n") || null;
  }
  return filtered as T;
}
