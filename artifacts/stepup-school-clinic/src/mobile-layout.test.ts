import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const app = readFileSync(resolve(__dirname, "App.tsx"), "utf8");
const css = readFileSync(resolve(__dirname, "index.css"), "utf8");

describe("mobile layout structure", () => {
  it("uses no fixed multi-column inline grids", () => {
    expect(app).not.toMatch(/gridTemplateColumns:'repeat\((3|4|5), 1fr\)'/);
    expect(app).not.toMatch(/minmax\((260|270|280)px/);
  });
  it("collapses split layouts and grids on small screens", () => {
    expect(css).toMatch(/@media \(max-width: 1100px\) \{ \.r-split \{ grid-template-columns:1fr; \}/);
    expect(css).toMatch(/@media \(max-width: 400px\)/);
  });
  it("exposes a prominent Hebrew ecological IEP entry", () => {
    expect(app).toContain('data-testid="button-open-ecological-iep"');
    expect(app).toContain("מעבר לתל״א האקולוגי");
    expect(app).toContain('id="ecological-iep"');
  });
});
