// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { trackEvent } from "../lib/analytics";

afterEach(() => {
  delete window.umami;
});

describe("trackEvent", () => {
  it("forwards safe event data when the tracker is available", () => {
    const track = vi.fn();
    window.umami = { track };

    trackEvent("signup_completed", { location: "join_form" });

    expect(track).toHaveBeenCalledWith("signup_completed", { location: "join_form" });
  });

  it("is a safe no-op when the tracker is not available", () => {
    expect(() => trackEvent("landing_cta_click", { location: "hero" })).not.toThrow();
  });

  it("does not let a throwing tracker break the product flow", () => {
    window.umami = {
      track: () => {
        throw new Error("tracker unavailable");
      },
    };

    expect(() =>
      trackEvent("landing_cta_click", {
        location: "hero",
        destination: "signup",
      }),
    ).not.toThrow();
  });
});