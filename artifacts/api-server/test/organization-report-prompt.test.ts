import { describe, expect, it } from "vitest";
import { buildOrganizationReportUserPrompt } from "../src/lib/organization-report-prompt";

const profile = {
  diagnosis: "אבחנה רפואית לדוגמה",
  diagnosisStatus: "confirmed",
  medicalDiagnosis: "אבחנה חלופית לדוגמה",
  medical_condition: "אבחנה רפואית שקולה לדוגמה",
  background: "רקע תפקודי",
  strengths: "חוזקה מתועדת",
  answers: { participation: ["משתתף/ת עם תמיכה"] },
  notes: { participation: "הערה תפקודית" },
};

describe("organization report prompt privacy", () => {
  it.each([
    ["summary", "גננת"],
    ["parent_snapshot", "kindergarten_teacher"],
  ] as const)(
    "strips diagnosis-keyed profile fields from %s for a kindergarten teacher (%s)",
    (type, profession) => {
      const prompt = buildOrganizationReportUserPrompt(type, {
        child: { profession },
        clinicalProfile: profile,
      });

      expect(prompt).not.toContain("אבחנה רפואית לדוגמה");
      expect(prompt).not.toContain("אבחנה חלופית לדוגמה");
      expect(prompt).not.toContain("diagnosisStatus");
      expect(prompt).not.toContain("medicalDiagnosis");
      expect(prompt).not.toContain("medical_condition");
      expect(prompt).not.toContain("אבחנה רפואית שקולה לדוגמה");
      expect(prompt).toContain("רקע תפקודי");
      expect(prompt).toContain("חוזקה מתועדת");
      expect(prompt).toContain("משתתף/ת עם תמיכה");
      expect(prompt).toContain("הערה תפקודית");
    },
  );

  it("preserves diagnosis and functional content for authorized clinical roles", () => {
    const prompt = buildOrganizationReportUserPrompt("parent_snapshot", {
      child: { profession: "ריפוי בעיסוק" },
      clinicalProfile: profile,
    });

    expect(prompt).toContain("אבחנה רפואית לדוגמה");
    expect(prompt).toContain("אבחנה חלופית לדוגמה");
    expect(prompt).toContain("רקע תפקודי");
    expect(prompt).toContain("משתתף/ת עם תמיכה");
  });
});
