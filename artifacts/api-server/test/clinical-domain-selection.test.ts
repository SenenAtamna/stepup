import { describe, expect, it } from "vitest";
import {
  filterChildProfileToSelectedDomains,
  hasCompleteSelectedDomains,
  hasLegacyFunctionalProfile,
  parseQuestionnaireNoteBlocks,
  readSelectedDomainIdsFromProfile,
  resolveSelectedDomainCompletion,
  resolveSelectedDomainIdsFromProfile,
  stripPrivateQuestionnaireMetadata,
} from "../src/lib/clinical-domain-selection";
import {
  getLibraryProfessionQuestionnaire,
  PROFESSION_QUESTIONNAIRES,
} from "../src/routes/smart-content/library";
import { hasCompleteWorksheetProfile } from "../src/lib/worksheet-profile";

const profession = "ריפוי בעיסוק";
const questionnaire = getLibraryProfessionQuestionnaire(profession);
const selected = questionnaire.categories[0];
const unselected = questionnaire.categories[1];
const selectedQuestion = selected.questions[0];
const statusField = {
  sensory: "sensory_status",
  motor_gross: "motor_gross_status",
  motor_fine: "motor_fine_status",
  social: "social_status",
  cognitive: "cognitive_status",
  adl: "adl_status",
} as const;
const notesField = {
  sensory: "sensory_notes",
  motor_gross: "motor_gross_notes",
  motor_fine: "motor_fine_notes",
  social: "social_notes",
  cognitive: "cognitive_notes",
  adl: "adl_notes",
} as const;
const profile = (overrides: Record<string, unknown> = {}) => ({
  id: "synthetic-child",
  age: 7,
  sensory_status: "",
  sensory_notes: "",
  motor_gross_status: "",
  motor_gross_notes: "",
  motor_fine_status: "",
  motor_fine_notes: "",
  social_status: "",
  social_notes: "",
  cognitive_status: "",
  cognitive_notes: "",
  adl_status: "",
  adl_notes: "",
  ...overrides,
});

describe("private profile domain selection", () => {
  it("resolves questionnaire aliases to the same profession the client selects", () => {
    for (const source of Object.values(PROFESSION_QUESTIONNAIRES)) {
      for (const value of [source.key, source.professionLabel, ...source.aliases]) {
        // The generic label is not a profession; unknown values fall back to generic.
        expect(getLibraryProfessionQuestionnaire(value).key, value).toBe(source.key);
      }
    }
  });

  it("prunes stale profession domains and falls back to evidenced domains when all saved IDs are stale", () => {
    const staleMarker = profile({
      sensory_notes: "[stepup:selected-domains:v1] obsolete_domain",
    });
    const selectedNotesField = notesField[selected.notesStorageKey];
    staleMarker[selectedNotesField] = [
      typeof staleMarker[selectedNotesField] === "string"
        ? staleMarker[selectedNotesField]
        : "",
      [
        `[category:${questionnaire.key}:${selected.id}]`,
        "הערה בתחום הפעיל",
        "[/category]",
      ].join("\n"),
    ].filter(Boolean).join("\n");
    expect(resolveSelectedDomainCompletion(staleMarker, profession)).toEqual({
      selectedDomainIds: [selected.id],
      missingDomainIds: [],
    });

    const mixedMarker = profile({
      sensory_notes: `[stepup:selected-domains:v1] obsolete_domain,${selected.id}`,
      [statusField[selected.notesStorageKey]]: "",
    });
    expect(resolveSelectedDomainCompletion(mixedMarker, profession)).toEqual({
      selectedDomainIds: [selected.id],
      missingDomainIds: [selected.id],
    });

    const explicitEmpty = profile({
      sensory_notes: "[stepup:selected-domains:v1]",
      [statusField[selected.notesStorageKey]]: `[question:${selectedQuestion.id}] ${selectedQuestion.options[0]}`,
    });
    expect(resolveSelectedDomainCompletion(explicitEmpty, profession)).toEqual({
      selectedDomainIds: [],
      missingDomainIds: [],
    });
  });

  it("separates domain expansions from question-specific clinician notes", () => {
    const questionNote = "מתקשה להתחיל ללא תזכורת";
    const result = parseQuestionnaireNoteBlocks([
      "רמת תיווך ועצמאות: נדרשת תזכורת מילולית.",
      `[question-note:${selectedQuestion.id}]`,
      `שאלה: ${selectedQuestion.text}`,
      questionNote,
      "[/question-note]",
    ].join("\n"));

    expect(result.domainNote).toContain("נדרשת תזכורת מילולית");
    expect(result.domainNote).not.toContain("[question-note:");
    expect(result.questionNotes).toEqual([{
      questionId: selectedQuestion.id,
      questionText: selectedQuestion.text,
      note: questionNote,
    }]);
  });

  it("requires evidence for each explicit domain and filters all unselected fields", () => {
    const selectedStorage = selected.notesStorageKey;
    const unselectedStorage = unselected.notesStorageKey;
    const notesByStorage: Record<string, string[]> = {};
    notesByStorage[selectedStorage] = [
      `[category:${questionnaire.key}:${selected.id}]`,
      "הערה בתחום שנבחר",
      "[/category]",
    ];
    notesByStorage[unselectedStorage] = [
      ...(notesByStorage[unselectedStorage] || []),
      `[category:${questionnaire.key}:${unselected.id}]`,
      "מידע בתחום שלא נבחר",
      "[/category]",
    ];
    const child = profile({
      ...Object.fromEntries(Object.entries(notesByStorage).map(([storage, lines]) => [
        notesField[storage as keyof typeof notesField],
        lines.join("\n"),
      ])),
      sensory_notes: [
        `[stepup:selected-domains:v1] ${selected.id}`,
        ...(notesByStorage.sensory || []),
      ].join("\n"),
      [statusField[selectedStorage]]: `[question:${selectedQuestion.id}] ${selectedQuestion.options[0]}`,
    });

    expect(readSelectedDomainIdsFromProfile(child)).toEqual([selected.id]);
    expect(resolveSelectedDomainIdsFromProfile(child, profession)).toEqual([selected.id]);
    expect(hasCompleteSelectedDomains(child, profession, [selected.id])).toBe(true);

    const scoped = filterChildProfileToSelectedDomains(child, profession, [selected.id]);
    expect(scoped[statusField[selectedStorage]]).toContain(selectedQuestion.options[0]);
    expect(scoped[statusField[unselectedStorage]]).toBeNull();
    expect(scoped[notesField[selectedStorage]]).toContain("הערה בתחום שנבחר");
    expect(scoped[notesField[selectedStorage]]).not.toContain("מידע בתחום שלא נבחר");
    expect(stripPrivateQuestionnaireMetadata(scoped[notesField[selectedStorage]]))
      .not.toContain("stepup:selected-domains");
  });

  it("blocks incomplete explicit selection while preserving the legacy three-status fallback", () => {
    const incomplete = profile({
      sensory_notes: `[stepup:selected-domains:v1] ${selected.id},${unselected.id}`,
      sensory_status: `[question:${selectedQuestion.id}] ${selectedQuestion.options[0]}`,
    });
    expect(hasCompleteSelectedDomains(incomplete, profession, [selected.id, unselected.id])).toBe(false);
    expect(hasCompleteWorksheetProfile(incomplete, profession)).toBe(false);

    const legacy = profile({
      sensory_status: "תועד",
      motor_gross_status: "תועד",
      motor_fine_status: "תועד",
    });
    expect(readSelectedDomainIdsFromProfile(legacy)).toBeNull();
    expect(hasLegacyFunctionalProfile(legacy)).toBe(true);
    expect(hasCompleteWorksheetProfile(legacy, profession)).toBe(true);
  });

  it("does not count selection metadata alone as functional evidence", () => {
    const child = profile({
      sensory_notes: `[stepup:selected-domains:v1] ${selected.id}`,
    });
    expect(hasCompleteSelectedDomains(child, profession, [selected.id])).toBe(false);
    expect(hasCompleteWorksheetProfile(child, profession)).toBe(false);
  });

  it("allows one or two fully completed domains and blocks four when one is missing", () => {
    const selectedDomains = questionnaire.categories.slice(0, 4);
    const makeSelectedProfile = (count: number, completedCount: number) => {
      const selectedIds = selectedDomains.slice(0, count).map((domain) => domain.id);
      const child: Record<string, unknown> = profile({
        sensory_notes: `[stepup:selected-domains:v1] ${selectedIds.join(",")}`,
      });
      for (const domain of selectedDomains.slice(0, completedCount)) {
        const question = domain.questions[0];
        const field = statusField[domain.notesStorageKey];
        child[field] = [
          typeof child[field] === "string" ? child[field] : "",
          `[question:${question.id}] ${question.options[0]}`,
        ].filter(Boolean).join("\n");
      }
      return child;
    };

    for (const count of [1, 2]) {
      const child = makeSelectedProfile(count, count);
      expect(hasCompleteWorksheetProfile(child, profession)).toBe(true);
    }

    const incomplete = makeSelectedProfile(4, 3);
    expect(hasCompleteWorksheetProfile(incomplete, profession)).toBe(false);
  });
});
