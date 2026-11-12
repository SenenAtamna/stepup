import { describe, it, expect } from "vitest";
import {
  redactText,
  restorePatientName,
  collectKnownIdentifiers,
  PATIENT_NAME_TOKEN,
  ID_TOKEN,
  EMAIL_TOKEN,
  PHONE_TOKEN,
  DOB_TOKEN,
  ADDRESS_TOKEN,
  RELATIVE_TOKEN,
  REDACTED_TOKEN,
} from "../src/routes/smart-content/redaction";

/**
 * Unit tests for the authoritative PHI egress guard
 * (artifacts/api-server/src/routes/smart-content/redaction.ts).
 *
 * These are pure-function tests — no network, no OpenAI, no Supabase — so they
 * run instantly. They assert that every targeted category is scrubbed before any
 * text could leave the system, and that the patient name round-trips through the
 * restorable token.
 */

describe("redactText — structured identifiers", () => {
  it("redacts email addresses", () => {
    const out = redactText("צרו קשר ב dana.levi@example.co.il לפרטים");
    expect(out).toContain(EMAIL_TOKEN);
    expect(out).not.toContain("dana.levi@example.co.il");
  });

  it("redacts Israeli phone numbers (leading 0 and +972)", () => {
    const local = redactText("טלפון: 050-1234567");
    expect(local).toContain(PHONE_TOKEN);
    expect(local).not.toContain("050-1234567");

    const intl = redactText("ניתן להשיג ב +972501234567 בערב");
    expect(intl).toContain(PHONE_TOKEN);
    expect(intl).not.toContain("+972501234567");
  });

  it("redacts a bare 9-digit national ID", () => {
    const out = redactText("המספר הוא 987654321 ברישום");
    expect(out).toContain(ID_TOKEN);
    expect(out).not.toContain("987654321");
  });

  it("redacts keyword-anchored IDs while keeping the keyword (Hebrew)", () => {
    const out = redactText("תעודת זהות 123456789 של ההורה");
    expect(out).toContain("תעודת זהות");
    expect(out).toContain(ID_TOKEN);
    expect(out).not.toContain("123456789");
  });

  it("redacts keyword-anchored IDs with separators (ת.ז format)", () => {
    const out = redactText("ת.ז 12-345678-9 במסמך");
    expect(out).toContain(ID_TOKEN);
    expect(out).not.toContain("12-345678-9");
  });

  it("redacts keyword-anchored IDs in English (ID number)", () => {
    const out = redactText("Patient ID number 123-456-789 on file");
    expect(out).toContain("ID number");
    expect(out).toContain(ID_TOKEN);
    expect(out).not.toContain("123-456-789");
  });
});

describe("redactText — date of birth (keyword-anchored only)", () => {
  it("redacts a date that follows a birth keyword, keeping the keyword", () => {
    const out = redactText("תאריך לידה 12/03/2019 לפי ההורים");
    expect(out).toContain("תאריך לידה");
    expect(out).toContain(DOB_TOKEN);
    expect(out).not.toContain("12/03/2019");
  });

  it("does NOT redact an unrelated calendar date (clinical session date)", () => {
    const out = redactText("המפגש התקיים בתאריך 12/03/2025");
    expect(out).toContain("12/03/2025");
    expect(out).not.toContain(DOB_TOKEN);
  });
});

describe("redactText — addresses", () => {
  it("redacts a street address after an address keyword", () => {
    const out = redactText("כתובת רחוב הרצל 5 תל אביב");
    expect(out).toContain(ADDRESS_TOKEN);
    expect(out).not.toContain("הרצל");
  });
});

describe("redactText — relative names", () => {
  it("does not treat a relationship substring inside a clinical word as a name", () => {
    const goal = "עידוד אחיזת שלוש אצבעות דינמית וויסות עוצמת הלחיצה";
    expect(redactText(goal)).toBe(goal);
    expect(redactText("אמא דנה")).toContain(RELATIVE_TOKEN);
    expect(redactText("לאמא דנה")).toBe(`לאמא ${RELATIVE_TOKEN}`);
    expect(redactText("ולאבא יוסי")).toBe(`ולאבא ${RELATIVE_TOKEN}`);
  });
  it("redacts a plausible given-name after a relationship keyword", () => {
    const out = redactText("אמא רותי הגיעה למפגש");
    expect(out).toContain(RELATIVE_TOKEN);
    expect(out).not.toContain("רותי");
  });

  it("does NOT redact a common follow-on word (stopword) after the keyword", () => {
    const out = redactText("אמא שלה אמרה שהכל בסדר");
    expect(out).toContain("שלה");
    expect(out).not.toContain(RELATIVE_TOKEN);
  });
});

describe("redactText — patient name and extra known values", () => {
  it("replaces the patient name with a restorable token (case-insensitive)", () => {
    const out = redactText("דני כהן שיחק יפה במפגש", {
      patientName: "דני כהן",
    });
    expect(out).toContain(PATIENT_NAME_TOKEN);
    expect(out).not.toContain("דני כהן");
  });

  it("redacts extra known identifier values verbatim with [REDACTED]", () => {
    const out = redactText("איש הקשר הוא משה לוי", {
      extraValues: ["משה לוי"],
    });
    expect(out).toContain(REDACTED_TOKEN);
    expect(out).not.toContain("משה לוי");
  });

  it("ignores too-short patient names and empty extra values", () => {
    const text = "ילד שיחק יפה";
    const out = redactText(text, { patientName: "א", extraValues: ["", "  "] });
    expect(out).toBe(text);
  });

  it("scrubs every category at once with no leakage", () => {
    const text =
      "דני כהן, ת.ז 123456789, תאריך לידה 01/02/2018, " +
      "טלפון 050-7654321, מייל dad@example.com, כתובת רחוב ויצמן 3, אמא רותי דיווחה";
    const out = redactText(text, { patientName: "דני כהן" });
    expect(out).not.toContain("דני כהן");
    expect(out).not.toContain("123456789");
    expect(out).not.toContain("01/02/2018");
    expect(out).not.toContain("050-7654321");
    expect(out).not.toContain("dad@example.com");
    expect(out).not.toContain("ויצמן");
    expect(out).not.toContain("רותי");
    expect(out).toContain(PATIENT_NAME_TOKEN);
    expect(out).toContain(ID_TOKEN);
    expect(out).toContain(DOB_TOKEN);
    expect(out).toContain(PHONE_TOKEN);
    expect(out).toContain(EMAIL_TOKEN);
    expect(out).toContain(ADDRESS_TOKEN);
    expect(out).toContain(RELATIVE_TOKEN);
  });

  it("handles empty / non-string input without throwing", () => {
    expect(redactText("")).toBe("");
    expect(redactText(null as unknown as string)).toBe(null);
    expect(redactText(undefined as unknown as string)).toBe(undefined);
  });
});

describe("restorePatientName — round-trip", () => {
  it("restores the real name where it was tokenized", () => {
    const redacted = redactText("דני כהן שיחק יפה", { patientName: "דני כהן" });
    const restored = restorePatientName(redacted, "דני כהן");
    expect(restored).toBe("דני כהן שיחק יפה");
  });

  it("deep-walks arrays and nested objects", () => {
    const restored = restorePatientName(
      {
        title: PATIENT_NAME_TOKEN,
        items: ["x", PATIENT_NAME_TOKEN],
        nested: { note: `דוח עבור ${PATIENT_NAME_TOKEN}` },
      },
      "רון",
    );
    expect(restored.title).toBe("רון");
    expect(restored.items).toEqual(["x", "רון"]);
    expect(restored.nested.note).toBe("דוח עבור רון");
  });

  it("only restores the patient name, never other redacted tokens", () => {
    const restored = restorePatientName(
      `${PATIENT_NAME_TOKEN} ${ID_TOKEN} ${PHONE_TOKEN}`,
      "רון",
    );
    expect(restored).toBe(`רון ${ID_TOKEN} ${PHONE_TOKEN}`);
  });

  it("returns the value unchanged when no real name is provided", () => {
    const value = { a: PATIENT_NAME_TOKEN };
    expect(restorePatientName(value, "")).toEqual({ a: PATIENT_NAME_TOKEN });
    expect(restorePatientName(value, null)).toEqual({ a: PATIENT_NAME_TOKEN });
  });
});

describe("collectKnownIdentifiers", () => {
  it("collects string and string-array identifier fields, skipping junk", () => {
    const values = collectKnownIdentifiers({
      parent_name: "שרה כהן",
      sibling_names: ["דנה", "יוסי"],
      contact_phone: "050-1112222",
      mother_name: "",
      father_name: "  ",
      age: 7,
      irrelevant_field: "לא נאסף",
    });
    expect(values).toContain("שרה כהן");
    expect(values).toContain("דנה");
    expect(values).toContain("יוסי");
    expect(values).toContain("050-1112222");
    expect(values).not.toContain("");
    expect(values).not.toContain("לא נאסף");
  });

  it("returns an empty array for non-object input", () => {
    expect(collectKnownIdentifiers(null)).toEqual([]);
    expect(collectKnownIdentifiers("nope")).toEqual([]);
    expect(collectKnownIdentifiers(undefined)).toEqual([]);
  });
});
