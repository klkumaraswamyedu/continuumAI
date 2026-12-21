import { FormEvent, useEffect, useState } from "react";
import { apiRequest, getStoredToken, setStoredToken } from "./api";
import LandingPage from "./LandingPage";
import OverviewCharts from "./OverviewCharts";
import ChatPlayground from "./ChatPlayground";

type View = "landing" | "auth";
type Tab = "overview" | "projects" | "api-keys" | "providers" | "memory";
type NoticeType = "info" | "warning" | "error" | "success";

interface NoticeState {
  type: NoticeType;
  message: string;
}

interface UsageResponse {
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

interface ProviderHealth {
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

interface Project {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
}

interface Conversation {
  id: string;
  title: string;
  status: string;
  version: number;
}

interface ConversationMessage {
  id: string;
  sequence: number;
  role: string;
  content: string;
  provider: string | null;
  model: string | null;
}

interface ApiKeyItem {
  id: string;
  name: string;
  prefix: string;
  projectId: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

interface MemoryData {
  sessionState: { activeTask: string; summary: string; version: number } | null;
  activeFacts: Array<{ id: string; key: string; value: string }>;
  supersededFacts: Array<{ id: string; key: string; value: string }>;
  chunks: Array<{ id: string; topic: string; content: string; startSequence: number; endSequence: number }>;
}

const TAB_META: Record<Tab, { title: string; subtitle: string; about: string }> = {
  overview: {
    title: "Overview",
    subtitle: "Gateway health, token consumption, latency, and recent LLM executions.",
    about:
      "This page summarizes every request routed through your Continuum AI gateway across Gemini and Groq, including failover counts and estimated costs."
  },
  projects: {
    title: "Projects & Conversations",
    subtitle: "Create workspace projects, manage conversations, and inspect persisted messages.",
    about:
      "Conversations belong to a project and are stored in PostgreSQL—not inside an LLM provider. That allows Gemini and Groq to continue the same conversation seamlessly."
  },
  memory: {
    title: "Memory Inspector",
    subtitle: "Inspect versioned facts, embedded conversation chunks, and hybrid RAG retrieval.",
    about:
      "Rebuild memory to chunk conversation history, extract structured decisions (active vs. superseded), and test what context is injected into future LLM requests."
  },
  "api-keys": {
    title: "API Keys",
    subtitle: "Generate, scope, and revoke hashed keys used by external client applications.",
    about:
      "Client apps authenticate to POST /api/v1/chat/completions using the x-api-key header. Only SHA-256 hashes are saved in PostgreSQL; raw keys are displayed once."
  },
  providers: {
    title: "Providers & Health",
    subtitle: "Monitor configured LLM adapters, available models, and circuit breaker state.",
    about:
      "Providers become active when their API keys are set in apps/api/.env and the API server is restarted. Circuit breakers protect traffic by temporarily skipping failing providers."
  }
};

function Notice({ type, message }: NoticeState) {
  const icon =
    type === "warning" ? "⚠" : type === "error" ? "!" : type === "success" ? "✓" : "i";
  return (
    <div className={`notice ${type}`} role={type === "error" ? "alert" : "status"}>
      <span className="notice-icon">{icon}</span>
      <span>{message}</span>
    </div>
  );
}

export default function App() {
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [view, setView] = useState<View>("landing");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [tab, setTab] = useState<Tab>("overview");
  const [notice, setNotice] = useState<NoticeState | null>(null);

  // Auth form state
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Dashboard data state
  const [usage, setUsage] = useState<UsageResponse | null>(null);
  const [providers, setProviders] = useState<ProviderHealth[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConversationId, setSelectedConversationId] = useState<string>("");
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [apiKeys, setApiKeys] = useState<ApiKeyItem[]>([]);
  const [createdKeySecret, setCreatedKeySecret] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [memory, setMemory] = useState<MemoryData | null>(null);
  const [retrieveQuery, setRetrieveQuery] = useState("");
  const [retrieveResult, setRetrieveResult] = useState<string | null>(null);

  // Creation forms + field warnings
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectDesc, setNewProjectDesc] = useState("");
  const [newConvTitle, setNewConvTitle] = useState("");
  const [newKeyName, setNewKeyName] = useState("");
  const [keyScopeProjectId, setKeyScopeProjectId] = useState("");

  const openAuth = (mode: "login" | "register") => {
    setNotice(null);
    setAuthMode(mode);
    setView("auth");
  };

  const switchTab = (next: Tab) => {
    setTab(next);
    setNotice(null);
    setConfirmRevokeId(null);
  };

  const loadDashboard = async () => {
    setNotice(null);
    try {
      const [usageRes, healthRes, projectList, keyList] = await Promise.all([
        apiRequest<UsageResponse>("/api/v1/usage"),
        apiRequest<{ providers: ProviderHealth[] }>("/api/v1/providers/health"),
        apiRequest<Project[]>("/api/v1/projects"),
        apiRequest<ApiKeyItem[]>("/api/v1/api-keys")
      ]);
      setUsage(usageRes);
      setProviders(healthRes.providers);
      setProjects(projectList);
      setApiKeys(keyList);
      if (projectList.length > 0 && !selectedProjectId) {
        setSelectedProjectId(projectList[0]!.id);
      }
    } catch (err) {
      setNotice({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to load dashboard data."
      });
    }
  };

  useEffect(() => {
    if (token) {
      void loadDashboard();
    }
  }, [token]);

  useEffect(() => {
    if (!token || !selectedProjectId) {
      setConversations([]);
      setSelectedConversationId("");
      return;
    }
    apiRequest<Conversation[]>(`/api/v1/projects/${selectedProjectId}/conversations`)
      .then((list) => {
        setConversations(list);
        if (list.length > 0 && !list.some((c) => c.id === selectedConversationId)) {
          setSelectedConversationId(list[0]!.id);
        }
      })
      .catch((err) =>
        setNotice({
          type: "error",
          message: err instanceof Error ? err.message : "Failed to load conversations."
        })
      );
  }, [token, selectedProjectId]);

  useEffect(() => {
    if (!token || !selectedConversationId) {
      setMessages([]);
      return;
    }
    apiRequest<{ messages: ConversationMessage[] }>(
      `/api/v1/conversations/${selectedConversationId}/messages`
    )
      .then((res) => setMessages(res.messages))
      .catch(() => setMessages([]));
  }, [token, selectedConversationId]);

  const handleAuth = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);

    if (authMode === "register" && !name.trim()) {
      setNotice({ type: "warning", message: "Please enter your full name to create an account." });
      return;
    }
    if (!email.trim()) {
      setNotice({ type: "warning", message: "Please enter your email address." });
      return;
    }
    if (authMode === "register" && password.length < 10) {
      setNotice({
        type: "warning",
        message: "Password must be at least 10 characters long for account security."
      });
      return;
    }
    if (!password) {
      setNotice({ type: "warning", message: "Please enter your password." });
      return;
    }

    setSubmitting(true);
    try {
      if (authMode === "register") {
        await apiRequest("/api/v1/auth/register", {
          method: "POST",
          body: JSON.stringify({ name: name.trim(), email: email.trim(), password })
        });
      }
      const login = await apiRequest<{ token: string }>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), password })
      });
      setStoredToken(login.token);
      setToken(login.token);
    } catch (err) {
      setNotice({
        type: "error",
        message: err instanceof Error ? err.message : "Authentication failed."
      });
    } finally {
      setSubmitting(false);
    }
  };

  const logout = () => {
    setStoredToken(null);
    setToken(null);
    setUsage(null);
    setNotice(null);
    setView("landing");
  };

  const createProject = async (e: FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) {
      setNotice({
        type: "warning",
        message: "Please enter a project name before creating a project (e.g. Support Bot)."
      });
      return;
    }
    setNotice(null);
    try {
      const res = await apiRequest<{ project: Project }>("/api/v1/projects", {
        method: "POST",
        body: JSON.stringify({
          name: newProjectName.trim(),
          ...(newProjectDesc.trim() ? { description: newProjectDesc.trim() } : {})
        })
      });
      setNewProjectName("");
      setNewProjectDesc("");
      setSelectedProjectId(res.project.id);
      await loadDashboard();
      setNotice({ type: "success", message: `Project "${res.project.name}" created.` });
    } catch (err) {
      setNotice({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to create project."
      });
    }
  };

  const createConversation = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId) {
      setNotice({ type: "warning", message: "Select or create a project first." });
      return;
    }
    if (!newConvTitle.trim()) {
      setNotice({
        type: "warning",
        message: "Please enter a conversation title before adding one."
      });
      return;
    }
    setNotice(null);
    try {
      const res = await apiRequest<{ conversation: Conversation }>(
        `/api/v1/projects/${selectedProjectId}/conversations`,
        {
          method: "POST",
          body: JSON.stringify({ title: newConvTitle.trim() })
        }
      );
      setNewConvTitle("");
      const list = await apiRequest<Conversation[]>(
        `/api/v1/projects/${selectedProjectId}/conversations`
      );
      setConversations(list);
      setSelectedConversationId(res.conversation.id);
      setNotice({ type: "success", message: `Conversation "${res.conversation.title}" created.` });
    } catch (err) {
      setNotice({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to create conversation."
      });
    }
  };

  const createApiKey = async (e: FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) {
      setNotice({
        type: "warning",
        message:
          "Please enter a descriptive name for your API key before generating (e.g. Local Dev or Production App)."
      });
      return;
    }
    setNotice(null);
    setCopiedKey(false);
    try {
      const res = await apiRequest<{ apiKey: string }>("/api/v1/api-keys", {
        method: "POST",
        body: JSON.stringify({
          name: newKeyName.trim(),
          ...(keyScopeProjectId ? { projectId: keyScopeProjectId } : {})
        })
      });
      setCreatedKeySecret(res.apiKey);
      setNewKeyName("");
      await loadDashboard();
      setNotice({
        type: "success",
        message: "API key generated. Copy it now—you will not be able to view it again."
      });
    } catch (err) {
      setNotice({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to create API key."
      });
    }
  };

  const copySecretKey = async () => {
    if (!createdKeySecret) return;
    try {
      await navigator.clipboard.writeText(createdKeySecret);
      setCopiedKey(true);
    } catch {
      setNotice({
        type: "warning",
        message: "Could not copy automatically. Please select and copy the key manually."
      });
    }
  };

  const revokeApiKey = async (id: string) => {
    setNotice(null);
    try {
      await apiRequest(`/api/v1/api-keys/${id}`, { method: "DELETE" });
      setConfirmRevokeId(null);
      await loadDashboard();
      setNotice({ type: "success", message: "API key revoked. Requests using it will now return 401." });
    } catch (err) {
      setNotice({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to revoke API key."
      });
    }
  };

  const loadMemory = async () => {
    if (!selectedConversationId) {
      setNotice({ type: "warning", message: "Please select a conversation before inspecting memory." });
      return;
    }
    setNotice(null);
    try {
      const data = await apiRequest<MemoryData>(
        `/api/v1/conversations/${selectedConversationId}/memory`
      );
      setMemory(data);
    } catch (err) {
      setNotice({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to load memory."
      });
    }
  };

  const rebuildMemory = async () => {
    if (!selectedConversationId) {
      setNotice({ type: "warning", message: "Please select a conversation before rebuilding memory." });
      return;
    }
    setNotice(null);
    try {
      const result = await apiRequest<{ chunksCreated: number; factsRecorded: number }>(
        `/api/v1/conversations/${selectedConversationId}/rebuild-memory`,
        { method: "POST" }
      );
      await loadMemory();
      setNotice({
        type: "success",
        message: `Memory rebuilt: ${result.chunksCreated} chunk(s) indexed, ${result.factsRecorded} fact(s) extracted.`
      });
    } catch (err) {
      setNotice({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to rebuild memory."
      });
    }
  };

  const runRetrieve = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedConversationId) {
      setNotice({ type: "warning", message: "Select a conversation before running retrieval." });
      return;
    }
    if (!retrieveQuery.trim()) {
      setNotice({
        type: "warning",
        message: "Enter a query (for example: 'What database did we choose?') to test hybrid RAG retrieval."
      });
      return;
    }
    setNotice(null);
    try {
      const data = await apiRequest<{ formattedContext: string }>(
        `/api/v1/conversations/${selectedConversationId}/retrieve`,
        {
          method: "POST",
          body: JSON.stringify({ query: retrieveQuery.trim(), topK: 5 })
        }
      );
      setRetrieveResult(data.formattedContext || "No matching memory found. Try rebuilding memory first.");
    } catch (err) {
      setNotice({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to retrieve memory."
      });
    }
  };

  const configuredCount = providers.filter((p) => p.configured).length;
  const projectNameById = new Map(projects.map((p) => [p.id, p.name]));

  // Unauthenticated views
  if (!token) {
    if (view === "landing") {
      return (
        <LandingPage
          onLogin={() => openAuth("login")}
          onRegister={() => openAuth("register")}
        />
      );
    }

    return (
      <div className="auth-wrap">
        <div className="auth-card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <button className="brand" type="button" onClick={() => setView("landing")}>
              <span className="brand-mark">C</span>
              <span>
                Continuum <span className="brand-suffix">AI</span>
              </span>
            </button>
            <button className="btn ghost sm" type="button" onClick={() => setView("landing")}>
              ← Back to home
            </button>
          </div>

          <h1>{authMode === "login" ? "Sign in to Console" : "Create developer account"}</h1>
          <p className="subtitle">
            {authMode === "login"
              ? "Manage projects, API keys, Gemini/Groq routing, usage, and memory."
              : "Set up your workspace to access the unified LLM gateway."}
          </p>

          {notice && (
            <div style={{ marginBottom: 14 }}>
              <Notice {...notice} />
            </div>
          )}

          <form className="stack-sm" onSubmit={handleAuth} noValidate>
            {authMode === "register" && (
              <div>
                <label className="field-label" htmlFor="auth-name">
                  Full name
                </label>
                <input
                  id="auth-name"
                  className="input"
                  placeholder="Alex Developer"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            )}
            <div>
              <label className="field-label" htmlFor="auth-email">
                Email address
              </label>
              <input
                id="auth-email"
                className="input"
                type="email"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="auth-password">
                Password
              </label>
              <input
                id="auth-password"
                className="input"
                type="password"
                placeholder="Minimum 10 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {authMode === "register" && (
                <div className="field-hint">Stored securely using bcrypt hashing (cost 12).</div>
              )}
            </div>
            <button className="btn lg" type="submit" disabled={submitting} style={{ marginTop: 6 }}>
              {submitting
                ? "Please wait…"
                : authMode === "login"
                  ? "Sign in"
                  : "Create account"}
            </button>
          </form>

          <p style={{ color: "var(--text-secondary)", fontSize: 13, marginTop: 18, marginBottom: 0 }}>
            {authMode === "login" ? "Don't have an account yet? " : "Already have an account? "}
            <button
              className="btn ghost sm"
              type="button"
              style={{ color: "var(--accent)", padding: "2px 6px" }}
              onClick={() => {
                setNotice(null);
                setAuthMode(authMode === "login" ? "register" : "login");
              }}
            >
              {authMode === "login" ? "Create account" : "Sign in"}
            </button>
          </p>
        </div>
      </div>
    );
  }

  const totalRequests = usage?.summary.totalRequests ?? 0;
  const failedRequests = usage?.summary.failedRequests ?? 0;
  const successRate =
    totalRequests > 0 ? `${(((totalRequests - failedRequests) / totalRequests) * 100).toFixed(1)}%` : "—";

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand">
            <span className="brand-mark">C</span>
            <span>
              Continuum <span className="brand-suffix">AI</span>
            </span>
          </div>
          <div className="sidebar-sub">LLM Gateway Console</div>
        </div>

        <div className="nav-section-label">Workspace</div>
        {(
          [
            ["overview", "Overview"],
            ["projects", "Projects & Chats"],
            ["memory", "Memory Inspector"],
            ["api-keys", "API Keys"],
            ["providers", "Providers & Health"]
          ] as Array<[Tab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            className={`nav-btn ${tab === id ? "active" : ""}`}
            onClick={() => switchTab(id)}
          >
            {label}
          </button>
        ))}

        <div className="sidebar-footer">
          <div className="row" style={{ justifyContent: "space-between", padding: "0 6px", fontSize: 12 }}>
            <span style={{ color: "var(--text-muted)" }}>Active providers</span>
            <span className={`badge ${configuredCount > 0 ? "ok" : "warn"}`}>
              {configuredCount} / {providers.length || 2}
            </span>
          </div>
          <button className="btn secondary sm" onClick={logout}>
            Sign out
          </button>
        </div>
      </aside>

      <main className="main">
        <div className="header">
          <div>
            <h1>{TAB_META[tab].title}</h1>
            <p>{TAB_META[tab].subtitle}</p>
          </div>
          <button className="btn secondary sm" onClick={loadDashboard}>
            Refresh
          </button>
        </div>

        <div className="stack">
          <Notice type="info" message={TAB_META[tab].about} />
          {notice && <Notice {...notice} />}

          {tab === "overview" && (
            <>
              {providers.length > 0 && configuredCount === 0 && (
                <Notice
                  type="warning"
                  message="No LLM providers are configured yet. Go to Providers & Health to see how to add GEMINI_API_KEY and GROQ_API_KEY in apps/api/.env."
                />
              )}

              <div className="grid">
                <div className="card">
                  <div className="metric-label">Total Requests</div>
                  <div className="metric">{totalRequests}</div>
                  <div className="metric-caption">All gateway completions</div>
                </div>
                <div className="card">
                  <div className="metric-label">Success Rate</div>
                  <div className="metric">{successRate}</div>
                  <div className="metric-caption">{failedRequests} failed request(s)</div>
                </div>
                <div className="card">
                  <div className="metric-label">Fallback Events</div>
                  <div className="metric">{usage?.summary.fallbackEvents ?? 0}</div>
                  <div className="metric-caption">Auto-switched providers</div>
                </div>
                <div className="card">
                  <div className="metric-label">Avg Latency</div>
                  <div className="metric">{usage?.summary.averageLatencyMs ?? 0}ms</div>
                  <div className="metric-caption">End-to-end provider call</div>
                </div>
                <div className="card">
                  <div className="metric-label">Total Tokens</div>
                  <div className="metric">{usage?.summary.totalTokens ?? 0}</div>
                  <div className="metric-caption">
                    {usage?.summary.inputTokens ?? 0} in · {usage?.summary.outputTokens ?? 0} out
                  </div>
                </div>
                <div className="card">
                  <div className="metric-label">Estimated Cost</div>
                  <div className="metric">${(usage?.summary.estimatedCostUsd ?? 0).toFixed(4)}</div>
                  <div className="metric-caption">Approximate list pricing</div>
                </div>
              </div>

              <OverviewCharts
                recentRequests={usage?.recentRequests ?? []}
                byProvider={usage?.byProvider ?? []}
                totalRequests={totalRequests}
                failedRequests={failedRequests}
              />

              <ChatPlayground
                projects={projects}
                selectedProjectId={selectedProjectId}
                onSelectProject={setSelectedProjectId}
                conversations={conversations}
                selectedConversationId={selectedConversationId}
                onSelectConversation={setSelectedConversationId}
                onAfterMessage={() => {
                  void loadDashboard();
                }}
                onWarn={(msg) => setNotice({ type: "warning", message: msg })}
                onError={(msg) => setNotice({ type: "error", message: msg })}
                onSuccess={(msg) => setNotice({ type: "success", message: msg })}
              />

              <div className="card">
                <h3>Recent Requests</h3>
                <p className="card-subtitle">
                  Latest LLM calls executed through <code>POST /api/v1/chat/completions</code>.
                </p>
                {usage && usage.recentRequests.length > 0 ? (
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Provider</th>
                        <th>Model</th>
                        <th>Status</th>
                        <th>Latency</th>
                        <th>Attempts</th>
                        <th>Fallback</th>
                        <th>Error</th>
                      </tr>
                    </thead>
                    <tbody>
                      {usage.recentRequests.map((req) => (
                        <tr key={req.id}>
                          <td>{req.provider ?? "—"}</td>
                          <td>
                            <code>{req.model ?? "—"}</code>
                          </td>
                          <td>
                            <span className={`badge ${req.status === "succeeded" ? "ok" : "err"}`}>
                              {req.status}
                            </span>
                          </td>
                          <td>{req.latencyMs}ms</td>
                          <td>{req.attemptCount}</td>
                          <td>
                            <span className={`badge ${req.fallbackUsed ? "warn" : "info"}`}>
                              {req.fallbackUsed ? "Yes" : "No"}
                            </span>
                          </td>
                          <td style={{ fontSize: 12, color: "var(--text-muted)" }}>
                            {req.errorCode ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="empty-state">
                    No requests recorded yet. Create a project, start a conversation, generate an API
                    key, and send your first completion using the command below.
                  </div>
                )}
              </div>

              <div className="card stack-sm">
                <h3>Quick Start — Send a Unified Request</h3>
                <p className="card-subtitle" style={{ marginBottom: 4 }}>
                  Replace <code>cont_YOUR_KEY</code> with a key from the API Keys tab.
                </p>
                <pre className="code-block">
                  <code>{`curl -X POST http://localhost:3000/api/v1/chat/completions \\
  -H "content-type: application/json" \\
  -H "x-api-key: cont_YOUR_KEY" \\
  -d '{"conversationId":"${selectedConversationId || "YOUR_CONVERSATION_ID"}","message":"Hello Continuum!"}'`}</code>
                </pre>
              </div>
            </>
          )}

          {tab === "projects" && (
            <>
              <div className="card">
                <h3>Create Project</h3>
                <p className="card-subtitle">
                  A project groups related conversations and optionally scopes API keys.
                </p>
                <form className="row" onSubmit={createProject} style={{ flexWrap: "wrap" }}>
                  <input
                    className="input"
                    style={{ flex: "1 1 220px" }}
                    placeholder="Project name (required, e.g. Customer Support Bot)"
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                  />
                  <input
                    className="input"
                    style={{ flex: "1 1 260px" }}
                    placeholder="Short description (optional)"
                    value={newProjectDesc}
                    onChange={(e) => setNewProjectDesc(e.target.value)}
                  />
                  <button className="btn" type="submit">
                    Create project
                  </button>
                </form>
              </div>

              <div className="card">
                <h3>Your Projects ({projects.length})</h3>
                <p className="card-subtitle">Select a project to view or create its conversations.</p>
                {projects.length > 0 ? (
                  <div className="row" style={{ flexWrap: "wrap" }}>
                    {projects.map((p) => (
                      <button
                        key={p.id}
                        className={`btn sm ${selectedProjectId === p.id ? "" : "secondary"}`}
                        onClick={() => setSelectedProjectId(p.id)}
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="empty-state">No projects created yet. Add your first project above.</div>
                )}
              </div>

              {selectedProjectId && (
                <div className="card stack-sm">
                  <div>
                    <h3>Conversations in {projectNameById.get(selectedProjectId) ?? "Project"}</h3>
                    <p className="card-subtitle">
                      Each conversation keeps an optimistic lock version (<code>v1</code>, <code>v2</code>…)
                      to prevent concurrent message corruption.
                    </p>
                  </div>
                  <form className="row" onSubmit={createConversation}>
                    <input
                      className="input"
                      placeholder="New conversation title (e.g. Architecture Q&A)"
                      value={newConvTitle}
                      onChange={(e) => setNewConvTitle(e.target.value)}
                    />
                    <button className="btn" type="submit">
                      Add conversation
                    </button>
                  </form>
                  {conversations.length > 0 ? (
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Title</th>
                          <th>Status</th>
                          <th>Version</th>
                          <th>Conversation ID</th>
                        </tr>
                      </thead>
                      <tbody>
                        {conversations.map((c) => (
                          <tr
                            key={c.id}
                            style={{
                              cursor: "pointer",
                              background: selectedConversationId === c.id ? "var(--accent-soft)" : undefined
                            }}
                            onClick={() => setSelectedConversationId(c.id)}
                          >
                            <td>
                              <strong>{c.title}</strong>
                            </td>
                            <td>
                              <span className="badge ok">{c.status}</span>
                            </td>
                            <td>v{c.version}</td>
                            <td>
                              <code style={{ fontSize: 12, color: "var(--text-secondary)" }}>{c.id}</code>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <div className="empty-state">No conversations in this project yet.</div>
                  )}
                </div>
              )}

              {selectedConversationId && (
                <div className="card stack-sm">
                  <div>
                    <h3>Message History ({messages.length})</h3>
                    <p className="card-subtitle">
                      Ordered messages persisted in PostgreSQL with exact provider and model attribution.
                    </p>
                  </div>
                  {messages.length === 0 ? (
                    <div className="empty-state">
                      No messages yet. Send a POST request to <code>/api/v1/chat/completions</code> with{" "}
                      <code>conversationId: "{selectedConversationId}"</code>.
                    </div>
                  ) : (
                    messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`msg-bubble ${msg.role === "assistant" ? "assistant" : ""}`}
                      >
                        <div className="row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
                          <strong
                            style={{
                              fontSize: 11.5,
                              textTransform: "uppercase",
                              color: "var(--text-secondary)"
                            }}
                          >
                            #{msg.sequence} · {msg.role}
                          </strong>
                          {msg.provider && (
                            <span className="badge info">
                              {msg.provider}
                              {msg.model ? ` · ${msg.model}` : ""}
                            </span>
                          )}
                        </div>
                        <div style={{ whiteSpace: "pre-wrap" }}>{msg.content}</div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          )}

          {tab === "memory" && (
            <>
              <div className="card stack-sm">
                <h3>Select Conversation</h3>
                <p className="card-subtitle">
                  Choose a conversation to inspect stored memory or re-index messages into chunks and facts.
                </p>
                <div className="row" style={{ flexWrap: "wrap" }}>
                  <select
                    className="input"
                    style={{ flex: "1 1 260px" }}
                    value={selectedConversationId}
                    onChange={(e) => setSelectedConversationId(e.target.value)}
                  >
                    <option value="">Select conversation…</option>
                    {conversations.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                  <button className="btn secondary" onClick={loadMemory}>
                    Inspect memory
                  </button>
                  <button className="btn" onClick={rebuildMemory}>
                    Rebuild memory
                  </button>
                </div>
                {conversations.length === 0 && (
                  <Notice
                    type="warning"
                    message="No conversations found for the selected project. Create one in Projects & Chats first."
                  />
                )}
              </div>

              <div className="card stack-sm">
                <h3>Test Hybrid RAG Retrieval</h3>
                <p className="card-subtitle">
                  Combines cosine embedding similarity (65%), keyword overlap (35%), and recency boost.
                </p>
                <form className="row" onSubmit={runRetrieve}>
                  <input
                    className="input"
                    placeholder="Ask a question (e.g. What database did we decide to use?)"
                    value={retrieveQuery}
                    onChange={(e) => setRetrieveQuery(e.target.value)}
                  />
                  <button className="btn" type="submit">
                    Retrieve context
                  </button>
                </form>
                {retrieveResult && <pre className="code-light" style={{ whiteSpace: "pre-wrap" }}>{retrieveResult}</pre>}
              </div>

              {memory && (
                <div className="grid-2">
                  <div className="card stack-sm">
                    <h3>Active Decisions ({memory.activeFacts.length})</h3>
                    <p className="card-subtitle">Current facts injected into model context.</p>
                    {memory.activeFacts.length === 0 ? (
                      <div className="empty-state">No active facts extracted yet.</div>
                    ) : (
                      <ul style={{ margin: 0, paddingLeft: 18 }}>
                        {memory.activeFacts.map((f) => (
                          <li key={f.id}>
                            <strong>{f.key}</strong>: {f.value}
                          </li>
                        ))}
                      </ul>
                    )}
                    <h3 style={{ marginTop: 10 }}>Superseded History ({memory.supersededFacts.length})</h3>
                    {memory.supersededFacts.length === 0 ? (
                      <div style={{ color: "var(--text-muted)", fontSize: 13 }}>No superseded facts.</div>
                    ) : (
                      <ul style={{ margin: 0, paddingLeft: 18, color: "var(--text-secondary)" }}>
                        {memory.supersededFacts.map((f) => (
                          <li key={f.id}>
                            <strong>{f.key}</strong>: {f.value}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="card stack-sm">
                    <h3>Indexed Chunks ({memory.chunks.length})</h3>
                    <p className="card-subtitle">Message windows embedded for semantic retrieval.</p>
                    {memory.chunks.length === 0 ? (
                      <div className="empty-state">No chunks indexed yet. Click Rebuild memory above.</div>
                    ) : (
                      memory.chunks.map((chunk) => (
                        <div key={chunk.id} className="msg-bubble">
                          <span className="badge warn">{chunk.topic}</span>{" "}
                          <span style={{ color: "var(--text-muted)", fontSize: 12 }}>
                            messages #{chunk.startSequence}–{chunk.endSequence}
                          </span>
                          <div style={{ marginTop: 6, whiteSpace: "pre-wrap" }}>{chunk.content}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {tab === "api-keys" && (
            <>
              <div className="card stack-sm">
                <h3>Generate New API Key</h3>
                <p className="card-subtitle">
                  Give every key a clear label so you know which app or environment uses it.
                </p>
                <form className="row" onSubmit={createApiKey} style={{ flexWrap: "wrap" }}>
                  <input
                    className="input"
                    style={{ flex: "1 1 240px" }}
                    placeholder="Key name (required, e.g. Local Dev App)"
                    value={newKeyName}
                    onChange={(e) => setNewKeyName(e.target.value)}
                  />
                  <select
                    className="input"
                    style={{ flex: "0 1 220px" }}
                    value={keyScopeProjectId}
                    onChange={(e) => setKeyScopeProjectId(e.target.value)}
                  >
                    <option value="">Scope: All my projects</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        Project: {p.name}
                      </option>
                    ))}
                  </select>
                  <button className="btn" type="submit">
                    Generate key
                  </button>
                </form>

                {createdKeySecret && (
                  <div className="stack-sm" style={{ marginTop: 6 }}>
                    <Notice
                      type="warning"
                      message="Caution: Copy and store this key now. For security, Continuum only stores its SHA-256 hash and will never display it again."
                    />
                    <div className="row code-light" style={{ justifyContent: "space-between" }}>
                      <code style={{ wordBreak: "break-all" }}>{createdKeySecret}</code>
                      <button className="btn secondary sm" type="button" onClick={copySecretKey}>
                        {copiedKey ? "Copied!" : "Copy"}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="card">
                <h3>Existing API Keys ({apiKeys.length})</h3>
                <p className="card-subtitle">Revoking a key immediately blocks all requests using it.</p>
                {apiKeys.length > 0 ? (
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Prefix</th>
                        <th>Scope</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {apiKeys.map((k) => (
                        <tr key={k.id}>
                          <td>
                            <strong>{k.name}</strong>
                          </td>
                          <td>
                            <code>{k.prefix}…</code>
                          </td>
                          <td style={{ color: "var(--text-secondary)", fontSize: 13 }}>
                            {k.projectId ? projectNameById.get(k.projectId) ?? "Scoped project" : "All projects"}
                          </td>
                          <td>
                            <span className={`badge ${k.revokedAt ? "err" : "ok"}`}>
                              {k.revokedAt ? "Revoked" : "Active"}
                            </span>
                          </td>
                          <td>
                            {!k.revokedAt &&
                              (confirmRevokeId === k.id ? (
                                <div className="row" style={{ gap: 6 }}>
                                  <button className="btn danger sm" onClick={() => revokeApiKey(k.id)}>
                                    Confirm revoke
                                  </button>
                                  <button
                                    className="btn secondary sm"
                                    onClick={() => setConfirmRevokeId(null)}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  className="btn danger sm"
                                  onClick={() => setConfirmRevokeId(k.id)}
                                >
                                  Revoke
                                </button>
                              ))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="empty-state">No API keys yet. Generate one above to connect your app.</div>
                )}
              </div>
            </>
          )}

          {tab === "providers" && (
            <>
              {configuredCount < providers.length && (
                <div className="card stack-sm">
                  <Notice
                    type="warning"
                    message="One or more providers are not configured. Make sure you place your API keys in apps/api/.env (NOT .env.example) using the exact variable names below, then restart npm run dev in apps/api."
                  />
                  <pre className="code-block">
                    <code>{`# File: apps/api/.env
GEMINI_API_KEY="your-gemini-api-key"
GEMINI_DEFAULT_MODEL="gemini-2.5-flash"

GROQ_API_KEY="your-groq-api-key"
GROQ_DEFAULT_MODEL="llama-3.3-70b-versatile"`}</code>
                  </pre>
                </div>
              )}

              <div className="grid-2">
                {providers.map((p) => (
                  <div className="card stack-sm" key={p.id}>
                    <div className="row" style={{ justifyContent: "space-between" }}>
                      <div>
                        <h3 style={{ margin: 0 }}>{p.displayName}</h3>
                        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                          Provider ID: <code>{p.id}</code>
                        </span>
                      </div>
                      <span className={`badge ${p.healthy ? "ok" : p.configured ? "warn" : "err"}`}>
                        {p.healthy ? "Configured & Healthy" : p.configured ? p.circuit.state : "Not configured"}
                      </span>
                    </div>

                    <div>
                      <div className="kv-row">
                        <span className="kv-label">Default model</span>
                        <code>{p.defaultModel}</code>
                      </div>
                      <div className="kv-row">
                        <span className="kv-label">Env variable</span>
                        <code>{p.id === "gemini" ? "GEMINI_API_KEY" : "GROQ_API_KEY"}</code>
                      </div>
                      <div className="kv-row">
                        <span className="kv-label">Circuit state</span>
                        <strong>{p.circuit.state}</strong>
                      </div>
                      <div className="kv-row">
                        <span className="kv-label">Successes / Failures</span>
                        <span>
                          {p.circuit.totalSuccesses} / {p.circuit.totalFailures}
                        </span>
                      </div>
                    </div>

                    {p.models && p.models.length > 0 && (
                      <div>
                        <div className="field-label" style={{ marginBottom: 6 }}>
                          Supported models
                        </div>
                        <div className="model-chips">
                          {p.models.map((m) => (
                            <span className="model-chip" key={m.id}>
                              {m.id}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
