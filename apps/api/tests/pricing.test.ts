import { describe, expect, it } from "vitest";
import { estimateCostUsd } from "../src/modules/providers/pricing.js";

describe("estimateCostUsd", () => {
  it("calculates cost for known models", () => {
    const cost = estimateCostUsd("gemini", "gemini-2.5-flash", {
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
      totalTokens: 2_000_000
    });
    expect(cost).toBeCloseTo(2.8, 6);
  });

  it("returns 0 for unknown models instead of throwing", () => {
    const cost = estimateCostUsd("groq", "unknown-future-model", {
      inputTokens: 1000,
      outputTokens: 500,
      totalTokens: 1500
    });
    expect(cost).toBe(0);
  });
});
