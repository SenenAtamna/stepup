import { describe, it, expect } from "vitest";
import { Child } from "../lib/models";
import { getProfessionFormConfig } from "@/utils/profession-form-config";

describe("Child model tests", () => {
  const baseData = {
    id: "child-123",
    name: "דני ישראלי",
    gender: "זכר",
    age: 6,
    diagnosis: "ADHD",
    background: "רקע כללי",
    therapist_id: "therapist-123",
    created_at: new Date().toISOString(),
    schedule: [],
    yearly_goals: [],
    is_locked: false
  };

  it("should return false when no functional fields are filled", () => {
    const child = new Child({
      ...baseData,
      sensory_status: "",
      motor_gross_status: "",
      motor_fine_status: "",
      social_status: "",
      cognitive_status: "",
      adl_status: ""
    });
    expect(child.isProfileComplete()).toBe(false);
  });

  it("should return false when only 1 functional field is filled", () => {
    const child = new Child({
      ...baseData,
      sensory_status: "תקין",
      motor_gross_status: "",
      motor_fine_status: "",
      social_status: "",
      cognitive_status: "",
      adl_status: ""
    });
    expect(child.isProfileComplete()).toBe(false);
  });

  it("should return false when only 2 functional fields are filled", () => {
    const child = new Child({
      ...baseData,
      sensory_status: "תקין",
      motor_gross_status: "קושי קל",
      motor_fine_status: "",
      social_status: "",
      cognitive_status: "",
      adl_status: ""
    });
    expect(child.isProfileComplete()).toBe(false);
  });

  it("should return true when 3 functional fields are filled", () => {
    const child = new Child({
      ...baseData,
      sensory_status: "תקין",
      motor_gross_status: "קושי קל",
      motor_fine_status: "תקין לחלוטין",
      social_status: "",
      cognitive_status: "",
      adl_status: ""
    });
    expect(child.isProfileComplete()).toBe(true);
  });

  it("should return true when all 6 functional fields are filled", () => {
    const child = new Child({
      ...baseData,
      sensory_status: "תקין",
      motor_gross_status: "קושי קל",
      motor_fine_status: "תקין",
      social_status: "תקין",
      cognitive_status: "תקין",
      adl_status: "תקין"
    });
    expect(child.isProfileComplete()).toBe(true);
  });

  it("requires only explicitly selected domains and the profession for a new profile", () => {
    const config = getProfessionFormConfig("ריפוי בעיסוק");
    const selectedDomain = config.domains[0];
    const question = selectedDomain.questions[0];
    const statusFields = {
      sensory: "sensory_status",
      motor_gross: "motor_gross_status",
      motor_fine: "motor_fine_status",
      social: "social_status",
      cognitive: "cognitive_status",
      adl: "adl_status",
    };
    const statusField = statusFields[selectedDomain.notesStorageKey];
    const child = new Child({
      ...baseData,
      sensory_notes: `[stepup:selected-domains:v1] ${selectedDomain.id}`,
      ...Object.fromEntries(
        Object.entries(statusFields).map(([storageKey, field]) => [
          field,
          storageKey === selectedDomain.notesStorageKey
            ? `[question:${question.id}] ${question.options[0]}`
            : "",
        ]),
      ),
    });

    expect(child.selectedDomainIds).toEqual([selectedDomain.id]);
    expect(child.isProfileComplete()).toBe(false);
    expect(child.isProfileComplete("ריפוי בעיסוק")).toBe(true);
    expect(child.toDb().sensory_notes).toContain(`[stepup:selected-domains:v1] ${selectedDomain.id}`);
  });

  it("does not let selection alone satisfy the profile completion gate", () => {
    const selectedDomain = getProfessionFormConfig("ריפוי בעיסוק").domains[0];
    const child = new Child({
      ...baseData,
      sensory_notes: `[stepup:selected-domains:v1] ${selectedDomain.id}`,
    });
    expect(child.isProfileComplete("ריפוי בעיסוק")).toBe(false);
  });
});
