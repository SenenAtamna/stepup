import { describe, expect, it } from "vitest";
import { resolveMatchingAgeBands } from "@/utils/diagnosis";
import {
  getProfessionFormConfig,
  getOrganizationProfessionFormConfig,
  isDomainRecommendedForDiagnosis,
  getDomainEvidenceQuestions,
  resolveVisibleDomainQuestions,
} from "@/utils/profession-form-config";
import {
  getCategoryQuestionNote,
  getDomainStatusEntries,
  inferSelectedDomainIds,
  getSelectedDomainIdsFromNotes,
  hasDomainClinicalEvidence,
  isPrimaryNotesCategory,
  setCategoryQuestionNote,
  setSelectedDomainIdsInNotes,
  stripQuestionnaireMetadata,
  trimCategoryNotesForSave,
} from "@/utils/questionnaire-storage";

describe("answers saved outside the domain's own column", () => {
  it("completes the domain for every question in every profession questionnaire", () => {
    const failures: string[] = [];
    for (const label of ["ריפוי בעיסוק", "קלינאות תקשורת", "פיזיותרפיה", "טיפול רגשי",
      "ניתוח התנהגות", "חינוך מיוחד", "כללי"]) {
      const { domains } = getProfessionFormConfig(label);
      domains.forEach((domain, index) => {
        for (const question of getDomainEvidenceQuestions(domain)) {
          const entries = getDomainStatusEntries(domain, domains, (key) =>
            key === question.storageKey ? [`[question:${question.id}] ${question.options[0]}`] : []);
          if (!hasDomainClinicalEvidence(domain, entries, "", isPrimaryNotesCategory(domains, index))) {
            failures.push(`${label}/${question.id}`);
          }
        }
      });
    }
    expect(failures).toEqual([]);
  });

  it("counts older unmarked fine-motor values for motor function only", () => {
    const { domains } = getProfessionFormConfig("ריפוי בעיסוק");
    const inferred = inferSelectedDomainIds(
      domains,
      (key) => key === "motor_fine" ? ["מתקשה בגזירה"] : [],
      () => "",
    );
    expect(inferred).toEqual(["motor_function"]);
  });
});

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

  it("resolves the same class-teacher aliases and internal key used by the API", () => {
    expect(getProfessionFormConfig("חינוך מיוחד").professionKey).toBe("class_teacher");
    expect(getProfessionFormConfig("מורה לחינוך מיוחד").professionKey).toBe("class_teacher");
    expect(getProfessionFormConfig("class_teacher").professionKey).toBe("class_teacher");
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

  it("matches server evidence rules for profession-shared legacy status fields", () => {
    const nonPrimary = config.domains.find((item) => !isPrimaryNotesCategory(
      config.domains,
      config.domains.indexOf(item),
    ))!;
    const legacyOption = nonPrimary.questions[0].options[0];
    expect(hasDomainClinicalEvidence(nonPrimary, [legacyOption], "", false)).toBe(false);
    expect(hasDomainClinicalEvidence(nonPrimary, [`[question:${nonPrimary.questions[0].id}] ${legacyOption}`], "", false))
      .toBe(true);
    expect(hasDomainClinicalEvidence(domain, ["legacy free-text status"], "", true)).toBe(true);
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

  it("shows matching age-layer questions in all Group B and general questionnaires", () => {
    const cases = [
      {
        profession: "טיפול רגשי",
        early: "et_age_ec_separation_01",
        school: "et_age_school_peer_rejection_01",
        adolescent: "et_age_adol_autonomy_01",
      },
      {
        profession: "ניתוח התנהגות",
        early: "ba_age_ec_routine_wait_01",
        school: "ba_age_school_independent_task_01",
        adolescent: "ba_age_adol_self_monitoring_01",
      },
      {
        profession: "חינוך מיוחד",
        early: "ct_age_ec_school_readiness_01",
        school: "ct_age_school_literacy_math_01",
        adolescent: "ct_age_adol_study_advocacy_01",
      },
      {
        profession: "כללי",
        early: "gen_age_ec_daily_routine_01",
        school: "gen_age_school_learning_01",
        adolescent: "gen_age_adolescent_study_01",
      },
    ] as const;
    const visibleIds = (profession: string, ageYears: number) =>
      getProfessionFormConfig(profession).domains.flatMap((item) =>
        resolveVisibleDomainQuestions(item, { ageYears }).questions.map(({ question }) => question.id),
      );

    for (const item of cases) {
      expect(visibleIds(item.profession, 4)).toContain(item.early);
      expect(visibleIds(item.profession, 4)).not.toContain(item.school);
      expect(visibleIds(item.profession, 9)).toContain(item.school);
      expect(visibleIds(item.profession, 9)).not.toContain(item.adolescent);
      expect(visibleIds(item.profession, 15)).toContain(item.adolescent);
      expect(visibleIds(item.profession, 15)).not.toContain(item.early);
    }
  });

  it("shows diagnosis-focus questions in Group B and the general questionnaire", () => {
    const cases = [
      {
        profession: "טיפול רגשי",
        diagnosis: "אבחנה רשמית: חרדה",
        questionId: "et_dx_emotional_frustration_01",
      },
      {
        profession: "ניתוח התנהגות",
        diagnosis: "אבחנה רשמית: ASD",
        questionId: "ba_dx_asd_functional_request_01",
      },
      {
        profession: "חינוך מיוחד",
        diagnosis: "אבחנה רשמית: לקות למידה",
        questionId: "ct_dx_learning_profile_01",
      },
      {
        profession: "כללי",
        diagnosis: "אבחנה רשמית: ADHD",
        questionId: "gen_dx_adhd_task_management_01",
      },
    ] as const;

    for (const item of cases) {
      const config = getProfessionFormConfig(item.profession);
      const visible = config.domains.flatMap((itemDomain) =>
        resolveVisibleDomainQuestions(itemDomain, {
          ageYears: 9,
          diagnosis: item.diagnosis,
          diagnosisStatus: "confirmed",
          profession: config.professionKey,
        }).questions,
      );
      expect(visible.find(({ question }) => question.id === item.questionId)?.layer)
        .toBe("diagnosis");
    }
  });

  it("expands all four kindergarten domains without diagnosis metadata or medical-focus tags", () => {
    const config = getOrganizationProfessionFormConfig("גננת");
    expect(config.domains).toHaveLength(4);
    expect(config.domains.every((item) => item.questions.length === 4)).toBe(true);
    const existingQuestionIds = new Set([
      "kt_routine_participation",
      "kt_group_activity",
      "kt_express_needs",
      "kt_understand_routine",
      "kt_play_choices",
      "kt_peer_interaction",
      "kt_transition_response",
      "kt_helpful_support",
    ]);
    const addedQuestions = config.domains.flatMap((item) =>
      item.questions.filter((question) => !existingQuestionIds.has(question.id)),
    );
    expect(addedQuestions).toHaveLength(8);
    expect(addedQuestions.every((question) =>
      question.options.length >= 4 && question.options.length <= 5
      && !question.diagnosisClusters?.length,
    )).toBe(true);
    expect(config.domains.flatMap((item) => item.questions)
      .every((question) => !question.diagnosisClusters?.length)).toBe(true);

    const visible = config.domains.flatMap((item) =>
      resolveVisibleDomainQuestions(item, {
        ageYears: 6,
        diagnosis: "אבחנה רשמית: ASD",
        diagnosisStatus: "confirmed",
        profession: "kindergarten_teacher",
        suppressDiagnosisFocus: true,
      }).questions,
    );
    expect(visible.map(({ question }) => question.id)).toContain("kt_first_grade_readiness");
    expect(visible.some(({ displayTag }) => displayTag?.includes("אבחנה"))).toBe(false);
    expect(visible.some(({ layer }) => layer === "custom" || layer === "diagnosis")).toBe(false);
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
