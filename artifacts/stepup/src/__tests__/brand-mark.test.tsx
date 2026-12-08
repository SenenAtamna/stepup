// @vitest-environment jsdom
import React from "react";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BrandMark } from "@/components/BrandMark";

describe("BrandMark", () => {
  it("renders the official dark badge with soft rounded corners", () => {
    const { container } = render(<BrandMark />);
    const svg = container.querySelector("svg");

    expect(svg).toBeTruthy();
    const background = svg?.querySelector("rect");
    expect(background).toBeTruthy();
    expect(background?.getAttribute("fill")).toBe("#0F172A");
    const radius = Number(background?.getAttribute("rx"));
    const verticalRadius = Number(background?.getAttribute("ry"));
    expect(radius / 512).toBeGreaterThanOrEqual(0.22);
    expect(radius / 512).toBeLessThanOrEqual(0.26);
    expect(verticalRadius).toBe(radius);
    const paths = svg?.querySelectorAll("path");
    expect(paths?.length).toBe(3);
    expect(paths?.[0]?.getAttribute("stroke")).toBe("#F8FAFC");
    expect(paths?.[2]?.getAttribute("stroke")).toBe("#60A5FA");
  });
});
