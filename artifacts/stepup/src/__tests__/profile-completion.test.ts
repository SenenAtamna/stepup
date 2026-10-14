import { describe, expect, it } from "vitest";
import { needsProfessionalProfileCompletion } from "@/lib/profile-completion";

describe("needsProfessionalProfileCompletion", () => {
  it("opens the blocking completion flow when any required professional detail is missing", () => {
    expect(
      needsProfessionalProfileCompletion({
        profession: "ריפוי בעיסוק",
        idNumber: "123456789",
        birthDate: "",
        licenseNumber: "OT-123",
        institution: "קליניקת דוגמה",
      }),
    ).toBe(true);
  });

  it("treats whitespace-only details as incomplete", () => {
    expect(
      needsProfessionalProfileCompletion({
        profession: "פיזיותרפיה",
        idNumber: "123456789",
        birthDate: "1990-01-12",
        licenseNumber: "   ",
        institution: "קליניקת דוגמה",
      }),
    ).toBe(true);
  });

  it("stays closed after a saved, refreshed complete profile", () => {
    expect(
      needsProfessionalProfileCompletion({
        profession: "פיזיותרפיה",
        idNumber: "123456789",
        birthDate: "1990-01-12",
        licenseNumber: "PT-123",
        institution: "קליניקת דוגמה",
      }),
    ).toBe(false);
  });

  it("does not require clinical profile details from organization managers", () => {
    expect(
      needsProfessionalProfileCompletion({
        organizationRole: "manager",
        profession: "מנהל/ת ארגון",
        idNumber: "",
        birthDate: "",
        licenseNumber: "",
        institution: "",
      }),
    ).toBe(false);
  });

  it("does not require clinical profile details when an approved membership is manager", () => {
    expect(
      needsProfessionalProfileCompletion({
        organizationRole: "",
        profession: "",
        idNumber: "",
        birthDate: "",
        licenseNumber: "",
        institution: "",
        memberships: [{ organizationId: "org-1", organizationRole: "manager" }],
      }),
    ).toBe(false);
  });

  it("keeps the therapist onboarding flow for a system admin who is also a therapist", () => {
    expect(
      needsProfessionalProfileCompletion({
        isAdmin: true,
        organizationRole: "manager",
        profession: "",
        idNumber: "",
        birthDate: "",
        licenseNumber: "",
        institution: "",
      }),
    ).toBe(true);
  });

  it("keeps the therapist onboarding flow for a system admin with a manager membership", () => {
    expect(
      needsProfessionalProfileCompletion({
        isAdmin: true,
        organizationRole: "",
        profession: "",
        idNumber: "",
        birthDate: "",
        licenseNumber: "",
        institution: "",
        memberships: [{ organizationId: "org-1", organizationRole: "manager" }],
      }),
    ).toBe(true);
  });
});