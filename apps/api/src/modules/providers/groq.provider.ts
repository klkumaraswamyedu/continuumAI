import {
  classifyHttpStatus,
  LLMProviderError,
  type LLMGenerateRequest,
  type LLMGenerateResponse,
  type LLMModelInfo,
  type LLMProvider,
  type LLMProviderCapabilities
} from "./types.js";

export interface GroqProviderOptions {
  apiKey?: string;
  defaultModel?: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

interface GroqResponseBody {
  id?: string;
  model?: string;
  choices?: Array<{
    message?: {
      role?: string;
      content?: string;
    };
    finish_reason?: string | null;
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  error?: {
    message?: string;
    type?: string;
    code?: string;
  };
}

export class GroqProvider implements LLMProvider {
  public readonly id = "groq" as const;
  public readonly displayName = "Groq";
  public readonly defaultModel: string;
  public readonly capabilities: LLMProviderCapabilities = {
    supportsSystemInstruction: true,
    supportsTemperature: true,
    supportsStreaming: false
  };

  private readonly apiKey?: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  constructor(options: GroqProviderOptions = {}) {
    this.apiKey = options.apiKey;
    this.defaultModel = options.defaultModel ?? "openai/gpt-oss-120b";
    this.baseUrl = (options.baseUrl ?? "https://api.groq.com/openai/v1").replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? 30000;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  listModels(): LLMModelInfo[] {
    return [
      {
        id: "openai/gpt-oss-120b",
        provider: this.id,
        displayName: "GPT-OSS 120B",
        supportsSystemInstruction: true,
        supportsTemperature: true,
        maxOutputTokens: 8192
      },
      {
        id: "openai/gpt-oss-20b",
        provider: this.id,
        displayName: "GPT-OSS 20B",
        supportsSystemInstruction: true,
        supportsTemperature: true,
        maxOutputTokens: 8192
      },
      {
        id: "qwen/qwen3.8-27b",
        provider: this.id,
        displayName: "Qwen 3.8 27B",
        supportsSystemInstruction: true,
        supportsTemperature: true,
        maxOutputTokens: 8192
      }
    ];
  }

  async generate(request: LLMGenerateRequest): Promise<LLMGenerateResponse> {
    if (!this.apiKey) {
      throw new LLMProviderError({
        provider: this.id,
        code: "PROVIDER_NOT_CONFIGURED",
        message: "Groq API key is not configured",
        retryable: false,
        fallbackAllowed: true
      });
    }

    const model = request.model ?? this.defaultModel;
    const hasNonSystem = request.messages.some((m) => m.role !== "system");

    if (!hasNonSystem) {
      throw new LLMProviderError({
        provider: this.id,
        code: "PROVIDER_BAD_REQUEST",
        message: "At least one user or assistant message is required",
        statusCode: 400,
        retryable: false,
        fallbackAllowed: false
      });
    }

    const payload: Record<string, unknown> = {
      model,
      messages: request.messages.map((m) => ({
        role: m.role,
        content: m.content
      }))
    };

    if (request.temperature !== undefined) {
      payload.temperature = request.temperature;
    }
    if (request.maxTokens !== undefined) {
      payload.max_tokens = request.maxTokens;
    }

    const timeoutMs = request.timeoutMs ?? this.timeoutMs;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const startedAt = Date.now();

    try {
      const url = `${this.baseUrl}/chat/completions`;
      const response = await this.fetchFn(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${this.apiKey}`
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      const latencyMs = Date.now() - startedAt;

      if (!response.ok) {
        const errorBody = await safeReadJson<GroqResponseBody>(response);
        const errorMessage = errorBody?.error?.message ?? `Groq API returned HTTP ${response.status}`;
        throw classifyHttpStatus(this.id, response.status, errorMessage, response.headers.get("retry-after"));
      }

      const data = await safeReadJson<GroqResponseBody>(response);
      const firstChoice = data?.choices?.[0];
      const text = firstChoice?.message?.content ?? "";

      if (!firstChoice || text.length === 0) {
        throw new LLMProviderError({
          provider: this.id,
          code: "PROVIDER_INVALID_RESPONSE",
          message: "Groq returned an empty or malformed completion",
          retryable: false,
          fallbackAllowed: true
        });
      }

      const inputTokens = data.usage?.prompt_tokens ?? 0;
      const outputTokens = data.usage?.completion_tokens ?? 0;
      const totalTokens = data.usage?.total_tokens ?? inputTokens + outputTokens;

      return {
        provider: this.id,
        model: data.model ?? model,
        content: text,
        finishReason: firstChoice.finish_reason ?? null,
        usage: {
          inputTokens,
          outputTokens,
          totalTokens
        },
        latencyMs,
        providerRequestId: data.id
      };
    } catch (error) {
      if (error instanceof LLMProviderError) {
        throw error;
      }
      if (isAbortError(error)) {
        throw new LLMProviderError({
          provider: this.id,
          code: "PROVIDER_TIMEOUT",
          message: `Groq request timed out after ${timeoutMs}ms`,
          retryable: true,
          fallbackAllowed: true,
          cause: error
        });
      }
      throw new LLMProviderError({
        provider: this.id,
        code: "PROVIDER_NETWORK_ERROR",
        message: error instanceof Error ? error.message : "Network error while calling Groq",
        retryable: true,
        fallbackAllowed: true,
        cause: error
      });
    } finally {
      clearTimeout(timer);
    }
  }
}

async function safeReadJson<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError");
}
