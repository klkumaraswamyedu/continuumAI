import { FormEvent, type ReactNode, useEffect, useState } from "react";
import { apiRequest, getStoredToken, setStoredToken } from "./api";
import LandingPage from "./LandingPage";
import OverviewCharts from "./OverviewCharts";
import ProjectsSidebar from "./components/ProjectsSidebar";
import ChatWorkspace from "./components/ChatWorkspace";
import MemoryInspector from "./components/MemoryInspector";
import DeleteConfirmModal from "./components/DeleteConfirmModal";
import Notice from "./components/Notice";
import {
  ActivityIcon,
  BrainIcon,
  FolderIcon,
  GridIcon,
  KeyIcon,
  LogoutIcon,
  TrashIcon
} from "./components/Icons";
import type {
  ApiKeyItem,
  Conversation,
  DeleteTarget,
  MemoryData,
  NoticeState,
  Project,
  ProviderHealth,
  RetrieveResponse,
  Tab,
  UsageResponse,
  View
} from "./types";

const TAB_META: Record<Tab, { title: string; subtitle: string; tip: string }> = {
  projects: {
    title: "Projects & Chats",
    subtitle: "Organize projects, browse recents, chat across providers, or delete with memory control.",
    tip: "Manage project folders, chats, and live multi-provider conversations"
  },
  overview: {
    title: "Overview",
    subtitle: "At-a-glance gateway health, latency trends, provider split, and recent activity.",
    tip: "View real-time usage, success rate, latency graphs, and costs"
  },
  memory: {
    title: "Memory Inspector",
    subtitle: "Inspect extracted facts, indexed chunks, and test hybrid RAG recall.",
    tip: "Inspect persistent facts and test cross-provider memory retrieval"
  },
  "api-keys": {
    title: "API Keys",
    subtitle: "Generate, scope, revoke, or permanently delete API keys for client apps.",
    tip: "Create, revoke, or delete hashed API keys for external applications"
  },
  providers: {
    title: "Providers & Health",
    subtitle: "Monitor configured LLM adapters, models, and circuit breaker state.",
    tip: "Check provider configuration, supported models, and circuit health"
  }
};

export default function App() {
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [view, setView] = useState<View>("landing");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [tab, setTab] = useState<Tab>("projects");
  const [notice, setNotice] = useState<(NoticeState & { id: number }) | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Auth form
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Core data
  const [usage, setUsage] = useState<UsageResponse | null>(null);
  const [providers, setProviders] = useState<ProviderHealth[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [allConversations, setAllConversations] = useState<Conversation[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [selectedConversationId, setSelectedConversationId] = useState<string>("");
  const [apiKeys, setApiKeys] = useState<ApiKeyItem[]>([]);
  const [createdKeySecret, setCreatedKeySecret] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [confirmKeyAction, setConfirmKeyAction] = useState<{
    id: string;
    mode: "revoke" | "delete";
  } | null>(null);

  // Memory state
  const [memory, setMemory] = useState<MemoryData | null>(null);
  const [retrieveQuery, setRetrieveQuery] = useState("");
  const [retrieveData, setRetrieveData] = useState<RetrieveResponse | null>(null);

  // API key form
  const [newKeyName, setNewKeyName] = useState("");
  const [keyScopeProjectId, setKeyScopeProjectId] = useState("");

  // Delete confirmation modal (projects/chats)
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  const showNotice = (type: NoticeState["type"], message: string) => {
    setNotice({ type, message, id: Date.now() });
  };

  const openAuth = (mode: "login" | "register") => {
    setNotice(null);
    setAuthMode(mode);
    setView("auth");
  };

  const switchTab = (next: Tab) => {
    setTab(next);
    setConfirmKeyAction(null);
    setSidebarOpen(false);
  };

  const loadDashboard = async () => {
    try {
      const [usageRes, healthRes, projectList, convListRes, keyList] = await Promise.all([
        apiRequest<UsageResponse>("/api/v1/usage"),
        apiRequest<{ providers: ProviderHealth[] }>("/api/v1/providers/health"),
        apiRequest<Project[]>("/api/v1/projects"),
        apiRequest<{ conversations: Conversation[] }>("/api/v1/conversations"),
        apiRequest<ApiKeyItem[]>("/api/v1/api-keys")
      ]);
      setUsage(usageRes);
      setProviders(healthRes.providers);
      setProjects(projectList);
      setAllConversations(convListRes.conversations);
      setApiKeys(keyList);

      if (projectList.length > 0 && !projectList.some((p) => p.id === selectedProjectId)) {
        setSelectedProjectId(projectList[0]!.id);
      }
      if (
        convListRes.conversations.length > 0 &&
        !convListRes.conversations.some((c) => c.id === selectedConversationId)
      ) {
        setSelectedConversationId(convListRes.conversations[0]!.id);
      } else if (convListRes.conversations.length === 0) {
        setSelectedConversationId("");
      }
    } catch (err) {
      showNotice("error", err instanceof Error ? err.message : "Failed to load dashboard data.");
    }
  };

  useEffect(() => {
    if (token) {
      void loadDashboard();
    }
  }, [token]);

  const handleAuth = async (e: FormEvent) => {
    e.preventDefault();
    if (authMode === "register" && !name.trim()) {
      showNotice("warning", "Please enter your full name to create an account.");
      return;
    }
    if (!email.trim()) {
      showNotice("warning", "Please enter your email address.");
      return;
    }
    if (authMode === "register" && password.length < 10) {
      showNotice("warning", "Password must be at least 10 characters long for security.");
      return;
    }
    if (!password) {
      showNotice("warning", "Please enter your password.");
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
      setNotice(null);
    } catch (err) {
      showNotice("error", err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const logout = () => {
    setStoredToken(null);
    setToken(null);
    setUsage(null);
    setNotice(null);
    setSidebarOpen(false);
    setView("landing");
  };

  const createProject = async (projectName: string) => {
    if (!projectName.trim()) {
      showNotice("warning", "Please enter a project name before adding.");
      return;
    }
    try {
      const res = await apiRequest<{ project: Project }>("/api/v1/projects", {
        method: "POST",
        body: JSON.stringify({ name: projectName.trim() })
      });
      setSelectedProjectId(res.project.id);
      await loadDashboard();
      showNotice("success", `Project "${res.project.name}" created.`);
    } catch (err) {
      showNotice("error", err instanceof Error ? err.message : "Failed to create project.");
    }
  };

  const createConversation = async (projectId: string, title: string) => {
    if (!title.trim()) {
      showNotice("warning", "Please enter a chat title before adding.");
      return;
    }
    try {
      const res = await apiRequest<{ conversation: Conversation }>(
        `/api/v1/projects/${projectId}/conversations`,
        {
          method: "POST",
          body: JSON.stringify({ title: title.trim() })
        }
      );
      setSelectedProjectId(projectId);
      setSelectedConversationId(res.conversation.id);
      await loadDashboard();
      showNotice("success", `Chat "${res.conversation.title}" created.`);
    } catch (err) {
      showNotice("error", err instanceof Error ? err.message : "Failed to create chat.");
    }
  };

  const handleConfirmDelete = async (deleteMemory: boolean) => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const path =
        deleteTarget.type === "project"
          ? `/api/v1/projects/${deleteTarget.id}?deleteMemory=${deleteMemory}`
          : `/api/v1/conversations/${deleteTarget.id}?deleteMemory=${deleteMemory}`;

      await apiRequest(path, { method: "DELETE" });

      if (deleteTarget.type === "conversation" && selectedConversationId === deleteTarget.id) {
        setSelectedConversationId("");
      }
      if (deleteTarget.type === "project" && selectedProjectId === deleteTarget.id) {
        setSelectedProjectId("");
        setSelectedConversationId("");
      }

      const label = deleteTarget.type === "project" ? "Project" : "Conversation";
      const title = deleteTarget.title;
      setDeleteTarget(null);
      await loadDashboard();

      showNotice(
        "success",
        deleteMemory
          ? `${label} "${title}" and its persistent memory were permanently deleted.`
          : `${label} "${title}" was archived. Persistent memory was preserved.`
      );
    } catch (err) {
      showNotice("error", err instanceof Error ? err.message : "Failed to delete item.");
    } finally {
      setDeleting(false);
    }
  };

  const createApiKey = async (e: FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) {
      showNotice(
        "warning",
        "Enter a descriptive name for your API key before generating (for example: Local Dev or Production)."
      );
      return;
    }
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
      showNotice("success", "API key generated. Copy it now—it will not be shown again.");
    } catch (err) {
      showNotice("error", err instanceof Error ? err.message : "Failed to create API key.");
    }
  };

  const copySecretKey = async () => {
    if (!createdKeySecret) return;
    try {
      await navigator.clipboard.writeText(createdKeySecret);
      setCopiedKey(true);
      showNotice("success", "API key copied to clipboard.");
    } catch {
      showNotice("warning", "Copy failed. Please select and copy the key manually.");
    }
  };

  const handleApiKeyAction = async (id: string, mode: "revoke" | "delete") => {
    try {
      const url = mode === "delete" ? `/api/v1/api-keys/${id}?permanent=true` : `/api/v1/api-keys/${id}`;
      await apiRequest(url, { method: "DELETE" });
      setConfirmKeyAction(null);
      await loadDashboard();
      showNotice(
        "success",
        mode === "delete" ? "API key permanently deleted." : "API key revoked."
      );
    } catch (err) {
      showNotice("error", err instanceof Error ? err.message : `Failed to ${mode} API key.`);
    }
  };

  const loadMemory = async (convId?: string) => {
    const targetId = convId ?? selectedConversationId;
    if (!targetId) {
      showNotice("warning", "Please select a conversation first.");
      return;
    }
    try {
      const data = await apiRequest<MemoryData>(`/api/v1/conversations/${targetId}/memory`);
      setMemory(data);
    } catch (err) {
      showNotice("error", err instanceof Error ? err.message : "Failed to load memory.");
    }
  };

  const rebuildMemory = async () => {
    if (!selectedConversationId) {
      showNotice("warning", "Please select a conversation first.");
      return;
    }
    try {
      const result = await apiRequest<{ chunksCreated: number; factsRecorded: number }>(
        `/api/v1/conversations/${selectedConversationId}/rebuild-memory`,
        { method: "POST" }
      );
      await loadMemory(selectedConversationId);
      showNotice(
        "success",
        `Memory indexed: ${result.chunksCreated} chunk(s), ${result.factsRecorded} fact(s).`
      );
    } catch (err) {
      showNotice("error", err instanceof Error ? err.message : "Failed to rebuild memory.");
    }
  };

  const runRetrieve = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedConversationId) {
      showNotice("warning", "Select a conversation before running retrieval.");
      return;
    }
    if (!retrieveQuery.trim()) {
      showNotice("warning", "Enter a query to test hybrid RAG retrieval.");
      return;
    }
    try {
      const data = await apiRequest<RetrieveResponse>(
        `/api/v1/conversations/${selectedConversationId}/retrieve`,
        {
          method: "POST",
          body: JSON.stringify({ query: retrieveQuery.trim(), topK: 5 })
        }
      );
      setRetrieveData(data);
    } catch (err) {
      showNotice("error", err instanceof Error ? err.message : "Failed to retrieve memory.");
    }
  };

  const toastEl = notice && (
    <Notice
      key={notice.id}
      type={notice.type}
      message={notice.message}
      floating
      durationMs={5500}
      onDismiss={() => setNotice(null)}
    />
  );

  if (!token) {
    if (view === "landing") {
      return (
        <>
          <LandingPage onLogin={() => openAuth("login")} onRegister={() => openAuth("register")} />
          {toastEl}
        </>
      );
    }

    return (
      <div className="auth-wrap">
        <div className="auth-card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <button className="brand wordmark-only" type="button" onClick={() => setView("landing")}>
              Continuum <span className="brand-suffix">AI</span>
            </button>
            <button className="btn ghost sm" type="button" onClick={() => setView("landing")}>
              ← Home
            </button>
          </div>

          <h1>{authMode === "login" ? "Sign in to Console" : "Create developer account"}</h1>
          <p className="subtitle">
            {authMode === "login"
              ? "Access your projects, chats, API keys, and memory inspector."
              : "Set up your independent LLM gateway workspace."}
          </p>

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
            {authMode === "login" ? "Need an account? " : "Already have an account? "}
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
        {toastEl}
      </div>
    );
  }

  const configuredCount = providers.filter((p) => p.configured).length;
  const healthyCount = providers.filter((p) => p.healthy).length;
  const projectNameById = new Map(projects.map((p) => [p.id, p.name]));
  const totalRequests = usage?.summary.totalRequests ?? 0;
  const failedRequests = usage?.summary.failedRequests ?? 0;
  const successRate =
    totalRequests > 0 ? `${(((totalRequests - failedRequests) / totalRequests) * 100).toFixed(1)}%` : "—";
  const maxRecentLatency = Math.max(200, ...(usage?.recentRequests ?? []).map((r) => r.latencyMs));

  const activeConversation = allConversations.find((c) => c.id === selectedConversationId);
  const activeProject = projects.find(
    (p) => p.id === (activeConversation?.projectId ?? activeConversation?.project?.id ?? selectedProjectId)
  );

  const navItems: Array<{ id: Tab; label: string; icon: ReactNode }> = [
    { id: "projects", label: "Projects & Chats", icon: <FolderIcon size={15} /> },
    { id: "overview", label: "Overview", icon: <GridIcon size={15} /> },
    { id: "memory", label: "Memory Inspector", icon: <BrainIcon size={15} /> },
    { id: "api-keys", label: "API Keys", icon: <KeyIcon size={15} /> },
    { id: "providers", label: "Providers & Health", icon: <ActivityIcon size={15} /> }
  ];

  return (
    <div className="shell-auto">
      {/* Invisible left-edge hover zone + auto-sliding sidebar */}
      <div
        className={`hover-sidebar-zone ${sidebarOpen ? "open" : ""}`}
        onMouseEnter={() => setSidebarOpen(true)}
        onMouseLeave={() => setSidebarOpen(false)}
      >
        <div className="hover-edge-handle" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>

        <aside className="hover-sidebar">
          <div className="sidebar-brand">
            <div className="brand wordmark-only">
              Continuum <span className="brand-suffix">AI</span>
            </div>
            <div className="sidebar-sub">LLM Gateway Console</div>
          </div>

          <div className="nav-section-label">Workspace</div>
          {navItems.map((item) => (
            <button
              key={item.id}
              className={`nav-btn tip-target ${tab === item.id ? "active" : ""}`}
              data-tip={TAB_META[item.id].tip}
              onClick={() => switchTab(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}

          <div className="sidebar-footer">
            <div className="row" style={{ justifyContent: "space-between", padding: "0 6px", fontSize: 12 }}>
              <span style={{ color: "var(--text-muted)" }}>Providers</span>
              <span className={`badge ${healthyCount > 0 ? "ok" : "warn"}`}>
                {healthyCount} / {providers.length || 2} healthy
              </span>
            </div>
            <button
              className="btn secondary sm tip-target"
              data-tip="Sign out of your Continuum AI session"
              onClick={logout}
              style={{ width: "100%" }}
            >
              <LogoutIcon size={14} />
              Sign out
            </button>
          </div>
        </aside>
      </div>

      {/* Main full-width content */}
      <main className={`main-full ${tab === "projects" ? "is-chat" : ""}`}>
        <div className="header">
          <div className="row" style={{ gap: 14 }}>
            <button
              type="button"
              className="nav-peek-btn tip-target"
              data-tip="Open navigation menu (or move cursor to the left edge)"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle navigation"
            >
              <span />
              <span />
              <span />
            </button>
            <div>
              <h1>{TAB_META[tab].title}</h1>
              <p>{TAB_META[tab].subtitle}</p>
            </div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button
              className="btn secondary sm tip-target"
              data-tip="Reload latest usage, chats, API keys, and provider health"
              onClick={() => void loadDashboard()}
            >
              Refresh
            </button>
            <button
              className="btn ghost sm tip-target"
              data-tip="Sign out of your account"
              onClick={logout}
            >
              <LogoutIcon size={14} />
              Sign out
            </button>
          </div>
        </div>

        <div className="stack">
          {tab === "projects" && (
            <div className="cgpt-workspace">
              <ProjectsSidebar
                projects={projects}
                allConversations={allConversations}
                selectedProjectId={selectedProjectId}
                selectedConversationId={selectedConversationId}
                onSelectProject={setSelectedProjectId}
                onSelectConversation={(chat) => {
                  const projId = chat.projectId ?? chat.project?.id;
                  if (projId) setSelectedProjectId(projId);
                  setSelectedConversationId(chat.id);
                }}
                onCreateProject={createProject}
                onCreateConversation={createConversation}
                onRequestDelete={(target) => setDeleteTarget(target)}
              />

              <ChatWorkspace
                activeProject={activeProject}
                activeConversation={activeConversation}
                onAfterMessage={() => {
                  void loadDashboard();
                }}
                onInspectMemory={() => {
                  switchTab("memory");
                  void loadMemory(selectedConversationId);
                }}
                onRequestDelete={(target) => setDeleteTarget(target)}
                onWarn={(msg) => showNotice("warning", msg)}
                onError={(msg) => showNotice("error", msg)}
                onSuccess={(msg) => showNotice("success", msg)}
              />
            </div>
          )}

          {tab === "overview" && (
            <div className="overview-stack">
              {/* Glanceable Status Banner */}
              <div className="ov-banner">
                <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
                  <span className={`ov-status-dot ${healthyCount > 0 ? "ok" : "warn"}`} />
                  <div>
                    <div className="ov-banner-title">
                      {healthyCount > 0
                        ? `Gateway operational — ${healthyCount} of ${providers.length} providers healthy`
                        : "No providers healthy — check API configuration"}
                    </div>
                    <div className="ov-banner-sub">
                      {projects.length} project{projects.length === 1 ? "" : "s"} ·{" "}
                      {allConversations.length} active chat{allConversations.length === 1 ? "" : "s"} ·{" "}
                      {apiKeys.filter((k) => !k.revokedAt).length} active API key
                      {apiKeys.filter((k) => !k.revokedAt).length === 1 ? "" : "s"}
                    </div>
                  </div>
                </div>
                <button className="btn sm" onClick={() => switchTab("projects")}>
                  Open Chat Workspace →
                </button>
              </div>

              {/* Clean 4-card hero KPIs */}
              <div className="ov-kpi-grid">
                <div className="ov-kpi">
                  <div className="ov-kpi-label">Total Requests</div>
                  <div className="ov-kpi-value">{totalRequests}</div>
                  <div className="ov-kpi-meta">
                    <span className="badge info">{usage?.summary.fallbackEvents ?? 0} fallbacks</span>
                  </div>
                </div>
                <div className="ov-kpi">
                  <div className="ov-kpi-label">Success Rate</div>
                  <div className="ov-kpi-value" style={{ color: totalRequests > 0 ? "var(--ok)" : "var(--text)" }}>
                    {successRate}
                  </div>
                  <div className="ov-kpi-meta">
                    <span style={{ color: failedRequests > 0 ? "var(--err)" : "var(--text-muted)" }}>
                      {failedRequests} failed request{failedRequests === 1 ? "" : "s"}
                    </span>
                  </div>
                </div>
                <div className="ov-kpi">
                  <div className="ov-kpi-label">Avg Latency</div>
                  <div className="ov-kpi-value">{usage?.summary.averageLatencyMs ?? 0}ms</div>
                  <div className="ov-kpi-meta">End-to-end provider response</div>
                </div>
                <div className="ov-kpi">
                  <div className="ov-kpi-label">Tokens &amp; Est. Cost</div>
                  <div className="ov-kpi-value">{(usage?.summary.totalTokens ?? 0).toLocaleString()}</div>
                  <div className="ov-kpi-meta">
                    ${(usage?.summary.estimatedCostUsd ?? 0).toFixed(4)} est. ·{" "}
                    {usage?.summary.inputTokens ?? 0} in / {usage?.summary.outputTokens ?? 0} out
                  </div>
                </div>
              </div>

              {/* Visual Charts */}
              <OverviewCharts
                recentRequests={usage?.recentRequests ?? []}
                byProvider={usage?.byProvider ?? []}
                totalRequests={totalRequests}
                failedRequests={failedRequests}
              />

              {/* Scannable Recent Activity */}
              <div className="card">
                <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
                  <div>
                    <h3 style={{ margin: 0 }}>Recent Activity</h3>
                    <p className="card-subtitle" style={{ marginBottom: 0 }}>
                      Every LLM call with inline latency bar and routing status.
                    </p>
                  </div>
                  <span className="badge info">{usage?.recentRequests.length ?? 0} latest</span>
                </div>

                {usage && usage.recentRequests.length > 0 ? (
                  <div className="ov-activity-list">
                    {usage.recentRequests.map((req) => {
                      const pct = Math.max(4, Math.min(100, Math.round((req.latencyMs / maxRecentLatency) * 100)));
                      const barColor =
                        req.status === "failed"
                          ? "var(--err)"
                          : req.provider === "groq"
                            ? "var(--groq)"
                            : "var(--gemini)";
                      return (
                        <div className="ov-activity-row" key={req.id}>
                          <div className="row" style={{ gap: 10, minWidth: 200 }}>
                            <span className={`ov-status-dot ${req.status === "succeeded" ? "ok" : "err"}`} />
                            <div>
                              <div style={{ fontSize: 13, fontWeight: 500, textTransform: "capitalize" }}>
                                {req.provider ?? "unknown"}
                                {req.fallbackUsed && (
                                  <span className="badge warn" style={{ marginLeft: 8 }}>
                                    Fallback
                                  </span>
                                )}
                              </div>
                              <code style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                                {req.model ?? "—"}
                              </code>
                            </div>
                          </div>

                          <div className="ov-latency-col">
                            <div className="ov-latency-track">
                              <div
                                className="ov-latency-fill"
                                style={{ width: `${pct}%`, background: barColor }}
                              />
                            </div>
                            <span className="ov-latency-num">{req.latencyMs}ms</span>
                          </div>

                          <div className="row" style={{ gap: 8, justifyContent: "flex-end", minWidth: 130 }}>
                            <span className={`badge ${req.status === "succeeded" ? "ok" : "err"}`}>
                              {req.status}
                            </span>
                            {req.errorCode && (
                              <span style={{ fontSize: 11, color: "var(--err)" }}>{req.errorCode}</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="empty-state">
                    No activity yet. Open <strong>Projects &amp; Chats</strong> to send your first message.
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === "memory" && (
            <MemoryInspector
              conversations={allConversations}
              selectedConversationId={selectedConversationId}
              onSelectConversation={(id) => {
                setSelectedConversationId(id);
                setRetrieveData(null);
              }}
              memory={memory}
              retrieveData={retrieveData}
              retrieveQuery={retrieveQuery}
              onChangeQuery={setRetrieveQuery}
              onLoadMemory={() => void loadMemory()}
              onRebuildMemory={() => void rebuildMemory()}
              onRunRetrieve={(e) => void runRetrieve(e)}
            />
          )}

          {tab === "api-keys" && (
            <>
              <div className="card stack-sm">
                <h3>Generate New API Key</h3>
                <p className="card-subtitle">
                  Create a scoped key for client apps. Only the SHA-256 hash is persisted in PostgreSQL.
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
                  <button
                    className="btn tip-target"
                    data-tip="Generate a new cryptographically secure API key"
                    type="submit"
                  >
                    Generate key
                  </button>
                  {(newKeyName.trim() || keyScopeProjectId) && (
                    <button
                      className="btn secondary"
                      type="button"
                      onClick={() => {
                        setNewKeyName("");
                        setKeyScopeProjectId("");
                      }}
                    >
                      Cancel
                    </button>
                  )}
                </form>

                {createdKeySecret && (
                  <div className="stack-sm" style={{ marginTop: 6 }}>
                    <Notice
                      type="warning"
                      message="Copy and store this key now — Continuum will never display it again."
                    />
                    <div className="row code-light" style={{ justifyContent: "space-between" }}>
                      <code style={{ wordBreak: "break-all" }}>{createdKeySecret}</code>
                      <div className="row" style={{ gap: 6 }}>
                        <button className="btn secondary sm" type="button" onClick={copySecretKey}>
                          {copiedKey ? "Copied!" : "Copy"}
                        </button>
                        <button
                          className="btn ghost sm"
                          type="button"
                          onClick={() => {
                            setCreatedKeySecret(null);
                            setCopiedKey(false);
                          }}
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="card">
                <h3>Existing API Keys ({apiKeys.length})</h3>
                <p className="card-subtitle">
                  <strong>Revoke</strong> disables a key while keeping its audit record.{" "}
                  <strong>Delete</strong> permanently removes it.
                </p>
                {apiKeys.length > 0 ? (
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Prefix</th>
                        <th>Scope</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {apiKeys.map((k) => {
                        const confirming =
                          confirmKeyAction?.id === k.id ? confirmKeyAction.mode : null;
                        return (
                          <tr key={k.id}>
                            <td>
                              <strong>{k.name}</strong>
                            </td>
                            <td>
                              <code>{k.prefix}…</code>
                            </td>
                            <td style={{ color: "var(--text-secondary)", fontSize: 13 }}>
                              {k.projectId ? projectNameById.get(k.projectId) ?? "Scoped" : "All projects"}
                            </td>
                            <td>
                              <span className={`badge ${k.revokedAt ? "err" : "ok"}`}>
                                {k.revokedAt ? "Revoked" : "Active"}
                              </span>
                            </td>
                            <td>
                              {confirming ? (
                                <div className="row" style={{ gap: 6 }}>
                                  <button
                                    className="btn danger-solid sm"
                                    onClick={() => void handleApiKeyAction(k.id, confirming)}
                                  >
                                    Confirm {confirming}
                                  </button>
                                  <button
                                    className="btn secondary sm"
                                    onClick={() => setConfirmKeyAction(null)}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div className="row" style={{ gap: 6 }}>
                                  {!k.revokedAt && (
                                    <button
                                      className="btn secondary sm tip-target"
                                      data-tip="Disable key immediately while keeping history"
                                      onClick={() => setConfirmKeyAction({ id: k.id, mode: "revoke" })}
                                    >
                                      Revoke
                                    </button>
                                  )}
                                  <button
                                    className="btn danger sm tip-target"
                                    data-tip="Permanently delete this API key record"
                                    onClick={() => setConfirmKeyAction({ id: k.id, mode: "delete" })}
                                  >
                                    <TrashIcon size={13} />
                                    Delete
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : (
                  <div className="empty-state">No API keys yet.</div>
                )}
              </div>
            </>
          )}

          {tab === "providers" && (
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
                      {p.healthy ? "Healthy" : p.configured ? p.circuit.state : "Not configured"}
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
              {configuredCount === 0 && (
                <Notice
                  type="warning"
                  message="No providers are configured. Add your provider API keys in apps/api/.env and restart the server."
                />
              )}
            </div>
          )}
        </div>
      </main>

      {deleteTarget && (
        <DeleteConfirmModal
          target={deleteTarget}
          busy={deleting}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={(deleteMemory) => void handleConfirmDelete(deleteMemory)}
        />
      )}
      {toastEl}
    </div>
  );
}
