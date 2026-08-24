import { afterEach, describe, expect, it } from "vitest";
import {
  buildChildShareEmail,
  hashShareToken,
  isValidShareEmail,
  normalizeShareEmail,
} from "../src/lib/child-sharing";

describe("child sharing security helpers", () => {
  const originalPublicUrl = process.env.APP_PUBLIC_URL;

  afterEach(() => {
    if (originalPublicUrl === undefined) delete process.env.APP_PUBLIC_URL;
    else process.env.APP_PUBLIC_URL = originalPublicUrl;
  });

  it("normalizes and validates recipient emails", () => {
    expect(normalizeShareEmail("  Therapist@Example.COM ")).toBe("therapist@example.com");
    expect(isValidShareEmail("therapist@example.com")).toBe(true);
    expect(isValidShareEmail("not-an-email")).toBe(false);
  });

  it("hashes tokens deterministically without returning the raw token", () => {
    const hash = hashShareToken("one-time-secret");
    expect(hash).toHaveLength(64);
    expect(hash).not.toContain("one-time-secret");
    expect(hashShareToken("one-time-secret")).toBe(hash);
    expect(hashShareToken("different-secret")).not.toBe(hash);
  });

  it("builds a generic PHI-free invitation message", () => {
    process.env.APP_PUBLIC_URL = "https://stepup.example.com";
    const message = buildChildShareEmail("opaque-token");
    expect(message.subject).toContain("הזמנה");
    expect(message.text).toContain("/child-share?token=opaque-token");
    expect(message.text).toContain("פרטי המטופל אינם מופיעים");
    expect(message.text).not.toMatch(/שם הילד|אבחנה|טיפול של/);
    expect(message.html).not.toMatch(/שם הילד|אבחנה|טיפול של/);
  });
});