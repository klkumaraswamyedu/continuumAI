import "dotenv/config";
import { z } from "zod";

const optionalNonEmpty = z
  .string()
  .optional()
  .transform((value) => {
    const trimmed = value?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().default("0.0.0.0"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters"),
  GEMINI_API_KEY: optionalNonEmpty,
  GEMINI_DEFAULT_MODEL: z.string().min(1).default("gemini-2.5-flash"),
  GEMINI_EMBEDDING_MODEL: z.string().min(1).default("text-embedding-004"),
  GROQ_API_KEY: optionalNonEmpty,
  GROQ_DEFAULT_MODEL: z.string().min(1).default("openai/gpt-oss-120b"),
  PROVIDER_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  PROVIDER_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
  PROVIDER_RETRY_BASE_DELAY_MS: z.coerce.number().int().positive().default(300),
  PROVIDER_RETRY_MAX_DELAY_MS: z.coerce.number().int().positive().default(5000),
  CIRCUIT_BREAKER_FAILURE_THRESHOLD: z.coerce.number().int().positive().default(3),
  CIRCUIT_BREAKER_RECOVERY_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(60),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  CONTEXT_MAX_MESSAGES: z.coerce.number().int().positive().max(200).default(20),
  MEMORY_TOP_K: z.coerce.number().int().positive().max(20).default(5),
  REDIS_URL: z.string().min(1).optional(),
  OTEL_ENABLED: z.enum(["true", "false"]).default("false"),
  CORS_ORIGIN: z.string().optional()
});

export type AppConfig = {
  nodeEnv: "development" | "test" | "production";
  port: number;
  host: string;
  databaseUrl: string;
  jwtSecret: string;
  geminiApiKey?: string;
  geminiDefaultModel: string;
  geminiEmbeddingModel: string;
  groqApiKey?: string;
  groqDefaultModel: string;
  providerTimeoutMs: number;
  providerMaxRetries: number;
  providerRetryBaseDelayMs: number;
  providerRetryMaxDelayMs: number;
  circuitBreakerFailureThreshold: number;
  circuitBreakerRecoveryTimeoutMs: number;
  rateLimitMaxRequests: number;
  rateLimitWindowMs: number;
  contextMaxMessages: number;
  memoryTopK: number;
  redisUrl?: string;
  otelEnabled: boolean;
  corsOrigin: string | boolean;
};

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  const data = parsed.data;
  return {
    nodeEnv: data.NODE_ENV,
    port: data.PORT,
    host: data.HOST,
    databaseUrl: data.DATABASE_URL,
    jwtSecret: data.JWT_SECRET,
    geminiApiKey: data.GEMINI_API_KEY,
    geminiDefaultModel: data.GEMINI_DEFAULT_MODEL,
    geminiEmbeddingModel: data.GEMINI_EMBEDDING_MODEL,
    groqApiKey: data.GROQ_API_KEY,
    groqDefaultModel: data.GROQ_DEFAULT_MODEL,
    providerTimeoutMs: data.PROVIDER_TIMEOUT_MS,
    providerMaxRetries: data.PROVIDER_MAX_RETRIES,
    providerRetryBaseDelayMs: data.PROVIDER_RETRY_BASE_DELAY_MS,
    providerRetryMaxDelayMs: data.PROVIDER_RETRY_MAX_DELAY_MS,
    circuitBreakerFailureThreshold: data.CIRCUIT_BREAKER_FAILURE_THRESHOLD,
    circuitBreakerRecoveryTimeoutMs: data.CIRCUIT_BREAKER_RECOVERY_TIMEOUT_MS,
    rateLimitMaxRequests: data.RATE_LIMIT_MAX_REQUESTS,
    rateLimitWindowMs: data.RATE_LIMIT_WINDOW_MS,
    contextMaxMessages: data.CONTEXT_MAX_MESSAGES,
    memoryTopK: data.MEMORY_TOP_K,
    redisUrl: data.REDIS_URL,
    otelEnabled: data.OTEL_ENABLED === "true",
    corsOrigin: data.CORS_ORIGIN ? data.CORS_ORIGIN : false
  };
}

export const config = loadConfig();
