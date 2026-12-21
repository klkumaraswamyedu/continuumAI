import {
  classifyHttpStatus,
  LLMProviderError,
  type LLMGenerateRequest,
  type LLMGenerateResponse,
  type LLMModelInfo,
  type LLMProvider,
  type LLMProviderCapabilities
} from "./types.js";

export interface GeminiProviderOptions {
  apiKey?: string;
  defaultModel?: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

interface GeminiResponseBody {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    finishReason?: string;
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
  error?: {
    message?: string;
    status?: string;
  };
}

export class GeminiProvider implements LLMProvider {
  public readonly id = "gemini" as const;
  public readonly displayName = "Google Gemini";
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

  constructor(options: GeminiProviderOptions = {}) {
    this.apiKey = options.apiKey;
    this.defaultModel = options.defaultModel ?? "gemini-2.5-flash";
    this.baseUrl = (options.baseUrl ?? "https://generativelanguage.googleapis.com/v1beta").replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? 30000;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  listModels(): LLMModelInfo[] {
    return [
      {
        id: "gemini-2.5-flash",
        provider: this.id,
        displayName: "Gemini 2.5 Flash",
        supportsSystemInstruction: true,
        supportsTemperature: true,
        maxOutputTokens: 8192
      },
      {
        id: "gemini-2.5-pro",
        provider: this.id,
        displayName: "Gemini 2.5 Pro",
        supportsSystemInstruction: true,
        supportsTemperature: true,
        maxOutputTokens: 8192
      },
      {
        id: "gemini-2.0-flash",
        provider: this.id,
        displayName: "Gemini 2.0 Flash",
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
        message: "Gemini API key is not configured",
        retryable: false,
        fallbackAllowed: true
      });
    }

    const model = request.model ?? this.defaultModel;
    const systemMessages = request.messages.filter((m) => m.role === "system").map((m) => m.content);
    const contents = request.messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }]
      }));

    if (contents.length === 0) {
      throw new LLMProviderError({
        provider: this.id,
        code: "PROVIDER_BAD_REQUEST",
        message: "At least one user or assistant message is required",
        statusCode: 400,
        retryable: false,
        fallbackAllowed: false
      });
    }

    const payload: Record<string, unknown> = { contents };
    if (systemMessages.length > 0) {
      payload.systemInstruction = {
        parts: [{ text: systemMessages.join("\n\n") }]
      };
    }

    const generationConfig: Record<string, unknown> = {};
    if (request.temperature !== undefined) {
      generationConfig.temperature = request.temperature;
    }
    if (request.maxTokens !== undefined) {
      generationConfig.maxOutputTokens = request.maxTokens;
    }
    if (Object.keys(generationConfig).length > 0) {
      payload.generationConfig = generationConfig;
    }

    const timeoutMs = request.timeoutMs ?? this.timeoutMs;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const startedAt = Date.now();

    try {
      const url = `${this.baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
      const response = await this.fetchFn(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": this.apiKey
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      const latencyMs = Date.now() - startedAt;

      if (!response.ok) {
        const errorBody = await safeReadJson<GeminiResponseBody>(response);
        const errorMessage = errorBody?.error?.message ?? `Gemini API returned HTTP ${response.status}`;
        throw classifyHttpStatus(this.id, response.status, errorMessage, response.headers.get("retry-after"));
      }

      const data = await safeReadJson<GeminiResponseBody>(response);
      const firstCandidate = data?.candidates?.[0];
      const text = firstCandidate?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";

      if (!firstCandidate || text.length === 0) {
        throw new LLMProviderError({
          provider: this.id,
          code: "PROVIDER_INVALID_RESPONSE",
          message: "Gemini returned an empty or malformed completion",
          retryable: false,
          fallbackAllowed: true
        });
      }

      const inputTokens = data.usageMetadata?.promptTokenCount ?? 0;
      const outputTokens = data.usageMetadata?.candidatesTokenCount ?? 0;
      const totalTokens = data.usageMetadata?.totalTokenCount ?? inputTokens + outputTokens;

      return {
        provider: this.id,
        model,
        content: text,
        finishReason: firstCandidate.finishReason ?? null,
        usage: { inputTokens, outputTokens, totalTokens },
        latencyMs
      };
    } catch (error) {
      if (error instanceof LLMProviderError) {
        throw error;
      }
      if (isAbortError(error)) {
        throw new LLMProviderError({
          provider: this.id,
          code: "PROVIDER_TIMEOUT",
          message: `Gemini request timed out after ${timeoutMs}ms`,
          retryable: true,
          fallbackAllowed: true,
          cause: error
        });
      }
      throw new LLMProviderError({
        provider: this.id,
        code: "PROVIDER_NETWORK_ERROR",
        message: error instanceof Error ? error.message : "Network error while calling Gemini",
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
