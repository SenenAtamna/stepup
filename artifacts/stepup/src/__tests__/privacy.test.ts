import { describe, it, expect } from "vitest";
import { Child } from "../lib/models";
import {
  anonymizeChildData,
  restoreRealName,
  NAME_TOKEN,
  ID_TOKEN,
} from "../utils/privacy";

/**
 * Unit tests for the client-side redaction mirror (artifacts/stepup/src/utils/privacy.ts).
 *
 * This client pass is defense-in-depth — the server egress guard remains the real
 * control — but it must still scrub every targeted category before data ever
 * leaves the browser, and the patient name must round-trip through NAME_TOKEN.
 */

const baseChildData = {
  id: "child-123",
  name: "דני כהן",
  gender: "זכר",
  age: 6,
  diagnosis: "ADHD",
  background: "רקע כללי",
  therapist_id: "therapist-123",
  created_at: new Date().toISOString(),
  schedule: [],
  yearly_goals: [],
  is_locked: false,
};

describe("anonymizeChildData — structured identifiers", () => {
  it("replaces the structured childName field with the name token", () => {
    const child = new Child(baseChildData);
    const out = anonymizeChildData(child, { childName: "דני כהן" });
    expect(out.childName).toBe(NAME_TOKEN);
  });

  it("scrubs email, phone and IDs from free text", () => {
    const child = new Child(baseChildData);
    const out = anonymizeChildData(child, {
      notes: "מייל dad@example.com, טלפון 050-1234567, תעודת זהות 123456789",
    });
    expect(out.notes).not.toContain("dad@example.com");
    expect(out.notes).not.toContain("050-1234567");
    expect(out.notes).not.toContain("123456789");
    expect(out.notes).toContain("[EMAIL]");
    expect(out.notes).toContain("[PHONE]");
    expect(out.notes).toContain(ID_TOKEN);
  });

  it("scrubs DOB, address and relative names while keeping clinical context", () => {
    const child = new Child(baseChildData);
    const out = anonymizeChildData(child, {
      notes: "תאריך לידה 12/03/2019, כתובת רחוב הרצל 5, אמא רותי דיווחה",
    });
    expect(out.notes).not.toContain("12/03/2019");
    expect(out.notes).not.toContain("הרצל");
    expect(out.notes).not.toContain("רותי");
    expect(out.notes).toContain("[DOB]");
    expect(out.notes).toContain("[ADDRESS]");
    expect(out.notes).toContain("[RELATIVE]");
  });

  it("replaces the patient name wherever it appears in free text", () => {
    const child = new Child(baseChildData);
    const out = anonymizeChildData(child, {
      notes: "דני כהן שיתף פעולה יפה היום",
    });
    expect(out.notes).not.toContain("דני כהן");
    expect(out.notes).toContain(NAME_TOKEN);
  });

  it("redacts extra known identifier values from the record verbatim", () => {
    const child = new Child(baseChildData);
    // The record schema may carry contact fields; when present they are scrubbed.
    (child as unknown as Record<string, unknown>).parent_name = "שרה לוי";
    const out = anonymizeChildData(child, {
      notes: "ההורה שרה לוי ביקשה עדכון",
    });
    expect(out.notes).not.toContain("שרה לוי");
    expect(out.notes).toContain("[REDACTED]");
  });

  it("recurses into nested objects", () => {
    const child = new Child(baseChildData);
    const out = anonymizeChildData(child, {
      report: { body: "מייל test@example.com", child: "דני כהן" },
    });
    expect(out.report.body).toContain("[EMAIL]");
    expect(out.report.child).toContain(NAME_TOKEN);
  });

  it("does not mutate the original data object", () => {
    const child = new Child(baseChildData);
    const data = { notes: "מייל dad@example.com" };
    anonymizeChildData(child, data);
    expect(data.notes).toBe("מייל dad@example.com");
  });
});

describe("restoreRealName — round-trip", () => {
  it("restores the real name where it was tokenized", () => {
    const child = new Child(baseChildData);
    const out = anonymizeChildData(child, {
      notes: "דני כהן שיחק יפה",
    });
    const restored = restoreRealName(out.notes, "דני כהן");
    expect(restored).toBe("דני כהן שיחק יפה");
  });

  it("returns empty / falsy content unchanged", () => {
    expect(restoreRealName("", "דני")).toBe("");
  });
});
