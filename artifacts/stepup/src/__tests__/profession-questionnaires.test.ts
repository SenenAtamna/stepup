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
  getUnclassifiedHistoricalNotes,
  isQuestionOptionSelected,
  parseStoredStatus,
  serializeStoredStatus,
  setCategoryQuestionNote,
  setCategoryNote,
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
    expect(organizationForm.domains.flatMap((domain) => domain.questions).length).toBe(8);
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

  it("exposes the exact occupational therapy session fields and tags", () => {
    const config = getOccupationalTherapySessionForm("מרפאה בעיסוק");
    expect(config?.title).toBe("תיעוד מפגש יומי - ריפוי בעיסוק");
    expect(config?.sessionSettingOptions).toEqual([
      "פרטני בחדר טיפול",
      "פרטני בליווי סייעת/משלבת",
      "התערבות בכיתה/גן",
      "קבוצה",
      "הדרכת צוות/הורים",
    ]);
    expect(config?.focusDomainOptions).toHaveLength(5);
    expect(config?.sensoryRegulationOptions).toHaveLength(4);
    expect(config?.motorQualityOptions).toHaveLength(4);
    expect(config?.assistanceLevelOptions).toHaveLength(4);
    expect(config?.quickTags).toEqual([
      "אחיזת עיפרון יעילה",
      "שיפור בהתארגנות במחברת",
      "זקוק לכרית תחושתית/פאוזת תנועה",
      "התעייפות בכתיבה ממושכת",
      "עצמאי במשימות שולחן",
      "שימוש מוצלח בתוחם/דף מודגש",
    ]);
    expect(getOccupationalTherapySessionForm("קלינאי תקשורת")).toBeNull();
  });

  it("exposes the exact speech-language session fields and tags", () => {
    const config = getSpeechLanguageSessionForm("קלינאית תקשורת");
    expect(config?.title).toBe("תיעוד מפגש יומי - קלינאות תקשורת");
    expect(config?.sessionSettingOptions).toHaveLength(5);
    expect(config?.communicationModeOptions).toEqual([
      "מילולי דבור בלבד",
      "משולב (דיבור + ג'סטות)",
      "תת\"ח (לוח תקשורת / פלט קולי / אפליקציה)",
      "לא מילולי / קולי",
    ]);
    expect(config?.languageDomainOptions).toHaveLength(7);
    expect(config?.speechClarityOptions).toHaveLength(4);
    expect(config?.cueTypeOptions).toHaveLength(4);
    expect(config?.quickTags).toEqual([
      "יוזמה תקשורתית ספונטנית",
      "דיוק בהפקת פונמה נלמדת",
      "שימוש יעיל בתת\"ח בכיתה",
      "שליפת מילים טובה",
      "קושי בהבנת הוראה רב-שלבית",
      "שמירה על תור בשיחה",
    ]);
    expect(getSpeechLanguageSessionForm("מרפאה בעיסוק")).toBeNull();
  });

  it("exposes the exact physical therapy session fields and tags", () => {
    const config = getPhysicalTherapySessionForm("פיזיותרפיסטית");
    expect(config?.title).toBe("תיעוד מפגש יומי - פיזיותרפיה");
    expect(config?.activitySpaceOptions).toEqual([
      "אולם ספורט / חדר טיפול",
      "חצר המשחקים / מגרש",
      "מסדרונות ומדרגות ביה\"ס",
      "כיתה / גן",
    ]);
    expect(config?.motorDomainOptions).toHaveLength(5);
    expect(config?.postureBalanceOptions).toHaveLength(4);
    expect(config?.enduranceOptions).toHaveLength(4);
    expect(config?.supportSafetyOptions).toHaveLength(4);
    expect(config?.quickTags).toEqual([
      "שיפור בשיווי משקל דינמי",
      "עליה/ירידה עצמאית במדרגות",
      "נעילת סדים/AFO תקינה",
      "התעייפות מהירה במאמץ",
      "ישיבה זקופה ללא תמיכה",
      "השתתפות פעילה במשחקי חצר",
    ]);
    expect(getPhysicalTherapySessionForm("קלינאי תקשורת")).toBeNull();
  });

  it("exposes the exact emotional therapy session fields and tags", () => {
    const config = getEmotionalTherapySessionForm("מטפל רגשי");
    expect(config?.title).toBe("תיעוד מפגש יומי - טיפול רגשי");
    expect(config?.sessionSettingOptions).toEqual([
      "פרטני בחדר טיפול",
      "דיאדי (הורה-ילד)",
      "קבוצה רגשית/חברתית",
      "הדרכת הורים / צוות",
    ]);
    expect(config?.expressionMediumOptions).toHaveLength(5);
    expect(config?.frustrationToleranceOptions).toHaveLength(4);
    expect(config?.therapeuticAllianceOptions).toHaveLength(4);
    expect(config?.quickTags).toEqual([
      "הבעת רגש מילולית ישירה",
      "הכלה מוצלחת של הפסד במשחק",
      "משחק סימבולי עשיר",
      "גמישות בקבלת שינויים",
      "הצפה רגשית בעת תסכול",
      "חיזוק הברית הטיפולית",
    ]);
    expect(getEmotionalTherapySessionForm("פיזיותרפיסטית")).toBeNull();
  });

  it("exposes the exact behavior analysis session fields and tags", () => {
    const config = getBehaviorAnalysisSessionForm("מנתחת התנהגות");
    expect(config?.title).toBe("תיעוד מפגש יומי - ניתוח התנהגות");
    expect(config?.interventionSettingOptions).toEqual([
      "כיתה / חדר ספח",
      "חצר ומרחב פתוח",
      "חדר טיפולים פרטני",
      "הדרכת משלבת / צוות",
    ]);
    expect(config?.targetBehaviorFrequencyOptions).toHaveLength(4);
    expect(config?.instructionComplianceOptions).toHaveLength(4);
    expect(config?.replacementBehaviorOptions).toHaveLength(4);
    expect(config?.promptLevelOptions).toHaveLength(4);
    expect(config?.quickTags).toEqual([
      "היענות להוראה ראשונה",
      "דחיית סיפוקים מוצלחת",
      "שימוש עצמאי בבקשת הפסקה",
      "כלכלת אסימונים יעילה",
      "הופעת התנהגות נמנעת",
      "גמילה מתיווך פיזי",
    ]);
    expect(getBehaviorAnalysisSessionForm("מטפל רגשי")).toBeNull();
  });

  it("exposes the exact special education session fields and tags", () => {
    const config = getClassTeacherSessionForm("מחנכת כיתה");
    expect(config?.title).toBe("תיעוד מפגש יומי - חינוך מיוחד");
    expect(config?.learningSettingOptions).toEqual([
      "שיעור פרטני / מוקד הוראה",
      "קבוצת למידה קטנה",
      "מליאת הכיתה",
      "מרחב גן",
    ]);
    expect(config?.executiveFunctioningOptions).toHaveLength(4);
    expect(config?.appliedAccommodationsOptions).toHaveLength(5);
    expect(config?.comprehensionLevelOptions).toHaveLength(4);
    expect(config?.socialParticipationOptions).toHaveLength(4);
    expect(config?.quickTags).toEqual([
      "התמדה מלאה לאורך השיעור",
      "עבודה עצמאית לפי שלבים",
      "הבנה מהירה של הנושא החדש",
      "סיום משימה בזמן",
      "השתתפות יפה בדיון",
      "נדרש צמצום גירויים",
    ]);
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