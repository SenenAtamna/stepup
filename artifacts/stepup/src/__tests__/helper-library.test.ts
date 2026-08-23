import { describe, expect, it } from "vitest";
import { HELPER_LIBRARY } from "@/generated/helper-library";
import { helpersForTherapist, searchHelpers } from "@/lib/helper-pages";

describe("helper pages MD library", () => {
  it("exposes current IEP questions and general guidelines from md/", () => {
    const ids = HELPER_LIBRARY.map((doc) => doc.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "iep_principles",
        "iep_goal_drafting",
        "iep_format_a",
        "iep_format_b",
        "writing_guidelines",
        "iep_questions_occupational_therapist",
        "iep_questions_speech_language_pathologist",
        "iep_questions_class_teacher",
        "iep_questions_generic",
      ]),
    );
    const questionDocs = HELPER_LIBRARY.filter((doc) => doc.id.startsWith("iep_questions_"));
    expect(questionDocs.length).toBeGreaterThanOrEqual(7);
    for (const doc of questionDocs) {
      expect(doc.category).toBe("שאלות תל״א");
      expect(doc.markdown).toMatch(/^# שאלון תל״א — /);
      expect(doc.markdown).not.toMatch(/emotional_regulation|Profession Key/);
    }
    for (const doc of HELPER_LIBRARY) {
      expect(doc.title).toMatch(/[\u0590-\u05FF]/);
      expect(doc.category).toMatch(/[\u0590-\u05FF]/);
      expect(doc.markdown.length).toBeGreaterThan(200);
      expect(doc.markdown).not.toMatch(/Original Source File/);
    }
  });

  it("shows a therapist only their own questionnaire and shared writing guides", () => {
    const ot = helpersForTherapist("מרפאה בעיסוק");
    const ids = ot.map((doc) => doc.id);
    expect(ids).toContain("iep_questions_occupational_therapist");
    expect(ids).toContain("writing_guidelines");
    expect(ids).not.toContain("iep_questions_speech_language_pathologist");
    expect(ids).not.toContain("iep_questions_class_teacher");
    expect(ids).not.toContain("iep_format_a");
    expect(ids).not.toContain("iep_format_b");
    expect(searchHelpers(ot, "הנחיות כתיבה").map((doc) => doc.id)).toContain(
      "writing_guidelines",
    );
  });

  it("does not leak filled student IEP examples to any therapist role", () => {
    for (const profession of [
      "קלינאי תקשורת",
      "מחנכת כיתה",
      "פיזיותרפיסטית",
      undefined,
    ]) {
      const ids = helpersForTherapist(profession).map((doc) => doc.id);
      expect(ids).not.toContain("iep_format_a");
      expect(ids).not.toContain("iep_format_b");
    }
  });
});
