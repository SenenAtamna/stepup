import { describe, expect, it } from "vitest";
import { estimateAIUsageCostUsd } from "../src/lib/ai-usage";

describe("AI usage cost estimates", () => {
  it("calculates the configured gpt-4o estimate from input and output tokens", () => {
    expect(estimateAIUsageCostUsd("gpt-4o", 1_000_000, 1_000_000)).toBe(20);
  });

  it("calculates the configured gpt-4o-mini estimate", () => {
    expect(estimateAIUsageCostUsd("gpt-4o-mini", 1_000_000, 1_000_000)).toBe(0.75);
  });

  it("returns null when the model has no configured public price", () => {
    expect(estimateAIUsageCostUsd("custom-model", 100, 100)).toBeNull();
  });
});