import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { ECO_QUESTIONNAIRES, KINDERGARTEN_ENVIRONMENTS } from "@workspace/stepup-catalog/ecological-questionnaires";
import {
  adaptEcologicalGoalForContext,
  adaptEcologicalTextForAge,
  adaptEcologicalTextTree,
  EARLY_CHILDHOOD_OUTPUT,
  ECOLOGICAL_PROFESSION_GUIDANCE,
  duplicateGoalMeasurementIndexes,
  measurementExamplesForProfession,
  measurementExampleNotice,
  requiresDistinctGoalMeasurements,
} from "@workspace/stepup-catalog/ecological-output-guidance";
import { emptyEcoContext, emptyEcoContribution, type EcoContribution, type EcoWorkspace } from "@workspace/stepup-catalog/ecological-types";
import { buildEcologicalDraft, candidatesFor, clinicalDomains, selectedSources, validateModelSelection } from "../src/lib/ecological-knowledge";
import { validateContribution, validateContext, validateEnvironments, validateGoals } from "../src/lib/ecological-validation";
import { buildEcologicalDocx } from "../src/lib/ecological-docx";

const contribution: EcoContribution = {
  id: "source", organization_id: "org", child_id: "child", school_year: "2026", period: "beginning",
  author_id: "therapist", author_name: "מרפאה בעיסוק לדוגמה", profession: "occupational_therapist",
  version: 2, created_at: "2026-11-12T00:00:00Z",
  content: { ...emptyEcoContribution(), domainEvidence: {
    ot_sensory_regulation: "תועדה תנועתיות בכיסא במפגש",
    ot_graphomotor_writing: "תועדה השתתפות בפעילות שולחן",
  } },
};
const state = (): EcoWorkspace => ({
  manager: true, canContribute: true, profession: "occupational_therapist", currentUserId: "therapist",
  organizationId: "org", child: { name: "ילד/ה לדוגמה", age: 6 },
  questionnaire: ECO_QUESTIONNAIRES.occupational_therapist, domains: [],
  contributions: [structuredClone(contribution)], plans: [], environments: [...KINDERGARTEN_ENVIRONMENTS],
  overarchingGoals: [], configVersion: 0, team: [],
});
describe("ecological JSON-only source boundaries", () => {
  it("contains seven separate roles without markdown questionnaire fallback", () => {
    expect(Object.keys(ECO_QUESTIONNAIRES)).toHaveLength(7);
    expect(ECO_QUESTIONNAIRES.kindergarten_teacher.profession_key).toBe("kindergarten_teacher");
    expect(ECO_QUESTIONNAIRES.class_teacher.profession_key).not.toBe("kindergarten_teacher");
    expect(Object.keys(ECOLOGICAL_PROFESSION_GUIDANCE)).toHaveLength(7);
    expect(Object.values(ECOLOGICAL_PROFESSION_GUIDANCE).every((guidance) => guidance.measurement_examples.length >= 3)).toBe(true);
    expect(ECOLOGICAL_PROFESSION_GUIDANCE.speech_language_pathologist.measurement_guidance).not.toEqual(
      ECOLOGICAL_PROFESSION_GUIDANCE.occupational_therapist.measurement_guidance,
    );
    expect(EARLY_CHILDHOOD_OUTPUT.max_age).toBe(6);
    expect(EARLY_CHILDHOOD_OUTPUT.support_options.map((support) => support.id)).toContain("first_then_board");
    expect(requiresDistinctGoalMeasurements(5)).toBe(true);
    expect(EARLY_CHILDHOOD_OUTPUT.goal_measurement_rules.distinct_across_goals).toBe(true);
    expect(clinicalDomains("kindergarten_teacher", 6)).toEqual([]);
    expect(clinicalDomains(null, 6)).toEqual([]);
    expect(clinicalDomains("occupational_therapist", null)).toEqual([]);
  });
  it("requires explicit observed domain evidence and eligible age/profession", () => {
    expect(candidatesFor([contribution], 6).length).toBeGreaterThan(0);
    expect(candidatesFor([contribution], 3)).toEqual([]);
    expect(candidatesFor([contribution], 18)).toEqual([]);
    expect(candidatesFor([{ ...contribution, content: emptyEcoContribution() }], 6)).toEqual([]);
    expect(candidatesFor([{ ...contribution, profession: "speech_language_pathologist" }], 6)).toEqual([]);
  });
  it("uses the early-childhood JSON for garden wording, age variants and profession-specific measures", () => {
    const preschool = candidatesFor([contribution], 6);
    const writing = preschool.find((candidate) => candidate.domainId === "ot_graphomotor_writing");
    expect(writing).toBeDefined();
    expect(writing?.activity).toContain("ציור קווים, מבוכים והדבקת מדבקות על קיר");
    expect(writing?.measurementGuidance?.length).toBeGreaterThan(0);
    const displayedText = [
      writing?.goal, writing?.activity, writing?.materials, ...(writing?.adaptations || []),
    ].join(" ");
    for (const term of ["חצר בית הספר", "שולחן התלמיד", "העתקה ממושכת מהלוח", "צילומי סיכומים", "במבחנים", "בכיתה"]) {
      expect(displayedText).not.toContain(term);
    }
    const schoolAge = candidatesFor([contribution], 7).find((candidate) => candidate.domainId === "ot_graphomotor_writing");
    expect(schoolAge?.adaptations.join(" ")).toContain("שולחן התלמיד");
    const kindergartenAge = candidatesFor([contribution], 7, "special_ed_kindergarten")
      .find((candidate) => candidate.domainId === "ot_graphomotor_writing");
    expect(kindergartenAge?.adaptations.join(" ")).not.toContain("שולחן התלמיד");
    const adaptedGoal = adaptEcologicalGoalForContext({
      candidateId: "approved", timeline: "במהלך השיעורים בכיתה", evaluation: "הצלחה במבחנים",
      objectives: [{ candidateId: "approved", timeline: "שיעור אחד", evaluation: "המורה תבדוק בכיתה" }],
    }, 5);
    expect(adaptedGoal.timeline).toContain("פעילויות מובנות בגן");
    expect(adaptedGoal.evaluation).toContain("פעילויות מובנות בגן");
    expect(adaptedGoal.objectives?.[0].evaluation).toContain("איש/אשת צוות הגן");
    const adaptedQuestionnaireAndObservations = adaptEcologicalTextTree({
      question: "מה קורה בפעילות משולבת בכיתה?",
      environment: "חצר בית הספר",
      observation: "הילד משתתף בשיעורים בכיתה",
      integratedActivity: "בפעילות משולבת בכיתה",
      support: "שולחן התלמיד וכרטיסיות תומכות פעילות",
    }, 5);
    expect(adaptedQuestionnaireAndObservations).toEqual({
      question: "מה קורה בפעילות משולבת בגן?",
      environment: "חצר הגן",
      observation: "הילד משתתף בפעילויות מובנות בגן",
      integratedActivity: "בפעילות משולבת בגן",
      support: "שולחן הפעילות / שולחן היצירה וכרטיסיות תומכות פעילות",
    });
    const legacySchoolTerms = adaptEcologicalTextForAge([
      "בחצר בית הספר", "מהכיתה", "בכיתה", "לכיתה", "שולחן התלמיד",
      "צילומי סיכומים במקום העתקה ממושכת מהלוח", "במשימות כתיבה ובמבחנים",
      "בחלק מהשיעור", "שטיח הכיתה", "פתח ספר ← מצא עמוד ← קרא שאלה 1",
      "מערכת שעות עם קידוד צבעים (עברית = אדום, חשבון = כחול)",
      "דפי עבודה", "בבי\"ס", "בבי״ס",
    ].join(" · "), 5);
    for (const replacement of [
      "בחצר הגן", "מקבוצת הגן", "בגן", "למרחב הגן",
      "שולחן הפעילות / שולחן היצירה", "הדגמה חזותית קרובה וכרטיסיות תומכות פעילות",
      "בפעילויות מובנות ויצירה בגן", "במפגש הגן", "שטיח הגן",
      "בחר משחק/פעילות ← סדר את האביזרים ← בצע שלב ראשון",
      "סדר יום חזותי בגן (מפגש, ארוחה, יצירה, חצר)",
      "כרטיסיות פעילות / לוח משחק מובנה",
    ]) expect(legacySchoolTerms).toContain(replacement);
    expect(measurementExamplesForProfession("speech_language_pathologist")).toHaveLength(3);
    expect(measurementExamplesForProfession("kindergarten_teacher")).toHaveLength(3);
    expect(measurementExampleNotice()).toContain("דוגמאות בלבד");
    expect(duplicateGoalMeasurementIndexes([
      { evaluation: "משך השתתפות בפעילות." },
      { evaluation: "משך השתתפות בפעילות!" },
      { evaluation: "מספר תחנות פעילות" },
    ])).toEqual([1]);
  });
  it("uses adolescent emotional JSON only for its eligible ages", () => {
    expect(clinicalDomains("emotional_therapist", 15).every((domain) => domain.domain_id.startsWith("adolescent_"))).toBe(true);
    expect(clinicalDomains("emotional_therapist", 6).every((domain) => !domain.domain_id.startsWith("adolescent_"))).toBe(true);
  });
  it("rejects model-authored prose, arbitrary IDs and duplicate IDs", () => {
    const candidates = candidatesFor([contribution], 6);
    expect(validateModelSelection({ candidateIds: [candidates[0].id] }, candidates)).toEqual([candidates[0].id]);
    for (const output of [
      { candidateIds: ["invented"] }, { candidateIds: [], findings: "invented" },
      { candidateIds: [candidates[0].id, candidates[0].id] }, null, [],
    ]) expect(() => validateModelSelection(output, candidates)).toThrow();
  });
  it("never falls back to private or unrelated source IDs", () => {
    expect(() => selectedSources(state(), ["private-report"])).toThrow();
    expect(() => selectedSources(state(), [])).toThrow();
    expect(() => selectedSources(state(), ["source", "source"])).toThrow();
    expect(selectedSources(state(), ["source"])[0].id).toBe("source");
  });
  it("returns explicit gaps and never converts JSON examples into observed findings", () => {
    const s = state(); s.child.age = null;
    const draft = buildEcologicalDraft(s, s.contributions);
    expect(draft.candidates).toEqual([]);
    expect(draft.goals).toEqual([]);
    expect(draft.gaps.length).toBeGreaterThan(0);
    expect(draft.context).toEqual(emptyEcoContext());
    expect(draft.sources[0].content.domainEvidence).toEqual(contribution.content.domainEvidence);
  });
});
describe("ecological contribution validation", () => {
  it("rejects another role's answer IDs and made-up answer options", () => {
    const input = emptyEcoContribution();
    input.answers.parent_requests = "not this role";
    expect(() => validateContribution(input, state())).toThrow();
    input.answers = { setting_environment: "invented choice" };
    expect(() => validateContribution(input, state())).toThrow();
  });
  it("keeps teacher evidence separate and permits partial answers and notes", () => {
    const s = state(); s.profession = "kindergarten_teacher";
    const input = emptyEcoContribution();
    input.answers.child_preferences = "בחר/ה במשחק";
    input.notes.child_preferences = "תצפית ישירה";
    input.environmentAnswers.yard = { participation_description: "השתתפות בחצר" };
    expect(validateContribution(input, s)).toEqual(input);
    input.domainEvidence.ot_sensory_regulation = "not a teacher domain";
    expect(() => validateContribution(input, s)).toThrow();
  });
  it("rejects unknown selections alongside actual teacher observations", () => {
    const s = state(); s.profession = "kindergarten_teacher";
    const input = emptyEcoContribution();
    input.answers.peer_participation = ["לא נאסף מידע", "יזם/ה פנייה לילד/ה אחר/ת"];
    expect(() => validateContribution(input, s)).toThrow();
  });
  it("rejects permission removal and environment injection", () => {
    const input = emptyEcoContribution();
    expect(() => validateContribution(input, { ...state(), canContribute: false })).toThrow();
    input.environmentAnswers.other_organization = {};
    expect(() => validateContribution(input, state())).toThrow();
  });
  it("preserves original environments while permitting scoped labels and additions", () => {
    const envs = [...KINDERGARTEN_ENVIRONMENTS];
    expect(validateEnvironments(envs.map((env) => ({ ...env, label: `בית ספר ${env.label}` })), envs)).toHaveLength(10);
    expect(validateEnvironments([...envs, { id: "env_library", label: "ספרייה" }], envs)).toHaveLength(11);
    expect(() => validateEnvironments(envs.slice(1), envs)).toThrow();
  });
  it("validates goals and objectives against source IDs, without PDF row limits", () => {
    const overarchingId = "2de8d9f7-48ad-4c58-a8fd-3d2b6e8243da";
    const goals = Array.from({ length: 6 }, () => ({ candidateId: "valid", timeline: "", evaluation: "",
      objectives: Array.from({ length: 8 }, () => ({ candidateId: "valid", timeline: "", evaluation: "" })) }));
    expect(validateGoals(goals, ["valid"])).toHaveLength(6);
    const preschoolGoal = {
      ...goals[0],
      environmentIds: ["yard"],
      evaluation: "תיעוד התנהגות נצפית",
      objectives: goals[0].objectives.map((objective) => ({ ...objective, evaluation: "תיעוד יעד" })),
      earlyChildhoodSupportIds: ["first_then_board"],
    };
    expect(validateGoals([preschoolGoal], ["valid"], [], ["yard"], true, ["first_then_board"], true)[0].earlyChildhoodSupportIds)
      .toEqual(["first_then_board"]);
    expect(() => validateGoals([preschoolGoal], ["valid"], [], ["yard"], true, [], true)).toThrow();
    expect(() => validateGoals([{ ...preschoolGoal, evaluation: "" }], ["valid"], [], ["yard"], true, ["first_then_board"], true)).toThrow();
    expect(validateGoals([{ ...goals[0], overarchingGoalIds: [overarchingId] }], ["valid"], [overarchingId])[0].overarchingGoalIds).toEqual([overarchingId]);
    expect(validateGoals([{ ...goals[0], environmentIds: ["yard"] }], ["valid"], [], ["yard"], true)[0].environmentIds).toEqual(["yard"]);
    expect(() => validateGoals([goals[0]], ["valid"], [], ["yard"], true)).toThrow();
    expect(() => validateGoals([{ ...goals[0], environmentIds: ["unknown"] }], ["valid"], [], ["yard"])).toThrow();
    expect(() => validateGoals([{ ...goals[0], overarchingGoalIds: ["unknown"] }], ["valid"], [overarchingId])).toThrow();
    expect(() => validateGoals([{ ...goals[0], overarchingGoalIds: [overarchingId] }], ["valid"], [])).toThrow();
    expect(() => validateGoals([{ ...goals[0], description: "invented" }], ["valid"])).toThrow();
    expect(() => validateGoals([{ ...goals[0], objectives: [{ candidateId: "bad", timeline: "", evaluation: "" }] }], ["valid"])).toThrow();
    const repeatedMeasures = [
      { ...preschoolGoal, evaluation: "משך השתתפות בפעילות.", objectives: [] },
      { ...preschoolGoal, evaluation: "משך השתתפות בפעילות!", objectives: [] },
    ];
    expect(() => validateGoals(repeatedMeasures, ["valid"], [], ["yard"], true, ["first_then_board"], true, true))
      .toThrow("מדד הצלחה נפרד");
    expect(validateGoals([
      repeatedMeasures[0],
      { ...repeatedMeasures[1], evaluation: "מספר תחנות פעילות" },
    ], ["valid"], [], ["yard"], true, ["first_then_board"], true, true)).toHaveLength(2);
    expect(validateContext(emptyEcoContext()).signOff).toBe("");
    const updatedContext = validateContext({ accessibilityPhysical: "כניסה נגישה", evaluationDate: "2026-11-13" });
    expect(updatedContext.accessibilityPhysical).toBe("כניסה נגישה");
    expect(updatedContext.evaluationDate).toBe("2026-11-13");
    expect(updatedContext.accessibilityTrips).toBe("");
  });
});
it("exports a general TALA in the shared format while preserving sources, environments and objectives", async () => {
  const s = state(); s.educationalSettingType = "special_ed_kindergarten";
  const content = buildEcologicalDraft(s, s.contributions);
  content.context = {
    ...emptyEcoContext(),
    institution: "גן לדוגמה",
    meetingDate: "2026-11-13",
    documentsUsed: "תצפית פדגוגית לדוגמה",
    childWishes: "דוגמה בלבד — השתתפות במשחק",
    parentRequests: "דוגמה בלבד — בקשת המשפחה",
    team: "גננת לדוגמה — גננת; מטפלת לדוגמה — ריפוי בעיסוק",
    accessibilityPhysical: "נבדק לצורך הדגמה בלבד",
    evaluationDate: "2026-11-13",
    evaluationTeam: "מנהלת לדוגמה; גננת לדוגמה",
    formativeEvaluation: "תיעוד דוגמה בלבד",
    continuationRecommendations: "המלצות לדוגמה בלבד",
  };
  Object.assign(content, { fictionalDemo: true });
  content.sources[0].content.environmentAnswers.yard = {
    participation_description: "השתתפות במשחק בחצר",
    environment_strengths: "ניגש/ת למתקנים מוכרים",
    environment_barriers: "ההמולה מקשה על ההצטרפות",
    supports_used: "הכנה מראש עם תמונה",
  };
  content.sources[0].content.environmentNotes.yard = { supports_used: "הערה נפרדת לדוגמה" };
  const fullGoalSet = Array.from({ length: 5 }, () => ({
    candidateId: content.candidates[0].id, environmentIds: ["yard"], timeline: "שלושה חודשים", evaluation: "בדיקה מתועדת",
    objectives: Array.from({ length: 6 }, () => ({ candidateId: content.candidates[0].id, timeline: "חודש", evaluation: "בדיקה" })),
  }));
  content.goals = process.env.ECO_BROWSER_FIXTURE === "1"
    ? [{ ...fullGoalSet[0], objectives: fullGoalSet[0].objectives.slice(0, 2) }]
    : fullGoalSet;
  content.goals[0].evaluation = "הצלחה במבחנים";
  content.goals[0].objectives[0].evaluation = "המורה תבדוק בכיתה";
  content.goals[0].earlyChildhoodSupportIds = ["first_then_board"];
  content.environments = content.environments.map((environment) =>
    environment.id === "yard" ? { ...environment, label: "חצר בית הספר" } : environment);
  content.context.accessibilityFurniture = "הישיבה ליד שולחן התלמיד בסביבת הכיתה";
  content.context.formativeEvaluation = "תצפית על פעילות בכיתה";
  const overarchingId = "2de8d9f7-48ad-4c58-a8fd-3d2b6e8243da";
  content.overarchingGoals = [{ id: overarchingId, label: "השתתפות ועצמאות · השתתפות בשגרת הגן", status: "פעילה" }];
  content.goals[0].overarchingGoalIds = [overarchingId];
  const buffer = await buildEcologicalDocx({ id: "plan", version: 3, status: "final", school_year: "2026",
    period: "beginning", author_name: "מנהלת לדוגמה", created_at: "2026-11-12", content });
  if (process.env.ECO_BROWSER_FIXTURE === "1") writeFileSync(new URL("../../stepup/test/ecological-fixture.docx", import.meta.url), buffer);
  const dir = mkdtempSync(join(tmpdir(), "eco-docx-"));
  try {
    const file = join(dir, "plan.docx"); writeFileSync(file, buffer);
    const xml = execFileSync("unzip", ["-p", file, "word/document.xml"], { encoding: "utf8" });
    expect(xml).toContain("תוכנית לימודים אישית (תל״א)");
    expect(xml).toContain("פרטי המטופל");
    expect(xml).toContain("רקע ותקציר");
    expect(xml).not.toContain("חוזקות, הצלחות ומשאבים תומכים");
    expect(xml).not.toContain("תפקוד נוכחי לפי תחומים");
    expect(xml).toContain("מטרות שנתיות");
    expect(xml).toContain("המלצות מקצועיות");
    expect(xml).toContain("המלצות להורים/בית");
    expect(xml).not.toContain("מסגרת: חצר");
    expect(xml).toContain("חתימות");
    expect(xml).toContain("אינדיקטורים");
    expect(xml).not.toContain("השתתפות במשחק בחצר");
    expect(xml).not.toContain("הערה — סיוע או שינוי שניתנו");
    expect(xml).toContain("תחילת שנה");
    expect(xml).toContain("בדיקה מתועדת");
    expect([...xml.matchAll(/בדיקה מתועדת/g)]).toHaveLength(1);
    expect(xml).toContain("נדרש מדד ייחודי על בסיס תיעוד המטרה");
    expect(xml).toContain("הצלחה בפעילויות מובנות בגן");
    expect(xml).toContain("תצפית על פעילות בגן");
    expect(xml).toContain("איש/אשת צוות הגן תבדוק בגן");
    expect(xml).toContain("חצר הגן");
    expect(xml).toContain("שולחן הפעילות / שולחן היצירה במרחב הגן");
    expect(xml).not.toContain("חצר בית הספר");
    expect(xml).not.toContain("סביבת הכיתה");
    expect(xml).toContain("לוח חזותי מסוג „קודם–אחר כך“");
    expect(xml).not.toContain("שולחן התלמיד");
    expect(xml).not.toContain("מרפאה בעיסוק לדוגמה");
    expect(xml).toContain("נתוני בדיקה — כל השמות והפרטים במסמך בדיוניים");
    expect(xml).toContain("כל השמות והפרטים במסמך בדיוניים");
    expect(xml).not.toContain(content.candidates[0].id);
    expect(xml).toContain("השתתפות ועצמאות");
    expect(xml).toContain("<w:bidi");
    expect(xml).toContain('w:orient="portrait"');
    expect(xml).toContain('<w:jc w:val="right"/>');
    expect(xml).not.toContain("<w:drawing");
    expect(xml).not.toContain("אקולוגית");
    expect(xml).not.toContain("משותפת");
    const visibleText = [...xml.matchAll(/<w:t(?:\s[^>]*)?>(.*?)<\/w:t>/g)].map((match) => match[1]).join(" ");
    expect(visibleText).not.toMatch(/[A-Za-z]/);
    expect(visibleText).not.toContain("source");
    expect(visibleText).not.toContain("attached_assets");
    expect(xml).not.toContain("מתי&quot;א");
    expect(xml).not.toContain("שפתי");
    const names = execFileSync("unzip", ["-Z1", file], { encoding: "utf8" }).split("\n").filter((name) => /word\/media\/.+\.png$/.test(name));
    expect(names).toHaveLength(0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

it("keeps classroom wording in an explicitly non-kindergarten organization plan", async () => {
  const s = state();
  s.child.age = 8;
  s.educationalSettingType = "special_ed_school";
  const content = buildEcologicalDraft(s, s.contributions);
  content.context.formativeEvaluation = "תצפית על פעילות בכיתה";
  content.context.accessibilityFurniture = "הישיבה ליד שולחן התלמיד בסביבת הכיתה";
  const buffer = await buildEcologicalDocx({
    id: "school-plan",
    version: 1,
    status: "final",
    school_year: "2026",
    period: "beginning",
    author_name: "מנהלת לדוגמה",
    created_at: "2026-11-12",
    content,
  });
  const dir = mkdtempSync(join(tmpdir(), "eco-school-docx-"));
  try {
    const file = join(dir, "plan.docx");
    writeFileSync(file, buffer);
    const xml = execFileSync("unzip", ["-p", file, "word/document.xml"], { encoding: "utf8" });
    expect(xml).toContain("תצפית על פעילות בכיתה");
    expect(xml).toContain("הישיבה ליד שולחן התלמיד בסביבת הכיתה");
    expect(xml).not.toContain("תצפית על פעילות בגן");
    expect(xml).not.toContain("שולחן הפעילות / שולחן היצירה");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
