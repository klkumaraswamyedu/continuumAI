import { describe, expect, it, vi } from "vitest";
import { computeBackoffDelayMs, retryWithBackoff } from "../src/modules/reliability/retry.js";
import { CircuitBreaker, CircuitBreakerRegistry } from "../src/modules/reliability/circuit-breaker.js";
import { InMemoryRateLimiter } from "../src/modules/reliability/rate-limiter.js";
import { MetricsRegistry } from "../src/infrastructure/observability/metrics.js";

describe("retryWithBackoff", () => {
  it("retries retryable errors and succeeds on a later attempt", async () => {
    const sleep = vi.fn(async () => undefined);
    let calls = 0;

    const result = await retryWithBackoff(
      async () => {
        calls += 1;
        if (calls < 3) {
          throw new Error("transient");
        }
        return "ok";
      },
      {
        maxRetries: 3,
        baseDelayMs: 50,
        maxDelayMs: 500,
        shouldRetry: (err) => err instanceof Error && err.message === "transient",
        sleep
      }
    );

    expect(result).toEqual({ value: "ok", attempts: 3 });
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("does not retry non-retryable errors", async () => {
    const sleep = vi.fn(async () => undefined);
    let calls = 0;

    await expect(
      retryWithBackoff(
        async () => {
          calls += 1;
          throw new Error("bad_request");
        },
        {
          maxRetries: 3,
          baseDelayMs: 50,
          maxDelayMs: 500,
          shouldRetry: () => false,
          sleep
        }
      )
    ).rejects.toThrow("bad_request");

    expect(calls).toBe(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("respects retryAfterMs when greater than computed backoff", () => {
    const delay = computeBackoffDelayMs(1, 100, 5000, 0, 2000);
    expect(delay).toBe(2000);
  });
});

describe("CircuitBreaker", () => {
  it("transitions CLOSED -> OPEN -> HALF_OPEN -> CLOSED", () => {
    let clock = 1000;
    const breaker = new CircuitBreaker({
      failureThreshold: 2,
      recoveryTimeoutMs: 5000,
      halfOpenSuccessThreshold: 1,
      now: () => clock
    });

    expect(breaker.getState()).toBe("CLOSED");
    expect(breaker.canExecute()).toBe(true);

    breaker.recordFailure();
    expect(breaker.getState()).toBe("CLOSED");

    breaker.recordFailure();
    expect(breaker.getState()).toBe("OPEN");
    expect(breaker.canExecute()).toBe(false);

    clock += 5001;
    expect(breaker.getState()).toBe("HALF_OPEN");
    expect(breaker.canExecute()).toBe(true);

    breaker.recordSuccess();
    expect(breaker.getState()).toBe("CLOSED");
  });

  it("tracks multiple providers in CircuitBreakerRegistry", () => {
    const registry = new CircuitBreakerRegistry({ failureThreshold: 1 });
    registry.get("gemini").recordFailure();
    const snapshots = registry.getAllSnapshots();
    expect(snapshots.gemini?.state).toBe("OPEN");
    expect(registry.get("groq").getState()).toBe("CLOSED");
  });
});

describe("InMemoryRateLimiter", () => {
  it("enforces request limit inside the sliding window and resets after expiry", async () => {
    let clock = 0;
    const limiter = new InMemoryRateLimiter({
      maxRequests: 2,
      windowMs: 1000,
      now: () => clock
    });

    const first = await limiter.check("apiKey:1");
    const second = await limiter.check("apiKey:1");
    const third = await limiter.check("apiKey:1");

    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(true);
    expect(second.remaining).toBe(0);
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSeconds).toBe(1);

    clock += 1001;
    const afterWindow = await limiter.check("apiKey:1");
    expect(afterWindow.allowed).toBe(true);
  });
});

describe("MetricsRegistry", () => {
  it("renders Prometheus exposition metrics", () => {
    const metrics = new MetricsRegistry();
    metrics.recordHttpRequest("POST", "/api/v1/chat/completions", 200);
    metrics.recordLLMRequest({
      provider: "groq",
      model: "openai/gpt-oss-120b",
      status: "succeeded",
      fallbackUsed: true,
      latencyMs: 120,
      inputTokens: 15,
      outputTokens: 10
    });

    const text = metrics.renderPrometheus();
    expect(text).toContain("continuum_http_requests_total");
    expect(text).toContain("continuum_llm_requests_total");
    expect(text).toContain("continuum_llm_fallbacks_total 1");
    expect(text).toContain('continuum_llm_tokens_total{provider="groq",model="openai/gpt-oss-120b",type="input"} 15');
  });
});
