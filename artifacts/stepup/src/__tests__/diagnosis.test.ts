import { describe, expect, it } from "vitest";
import {
  AUTISM_DIAGNOSIS_DISPLAY_LABEL,
  isConfirmedAutismDiagnosis,
  normalizeAutismWording,
  normalizeDiagnosisForDisplay,
  parseStructuredDiagnosis,
  serializeStructuredDiagnosis,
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

  it("keeps diagnosis status explicit and only treats confirmed ASD as formal", () => {
    expect(parseStructuredDiagnosis("אבחנה רשמית: ASD")).toMatchObject({
      status: "confirmed",
      details: "ASD",
    });
    expect(parseStructuredDiagnosis("בבירור אבחוני: ASD")).toMatchObject({
      status: "in_evaluation",
      details: "ASD",
    });
    expect(parseStructuredDiagnosis("ללא אבחנה רשמית")).toMatchObject({
      status: "none",
      details: "",
    });
    expect(serializeStructuredDiagnosis("confirmed", "ASD")).toBe("אבחנה רשמית: ASD");
    expect(isConfirmedAutismDiagnosis("אבחנה רשמית: ASD")).toBe(true);
    expect(isConfirmedAutismDiagnosis("בבירור אבחוני: ASD")).toBe(false);
    expect(isConfirmedAutismDiagnosis("אבחנה רשמית: חשד ל-ASD")).toBe(false);
    expect(isConfirmedAutismDiagnosis("אבחנה רשמית: ללא ASD")).toBe(false);
    expect(isConfirmedAutismDiagnosis("ASD")).toBe(false);
  });
});