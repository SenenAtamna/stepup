import { describe, expect, it } from "vitest";
import { getProfessionFormConfig } from "@/utils/profession-form-config";
import {
  getCategoryQuestionNote,
  getSelectedDomainIdsFromNotes,
  hasDomainClinicalEvidence,
  setCategoryQuestionNote,
  setSelectedDomainIdsInNotes,
  stripQuestionnaireMetadata,
  trimCategoryNotesForSave,
} from "@/utils/questionnaire-storage";

describe("selected questionnaire domains", () => {
  const config = getProfessionFormConfig("ריפוי בעיסוק");
  const domain = config.domains[0];
  const question = domain.questions[0];
  const primary = config.domains.findIndex((item) => item.id === domain.id) === 0;

  it("stores selection metadata beside notes and strips it from therapist-facing text", () => {
    const notes = setSelectedDomainIdsInNotes(
      `[category:${config.professionKey}:${domain.id}]\nהערה קלינית\n[/category]`,
      [domain.id],
    );
    expect(getSelectedDomainIdsFromNotes(notes)).toEqual([domain.id]);
    expect(stripQuestionnaireMetadata(notes)).not.toContain("stepup:selected-domains");
    expect(stripQuestionnaireMetadata(notes)).toContain("הערה קלינית");
    expect(trimCategoryNotesForSave(notes)).toContain(`[stepup:selected-domains:v1] ${domain.id}`);
  });

  it("counts a question-specific note as domain evidence without requiring a checked answer", () => {
    const notes = setCategoryQuestionNote(
      "",
      config.professionKey,
      domain.id,
      primary,
      question.id,
      question.text,
      "דוגמה קצרה שנצפתה בתחום",
    );
    expect(getCategoryQuestionNote(notes, config.professionKey, domain.id, primary, question.id))
      .toBe("דוגמה קצרה שנצפתה בתחום");
    expect(hasDomainClinicalEvidence(domain, [], notes)).toBe(true);
    expect(hasDomainClinicalEvidence(domain, [], "")).toBe(false);
  });
});
