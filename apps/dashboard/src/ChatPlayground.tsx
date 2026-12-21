import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { apiRequest } from "./api";

interface Project {
  id: string;
  name: string;
}

interface Conversation {
  id: string;
  title: string;
}

interface ChatMessageMeta {
  latencyMs?: number;
  totalTokens?: number;
  fallbackUsed?: boolean;
  accuracyPercent?: number | null;
  chunksRetrieved?: number;
  activeFactsUsed?: number;
  recentMessagesCount?: number;
}

interface ChatMessageItem {
  id: string;
  sequence: number;
  role: string;
  content: string;
  provider: string | null;
  model: string | null;
  meta?: ChatMessageMeta;
}

interface ChatCompletionResponse {
  id: string;
  conversationId: string;
  provider: "gemini" | "groq";
  model: string;
  message: {
    id: string;
    role: "assistant";
    content: string;
    sequence: number;
    createdAt: string;
  };
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  };
  retrieval?: {
    used: boolean;
    recentMessagesCount: number;
    chunksRetrieved: number;
    activeFactsUsed: number;
    accuracyPercent: number | null;
    topTopics: string[];
  };
  latencyMs: number;
  attemptCount: number;
  fallbackUsed: boolean;
}

interface ChatPlaygroundProps {
  projects: Project[];
  selectedProjectId: string;
  onSelectProject: (id: string) => void;
  conversations: Conversation[];
  selectedConversationId: string;
  onSelectConversation: (id: string) => void;
  onAfterMessage: () => void;
  onWarn: (msg: string) => void;
  onError: (msg: string) => void;
  onSuccess: (msg: string) => void;
}

const STARTER_PROMPTS = [
  "My name is Alex and we chose PostgreSQL with Express.",
  "What database and backend framework did we choose?",
  "Summarize the key decisions from our conversation so far."
];

export default function ChatPlayground({
  projects,
  selectedProjectId,
  onSelectProject,
  conversations,
  selectedConversationId,
  onSelectConversation,
  onAfterMessage,
  onWarn,
  onError,
  onSuccess
}: ChatPlaygroundProps) {
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [routingMode, setRoutingMode] = useState<"auto" | "gemini" | "groq">("auto");
  const [allowFallback, setAllowFallback] = useState(true);
  const [useMemory, setUseMemory] = useState(true);
  const streamEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!selectedConversationId) {
      setMessages([]);
      return;
    }
    apiRequest<{ messages: ChatMessageItem[] }>(
      `/api/v1/conversations/${selectedConversationId}/messages`
    )
      .then((res) => setMessages(res.messages))
      .catch(() => setMessages([]));
  }, [selectedConversationId]);

  useEffect(() => {
    streamEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, sending]);

  const sendMessage = async (overrideText?: string) => {
    const trimmed = (overrideText ?? draft).trim();
    if (!selectedConversationId) {
      onWarn("Select or create a conversation before sending a message.");
      return;
    }
    if (!trimmed) {
      onWarn("Type a message before sending.");
      return;
    }

    setSending(true);
    const optimisticUser: ChatMessageItem = {
      id: `temp-${Date.now()}`,
      sequence: messages.length + 1,
      role: "user",
      content: trimmed,
      provider: null,
      model: null
    };
    setMessages((prev) => [...prev, optimisticUser]);
    if (!overrideText) setDraft("");

    try {
      const res = await apiRequest<ChatCompletionResponse>("/api/v1/chat/completions", {
        method: "POST",
        body: JSON.stringify({
          conversationId: selectedConversationId,
          message: trimmed,
          ...(routingMode !== "auto" ? { provider: routingMode } : {}),
          allowFallback: routingMode === "auto" ? true : allowFallback,
          useMemory
        })
      });

      const assistantItem: ChatMessageItem = {
        id: res.message.id,
        sequence: res.message.sequence,
        role: "assistant",
        content: res.message.content,
        provider: res.provider,
        model: res.model,
        meta: {
          latencyMs: res.latencyMs,
          totalTokens: res.usage.totalTokens,
          fallbackUsed: res.fallbackUsed,
          accuracyPercent: res.retrieval?.accuracyPercent ?? null,
          chunksRetrieved: res.retrieval?.chunksRetrieved ?? 0,
          activeFactsUsed: res.retrieval?.activeFactsUsed ?? 0,
          recentMessagesCount: res.retrieval?.recentMessagesCount ?? 0
        }
      };

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUser.id),
        { ...optimisticUser, id: `user-${res.id}`, sequence: res.message.sequence - 1 },
        assistantItem
      ]);
      onAfterMessage();
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      if (!overrideText) setDraft(trimmed);
      onError(err instanceof Error ? err.message : "Failed to generate reply.");
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const handleRebuildMemory = async () => {
    if (!selectedConversationId) {
      onWarn("Select a conversation first to index its memory.");
      return;
    }
    setRebuilding(true);
    try {
      const result = await apiRequest<{ chunksCreated: number; factsRecorded: number }>(
        `/api/v1/conversations/${selectedConversationId}/rebuild-memory`,
        { method: "POST" }
      );
      onSuccess(
        `Memory indexed: ${result.chunksCreated} chunk(s), ${result.factsRecorded} active fact(s). Next replies will display live retrieval accuracy.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to rebuild memory.");
    } finally {
      setRebuilding(false);
    }
  };

  return (
    <div className="gpt-shell">
      {/* Top Toolbar */}
      <div className="gpt-topbar">
        <div className="gpt-topbar-left">
          <div className="gpt-brand-dot" />
          <div>
            <div className="gpt-title">Continuum Chat</div>
            <div className="gpt-subtitle">Switch Gemini &amp; Groq mid-thread with persistent memory</div>
          </div>
        </div>

        <div className="gpt-controls">
          <select
            className="gpt-pill-select"
            value={selectedProjectId}
            onChange={(e) => onSelectProject(e.target.value)}
            aria-label="Select project"
          >
            <option value="">Project…</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            className="gpt-pill-select"
            value={selectedConversationId}
            onChange={(e) => onSelectConversation(e.target.value)}
            aria-label="Select conversation"
          >
            <option value="">Conversation…</option>
            {conversations.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>

          <div className="gpt-segmented" role="group" aria-label="Routing mode">
            {(["auto", "gemini", "groq"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`gpt-seg-btn ${routingMode === mode ? `active ${mode}` : ""}`}
                onClick={() => setRoutingMode(mode)}
              >
                {mode === "auto" ? "Auto" : mode === "gemini" ? "Gemini" : "Groq"}
              </button>
            ))}
          </div>

          {routingMode !== "auto" && (
            <label className="toggle-pill">
              <input
                type="checkbox"
                checked={allowFallback}
                onChange={(e) => setAllowFallback(e.target.checked)}
              />
              Fallback
            </label>
          )}

          <label className="toggle-pill">
            <input
              type="checkbox"
              checked={useMemory}
              onChange={(e) => setUseMemory(e.target.checked)}
            />
            RAG
          </label>

          <button
            className="btn secondary sm"
            type="button"
            disabled={rebuilding || !selectedConversationId}
            onClick={handleRebuildMemory}
          >
            {rebuilding ? "Indexing…" : "Index memory"}
          </button>
        </div>
      </div>

      {/* ChatGPT-style centered thread */}
      <div className="gpt-stream">
        <div className="gpt-thread">
          {!selectedConversationId ? (
            <div className="gpt-empty">
              <div className="gpt-empty-mark">C</div>
              <h3>Start a multi-provider conversation</h3>
              <p>Select or create a project and conversation in Projects &amp; Chats first.</p>
            </div>
          ) : messages.length === 0 ? (
            <div className="gpt-empty">
              <div className="gpt-empty-mark">C</div>
              <h3>How can Continuum help?</h3>
              <p>Send a message with Gemini, then switch to Groq—your full context stays intact.</p>
              <div className="gpt-starters">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="gpt-starter-chip"
                    onClick={() => void sendMessage(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`gpt-turn ${msg.role === "user" ? "user" : "assistant"}`}
              >
                {msg.role === "assistant" && (
                  <div
                    className={`gpt-avatar ${msg.provider === "groq" ? "groq" : "gemini"}`}
                    title={msg.provider ?? "assistant"}
                  >
                    {msg.provider === "groq" ? "Q" : "G"}
                  </div>
                )}
                <div className="gpt-turn-body">
                  <div className="gpt-bubble">{msg.content}</div>
                  <div className="gpt-meta">
                    {msg.role === "assistant" && msg.provider && (
                      <span className={`gpt-provider-tag ${msg.provider === "groq" ? "groq" : "gemini"}`}>
                        {msg.provider} · {msg.model ?? "default"}
                      </span>
                    )}
                    {msg.meta?.fallbackUsed && <span className="badge warn">Fallback</span>}
                    {msg.meta?.latencyMs !== undefined && <span>{msg.meta.latencyMs}ms</span>}
                    {msg.meta?.totalTokens !== undefined && <span>{msg.meta.totalTokens} tok</span>}
                    {msg.role === "assistant" && msg.meta && (
                      <span
                        className={`badge ${
                          msg.meta.accuracyPercent !== null && msg.meta.accuracyPercent !== undefined
                            ? msg.meta.accuracyPercent >= 60
                              ? "ok"
                              : "warn"
                            : "info"
                        }`}
                      >
                        {msg.meta.accuracyPercent !== null && msg.meta.accuracyPercent !== undefined
                          ? `Context accuracy ${msg.meta.accuracyPercent}%`
                          : `Direct history (${msg.meta.recentMessagesCount ?? 0} msgs)`}
                      </span>
                    )}
                    {msg.role === "user" && <span>You · #{msg.sequence}</span>}
                  </div>
                </div>
              </div>
            ))
          )}

          {sending && (
            <div className="gpt-turn assistant">
              <div className={`gpt-avatar ${routingMode === "groq" ? "groq" : "gemini"}`}>
                {routingMode === "groq" ? "Q" : "G"}
              </div>
              <div className="gpt-turn-body">
                <div className="gpt-typing">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            </div>
          )}
          <div ref={streamEndRef} />
        </div>
      </div>

      {/* Floating ChatGPT-style composer */}
      <div className="gpt-composer-wrap">
        <form className="gpt-composer" onSubmit={handleSubmit}>
          <textarea
            className="gpt-input"
            rows={1}
            placeholder={`Message ${routingMode === "auto" ? "Gemini → Groq" : routingMode === "gemini" ? "Google Gemini" : "Groq"}…`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={sending}
          />
          <button
            className="gpt-send-btn"
            type="submit"
            disabled={sending || !draft.trim()}
            aria-label="Send message"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M12 19V5" />
              <path d="M5 12l7-7 7 7" />
            </svg>
          </button>
        </form>
        <div className="gpt-composer-hint">
          Enter to send · Shift+Enter for new line · Active mode:{" "}
          <strong>
            {routingMode === "auto"
              ? "Auto failover (Gemini → Groq)"
              : routingMode === "gemini"
                ? `Gemini${allowFallback ? " (fallback on)" : ""}`
                : `Groq${allowFallback ? " (fallback on)" : ""}`}
          </strong>
        </div>
      </div>
    </div>
  );
}
