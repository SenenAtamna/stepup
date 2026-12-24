import { describe, expect, it } from "vitest";
import {
  AUTISM_DIAGNOSIS_DISPLAY_LABEL,
  detectDiagnosisClusters,
  hasUnmappedCustomDiagnosis,
  isConfirmedAutismDiagnosis,
  normalizeAutismWording,
  normalizeDiagnosisForDisplay,
  normalizeDiagnosisTextForMatching,
  parseStructuredDiagnosis,
  resolveAgeBand,
  resolveMatchingAgeBands,
  serializeDiagnosisWithFunctionalFocuses,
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

  it("normalizes Hebrew apraxia typos and routes generic apraxia by profession", () => {
    expect(normalizeDiagnosisTextForMatching("אפרקציה")).toBe("אפרקסיה");
    expect(normalizeDiagnosisTextForMatching("דיספרקציה")).toBe("דיספרקסיה");
    expect(detectDiagnosisClusters("אבחנה רשמית: אפרקציה", "confirmed", "occupational_therapist"))
      .toContain("dcd_apraxia");
    expect(detectDiagnosisClusters("אבחנה רשמית: אפרקציה", "confirmed", "speech_language_pathologist"))
      .toContain("speech_apraxia_cas");
    expect(detectDiagnosisClusters("אבחנה רשמית: אפרקסיה של הדיבור (CAS)", "confirmed"))
      .toEqual(["speech_apraxia_cas"]);
  });

  it("detects several diagnosis clusters from one confirmed diagnosis string", () => {
    expect(detectDiagnosisClusters("אבחנה רשמית: ASD + ADHD + DCD", "confirmed")).toEqual([
      "asd_communication",
      "adhd_executive",
      "dcd_apraxia",
    ]);
  });

  it("keeps an unlisted diagnosis and serializes optional functional focus chips", () => {
    const custom = "אבחנה רשמית: תסמונת נדירה לדוגמה";
    expect(hasUnmappedCustomDiagnosis(custom, "confirmed")).toBe(true);
    expect(detectDiagnosisClusters(custom, "confirmed")).toEqual([]);

    const withFocus = serializeDiagnosisWithFunctionalFocuses(
      "תסמונת נדירה לדוגמה",
      ["תכנון תנועה ומוטוריקה", "שפה, דיבור ותת״ח"],
    );
    expect(withFocus).toBe(
      "תסמונת נדירה לדוגמה (מוקדים תפקודיים: תכנון תנועה ומוטוריקה, שפה, דיבור ותת״ח)",
    );
    expect(hasUnmappedCustomDiagnosis(withFocus, "confirmed")).toBe(true);
    expect(detectDiagnosisClusters(withFocus, "confirmed")).toEqual([
      "dcd_apraxia",
      "language_developmental_delay",
    ]);
  });

  it("does not activate the ASD cluster while ASD is still being evaluated", () => {
    expect(detectDiagnosisClusters("בבירור אבחוני: ASD + ADHD", "in_evaluation")).toEqual([
      "adhd_executive",
    ]);
    expect(isConfirmedAutismDiagnosis("בבירור אבחוני: ASD")).toBe(false);
    expect(detectDiagnosisClusters("אבחנה רשמית: תקשורת", "confirmed")).toContain("asd_communication");
    expect(detectDiagnosisClusters("בבירור אבחוני: תקשורת", "in_evaluation"))
      .not.toContain("asd_communication");
  });

  it("resolves age bands and the age-six transition overlap", () => {
    expect(resolveAgeBand(5)).toBe("early_childhood");
    expect(resolveAgeBand(6)).toBe("school_age");
    expect(resolveAgeBand(13)).toBe("adolescent");
    expect(resolveAgeBand(19)).toBeNull();
    expect(resolveMatchingAgeBands(6)).toEqual(["early_childhood", "school_age"]);
  });
});