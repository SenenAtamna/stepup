import { describe, expect, it } from "vitest";
import {
  filterChildProfileToSelectedDomains,
  inferSelectedDomainIdsFromProfile,
  resolveSelectedDomainCompletion,
} from "../src/lib/clinical-domain-selection";
import {
  getProfileQuestionnaire,
  PROFESSION_QUESTIONNAIRES,
} from "../src/routes/smart-content/library";
import {
  buildGoalRecommendationsPrompt,
  buildIEPPrompt,
  buildProgressPrompt,
  buildQuestionnaireEvidenceContext,
} from "../src/routes/smart-content/engine";
import {
  buildOrganizationProfileAiContext,
  isOrganizationProfileComplete,
} from "../src/routes/school-clinic";

const columns = (marker: string, extra: Record<string, unknown>) => ({
  id: "synthetic-child",
  name: "ילד בדיקה",
  age: 8,
  gender: "זכר",
  sensory_notes: `[stepup:selected-domains:v1] ${marker}`,
  ...extra,
});

describe("answers saved outside the domain's own column", () => {
  it("completes the domain and reaches the AI for every question in every questionnaire", () => {
    const failures: string[] = [];
    for (const source of Object.values(PROFESSION_QUESTIONNAIRES)) {
      const profession = source.professionLabel;
      for (const domain of getProfileQuestionnaire(source.key).categories) {
        for (const question of domain.questions) {
          const option = question.options[0]!;
          const child = columns(domain.id, {
            [`${question.storageKey}_status`]: `[question:${question.id}] ${option}`,
          });
          const scoped = filterChildProfileToSelectedDomains(child, source.key, [domain.id]);
          const complete = resolveSelectedDomainCompletion(child, source.key)
            .missingDomainIds.length === 0;
          const inPrompt = buildQuestionnaireEvidenceContext(
            scoped as never,
            source.key,
            [domain.id],
          ).includes(option);
          if (!complete || !inPrompt) {
            failures.push(`${profession}/${domain.id}/${question.id}`);
          }
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it("sends fine-motor answers and notes to recommendations, IEP and progress summaries", () => {
    const questionnaire = getProfileQuestionnaire("ריפוי בעיסוק");
    const motor = questionnaire.categories.find((item) => item.id === "motor_function")!;
    const fine = motor.questions.find((item) => item.storageKey === "motor_fine")!;
    const note = "אחיזת עיפרון מתעייפת אחרי שורה";
    const child = columns(motor.id, {
      motor_fine_status: `[question:${fine.id}] ${fine.options[1]}`,
      motor_gross_notes: [
        `[category:${questionnaire.key}:${motor.id}]`,
        `[question-note:${fine.id}]`,
        `שאלה: ${fine.text}`,
        note,
        "[/question-note]",
        "[/category]",
      ].join("\n"),
    });
    const scoped = filterChildProfileToSelectedDomains(child, "ריפוי בעיסוק", [motor.id]);
    for (const prompt of [
      buildGoalRecommendationsPrompt(scoped as never, "ריפוי בעיסוק", [], undefined, [motor.id]),
      buildIEPPrompt(child as never, "ריפוי בעיסוק", []),
      buildProgressPrompt(child as never, "ריפוי בעיסוק", []),
    ]) {
      expect(prompt).toContain(fine.options[1]);
      expect(prompt).toContain(note);
    }
  });

  it("keeps older unmarked fine-motor values with motor function", () => {
    const child = columns("motor_function", { motor_fine_status: "מתקשה בגזירה" });
    expect(resolveSelectedDomainCompletion(child, "ריפוי בעיסוק").missingDomainIds).toEqual([]);
    expect(inferSelectedDomainIdsFromProfile(
      { ...child, sensory_notes: "" },
      "ריפוי בעיסוק",
    )).toEqual(["motor_function"]);
    const scoped = filterChildProfileToSelectedDomains(child, "ריפוי בעיסוק", ["motor_function"]);
    expect(buildQuestionnaireEvidenceContext(scoped as never, "ריפוי בעיסוק", ["motor_function"]))
      .toContain("מתקשה בגזירה");
  });

  it("does not leak another domain's answers that share a column", () => {
    const questionnaire = getProfileQuestionnaire("קלינאות תקשורת");
    const motor = questionnaire.categories.find((item) => item.id === "motor_function")!;
    const inAdl = motor.questions.find((item) => item.storageKey === "adl")!;
    const daily = questionnaire.categories.find((item) => item.id === "adaptive_daily_living")!;
    const other = daily.questions[0]!;
    const child = columns(motor.id, {
      adl_status: [
        `[question:${inAdl.id}] ${inAdl.options[0]}`,
        `[question:${other.id}] ${other.options[0]}`,
      ].join("\n"),
    });
    const scoped = filterChildProfileToSelectedDomains(child, "קלינאות תקשורת", [motor.id]);
    expect(scoped).toMatchObject({ adl_status: `[question:${inAdl.id}] ${inAdl.options[0]}` });
  });
});

describe("organization profile free-text diagnosis answers", () => {
  it("keeps them as domain evidence and in the AI context", () => {
    const option = getProfileQuestionnaire("ריפוי בעיסוק")
      .categories.find((item) => item.id === "motor_function")!
      .questions.at(-1)!.options[1]!;
    const content = {
      selectedDomainIds: ["motor_function"],
      answers: { motor_function_custom_dx_impact: [option] },
      notes: {},
      diagnosis: "",
      background: "רקע",
      strengths: "",
      adaptations: "",
    };
    expect(isOrganizationProfileComplete(content, "ריפוי בעיסוק")).toBe(true);
    expect(JSON.stringify(buildOrganizationProfileAiContext(content, "ריפוי בעיסוק")))
      .toContain(option);
  });
});
