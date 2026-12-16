import { describe, expect, it } from "vitest";
import { estimateAIUsageCostUsd } from "../src/lib/ai-usage";

describe("AI usage cost estimates", () => {
  it("calculates the configured gpt-4o estimate from input and output tokens", () => {
    expect(estimateAIUsageCostUsd("gpt-4o", 1_000_000, 1_000_000)).toBe(20);
  });

  it("calculates the configured gpt-4o-mini estimate", () => {
    expect(estimateAIUsageCostUsd("gpt-4o-mini", 1_000_000, 1_000_000)).toBe(0.75);
  });

  it("calculates the configured gpt-5-nano estimate", () => {
    expect(estimateAIUsageCostUsd("gpt-5-nano", 1_000_000, 1_000_000)).toBe(0.45);
  });

  it("returns null when the model has no configured public price", () => {
    expect(estimateAIUsageCostUsd("custom-model", 100, 100)).toBeNull();
  });

  it.each(["gpt-6-luna", "gpt-6.1-sol"])(
    "keeps %s cost unknown instead of producing NaN without published pricing",
    (model) => {
      const estimate = estimateAIUsageCostUsd(model, 1_000_000, 1_000_000);
      expect(estimate).toBeNull();
      expect(Number.isNaN(estimate)).toBe(false);
    },
  );

  it("does not return NaN for invalid token counts", () => {
    expect(estimateAIUsageCostUsd("gpt-4o", Number.NaN, 10)).toBeNull();
    expect(estimateAIUsageCostUsd("gpt-4o", Number.POSITIVE_INFINITY, 10)).toBeNull();
  });
});