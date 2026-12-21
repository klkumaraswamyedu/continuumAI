import type { ProviderRegistry } from "../providers/registry.js";
import type { LLMProvider, ProviderId } from "../providers/types.js";
import { ServiceUnavailableError, ValidationError } from "../../shared/errors/app-error.js";

export interface RouteSelectionInput {
  preferredProvider?: ProviderId;
  preferredModel?: string;
  allowFallback?: boolean;
}

export interface RouteCandidate {
  provider: LLMProvider;
  model: string;
}

const DEFAULT_PRIORITY: ProviderId[] = ["gemini", "groq"];

/**
 * Selects an ordered list of provider/model candidates using a strategy-friendly interface.
 * Contains zero provider-specific API calls.
 */
export class ProviderRouter {
  private readonly registry: ProviderRegistry;
  private readonly priorityOrder: ProviderId[];

  constructor(registry: ProviderRegistry, priorityOrder: ProviderId[] = DEFAULT_PRIORITY) {
    this.registry = registry;
    this.priorityOrder = priorityOrder;
  }

  selectCandidates(input: RouteSelectionInput = {}): RouteCandidate[] {
    const allowFallback = input.allowFallback ?? true;

    if (input.preferredProvider) {
      const primary = this.registry.get(input.preferredProvider);
      if (!primary) {
        throw new ValidationError(`Unsupported provider: ${input.preferredProvider}`);
      }

      const candidates: RouteCandidate[] = [];
      if (primary.isConfigured()) {
        candidates.push({
          provider: primary,
          model: input.preferredModel ?? primary.defaultModel
        });
      }

      if (allowFallback) {
        for (const fallbackId of this.priorityOrder) {
          if (fallbackId === input.preferredProvider) continue;
          const fallback = this.registry.get(fallbackId);
          if (fallback?.isConfigured()) {
            candidates.push({
              provider: fallback,
              model: fallback.defaultModel
            });
          }
        }
      }

      if (candidates.length === 0) {
        throw new ServiceUnavailableError(
          `Provider '${input.preferredProvider}' is not configured and no fallback providers are available`,
          "NO_PROVIDER_CONFIGURED"
        );
      }

      return candidates;
    }

    const candidates: RouteCandidate[] = [];
    for (const id of this.priorityOrder) {
      const provider = this.registry.get(id);
      if (provider?.isConfigured()) {
        candidates.push({
          provider,
          model: input.preferredModel ?? provider.defaultModel
        });
      }
    }

    if (candidates.length === 0) {
      throw new ServiceUnavailableError(
        "No LLM providers are configured. Set GEMINI_API_KEY and/or GROQ_API_KEY in the server environment.",
        "NO_PROVIDER_CONFIGURED"
      );
    }

    return allowFallback ? candidates : [candidates[0]!];
  }
}
