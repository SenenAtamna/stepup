import { describe, expect, it } from "vitest";
import { buildIepPdfData, buildIepPdfFilename } from "@/utils/iep-pdf";

describe("saved IEP PDF adapter", () => {
  it("preserves the five-section saved plan shape", () => {
    const content = {
      school_year: "2026-2027",
      summary: "רקע",
      strengths_and_successes: ["חוזקה"],
      present_level: "תפקוד נוכחי",
      goals: [{ description: "מטרה", indicators: ["מדד"] }],
      recommendations: ["המלצה"],
      parent_recommendations: ["המלצה לבית"],
    };

    expect(buildIepPdfData(content, {
      name: "נועה",
      age: 8,
      diagnosis: "אבחנה",
    })).toEqual({
      childName: "נועה",
      age: 8,
      diagnosis: "אבחנה",
      ...content,
    });
  });

  it("keeps older three-section plans backward-compatible", () => {
    const data = buildIepPdfData(
      { summary: "רקע", goals: ["מטרה"], recommendations: ["המלצה"] },
      { name: "דני" },
    );

    expect(data.childName).toBe("דני");
    expect(data.summary).toBe("רקע");
    expect(data.goals).toEqual(["מטרה"]);
    expect(data.recommendations).toEqual(["המלצה"]);
    expect(data.present_level).toBeUndefined();
    expect(data.parent_recommendations).toBeUndefined();
  });

  it("uses the requested autism wording in the IEP PDF contract", () => {
    const data = buildIepPdfData(
      { summary: "הילד אובחן עם אוטיזם." },
      { name: "דני", diagnosis: "אוטיזם" },
    );

    expect(data.diagnosis).toBe("עם הרצף האוטיסטי");
    expect(data.summary).toBe("הילד אובחן עם הרצף האוטיסטי.");
  });

  it("creates a safe, recognizable print filename", () => {
    const date = new Date("2026-11-27T22:30:00.000Z");
    expect(buildIepPdfFilename("נועה/כהן", "2026/2027", date)).toBe(
      "תל״א - נועה כהן - 28-11-2026.pdf",
    );
    expect(buildIepPdfFilename("  ", null, date)).toBe(
      "תל״א - 28-11-2026.pdf",
    );
  });
});