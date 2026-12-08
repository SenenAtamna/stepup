// @vitest-environment jsdom
import React from "react";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BrandMark } from "@/components/BrandMark";

describe("BrandMark", () => {
  it("renders the heart and pulse directly on a transparent background", () => {
    const { container } = render(<BrandMark />);
    const svg = container.querySelector("svg");

    expect(svg).toBeTruthy();
    expect(svg?.querySelector("rect")).toBeNull();
    const paths = svg?.querySelectorAll("path");
    expect(paths?.length).toBe(3);
    expect(paths?.[0]?.getAttribute("stroke")).toBe("#0F172A");
    expect(paths?.[2]?.getAttribute("stroke")).toBe("#2563EB");
  });
});
