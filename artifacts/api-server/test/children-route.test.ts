import { describe, expect, it } from "vitest";
import { parseCreateChildBody } from "../src/routes/children";

describe("create-child API input", () => {
  it("normalizes a valid child payload", () => {
    expect(
      parseCreateChildBody({ name: "  יעל  ", age: "7", gender: "נקבה" }),
    ).toEqual({
      ok: true,
      value: { name: "יעל", age: 7, gender: "נקבה" },
    });
  });

  it("rejects invalid or out-of-range ages", () => {
    expect(parseCreateChildBody({ name: "יעל", age: 0 })).toMatchObject({
      ok: false,
    });
    expect(parseCreateChildBody({ name: "יעל", age: 151 })).toMatchObject({
      ok: false,
    });
  });

  it("requires a non-empty name", () => {
    expect(parseCreateChildBody({ name: "  ", age: 7 })).toMatchObject({
      ok: false,
    });
  });
});