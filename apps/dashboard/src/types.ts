export type View = "landing" | "auth";
export type Tab = "overview" | "projects" | "api-keys" | "providers" | "memory";
export type NoticeType = "info" | "warning" | "error" | "success";

export interface NoticeState {
  type: NoticeType;
  message: string;
}

export interface UsageResponse {
  summary: {
    totalRequests: number;
    failedRequests: number;
    fallbackEvents: number;
    averageLatencyMs: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  };
  byProvider: Array<{
    provider: string;
    model: string;
    requests: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  }>;
  recentRequests: Array<{
    id: string;
    provider: string | null;
    model: string | null;
    status: string;
    latencyMs: number;
    attemptCount: number;
    fallbackUsed: boolean;
    errorCode: string | null;
    createdAt: string;
  }>;
}

export interface ProviderHealth {
  id: string;
  displayName: string;
  configured: boolean;
  defaultModel: string;
  models?: Array<{ id: string; displayName: string }>;
  capabilities?: {
    supportsSystemInstruction: boolean;
    supportsTemperature: boolean;
    supportsStreaming: boolean;
  };
  healthy: boolean;
  circuit: {
    state: "CLOSED" | "OPEN" | "HALF_OPEN";
    consecutiveFailures: number;
    totalFailures: number;
    totalSuccesses: number;
    lastFailureAt?: string | null;
  };
}

export interface Project {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
}

export interface Conversation {
  id: string;
  projectId?: string;
  title: string;
  status: string;
  version: number;
  updatedAt?: string;
  project?: { id: string; name: string };
}

export interface ApiKeyItem {
  id: string;
  name: string;
  prefix: string;
  projectId: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface MemoryData {
  sessionState: { activeTask: string; summary: string; version: number } | null;
  activeFacts: Array<{ id: string; key: string; value: string; sourceSequence?: number | null }>;
  supersededFacts: Array<{ id: string; key: string; value: string; sourceSequence?: number | null }>;
  chunks: Array<{
    id: string;
    topic: string;
    content: string;
    startSequence: number;
    endSequence: number;
    embeddingModel?: string;
  }>;
}

export interface RetrieveResponse {
  sessionState: { activeTask: string; summary: string; version: number } | null;
  activeFacts: Array<{ id: string; key: string; value: string; sourceSequence: number | null }>;
  chunks: Array<{
    id: string;
    topic: string;
    content: string;
    startSequence: number;
    endSequence: number;
    semanticScore: number;
    keywordScore: number;
    combinedScore: number;
  }>;
  formattedContext: string;
}

export interface DeleteTarget {
  type: "project" | "conversation";
  id: string;
  title: string;
}
