import { describe, expect, it } from "vitest";
import {
  AUTISM_DIAGNOSIS_DISPLAY_LABEL,
  normalizeAutismWording,
  normalizeDiagnosisForDisplay,
} from "../src/lib/diagnosis";

describe("autism diagnosis display wording", () => {
  it.each(["אוטיזם", "אוטיסטית", "על הרצף האוטיסטי", "ASD"])(
    "normalizes %s to the requested label",
    (diagnosis) => {
      expect(normalizeDiagnosisForDisplay(diagnosis)).toBe(
        AUTISM_DIAGNOSIS_DISPLAY_LABEL,
      );
    },
  );

  it("keeps non-autism diagnoses unchanged", () => {
    expect(normalizeDiagnosisForDisplay("ADHD")).toBe("ADHD");
  });

  it("normalizes generated report content without changing its shape", () => {
    expect(
      normalizeAutismWording({
        summary: "הילד אובחן עם אוטיזם.",
        goals: [{ description: "תמיכה בילד עם ASD" }],
      }),
    ).toEqual({
      summary: "הילד אובחן עם הרצף האוטיסטי.",
      goals: [{ description: "תמיכה בילד עם הרצף האוטיסטי" }],
    });
  });
});