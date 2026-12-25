import { describe, expect, it } from "vitest";
import { resolveMatchingAgeBands } from "@/utils/diagnosis";
import {
  getProfessionFormConfig,
  isDomainRecommendedForDiagnosis,
  resolveVisibleDomainQuestions,
} from "@/utils/profession-form-config";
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

  it("filters age-layer questions and uses both bands at the age-six transition", () => {
    const config = getProfessionFormConfig("ריפוי בעיסוק");
    const dailyLiving = config.domains.find((item) => item.id === "adaptive_daily_living")!;
    const early = resolveVisibleDomainQuestions(dailyLiving, { ageYears: 4 });
    expect(early.questions.map(({ question }) => question.id)).toContain("ot_age_ec_toileting_01");
    expect(early.questions.map(({ question }) => question.id)).not.toContain("ot_age_adol_independence_01");

    expect(resolveMatchingAgeBands(6)).toEqual(["early_childhood", "school_age"]);

    const noAge = resolveVisibleDomainQuestions(dailyLiving);
    expect(noAge.questions.some(({ question }) => question.ageBands?.length)).toBe(false);

    const savedAgeQuestion = resolveVisibleDomainQuestions(dailyLiving, {
      ageYears: 15,
      isQuestionAnswered: (question) => question.id === "ot_age_ec_toileting_01",
    });
    expect(savedAgeQuestion.questions.map(({ question }) => question.id))
      .toContain("ot_age_ec_toileting_01");
    expect(savedAgeQuestion.questions.find(
      ({ question }) => question.id === "ot_age_ec_toileting_01",
    )?.layer).toBe("saved");
  });

  it("shows the matching age layer for each Group A profession", () => {
    const professionCases = [
      {
        profession: "ריפוי בעיסוק",
        early: "ot_age_ec_tool_use_01",
        school: "ot_age_school_writing_01",
        adolescent: "ot_age_adol_independence_01",
      },
      {
        profession: "קלינאות תקשורת",
        early: "slp_age_ec_preverbal_01",
        school: "slp_age_school_phonology_01",
        adolescent: "slp_age_adol_advocacy_01",
      },
      {
        profession: "פיזיותרפיה",
        early: "pt_age_ec_group_posture_01",
        school: "pt_age_school_endurance_01",
        adolescent: "pt_age_adol_activity_01",
      },
    ] as const;
    const visibleIds = (profession: string, ageYears: number) =>
      getProfessionFormConfig(profession).domains.flatMap((item) =>
        resolveVisibleDomainQuestions(item, { ageYears }).questions.map(({ question }) => question.id),
      );

    for (const item of professionCases) {
      expect(visibleIds(item.profession, 4)).toContain(item.early);
      expect(visibleIds(item.profession, 4)).not.toContain(item.school);
      expect(visibleIds(item.profession, 9)).toContain(item.school);
      expect(visibleIds(item.profession, 9)).not.toContain(item.adolescent);
      expect(visibleIds(item.profession, 15)).toContain(item.adolescent);
      expect(visibleIds(item.profession, 15)).not.toContain(item.early);
    }
  });

  it("caps diagnosis questions at three while keeping a saved out-of-match answer visible", () => {
    const cognitive = getProfessionFormConfig("ריפוי בעיסוק").domains.find(
      (item) => item.id === "cognitive_executive",
    )!;
    const filtered = resolveVisibleDomainQuestions(cognitive, {
      ageYears: 9,
      diagnosis: "אבחנה רשמית: ADHD + DCD",
      diagnosisStatus: "confirmed",
      profession: "occupational_therapist",
    });
    expect(filtered.questions.filter(({ layer }) => layer === "diagnosis")).toHaveLength(3);
    expect(filtered.hiddenDiagnosisQuestionsCount).toBe(2);

    const changedDiagnosis = resolveVisibleDomainQuestions(cognitive, {
      ageYears: 9,
      diagnosis: "אבחנה רשמית: ASD",
      diagnosisStatus: "confirmed",
      profession: "occupational_therapist",
      isQuestionAnswered: (question) => question.id === "ot_dx_adhd_timer_01",
    });
    expect(changedDiagnosis.questions.map(({ question }) => question.id))
      .toContain("ot_dx_adhd_timer_01");
    expect(changedDiagnosis.questions.find(
      ({ question }) => question.id === "ot_dx_adhd_timer_01",
    )?.displayTag).toBe("מענה קיים");
  });

  it("routes the apraxia typo to occupational-motor and speech-motor questions by profession", () => {
    const occupational = getProfessionFormConfig("ריפוי בעיסוק");
    const otCognitive = occupational.domains.find((item) => item.id === "cognitive_executive")!;
    const otResult = resolveVisibleDomainQuestions(otCognitive, {
      ageYears: 9,
      diagnosis: "אבחנה רשמית: אפרקציה",
      diagnosisStatus: "confirmed",
      profession: "occupational_therapist",
    });
    expect(otResult.questions.map(({ question }) => question.id)).toContain("ot_dx_dcd_plan_01");

    const speech = getProfessionFormConfig("קלינאות תקשורת");
    const speechCommunication = speech.domains.find((item) => item.id === "communication_language")!;
    const speechResult = resolveVisibleDomainQuestions(speechCommunication, {
      ageYears: 9,
      diagnosis: "אבחנה רשמית: אפרקציה",
      diagnosisStatus: "confirmed",
      profession: "speech_language_pathologist",
    });
    expect(speechResult.questions.map(({ question }) => question.id))
      .toContain("slp_dx_cas_sequence_01");
  });

  it("adds a custom diagnosis-impact question and recommends matching domains", () => {
    const config = getProfessionFormConfig("ריפוי בעיסוק");
    const communication = config.domains.find((item) => item.id === "communication_language")!;
    const custom = resolveVisibleDomainQuestions(communication, {
      ageYears: 7,
      diagnosis: "אבחנה רשמית: תיאור אבחנה שאינה ברשימה",
      diagnosisStatus: "confirmed",
      profession: "occupational_therapist",
    });
    expect(custom.questions.map(({ question }) => question.id))
      .toContain("communication_language_custom_dx_impact");
    expect(isDomainRecommendedForDiagnosis(
      config.domains.find((item) => item.id === "motor_function")!,
      ["dcd_apraxia"],
    )).toBe(true);
  });

  it("does not recommend a diagnosis domain when its matched question targets another age", () => {
    const ageBoundDiagnosisDomain = {
      ...domain,
      id: "age_bound_diagnosis",
      recommendedForClusters: ["adhd_executive"] as const,
      questions: [{
        ...question,
        id: "age_bound_diagnosis_question",
        ageBands: ["adolescent"] as const,
        diagnosisClusters: ["adhd_executive"] as const,
      }],
    };
    expect(isDomainRecommendedForDiagnosis(
      ageBoundDiagnosisDomain,
      ["adhd_executive"],
      9,
    )).toBe(false);
    expect(isDomainRecommendedForDiagnosis(
      ageBoundDiagnosisDomain,
      ["adhd_executive"],
      15,
    )).toBe(true);
  });
});
