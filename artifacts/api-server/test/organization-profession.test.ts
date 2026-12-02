import { describe, expect, it } from "vitest";
import { organizationProfession } from "../src/lib/organization-profession";

describe("organization profession normalization", () => {
  it.each(["גננת", "גנן", "kindergarten_teacher"])("normalizes %s from the primary profile", (profession) => {
    expect(organizationProfession(profession)).toBe("גננת");
  });

  it("does not invent or override a profession", () => {
    expect(organizationProfession(null)).toBe(null);
    expect(organizationProfession(undefined)).toBe(undefined);
    expect(organizationProfession("קלינאות תקשורת")).toBe("קלינאות תקשורת");
  });
});
