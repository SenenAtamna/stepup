import { describe, expect, it } from "vitest";
import {
  getBehaviorAnalysisSessionForm,
  getClassTeacherSessionForm,
  getEmotionalTherapySessionForm,
  getOccupationalTherapySessionForm,
  getOrganizationProfessionFormConfig,
  getPhysicalTherapySessionForm,
  getProfessionFormConfig,
  getSpeechLanguageSessionForm,
} from "@/utils/profession-form-config";
import {
  getProfessionSessionForm,
  getSessionFormFields,
} from "@/utils/profession-session-form-schema";
import {
  getCategoryQuestionNote,
  getCategoryNote,
  getQuestionNote,
  getQuestionNotesText,
  getUnclassifiedHistoricalNotes,
  isQuestionOptionSelected,
  parseStoredStatus,
  serializeStoredStatus,
  setCategoryQuestionNote,
  setCategoryNote,
  setQuestionNote,
  setQuestionNotesText,
  trimCategoryNotesForSave,
  trimQuestionNotesForSave,
  toggleQuestionOption,
  displayStoredStatusOptions,
} from "@/utils/questionnaire-storage";

const REQUIRED_CATEGORIES = [
  "emotional_regulation",
  "cognitive_executive",
  "communication_language",
  "social_participation_play",
  "sensory_processing",
  "motor_function",
  "adaptive_daily_living",
  "learning_academic_participation",
  "behavior_independence",
  "health_safety",
];

describe("profession questionnaire form config", () => {
  it("provides a separate kindergarten-teacher organization profile without changing private profession matching", () => {
    const organizationForm = getOrganizationProfessionFormConfig("גננת");
    expect(organizationForm.professionKey).toBe("kindergarten_teacher");
    expect(organizationForm.professionLabel).toBe("גננת");
    expect(organizationForm.domains.map((domain) => domain.id)).toEqual([
      "kindergarten_routines",
      "kindergarten_communication",
      "kindergarten_play_social",
      "kindergarten_transitions",
    ]);
    expect(organizationForm.domains.flatMap((domain) => domain.questions).length).toBe(16);
    expect(getProfessionFormConfig("גננת").professionKey).toBe("generic");
  });

  it("connects all six professional daily-session schemas", () => {
    const professions = [
      ["מרפאה בעיסוק", "occupational_therapist", "environmental_ergonomic_adaptations"],
      ["קלינאית תקשורת", "speech_language_pathologist", "aac_system_use"],
      ["פיזיותרפיסטית", "physical_therapist", "assistive_devices_used"],
      ["מטפל רגשי", "emotional_therapist", "supportive_interventions"],
      ["מנתחת התנהגות", "behavior_analyst", "reinforcement_effectiveness"],
      ["מחנכת כיתה", "class_teacher", "academic_domains"],
    ] as const;

    for (const [profession, key, professionSpecificField] of professions) {
      const form = getProfessionSessionForm(profession);
      expect(form?.professionKey).toBe(key);
      expect(form?.sections).toHaveLength(4);
      expect(form?.ai_generation_contract.prompt_structure_rules.length).toBeGreaterThan(0);
      expect(getSessionFormFields(form!).some((field) => field.id === professionSpecificField)).toBe(true);
    }
  });

  it("adds neutral choices and non-school settings to all six canonical session forms", () => {
    const professions = [
      "מרפאה בעיסוק",
      "קלינאית תקשורת",
      "פיזיותרפיסטית",
      "מטפל רגשי",
      "מנתחת התנהגות",
      "מחנכת כיתה",
    ];

    for (const key of professions) {
      const form = getProfessionSessionForm(key);
      expect(form?.quickTags?.length).toBeGreaterThan(0);
      const fields = getSessionFormFields(form!);
      const choiceFields = fields.filter((field) => field.options);
      expect(choiceFields.length).toBeGreaterThan(0);
      for (const field of choiceFields) {
        expect(field.options).toContain("לא נצפה / לא רלוונטי");
        expect(field.options).toContain("אחר");
      }
      const setting = fields.find((field) => /setting|environment|space|location/i.test(field.id));
      expect(setting?.options).toContain("קליניקה / חדר טיפול פרטי");
      expect(setting?.options).toContain("סביבה ביתית או קהילתית");
      expect(setting?.options).toContain("טיפול מרחוק");
      const goalField = fields.find((field) => field.id === "worked_goals");
      expect(goalField?.goal_progress_status?.options).toContain("לא נבדק במפגש");
    }
  });

  it("exposes the exact occupational therapy session fields and tags", () => {
    const config = getOccupationalTherapySessionForm("מרפאה בעיסוק");
    expect(config?.title).toBe("תיעוד מפגש יומי - ריפוי בעיסוק");
    expect(config?.sessionSettingOptions).toContain("קליניקה / חדר טיפול פרטי");
    expect(config?.focusDomainOptions.length).toBeGreaterThan(0);
    expect(config?.sensoryRegulationOptions.length).toBeGreaterThan(0);
    expect(config?.motorQualityOptions.length).toBeGreaterThan(0);
    expect(config?.assistanceLevelOptions.length).toBeGreaterThan(0);
    expect(config?.quickTags).toEqual(getProfessionSessionForm("מרפאה בעיסוק")?.quickTags);
    expect(getOccupationalTherapySessionForm("קלינאי תקשורת")).toBeNull();
  });

  it("exposes the exact speech-language session fields and tags", () => {
    const config = getSpeechLanguageSessionForm("קלינאית תקשורת");
    expect(config?.title).toBe("תיעוד מפגש יומי - קלינאות תקשורת");
    expect(config?.sessionSettingOptions).toContain("טיפול מרחוק");
    expect(config?.communicationModeOptions).toContain("לא נצפה / לא רלוונטי");
    expect(config?.languageDomainOptions.length).toBeGreaterThan(0);
    expect(config?.speechClarityOptions.length).toBeGreaterThan(0);
    expect(config?.cueTypeOptions.length).toBeGreaterThan(0);
    expect(config?.quickTags).toEqual(getProfessionSessionForm("קלינאית תקשורת")?.quickTags);
    expect(getSpeechLanguageSessionForm("מרפאה בעיסוק")).toBeNull();
  });

  it("exposes the exact physical therapy session fields and tags", () => {
    const config = getPhysicalTherapySessionForm("פיזיותרפיסטית");
    expect(config?.title).toBe("תיעוד מפגש יומי - פיזיותרפיה");
    expect(config?.activitySpaceOptions).toContain("סביבה ביתית או קהילתית");
    expect(config?.motorDomainOptions.length).toBeGreaterThan(0);
    expect(config?.postureBalanceOptions.length).toBeGreaterThan(0);
    expect(config?.enduranceOptions.length).toBeGreaterThan(0);
    expect(config?.supportSafetyOptions.length).toBeGreaterThan(0);
    expect(config?.quickTags).toEqual(getProfessionSessionForm("פיזיותרפיסטית")?.quickTags);
    expect(getPhysicalTherapySessionForm("קלינאי תקשורת")).toBeNull();
  });

  it("exposes the exact emotional therapy session fields and tags", () => {
    const config = getEmotionalTherapySessionForm("מטפל רגשי");
    expect(config?.title).toBe("תיעוד מפגש יומי - טיפול רגשי");
    expect(config?.sessionSettingOptions).toContain("קליניקה / חדר טיפול פרטי");
    expect(config?.expressionMediumOptions.length).toBeGreaterThan(0);
    expect(config?.frustrationToleranceOptions.length).toBeGreaterThan(0);
    expect(config?.therapeuticAllianceOptions.length).toBeGreaterThan(0);
    expect(config?.quickTags).toEqual(getProfessionSessionForm("מטפל רגשי")?.quickTags);
    expect(getEmotionalTherapySessionForm("פיזיותרפיסטית")).toBeNull();
  });

  it("exposes the exact behavior analysis session fields and tags", () => {
    const config = getBehaviorAnalysisSessionForm("מנתחת התנהגות");
    expect(config?.title).toBe("תיעוד מפגש יומי - ניתוח התנהגות");
    expect(config?.interventionSettingOptions).toContain("טיפול מרחוק");
    expect(config?.targetBehaviorFrequencyOptions.length).toBeGreaterThan(0);
    expect(config?.instructionComplianceOptions.length).toBeGreaterThan(0);
    expect(config?.replacementBehaviorOptions.length).toBeGreaterThan(0);
    expect(config?.promptLevelOptions.length).toBeGreaterThan(0);
    expect(config?.quickTags).toEqual(getProfessionSessionForm("מנתחת התנהגות")?.quickTags);
    expect(getBehaviorAnalysisSessionForm("מטפל רגשי")).toBeNull();
  });

  it("exposes the exact special education session fields and tags", () => {
    const config = getClassTeacherSessionForm("מחנכת כיתה");
    expect(config?.title).toBe("תיעוד שיעור / מפגש למידה - חינוך מיוחד והוראה מותאמת");
    expect(config?.learningSettingOptions).toContain("סביבה ביתית או קהילתית");
    expect(config?.executiveFunctioningOptions.length).toBeGreaterThan(0);
    expect(config?.appliedAccommodationsOptions.length).toBeGreaterThan(0);
    expect(config?.comprehensionLevelOptions.length).toBeGreaterThan(0);
    expect(config?.socialParticipationOptions.length).toBeGreaterThan(0);
    expect(config?.quickTags).toEqual(getProfessionSessionForm("מחנכת כיתה")?.quickTags);
    expect(getClassTeacherSessionForm("מנתחת התנהגות")).toBeNull();
  });

  it.each([
    ["מרפאה בעיסוק", "occupational_therapist"],
    ["קלינאי תקשורת", "speech_language_pathologist"],
    ["מחנכת כיתה", "class_teacher"],
    ["מנתחת התנהגות", "behavior_analyst"],
    ["מטפל רגשי", "emotional_therapist"],
    ["פיזיותרפיסטית", "physical_therapist"],
  ])("resolves %s to its own questionnaire", (profession, expectedKey) => {
    const config = getProfessionFormConfig(profession);
    expect(config.professionKey).toBe(expectedKey);
    expect(config.domains.map((domain) => domain.id)).toEqual(
      REQUIRED_CATEGORIES,
    );
  });

  it("uses the neutral fallback for missing or unknown professions", () => {
    expect(getProfessionFormConfig(undefined).professionKey).toBe("generic");
    expect(getProfessionFormConfig("מקצוע לא מוכר").professionKey).toBe(
      "generic",
    );
  });

  it("every question across all questionnaires has answerType multiple", () => {
    const professions = [
      "מרפאה בעיסוק",
      "קלינאי תקשורת",
      "מחנכת כיתה",
      "מנתחת התנהגות",
      "מטפל רגשי",
      "פיזיותרפיסטית",
      undefined,
    ];
    for (const profession of professions) {
      const config = getProfessionFormConfig(profession);
      for (const domain of config.domains) {
        for (const question of domain.questions) {
          expect(question.answerType).toBe("multiple");
        }
      }
    }
  });

  it("allows two options from a formerly-single question to be selected together", () => {
    // ct_er_01 was previously answerType "single"; now it is "multiple"
    // so two options can coexist without one clobbering the other.
    const config = getProfessionFormConfig("מחנכת כיתה");
    const erDomain = config.domains.find(
      (d) => d.id === "emotional_regulation",
    )!;
    const question = erDomain.questions.find((q) => q.id === "ct_er_01")!;
    expect(question.answerType).toBe("multiple");
    // Select options[0] then options[1]; both must survive (multi-select).
    const afterFirst = toggleQuestionOption([], question, question.options[0]);
    const afterSecond = toggleQuestionOption(
      afterFirst,
      question,
      question.options[1],
    );
    expect(
      isQuestionOptionSelected(afterSecond, question, question.options[0]),
    ).toBe(true);
    expect(
      isQuestionOptionSelected(afterSecond, question, question.options[1]),
    ).toBe(true);
  });

  it("stores stable question markers while loading legacy comma values", () => {
    const question =
      getProfessionFormConfig("מחנכת כיתה").domains[0].questions[0];
    const legacy = parseStoredStatus(question.options[0]);
    expect(isQuestionOptionSelected(legacy, question, question.options[0])).toBe(
      true,
    );

    const selected = toggleQuestionOption([], question, question.options[1]);
    const serialized = serializeStoredStatus(selected);
    expect(serialized).toBe(
      `[question:${question.id}] ${question.options[1]}`,
    );
    expect(
      isQuestionOptionSelected(
        parseStoredStatus(serialized),
        question,
        question.options[1],
      ),
    ).toBe(true);
    expect(displayStoredStatusOptions(serialized)).toEqual([question.options[1]]);
    expect(displayStoredStatusOptions(serialized).join(" ")).not.toMatch(/\[question:/);
  });

  it("keeps independent notes for categories sharing one DB notes field", () => {
    let stored = setCategoryNote(
      "",
      "class_teacher",
      "emotional_regulation",
      "הכנה מראש מסייעת",
      true,
    );
    stored = setCategoryNote(
      stored,
      "class_teacher",
      "social_participation_play",
      "מצטרף למשחק סביב תחום עניין",
      false,
    );

    expect(
      getCategoryNote(
        stored,
        "class_teacher",
        "emotional_regulation",
        true,
      ),
    ).toBe("הכנה מראש מסייעת");
    expect(
      getCategoryNote(
        stored,
        "class_teacher",
        "social_participation_play",
        false,
      ),
    ).toBe("מצטרף למשחק סביב תחום עניין");
    expect(
      getCategoryNote(
        stored,
        "occupational_therapist",
        "emotional_regulation",
        true,
      ),
    ).toBe("");
    expect(stored).toContain(
      "[category:class_teacher:emotional_regulation]",
    );
  });

  it("keeps question notes separate from general category notes and preserves both", () => {
    let stored = setCategoryQuestionNote(
      "",
      "class_teacher",
      "emotional_regulation",
      true,
      "question-a",
      "כיצד הילד/ה מגיב/ה לשינוי?",
      "נרגע/ת כשמכינים אותו/ה מראש",
    );

    expect(getCategoryNote(stored, "class_teacher", "emotional_regulation", true)).toBe("");
    expect(
      getCategoryQuestionNote(
        stored,
        "class_teacher",
        "emotional_regulation",
        true,
        "question-a",
      ),
    ).toBe("נרגע/ת כשמכינים אותו/ה מראש");

    stored = setCategoryNote(
      stored,
      "class_teacher",
      "emotional_regulation",
      "הערה כללית על התחום",
      true,
    );
    expect(getCategoryNote(stored, "class_teacher", "emotional_regulation", true)).toBe(
      "הערה כללית על התחום",
    );
    expect(
      getCategoryQuestionNote(
        stored,
        "class_teacher",
        "emotional_regulation",
        true,
        "question-a",
      ),
    ).toBe("נרגע/ת כשמכינים אותו/ה מראש");

    stored = setCategoryQuestionNote(
      stored,
      "class_teacher",
      "emotional_regulation",
      true,
      "question-a",
      "כיצד הילד/ה מגיב/ה לשינוי?",
      "",
    );
    expect(getCategoryNote(stored, "class_teacher", "emotional_regulation", true)).toBe(
      "הערה כללית על התחום",
    );
    expect(
      getCategoryQuestionNote(
        stored,
        "class_teacher",
        "emotional_regulation",
        true,
        "question-a",
      ),
    ).toBe("");
  });

  it("preserves spaces while editing private and organization notes, then trims on save", () => {
    const note = "צריך הפסקות תנועה קצרות בין מטלות ";
    let privateStored = setCategoryNote(
      "",
      "class_teacher",
      "emotional_regulation",
      note,
      true,
    );
    expect(
      getCategoryNote(
        privateStored,
        "class_teacher",
        "emotional_regulation",
        true,
      ),
    ).toBe(note);
    privateStored = setCategoryQuestionNote(
      privateStored,
      "class_teacher",
      "emotional_regulation",
      true,
      "question-a",
      "שאלת בדיקה",
      note,
    );
    expect(
      getCategoryQuestionNote(
        privateStored,
        "class_teacher",
        "emotional_regulation",
        true,
        "question-a",
      ),
    ).toBe(note);
    privateStored = trimCategoryNotesForSave(privateStored);
    expect(
      getCategoryNote(
        privateStored,
        "class_teacher",
        "emotional_regulation",
        true,
      ),
    ).toBe(note.trim());
    expect(
      getCategoryQuestionNote(
        privateStored,
        "class_teacher",
        "emotional_regulation",
        true,
        "question-a",
      ),
    ).toBe(note.trim());

    const questionId = "question-a";
    let organizationStored = setQuestionNotesText("", note);
    organizationStored = setQuestionNote(
      organizationStored,
      questionId,
      "שאלת בדיקה",
      note,
    );
    expect(getQuestionNotesText(organizationStored)).toBe(note);
    expect(getQuestionNote(organizationStored, questionId)).toBe(note);

    organizationStored = trimQuestionNotesForSave(organizationStored);
    expect(getQuestionNotesText(organizationStored)).toBe(note.trim());
    expect(getQuestionNote(organizationStored, questionId)).toBe(note.trim());
  });

  it("keeps old unqualified category notes visible but unassigned", () => {
    const stored =
      "[category:emotional_regulation]\nהערה היסטורית לשחזור\n[/category]";
    expect(
      getCategoryNote(
        stored,
        "class_teacher",
        "emotional_regulation",
        true,
      ),
    ).toBe("");
    expect(getUnclassifiedHistoricalNotes(stored)).toEqual([
      {
        categoryId: "emotional_regulation",
        note: "הערה היסטורית לשחזור",
      },
    ]);

    const withCurrent = setCategoryNote(
      stored,
      "class_teacher",
      "emotional_regulation",
      "הערה חדשה משויכת",
      true,
    );
    expect(withCurrent).toContain("הערה היסטורית לשחזור");
    expect(withCurrent).toContain("הערה חדשה משויכת");
    expect(getUnclassifiedHistoricalNotes(withCurrent)).toHaveLength(1);
  });
});