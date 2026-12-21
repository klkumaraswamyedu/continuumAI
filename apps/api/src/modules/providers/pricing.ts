import type { LLMUsage, ProviderId } from "./types.js";

interface ModelPricing {
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
}

/**
 * Approximate public list pricing (USD per 1M tokens) used for internal usage tracking.
 * Unknown models return 0 so requests are never blocked on missing pricing metadata.
 */
const MODEL_PRICING: Record<string, ModelPricing> = {
  "gemini-2.5-flash": { inputPerMillionUsd: 0.3, outputPerMillionUsd: 2.5 },
  "gemini-2.5-pro": { inputPerMillionUsd: 1.25, outputPerMillionUsd: 10.0 },
  "gemini-2.0-flash": { inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.4 },
  "openai/gpt-oss-120b": { inputPerMillionUsd: 0.15, outputPerMillionUsd: 0.6 },
  "openai/gpt-oss-20b": { inputPerMillionUsd: 0.075, outputPerMillionUsd: 0.3 },
  "qwen/qwen3.8-27b": { inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.3 }
};

export function estimateCostUsd(provider: ProviderId, model: string, usage: LLMUsage): number {
  const pricing = MODEL_PRICING[model];
  if (!pricing) {
    return 0;
  }

  const inputCost = (usage.inputTokens / 1_000_000) * pricing.inputPerMillionUsd;
  const outputCost = (usage.outputTokens / 1_000_000) * pricing.outputPerMillionUsd;
  return Number((inputCost + outputCost).toFixed(8));
}
