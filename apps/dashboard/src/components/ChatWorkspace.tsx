import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { apiRequest } from "../api";
import type { Conversation, DeleteTarget, Project } from "../types";
import { BrainIcon, ComposeIcon, SendUpIcon, SparkleIcon, TrashIcon } from "./Icons";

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

interface ChatWorkspaceProps {
  activeProject?: Project;
  activeConversation?: Conversation;
  onAfterMessage: () => void;
  onInspectMemory?: () => void;
  onRequestDelete?: (target: DeleteTarget) => void;
  onWarn: (msg: string) => void;
  onError: (msg: string) => void;
  onSuccess: (msg: string) => void;
}

const QUICK_ACTIONS = [
  {
    label: "Remember a project decision",
    prompt: "Remember that my backend uses Express, PostgreSQL, and Prisma.",
    icon: "brain"
  },
  {
    label: "Test cross-provider recall",
    prompt: "What backend stack and decisions do you remember from our chat?",
    icon: "sparkle"
  },
  {
    label: "Ask which model is replying",
    prompt: "Which provider and exact model are you using right now?",
    icon: "compose"
  }
] as const;

export default function ChatWorkspace({
  activeProject,
  activeConversation,
  onAfterMessage,
  onInspectMemory,
  onRequestDelete,
  onWarn,
  onError,
  onSuccess
}: ChatWorkspaceProps) {
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [routingMode, setRoutingMode] = useState<"auto" | "gemini" | "groq">("auto");
  const [allowFallback, setAllowFallback] = useState(true);
  const [useMemory, setUseMemory] = useState(true);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!activeConversation) {
      setMessages([]);
      return;
    }
    apiRequest<{ messages: ChatMessageItem[] }>(
      `/api/v1/conversations/${activeConversation.id}/messages`
    )
      .then((res) => setMessages(res.messages))
      .catch(() => setMessages([]));
  }, [activeConversation?.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, sending]);

  const sendMessage = async (overrideText?: string) => {
    const trimmed = (overrideText ?? draft).trim();
    if (!activeConversation) {
      onWarn("Select or create a chat in the sidebar before sending a message.");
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
          conversationId: activeConversation.id,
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

  const handleIndexMemory = async () => {
    if (!activeConversation) {
      onWarn("Select a chat first to index its persistent memory.");
      return;
    }
    setRebuilding(true);
    try {
      const result = await apiRequest<{ chunksCreated: number; factsRecorded: number }>(
        `/api/v1/conversations/${activeConversation.id}/rebuild-memory`,
        { method: "POST" }
      );
      onSuccess(
        `Memory indexed: ${result.chunksCreated} chunk(s) and ${result.factsRecorded} active fact(s).`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to index memory.");
    } finally {
      setRebuilding(false);
    }
  };

  const composer = (
    <form className="cgpt-composer" onSubmit={handleSubmit}>
      <button
        type="button"
        className="cgpt-composer-plus"
        title="Index persistent memory"
        disabled={rebuilding || !activeConversation}
        onClick={handleIndexMemory}
      >
        +
      </button>

      <textarea
        className="cgpt-composer-input"
        rows={1}
        placeholder={
          activeConversation
            ? `Ask Continuum (${routingMode === "auto" ? "Auto: Gemini → Groq" : routingMode})…`
            : "Select or create a chat to start messaging…"
        }
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={handleKeyDown}
        disabled={sending}
      />

      <div className="cgpt-composer-right">
        <button
          type="button"
          className={`cgpt-chip-toggle ${useMemory ? "on" : ""}`}
          title="Toggle RAG memory context injection"
          onClick={() => setUseMemory((v) => !v)}
        >
          <BrainIcon size={13} />
          <span>Memory</span>
        </button>

        <select
          className="cgpt-mode-select"
          value={routingMode}
          onChange={(e) => setRoutingMode(e.target.value as "auto" | "gemini" | "groq")}
          aria-label="Provider routing mode"
        >
          <option value="auto">Auto</option>
          <option value="gemini">Gemini</option>
          <option value="groq">Groq</option>
        </select>

        <button
          type="submit"
          className="cgpt-send-circle"
          disabled={sending || !draft.trim()}
          aria-label="Send message"
        >
          <SendUpIcon size={16} />
        </button>
      </div>
    </form>
  );

  // Exact ChatGPT empty state when no messages exist yet
  if (!activeConversation || messages.length === 0) {
    return (
      <div className="cgpt-stage">
        <div className="cgpt-stage-header">
          <div className="cgpt-breadcrumb">
            {activeProject && <span>{activeProject.name}</span>}
            {activeProject && activeConversation && <span className="cgpt-slash">/</span>}
            <strong>{activeConversation ? activeConversation.title : "New session"}</strong>
          </div>
          {activeConversation && (
            <div className="row" style={{ gap: 6 }}>
              {routingMode !== "auto" && (
                <label className="cgpt-chip-toggle" style={{ cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={allowFallback}
                    onChange={(e) => setAllowFallback(e.target.checked)}
                    style={{ margin: 0 }}
                  />
                  Fallback
                </label>
              )}
              {onInspectMemory && (
                <button className="btn ghost sm" type="button" onClick={onInspectMemory}>
                  Memory
                </button>
              )}
              {onRequestDelete && (
                <button
                  className="btn ghost sm"
                  type="button"
                  title="Delete chat"
                  style={{ color: "var(--err)" }}
                  onClick={() =>
                    onRequestDelete({
                      type: "conversation",
                      id: activeConversation.id,
                      title: activeConversation.title
                    })
                  }
                >
                  <TrashIcon size={14} />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="cgpt-hero-center">
          <h2 className="cgpt-agenda-title">What’s on the agenda today?</h2>
          {composer}

          <div className="cgpt-action-list">
            {QUICK_ACTIONS.map((action) => (
              <button
                key={action.label}
                type="button"
                className="cgpt-action-row"
                onClick={() => void sendMessage(action.prompt)}
              >
                <span className="cgpt-action-icon">
                  {action.icon === "brain" ? (
                    <BrainIcon size={16} />
                  ) : action.icon === "sparkle" ? (
                    <SparkleIcon size={16} />
                  ) : (
                    <ComposeIcon size={15} />
                  )}
                </span>
                <span>{action.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="cgpt-stage">
      <div className="cgpt-stage-header">
        <div className="cgpt-breadcrumb">
          {activeProject && <span>{activeProject.name}</span>}
          {activeProject && <span className="cgpt-slash">/</span>}
          <strong>{activeConversation.title}</strong>
          <span className="cgpt-version-pill">v{activeConversation.version}</span>
        </div>

        <div className="row" style={{ gap: 6 }}>
          {routingMode !== "auto" && (
            <label className="cgpt-chip-toggle" style={{ cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={allowFallback}
                onChange={(e) => setAllowFallback(e.target.checked)}
                style={{ margin: 0 }}
              />
              Fallback
            </label>
          )}
          <button
            className="btn ghost sm"
            type="button"
            disabled={rebuilding}
            onClick={handleIndexMemory}
          >
            {rebuilding ? "Indexing…" : "Index memory"}
          </button>
          {onInspectMemory && (
            <button className="btn ghost sm" type="button" onClick={onInspectMemory}>
              Memory
            </button>
          )}
          {onRequestDelete && (
            <button
              className="btn ghost sm"
              type="button"
              title="Delete chat"
              style={{ color: "var(--err)" }}
              onClick={() =>
                onRequestDelete({
                  type: "conversation",
                  id: activeConversation.id,
                  title: activeConversation.title
                })
              }
            >
              <TrashIcon size={14} />
            </button>
          )}
        </div>
      </div>

      <div className="cgpt-messages-scroll">
        <div className="cgpt-thread">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`gpt-turn ${msg.role === "user" ? "user" : "assistant"}`}
            >
              {msg.role === "assistant" && (
                <div className={`gpt-avatar ${msg.provider === "groq" ? "groq" : "gemini"}`}>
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
                </div>
              </div>
            </div>
          ))}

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
          <div ref={endRef} />
        </div>
      </div>

      <div className="cgpt-bottom-dock">
        {composer}
        <div className="cgpt-bottom-note">
          Provider-independent gateway · Persistent memory stays in PostgreSQL
        </div>
      </div>
    </div>
  );
}
