// @vitest-environment jsdom
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import {
  MetaTrackingConsentBanner,
  MetaTrackingPreferences,
} from "../components/MetaTrackingConsent";
import { getMetaTrackingConsent } from "../lib/meta-pixel";

afterEach(() => {
  window.localStorage.clear();
});

describe("Meta tracking consent controls", () => {
  it("asks before tracking and remembers an explicit acceptance", () => {
    render(
      <MemoryRouter initialEntries={["/join"]}>
        <MetaTrackingConsentBanner />
      </MemoryRouter>,
    );

    expect(screen.getByRole("complementary", { name: "בחירת העדפות מדידה" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "לאשר מדידה" }));

    expect(getMetaTrackingConsent()).toBe("accepted");
    expect(screen.queryByRole("complementary", { name: "בחירת העדפות מדידה" })).toBeNull();
  });

  it("lets visitors change the preference from the privacy center", () => {
    window.localStorage.setItem("stepup_meta_tracking_consent_v1", "accepted");
    render(
      <MemoryRouter>
        <MetaTrackingPreferences />
      </MemoryRouter>,
    );

    expect(screen.getByText("המדידה מאושרת")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "לכבות" }));
    expect(getMetaTrackingConsent()).toBe("rejected");
    expect(screen.getByText("המדידה נדחתה")).toBeTruthy();
  });
});
