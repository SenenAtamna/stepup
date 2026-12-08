// @vitest-environment jsdom
import React from "react";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BrandMark } from "@/components/BrandMark";

describe("BrandMark", () => {
  it("uses the canonical versioned PNG asset", () => {
    const { container } = render(<BrandMark />);
    const image = container.querySelector("img");
    expect(image?.getAttribute("src")).toBe("/favicon-512.png?v=stepup-heart-v5");
    expect(image?.getAttribute("alt")).toBe("");
    expect(image?.getAttribute("aria-hidden")).toBe("true");
  });
});
