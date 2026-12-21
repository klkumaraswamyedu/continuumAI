import type { PrismaClient } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { config } from "../../config/env.js";
import { estimateCostUsd } from "../providers/pricing.js";
import {
  LLMProviderError,
  type LLMGenerateResponse,
  type LLMMessage,
  type ProviderId
} from "../providers/types.js";
import type { ProviderRouter } from "../routing/router.js";
import { CircuitBreakerRegistry } from "../reliability/circuit-breaker.js";
import { retryWithBackoff } from "../reliability/retry.js";
import type { MemoryService } from "../memory/service.js";
import type { BackgroundJobProducer } from "../../infrastructure/queue/producer.js";
import {
  BadGatewayError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError
} from "../../shared/errors/app-error.js";

export interface ExecuteChatInput {
  userId: string;
  apiKeyId: string | null;
  apiKeyProjectId: string | null;
  conversationId: string;
  message: string;
  systemPrompt?: string;
  provider?: ProviderId;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  allowFallback?: boolean;
  useMemory?: boolean;
  idempotencyKey?: string;
}

export interface RetrievalMetrics {
  used: boolean;
  recentMessagesCount: number;
  chunksRetrieved: number;
  activeFactsUsed: number;
  accuracyPercent: number | null;
  topTopics: string[];
}

export interface ExecuteChatResult {
  id: string;
  conversationId: string;
  provider: ProviderId;
  model: string;
  message: {
    id: string;
    role: "assistant";
    content: string;
    sequence: number;
    createdAt: Date;
  };
  finishReason: string | null;
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  };
  retrieval: RetrievalMetrics;
  latencyMs: number;
  attemptCount: number;
  fallbackUsed: boolean;
  replayed: boolean;
}

export interface OrchestratorMetricsHook {
  recordLLMRequest?: (params: {
    provider: string;
    model: string;
    status: "succeeded" | "failed";
    fallbackUsed: boolean;
    latencyMs: number;
    inputTokens: number;
    outputTokens: number;
  }) => void;
}

export interface RequestOrchestratorOptions {
  prisma: PrismaClient;
  router: ProviderRouter;
  circuitBreakers?: CircuitBreakerRegistry;
  memoryService?: MemoryService;
  jobProducer?: BackgroundJobProducer;
  metrics?: OrchestratorMetricsHook;
  contextMaxMessages?: number;
  providerTimeoutMs?: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  retryMaxDelayMs?: number;
  memoryTopK?: number;
}

export class RequestOrchestrator {
  private readonly prisma: PrismaClient;
  private readonly router: ProviderRouter;
  private readonly circuitBreakers: CircuitBreakerRegistry;
  private readonly memoryService?: MemoryService;
  private readonly jobProducer?: BackgroundJobProducer;
  private readonly metrics?: OrchestratorMetricsHook;
  private readonly contextMaxMessages: number;
  private readonly providerTimeoutMs: number;
  private readonly maxRetries: number;
  private readonly retryBaseDelayMs: number;
  private readonly retryMaxDelayMs: number;
  private readonly memoryTopK: number;

  constructor(options: RequestOrchestratorOptions) {
    this.prisma = options.prisma;
    this.router = options.router;
    this.circuitBreakers =
      options.circuitBreakers ??
      new CircuitBreakerRegistry({
        failureThreshold: config.circuitBreakerFailureThreshold,
        recoveryTimeoutMs: config.circuitBreakerRecoveryTimeoutMs
      });
    this.memoryService = options.memoryService;
    this.jobProducer = options.jobProducer;
    this.metrics = options.metrics;
    this.contextMaxMessages = options.contextMaxMessages ?? config.contextMaxMessages;
    this.providerTimeoutMs = options.providerTimeoutMs ?? config.providerTimeoutMs;
    this.maxRetries = options.maxRetries ?? config.providerMaxRetries;
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? config.providerRetryBaseDelayMs;
    this.retryMaxDelayMs = options.retryMaxDelayMs ?? config.providerRetryMaxDelayMs;
    this.memoryTopK = options.memoryTopK ?? config.memoryTopK;
  }

  async executeChat(input: ExecuteChatInput): Promise<ExecuteChatResult> {
    if (input.idempotencyKey) {
      const existing = await this.findIdempotentResult(input.userId, input.idempotencyKey);
      if (existing) {
        return existing;
      }
    }

    const conversation = await this.prisma.conversation.findFirst({
      where: {
        id: input.conversationId,
        project: { userId: input.userId }
      },
      select: {
        id: true,
        projectId: true,
        version: true
      }
    });

    if (!conversation) {
      throw new NotFoundError("Conversation not found");
    }

    if (input.apiKeyProjectId && conversation.projectId !== input.apiKeyProjectId) {
      throw new ForbiddenError("API key is not scoped to this conversation's project");
    }

    const recentMessages = await this.prisma.message.findMany({
      where: { conversationId: conversation.id },
      orderBy: { sequence: "desc" },
      take: this.contextMaxMessages,
      select: { role: true, content: true, sequence: true }
    });

    const chronological = recentMessages.reverse();
    const llmMessages: LLMMessage[] = [];

    const systemParts: string[] = [];
    if (input.systemPrompt?.trim()) {
      systemParts.push(input.systemPrompt.trim());
    }

    const retrieval: RetrievalMetrics = {
      used: false,
      recentMessagesCount: chronological.length,
      chunksRetrieved: 0,
      activeFactsUsed: 0,
      accuracyPercent: null,
      topTopics: []
    };

    if (this.memoryService && input.useMemory !== false) {
      try {
        const retrieved = await this.memoryService.retrieveContext(
          conversation.id,
          input.message,
          this.memoryTopK
        );
        if (retrieved.formattedContext) {
          systemParts.push(`Continuum memory context:\n${retrieved.formattedContext}`);
        }
        retrieval.used = Boolean(retrieved.formattedContext);
        retrieval.chunksRetrieved = retrieved.chunks.length;
        retrieval.activeFactsUsed = retrieved.activeFacts.length;
        retrieval.topTopics = Array.from(new Set(retrieved.chunks.map((c) => c.topic))).slice(0, 4);

        if (retrieved.chunks.length > 0) {
          const avgCombined =
            retrieved.chunks.reduce((sum, c) => sum + c.combinedScore, 0) / retrieved.chunks.length;
          retrieval.accuracyPercent = Math.min(100, Math.max(0, Math.round(avgCombined * 100)));
        } else if (retrieved.activeFacts.length > 0) {
          retrieval.accuracyPercent = 100;
        }
      } catch {
        // Memory retrieval should never block a live completion request.
      }
    }

    if (systemParts.length > 0) {
      llmMessages.push({ role: "system", content: systemParts.join("\n\n") });
    }

    for (const msg of chronological) {
      if (msg.role === "system" || msg.role === "user" || msg.role === "assistant") {
        llmMessages.push({ role: msg.role, content: msg.content });
      }
    }
    llmMessages.push({ role: "user", content: input.message });

    const candidates = this.router.selectCandidates({
      preferredProvider: input.provider,
      preferredModel: input.model,
      allowFallback: input.allowFallback ?? true
    });

    const startedAt = Date.now();
    let attemptCount = 0;
    let triedCandidates = 0;
    let lastError: LLMProviderError | null = null;
    let providerResponse: LLMGenerateResponse | null = null;

    for (const candidate of candidates) {
      const breaker = this.circuitBreakers.get(candidate.provider.id);
      if (!breaker.canExecute()) {
        lastError = new LLMProviderError({
          provider: candidate.provider.id,
          code: "PROVIDER_UNAVAILABLE",
          message: `Circuit breaker is OPEN for provider '${candidate.provider.id}'`,
          retryable: false,
          fallbackAllowed: true
        });
        continue;
      }

      triedCandidates += 1;

      try {
        // Inject the executing provider's true identity so cross-provider handoffs
        // never parrot an earlier assistant message's model name from history.
        const identityInstruction =
          `[Continuum Gateway Identity] You are currently executing via provider "${candidate.provider.id}" ` +
          `(${candidate.provider.displayName}) using model "${candidate.model}". ` +
          `If the user asks which provider, API, or model you are, answer accurately using this identity ` +
          `even if earlier assistant messages in the conversation came from a different provider.`;

        const candidateMessages: LLMMessage[] =
          llmMessages[0]?.role === "system"
            ? [
                { role: "system", content: `${identityInstruction}\n\n${llmMessages[0].content}` },
                ...llmMessages.slice(1)
              ]
            : [{ role: "system", content: identityInstruction }, ...llmMessages];

        const retryResult = await retryWithBackoff(
          () =>
            candidate.provider.generate({
              model: candidate.model,
              messages: candidateMessages,
              temperature: input.temperature,
              maxTokens: input.maxTokens,
              timeoutMs: this.providerTimeoutMs
            }),
          {
            maxRetries: this.maxRetries,
            baseDelayMs: this.retryBaseDelayMs,
            maxDelayMs: this.retryMaxDelayMs,
            shouldRetry: (err) => err instanceof LLMProviderError && err.retryable,
            getRetryAfterMs: (err) => (err instanceof LLMProviderError ? err.retryAfterMs : undefined)
          }
        );

        attemptCount += retryResult.attempts;
        breaker.recordSuccess();
        providerResponse = retryResult.value;
        break;
      } catch (error) {
        const providerError =
          error instanceof LLMProviderError
            ? error
            : new LLMProviderError({
                provider: candidate.provider.id,
                code: "PROVIDER_SERVER_ERROR",
                message: error instanceof Error ? error.message : "Unknown provider error",
                retryable: false,
                fallbackAllowed: false,
                cause: error
              });

        attemptCount += 1;
        // Only count upstream availability/server failures against the circuit breaker, not bad client input.
        if (providerError.code !== "PROVIDER_BAD_REQUEST") {
          breaker.recordFailure();
        }
        lastError = providerError;

        if (!providerError.fallbackAllowed) {
          break;
        }
      }
    }

    const totalLatencyMs = Date.now() - startedAt;

    if (!providerResponse) {
      const err = lastError!;
      this.metrics?.recordLLMRequest?.({
        provider: err.provider,
        model: input.model ?? "unknown",
        status: "failed",
        fallbackUsed: triedCandidates > 1,
        latencyMs: totalLatencyMs,
        inputTokens: 0,
        outputTokens: 0
      });

      await this.recordFailedRequest({
        userId: input.userId,
        projectId: conversation.projectId,
        conversationId: conversation.id,
        apiKeyId: input.apiKeyId,
        provider: err.provider,
        model: input.model ?? null,
        latencyMs: totalLatencyMs,
        attemptCount: Math.max(1, attemptCount),
        errorCode: err.code,
        errorMessage: err.message
      });

      if (err.code === "PROVIDER_BAD_REQUEST") {
        throw new ValidationError(err.message, { provider: err.provider, code: err.code });
      }
      if (
        err.code === "PROVIDER_RATE_LIMITED" ||
        err.code === "PROVIDER_UNAVAILABLE" ||
        err.code === "PROVIDER_TIMEOUT"
      ) {
        throw new ServiceUnavailableError(err.message, err.code, {
          provider: err.provider,
          attemptCount
        });
      }
      throw new BadGatewayError(err.message, err.code, {
        provider: err.provider,
        attemptCount
      });
    }

    const estimatedCostUsd = estimateCostUsd(
      providerResponse.provider,
      providerResponse.model,
      providerResponse.usage
    );
    const fallbackUsed = triedCandidates > 1 || attemptCount > 1;

    this.metrics?.recordLLMRequest?.({
      provider: providerResponse.provider,
      model: providerResponse.model,
      status: "succeeded",
      fallbackUsed,
      latencyMs: totalLatencyMs,
      inputTokens: providerResponse.usage.inputTokens,
      outputTokens: providerResponse.usage.outputTokens
    });

    try {
      const persisted = await this.prisma.$transaction(async (tx) => {
        const versionUpdate = await tx.conversation.updateMany({
          where: { id: conversation.id, version: conversation.version },
          data: { version: { increment: 1 } }
        });
        if (versionUpdate.count === 0) {
          throw new ConflictError(
            "Conversation was modified concurrently. Please retry.",
            "CONVERSATION_CONFLICT"
          );
        }

        const latest = await tx.message.findFirst({
          where: { conversationId: conversation.id },
          orderBy: { sequence: "desc" },
          select: { sequence: true }
        });
        const nextSequence = (latest?.sequence ?? 0) + 1;

        const llmRequest = await tx.lLMRequest.create({
          data: {
            userId: input.userId,
            projectId: conversation.projectId,
            conversationId: conversation.id,
            apiKeyId: input.apiKeyId,
            provider: providerResponse.provider,
            model: providerResponse.model,
            status: "succeeded",
            latencyMs: totalLatencyMs,
            attemptCount,
            fallbackUsed,
            idempotencyKey: input.idempotencyKey ?? null
          },
          select: { id: true }
        });

        await tx.usageRecord.create({
          data: {
            requestId: llmRequest.id,
            provider: providerResponse.provider,
            model: providerResponse.model,
            inputTokens: providerResponse.usage.inputTokens,
            outputTokens: providerResponse.usage.outputTokens,
            totalTokens: providerResponse.usage.totalTokens,
            estimatedCostUsd: new Prisma.Decimal(estimatedCostUsd.toFixed(8))
          }
        });

        await tx.message.create({
          data: {
            conversationId: conversation.id,
            sequence: nextSequence,
            role: "user",
            content: input.message,
            requestId: llmRequest.id
          }
        });

        const assistantMessage = await tx.message.create({
          data: {
            conversationId: conversation.id,
            sequence: nextSequence + 1,
            role: "assistant",
            content: providerResponse.content,
            provider: providerResponse.provider,
            model: providerResponse.model,
            requestId: llmRequest.id
          },
          select: {
            id: true,
            content: true,
            sequence: true,
            createdAt: true
          }
        });

        return { llmRequestId: llmRequest.id, assistantMessage };
      });

      // Dispatch async memory rebuild job (non-blocking; no-op when Redis is not configured).
      void this.jobProducer
        ?.enqueueMemoryRebuild({
          conversationId: conversation.id,
          reason: "message_persisted"
        })
        .catch(() => {
          // Never fail the completed HTTP response if background enqueue fails.
        });

      return {
        id: persisted.llmRequestId,
        conversationId: conversation.id,
        provider: providerResponse.provider,
        model: providerResponse.model,
        message: {
          id: persisted.assistantMessage.id,
          role: "assistant",
          content: persisted.assistantMessage.content,
          sequence: persisted.assistantMessage.sequence,
          createdAt: persisted.assistantMessage.createdAt
        },
        finishReason: providerResponse.finishReason,
        usage: {
          ...providerResponse.usage,
          estimatedCostUsd
        },
        retrieval,
        latencyMs: totalLatencyMs,
        attemptCount,
        fallbackUsed,
        replayed: false
      };
    } catch (error) {
      if (
        input.idempotencyKey &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        const replayed = await this.findIdempotentResult(input.userId, input.idempotencyKey);
        if (replayed) {
          return replayed;
        }
      }
      throw error;
    }
  }

  private async findIdempotentResult(
    userId: string,
    idempotencyKey: string
  ): Promise<ExecuteChatResult | null> {
    const existing = await this.prisma.lLMRequest.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      include: { usage: true }
    });

    if (!existing || existing.status !== "succeeded" || !existing.provider || !existing.model) {
      return null;
    }

    const assistantMessage = await this.prisma.message.findFirst({
      where: { requestId: existing.id, role: "assistant" },
      select: { id: true, content: true, sequence: true, createdAt: true }
    });

    if (!assistantMessage) {
      return null;
    }

    return {
      id: existing.id,
      conversationId: existing.conversationId,
      provider: existing.provider as ProviderId,
      model: existing.model,
      message: {
        id: assistantMessage.id,
        role: "assistant",
        content: assistantMessage.content,
        sequence: assistantMessage.sequence,
        createdAt: assistantMessage.createdAt
      },
      finishReason: null,
      usage: {
        inputTokens: existing.usage?.inputTokens ?? 0,
        outputTokens: existing.usage?.outputTokens ?? 0,
        totalTokens: existing.usage?.totalTokens ?? 0,
        estimatedCostUsd: existing.usage ? Number(existing.usage.estimatedCostUsd) : 0
      },
      retrieval: {
        used: false,
        recentMessagesCount: 0,
        chunksRetrieved: 0,
        activeFactsUsed: 0,
        accuracyPercent: null,
        topTopics: []
      },
      latencyMs: existing.latencyMs,
      attemptCount: existing.attemptCount,
      fallbackUsed: existing.fallbackUsed,
      replayed: true
    };
  }

  private async recordFailedRequest(params: {
    userId: string;
    projectId: string;
    conversationId: string;
    apiKeyId: string | null;
    provider: ProviderId;
    model: string | null;
    latencyMs: number;
    attemptCount: number;
    errorCode: string;
    errorMessage: string;
  }): Promise<void> {
    try {
      await this.prisma.lLMRequest.create({
        data: {
          userId: params.userId,
          projectId: params.projectId,
          conversationId: params.conversationId,
          apiKeyId: params.apiKeyId,
          provider: params.provider,
          model: params.model,
          status: "failed",
          latencyMs: params.latencyMs,
          attemptCount: params.attemptCount,
          fallbackUsed: params.attemptCount > 1,
          errorCode: params.errorCode,
          errorMessage: params.errorMessage.slice(0, 500)
        }
      });
    } catch {
      // Do not mask primary provider error.
    }
  }
}
