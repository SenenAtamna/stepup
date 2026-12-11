// @vitest-environment jsdom
import React from "react";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BrandMark, STEPUP_LOGO_SRC } from "@/components/BrandMark";

describe("BrandMark", () => {
  it("renders the shared crisp SVG geometry without animation by default", () => {
    const { container } = render(<BrandMark />);
    const mark = container.querySelector("svg[data-brand-mark='stepup-heart']");

    expect(mark).toBeTruthy();
    expect(mark?.getAttribute("viewBox")).toBe("0 0 512 512");
    expect(mark?.getAttribute("aria-hidden")).toBe("true");
    expect(mark?.querySelector("rect")?.getAttribute("fill")).toBe("#101729");
    expect(mark?.querySelector("path[stroke='#F9FAFC']")).toBeTruthy();
    expect(mark?.querySelector("path[stroke='#60A3F4']")).toBeTruthy();
    expect(mark?.querySelector(".stepup-loader-pulse-line")).toBeNull();
    expect(mark?.getAttribute("data-animated")).toBeNull();
    expect(STEPUP_LOGO_SRC).toBe("/favicon-512.png?v=stepup-heart-v5");
  });

  it("adds the ECG overlay only for an animated mark", () => {
    const { container } = render(<BrandMark animated />);
    const mark = container.querySelector("svg[data-brand-mark='stepup-heart']");

    expect(mark?.getAttribute("data-animated")).toBe("true");
    expect(mark?.querySelector(".stepup-loader-pulse-track")).toBeTruthy();
    expect(mark?.querySelector(".stepup-loader-pulse-line")).toBeTruthy();
  });
});
