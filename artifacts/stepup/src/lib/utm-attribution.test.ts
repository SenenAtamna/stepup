// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  captureFirstTouchAttribution,
  clearFirstTouchAttribution,
  FIRST_TOUCH_ATTRIBUTION_STORAGE_KEY,
  formatSignupAttributionLabel,
  getFirstTouchAttribution,
} from "./utm-attribution";

afterEach(() => {
  clearFirstTouchAttribution();
  window.history.replaceState({}, "", "/");
});

describe("first-touch UTM attribution", () => {
  it("survives public demo and join navigation without replacing the first source", () => {
    const firstTouch = captureFirstTouchAttribution(
      "?utm_source=Meta&utm_medium=Social&utm_campaign=StepUp-Signups&utm_adset=Hebrew&utm_content=Creative-A",
      "/",
    );

    expect(firstTouch).toMatchObject({
      utm_source: "Meta",
      utm_medium: "Social",
      utm_campaign: "StepUp-Signups",
      utm_adset: "Hebrew",
      utm_content: "Creative-A",
      landing_path: "/",
    });
    expect(firstTouch?.captured_at).toBeTruthy();

    captureFirstTouchAttribution("", "/child/demo");
    captureFirstTouchAttribution(
      "?utm_source=Meta&utm_campaign=Later-Campaign",
      "/join",
    );

    expect(getFirstTouchAttribution()).toEqual(firstTouch);
    expect(
      window.sessionStorage.getItem(FIRST_TOUCH_ATTRIBUTION_STORAGE_KEY),
    ).toBe(JSON.stringify(firstTouch));
  });

  it("starts a new first touch only when a different source arrives", () => {
    captureFirstTouchAttribution(
      "?utm_source=Meta&utm_campaign=First",
      "/",
    );

    const replacement = captureFirstTouchAttribution(
      "?utm_source=Google&utm_campaign=Second",
      "/join",
    );

    expect(replacement).toMatchObject({
      utm_source: "Google",
      utm_campaign: "Second",
      landing_path: "/join",
    });
  });

  it("limits UTM values, excludes unsafe values and terms, and redacts dynamic paths", () => {
    const attribution = captureFirstTouchAttribution(
      `?utm_source=${"a".repeat(121)}&utm_campaign=clinic-intro&utm_content=person%40example.com&utm_term=clinical-search`,
      "/child/private-identifier",
    );

    expect(attribution).toMatchObject({
      utm_campaign: "clinic-intro",
      landing_path: "/",
    });
    expect(attribution).not.toHaveProperty("utm_source");
    expect(attribution).not.toHaveProperty("utm_content");
    expect(attribution).not.toHaveProperty("utm_term");
    expect(JSON.stringify(attribution)).not.toContain("clinical-search");
  });

  it("formats a short source label from safe campaign fields", () => {
    const attribution = captureFirstTouchAttribution(
      "?utm_source=Meta&utm_campaign=StepUp-Signups&utm_content=Hebrew",
      "/",
    );
    expect(attribution).not.toBeNull();
    expect(formatSignupAttributionLabel(attribution!)).toBe(
      "Meta • StepUp-Signups • Hebrew",
    );
  });
});
