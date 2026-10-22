// @vitest-environment jsdom
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import {
  MetaTrackingConsentBanner,
  MetaTrackingPreferences,
} from "../components/MetaTrackingConsent";
import { getMetaTrackingConsent } from "../lib/meta-pixel";

afterEach(() => {
  window.localStorage.clear();
  delete window.umami;
});

describe("Meta tracking consent controls", () => {
  it("asks before tracking and remembers an explicit acceptance", () => {
    const track = vi.fn();
    window.umami = { track };

    render(
      <MemoryRouter initialEntries={["/join"]}>
        <MetaTrackingConsentBanner />
      </MemoryRouter>,
    );

    const banner = screen.getByRole("complementary");
    expect(banner).toBeTruthy();
    expect(banner.className).toContain("relative");
    expect(banner.className).not.toContain("sm:fixed");
    expect(banner.className).toContain("sm:mx-auto");
    const accept = screen.getByRole("button", { name: "לאשר מדידה" });
    const decline = screen.getByRole("button", { name: "לדחות מדידה" });
    expect(accept.className).toBe(decline.className);
    fireEvent.click(accept);

    expect(getMetaTrackingConsent()).toBe("accepted");
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(track).toHaveBeenCalledWith("marketing_tracking_consent", {
      choice: "accepted",
      surface: "banner",
    });
  });

  it("keeps declining measurement just as visible and does not block signup", () => {
    render(
      <MemoryRouter initialEntries={["/join"]}>
        <MetaTrackingConsentBanner />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "לדחות מדידה" }));

    expect(getMetaTrackingConsent()).toBe("rejected");
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("lets visitors change the preference from the privacy center", () => {
    const track = vi.fn();
    window.umami = { track };
    window.localStorage.setItem("stepup_meta_tracking_consent_v1", "accepted");
    render(
      <MemoryRouter initialEntries={["/privacy"]}>
        <MetaTrackingPreferences />
      </MemoryRouter>,
    );

    expect(screen.getByText("המדידה מאושרת")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "לכבות" }));
    expect(getMetaTrackingConsent()).toBe("rejected");
    expect(screen.getByText("המדידה נדחתה")).toBeTruthy();
    expect(track).toHaveBeenCalledWith("marketing_tracking_consent", {
      choice: "rejected",
      surface: "privacy_center",
    });
  });
});
