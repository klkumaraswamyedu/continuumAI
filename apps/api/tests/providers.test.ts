import { describe, expect, it, vi } from "vitest";
import { GeminiProvider } from "../src/modules/providers/gemini.provider.js";
import { GroqProvider } from "../src/modules/providers/groq.provider.js";
import { ProviderRegistry } from "../src/modules/providers/registry.js";
import { ProviderRouter } from "../src/modules/routing/router.js";
import { LLMProviderError } from "../src/modules/providers/types.js";
import { ServiceUnavailableError } from "../src/shared/errors/app-error.js";

describe("GeminiProvider contract", () => {
  it("normalizes request and response cleanly", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: { parts: [{ text: "PostgreSQL is our source of truth." }] },
              finishReason: "STOP"
            }
          ],
          usageMetadata: {
            promptTokenCount: 18,
            candidatesTokenCount: 8,
            totalTokenCount: 26
          }
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );

    const provider = new GeminiProvider({ apiKey: "test-gemini-key", fetchFn: fetchMock });
    const response = await provider.generate({
      model: "gemini-2.5-flash",
      temperature: 0.2,
      maxTokens: 256,
      messages: [
        { role: "system", content: "Be concise." },
        { role: "user", content: "What database do we use?" },
        { role: "assistant", content: "Let me check." },
        { role: "user", content: "Tell me now." }
      ]
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("/models/gemini-2.5-flash:generateContent");
    expect((init?.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-gemini-key");

    const sentBody = JSON.parse(String(init?.body));
    expect(sentBody.systemInstruction).toEqual({ parts: [{ text: "Be concise." }] });
    expect(sentBody.contents).toEqual([
      { role: "user", parts: [{ text: "What database do we use?" }] },
      { role: "model", parts: [{ text: "Let me check." }] },
      { role: "user", parts: [{ text: "Tell me now." }] }
    ]);
    expect(sentBody.generationConfig).toEqual({ temperature: 0.2, maxOutputTokens: 256 });

    expect(response.provider).toBe("gemini");
    expect(response.model).toBe("gemini-2.5-flash");
    expect(response.content).toBe("PostgreSQL is our source of truth.");
    expect(response.finishReason).toBe("STOP");
    expect(response.usage).toEqual({ inputTokens: 18, outputTokens: 8, totalTokens: 26 });
    expect(response.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("classifies 429 as retryable and fallback-allowed", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: "Rate limit exceeded" } }), {
        status: 429,
        headers: { "content-type": "application/json", "retry-after": "2" }
      })
    );

    const provider = new GeminiProvider({ apiKey: "test-gemini-key", fetchFn: fetchMock });

    await expect(
      provider.generate({ messages: [{ role: "user", content: "Hi" }] })
    ).rejects.toMatchObject({
      name: "LLMProviderError",
      provider: "gemini",
      code: "PROVIDER_RATE_LIMITED",
      statusCode: 429,
      retryable: true,
      fallbackAllowed: true,
      retryAfterMs: 2000
    });
  });

  it("classifies 400 as non-retryable and no fallback", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: "Bad request" } }), { status: 400 })
    );

    const provider = new GeminiProvider({ apiKey: "test-gemini-key", fetchFn: fetchMock });

    await expect(
      provider.generate({ messages: [{ role: "user", content: "Hi" }] })
    ).rejects.toMatchObject({
      code: "PROVIDER_BAD_REQUEST",
      retryable: false,
      fallbackAllowed: false
    });
  });
});

describe("GroqProvider contract", () => {
  it("normalizes OpenAI-compatible request and response cleanly", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: "chatcmpl_123",
          model: "openai/gpt-oss-120b",
          choices: [
            {
              message: { role: "assistant", content: "Hello from Groq." },
              finish_reason: "stop"
            }
          ],
          usage: { prompt_tokens: 12, completion_tokens: 5, total_tokens: 17 }
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );

    const provider = new GroqProvider({ apiKey: "test-groq-key", fetchFn: fetchMock });
    const response = await provider.generate({
      temperature: 0.4,
      maxTokens: 300,
      messages: [
        { role: "system", content: "You are helpful." },
        { role: "user", content: "Say hello." }
      ]
    });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("/openai/v1/chat/completions");
    const headers = init?.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer test-groq-key");

    const sentBody = JSON.parse(String(init?.body));
    expect(sentBody.model).toBe("openai/gpt-oss-120b");
    expect(sentBody.max_tokens).toBe(300);
    expect(sentBody.temperature).toBe(0.4);
    expect(sentBody.messages).toEqual([
      { role: "system", content: "You are helpful." },
      { role: "user", content: "Say hello." }
    ]);

    expect(response.provider).toBe("groq");
    expect(response.model).toBe("openai/gpt-oss-120b");
    expect(response.content).toBe("Hello from Groq.");
    expect(response.finishReason).toBe("stop");
    expect(response.providerRequestId).toBe("chatcmpl_123");
    expect(response.usage).toEqual({ inputTokens: 12, outputTokens: 5, totalTokens: 17 });
  });

  it("throws PROVIDER_NOT_CONFIGURED when api key is missing", async () => {
    const provider = new GroqProvider({});
    await expect(
      provider.generate({ messages: [{ role: "user", content: "Hi" }] })
    ).rejects.toBeInstanceOf(LLMProviderError);
  });
});

describe("ProviderRouter", () => {
  it("returns primary then fallback in priority order", () => {
    const registry = new ProviderRegistry([
      new GeminiProvider({ apiKey: "g-key" }),
      new GroqProvider({ apiKey: "gr-key" })
    ]);
    const router = new ProviderRouter(registry);

    const candidates = router.selectCandidates();
    expect(candidates.map((c) => c.provider.id)).toEqual(["gemini", "groq"]);
  });

  it("honors explicit preferred provider and fallback ordering", () => {
    const registry = new ProviderRegistry([
      new GeminiProvider({ apiKey: "g-key" }),
      new GroqProvider({ apiKey: "gr-key" })
    ]);
    const router = new ProviderRouter(registry);

    const candidates = router.selectCandidates({
      preferredProvider: "groq",
      preferredModel: "openai/gpt-oss-20b",
      allowFallback: true
    });
    expect(candidates.map((c) => c.provider.id)).toEqual(["groq", "gemini"]);
    expect(candidates[0]!.model).toBe("openai/gpt-oss-20b");
  });

  it("disables fallback when allowFallback is false", () => {
    const registry = new ProviderRegistry([
      new GeminiProvider({ apiKey: "g-key" }),
      new GroqProvider({ apiKey: "gr-key" })
    ]);
    const router = new ProviderRouter(registry);

    const candidates = router.selectCandidates({
      preferredProvider: "gemini",
      allowFallback: false
    });
    expect(candidates.map((c) => c.provider.id)).toEqual(["gemini"]);
  });

  it("throws ServiceUnavailableError when no providers are configured", () => {
    const registry = new ProviderRegistry([new GeminiProvider({}), new GroqProvider({})]);
    const router = new ProviderRouter(registry);

    expect(() => router.selectCandidates()).toThrow(ServiceUnavailableError);
  });
});
