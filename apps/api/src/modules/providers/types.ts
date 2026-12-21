export type ProviderId = "gemini" | "groq";

export type LLMMessageRole = "system" | "user" | "assistant";

export interface LLMMessage {
  role: LLMMessageRole;
  content: string;
}

export interface LLMGenerateRequest {
  model?: string;
  messages: LLMMessage[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface LLMUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface LLMGenerateResponse {
  provider: ProviderId;
  model: string;
  content: string;
  finishReason: string | null;
  usage: LLMUsage;
  latencyMs: number;
  providerRequestId?: string;
}

export interface LLMModelInfo {
  id: string;
  provider: ProviderId;
  displayName: string;
  supportsSystemInstruction: boolean;
  supportsTemperature: boolean;
  maxOutputTokens: number;
}

export interface LLMProviderCapabilities {
  supportsSystemInstruction: boolean;
  supportsTemperature: boolean;
  supportsStreaming: boolean;
}

export interface LLMProvider {
  readonly id: ProviderId;
  readonly displayName: string;
  readonly defaultModel: string;
  readonly capabilities: LLMProviderCapabilities;
  isConfigured(): boolean;
  listModels(): LLMModelInfo[];
  generate(request: LLMGenerateRequest): Promise<LLMGenerateResponse>;
}

export type LLMErrorCode =
  | "PROVIDER_NOT_CONFIGURED"
  | "PROVIDER_BAD_REQUEST"
  | "PROVIDER_AUTH_ERROR"
  | "PROVIDER_PERMISSION_DENIED"
  | "PROVIDER_RATE_LIMITED"
  | "PROVIDER_SERVER_ERROR"
  | "PROVIDER_UNAVAILABLE"
  | "PROVIDER_TIMEOUT"
  | "PROVIDER_INVALID_RESPONSE"
  | "PROVIDER_NETWORK_ERROR";

export class LLMProviderError extends Error {
  public readonly provider: ProviderId;
  public readonly code: LLMErrorCode;
  public readonly statusCode?: number;
  public readonly retryable: boolean;
  public readonly fallbackAllowed: boolean;
  public readonly retryAfterMs?: number;

  constructor(params: {
    provider: ProviderId;
    code: LLMErrorCode;
    message: string;
    statusCode?: number;
    retryable: boolean;
    fallbackAllowed: boolean;
    retryAfterMs?: number;
    cause?: unknown;
  }) {
    super(params.message, params.cause ? { cause: params.cause } : undefined);
    this.name = "LLMProviderError";
    this.provider = params.provider;
    this.code = params.code;
    this.statusCode = params.statusCode;
    this.retryable = params.retryable;
    this.fallbackAllowed = params.fallbackAllowed;
    this.retryAfterMs = params.retryAfterMs;
  }
}

export function classifyHttpStatus(
  provider: ProviderId,
  status: number,
  message: string,
  retryAfterHeader?: string | null
): LLMProviderError {
  const retryAfterMs = parseRetryAfterMs(retryAfterHeader);

  if (status === 400 || status === 422) {
    return new LLMProviderError({
      provider,
      code: "PROVIDER_BAD_REQUEST",
      message,
      statusCode: status,
      retryable: false,
      fallbackAllowed: false
    });
  }

  if (status === 401) {
    return new LLMProviderError({
      provider,
      code: "PROVIDER_AUTH_ERROR",
      message,
      statusCode: status,
      retryable: false,
      fallbackAllowed: true
    });
  }

  if (status === 403) {
    return new LLMProviderError({
      provider,
      code: "PROVIDER_PERMISSION_DENIED",
      message,
      statusCode: status,
      retryable: false,
      fallbackAllowed: true
    });
  }

  if (status === 404) {
    return new LLMProviderError({
      provider,
      code: "PROVIDER_BAD_REQUEST",
      message,
      statusCode: status,
      retryable: false,
      fallbackAllowed: true
    });
  }

  if (status === 429) {
    return new LLMProviderError({
      provider,
      code: "PROVIDER_RATE_LIMITED",
      message,
      statusCode: status,
      retryable: true,
      fallbackAllowed: true,
      retryAfterMs
    });
  }

  if (status === 503 || status === 529) {
    return new LLMProviderError({
      provider,
      code: "PROVIDER_UNAVAILABLE",
      message,
      statusCode: status,
      retryable: true,
      fallbackAllowed: true,
      retryAfterMs
    });
  }

  return new LLMProviderError({
    provider,
    code: "PROVIDER_SERVER_ERROR",
    message,
    statusCode: status,
    retryable: status >= 500,
    fallbackAllowed: status >= 500,
    retryAfterMs
  });
}

function parseRetryAfterMs(header?: string | null): number | undefined {
  if (!header) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }
  const dateMs = Date.parse(header);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }
  return undefined;
}
