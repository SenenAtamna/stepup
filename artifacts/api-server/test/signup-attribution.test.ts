import { describe, expect, it } from "vitest";
import { parseSignupAttribution } from "../src/lib/signup-attribution";

describe("signup attribution metadata", () => {
  it("keeps only bounded UTM labels and a safe landing path", () => {
    expect(
      parseSignupAttribution({
        utm_source: "Meta",
        utm_medium: "social",
        utm_campaign: "StepUp-Signups",
        utm_adset: "Hebrew",
        utm_content: "Creative-1",
        utm_term: "clinical-search",
        landing_path: "/child/private-id",
        captured_at: "2026-12-12T09:00:00.000Z",
        email: "private@example.com",
      }),
    ).toEqual({
      utm_source: "Meta",
      utm_medium: "social",
      utm_campaign: "StepUp-Signups",
      utm_adset: "Hebrew",
      utm_content: "Creative-1",
      landing_path: "/",
      captured_at: "2026-12-12T09:00:00.000Z",
    });
  });

  it("drops unsafe or overlong values without rejecting safe campaign fields", () => {
    const parsed = parseSignupAttribution({
      utm_source: "person@example.com",
      utm_campaign: "a".repeat(121),
      utm_content: "public-creative",
      utm_term: "clinical-search",
      landing_path: "/join",
      captured_at: "2026-12-12T09:00:00.000Z",
    });

    expect(parsed).toMatchObject({
      utm_content: "public-creative",
      landing_path: "/join",
    });
    expect(parsed).not.toHaveProperty("utm_source");
    expect(parsed).not.toHaveProperty("utm_campaign");
    expect(parsed).not.toHaveProperty("utm_term");
  });

  it("does not create attribution when every campaign value is invalid", () => {
    expect(
      parseSignupAttribution({
        utm_source: "0501234567",
        utm_campaign: "person@example.com",
        landing_path: "/join",
        captured_at: "2026-12-12T09:00:00.000Z",
      }),
    ).toBeNull();
  });
});
