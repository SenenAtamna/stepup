import { describe, expect, it } from "vitest";
import {
  AUTISM_DIAGNOSIS_DISPLAY_LABEL,
  normalizeAutismWording,
  normalizeDiagnosisForDisplay,
} from "@/utils/diagnosis";

describe("autism diagnosis display wording", () => {
  it.each([
    "אוטיזם",
    "אוטיסטי",
    "על הרצף האוטיסטי",
    "הספקטרום האוטיסטי",
    "ASD",
  ])("normalizes %s to the requested label", (diagnosis) => {
    expect(normalizeDiagnosisForDisplay(diagnosis)).toBe(
      AUTISM_DIAGNOSIS_DISPLAY_LABEL,
    );
  });

  it("preserves additional diagnoses while replacing the autism term", () => {
    expect(normalizeDiagnosisForDisplay("אוטיזם, ADHD")).toBe(
      "עם הרצף האוטיסטי, ADHD",
    );
  });

  it("normalizes generated report text recursively", () => {
    expect(
      normalizeAutismWording({
        summary: "הילד אובחן עם אוטיזם.",
        sections: ["ASD", "טקסט ללא אבחנה"],
      }),
    ).toEqual({
      summary: "הילד אובחן עם הרצף האוטיסטי.",
      sections: ["עם הרצף האוטיסטי", "טקסט ללא אבחנה"],
    });
  });
});