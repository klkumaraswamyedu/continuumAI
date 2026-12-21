import type { AppConfig } from "../../config/env.js";
import { GroqProvider } from "./groq.provider.js";
import { GeminiProvider } from "./gemini.provider.js";
import type { LLMModelInfo, LLMProvider, ProviderId } from "./types.js";

export interface ProviderSummary {
  id: ProviderId;
  displayName: string;
  configured: boolean;
  defaultModel: string;
  capabilities: LLMProvider["capabilities"];
}

export class ProviderRegistry {
  private readonly providers = new Map<ProviderId, LLMProvider>();

  constructor(providers: LLMProvider[]) {
    for (const provider of providers) {
      this.providers.set(provider.id, provider);
    }
  }

  get(id: ProviderId): LLMProvider | undefined {
    return this.providers.get(id);
  }

  listAll(): LLMProvider[] {
    return Array.from(this.providers.values());
  }

  listConfigured(): LLMProvider[] {
    return this.listAll().filter((provider) => provider.isConfigured());
  }

  listSummaries(): ProviderSummary[] {
    return this.listAll().map((provider) => ({
      id: provider.id,
      displayName: provider.displayName,
      configured: provider.isConfigured(),
      defaultModel: provider.defaultModel,
      capabilities: provider.capabilities
    }));
  }

  listModels(): LLMModelInfo[] {
    return this.listAll().flatMap((provider) => provider.listModels());
  }
}

export function createDefaultProviderRegistry(appConfig: AppConfig): ProviderRegistry {
  return new ProviderRegistry([
    new GeminiProvider({
      apiKey: appConfig.geminiApiKey,
      defaultModel: appConfig.geminiDefaultModel,
      timeoutMs: appConfig.providerTimeoutMs
    }),
    new GroqProvider({
      apiKey: appConfig.groqApiKey,
      defaultModel: appConfig.groqDefaultModel,
      timeoutMs: appConfig.providerTimeoutMs
    })
  ]);
}
