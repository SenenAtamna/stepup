import { describe, expect, it } from "vitest";
import {
  normalizeClinicalAge,
  resolveClinicalAgeFromProfile,
} from "../src/lib/clinical-age";

describe("shared clinical age resolution", () => {
  const today = new Date("2026-12-27T12:00:00.000Z");

  it("rejects blank age instead of coercing it to zero", () => {
    expect(normalizeClinicalAge("")).toBeNull();
    expect(normalizeClinicalAge("   ")).toBeNull();
    expect(resolveClinicalAgeFromProfile({ age: "" }, today)).toEqual({
      age: null,
      source: "unavailable",
    });
  });

  it("accepts the same decimal age values on client and server", () => {
    expect(normalizeClinicalAge("0.75")).toBe(0.75);
    expect(normalizeClinicalAge("7,5")).toBe(7.5);
    expect(normalizeClinicalAge("120.01")).toBeNull();
  });

  it.each([
    "birth_date",
    "birthDate",
    "date_of_birth",
    "dateOfBirth",
    "dob",
  ])("resolves a valid ISO date from the %s alias", (alias) => {
    expect(resolveClinicalAgeFromProfile({ [alias]: "2020-12-28" }, today)).toEqual({
      age: 5,
      source: "birth_date",
    });
  });

  it("prefers a valid stored age and rejects invalid birth dates", () => {
    expect(resolveClinicalAgeFromProfile({
      age: 7.5,
      birth_date: "2020-01-01",
    }, today)).toEqual({ age: 7.5, source: "stored_age" });
    expect(resolveClinicalAgeFromProfile({
      age: "",
      birth_date: "2020-02-30",
    }, today).age).toBeNull();
  });
});
