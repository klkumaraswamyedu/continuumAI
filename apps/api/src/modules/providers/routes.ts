import { Router } from "express";
import type { ProviderRegistry } from "./registry.js";
import type { CircuitBreakerRegistry } from "../reliability/circuit-breaker.js";

export function createProviderRouter(
  registry: ProviderRegistry,
  circuitBreakers?: CircuitBreakerRegistry
): Router {
  const router = Router();

  router.get("/providers", (_req, res) => {
    return res.json({
      providers: registry.listSummaries()
    });
  });

  router.get("/providers/health", (_req, res) => {
    const providers = registry.listAll().map((provider) => {
      const circuit = circuitBreakers?.get(provider.id).getSnapshot() ?? {
        state: "CLOSED" as const,
        consecutiveFailures: 0,
        consecutiveSuccesses: 0,
        totalFailures: 0,
        totalSuccesses: 0,
        lastFailureAt: null,
        openedAt: null,
        nextAttemptAt: null
      };

      const healthy = provider.isConfigured() && circuit.state !== "OPEN";
      return {
        id: provider.id,
        displayName: provider.displayName,
        configured: provider.isConfigured(),
        defaultModel: provider.defaultModel,
        models: provider.listModels().map((m) => ({ id: m.id, displayName: m.displayName })),
        capabilities: provider.capabilities,
        healthy,
        circuit
      };
    });

    return res.json({ providers });
  });

  router.get("/models", (_req, res) => {
    const models = registry.listModels().map((model) => {
      const provider = registry.get(model.provider);
      return {
        ...model,
        configured: provider?.isConfigured() ?? false
      };
    });
    return res.json({ models });
  });

  return router;
}
