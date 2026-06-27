import { describe, it, expect } from "vitest";
import { Child } from "../lib/models";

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
});
