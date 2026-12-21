interface LandingPageProps {
  onLogin: () => void;
  onRegister: () => void;
}

const SERVICES = [
  {
    title: "Unified Chat API",
    description:
      "Send every prompt to one standard REST endpoint instead of writing separate SDK code for Gemini and Groq. Receive one consistent JSON response format.",
    tag: "POST /api/v1/chat/completions",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M12 2L2 7l10 5 10-5-10-5z" />
        <path d="M2 17l10 5 10-5" />
        <path d="M2 12l10 5 10-5" />
      </svg>
    )
  },
  {
    title: "Automatic Failover & Reliability",
    description:
      "If Gemini hits a 429 rate limit or 503 outage, Continuum retries with exponential backoff, opens its circuit breaker, and automatically falls back to Groq.",
    tag: "Retries · Circuit Breaker · Fallback",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M21 12a9 9 0 0 1-9 9m9-9a9 9 0 0 0-9-9m9 9H3" />
      </svg>
    )
  },
  {
    title: "Persistent Conversations & Memory",
    description:
      "Your chat history lives in PostgreSQL—not inside one vendor. Continuum extracts active decisions and retrieves relevant chunks when switching models.",
    tag: "PostgreSQL · Hybrid RAG",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <ellipse cx="12" cy="5" rx="9" ry="3" />
        <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
        <path d="M3 12c0 1.66 4 3 9 3s9-1.34 9-3" />
      </svg>
    )
  },
  {
    title: "API Key Security & Governance",
    description:
      "Generate SHA-256 hashed API keys scoped to specific projects. Raw keys are shown once at creation, can expire, and can be revoked instantly.",
    tag: "x-api-key · Rate Limiting · Idempotency",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="11" width="18" height="11" rx="2" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </svg>
    )
  },
  {
    title: "Token, Cost & Latency Tracking",
    description:
      "Every completion logs input/output tokens, estimated USD cost, latency, retry count, and whether fallback occurred—broken down by provider and model.",
    tag: "GET /api/v1/usage",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M3 3v18h18" />
        <path d="M18 17V9" />
        <path d="M13 17V5" />
        <path d="M8 17v-3" />
      </svg>
    )
  },
  {
    title: "Health Checks & Observability",
    description:
      "Inspect real-time circuit breaker state per provider, scrape Prometheus metrics at /metrics, and correlate logs using X-Request-Id headers.",
    tag: "GET /metrics · /providers/health",
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
      </svg>
    )
  }
];

export default function LandingPage({ onLogin, onRegister }: LandingPageProps) {
  return (
    <div className="landing">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-mark">C</span>
            <span>
              Continuum <span className="brand-suffix">AI</span>
            </span>
          </div>

          <nav className="nav-links">
            <a href="#problem">Why Continuum</a>
            <a href="#services">Services</a>
            <a href="#how-it-works">How It Works</a>
          </nav>

          <div className="row">
            <button className="btn ghost" onClick={onLogin}>
              Sign in
            </button>
            <button className="btn" onClick={onRegister}>
              Create account
            </button>
          </div>
        </div>
      </header>

      <section className="hero">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-dot" />
            LLM API Gateway for Developers
          </div>
          <h1>One backend API for Gemini &amp; Groq.</h1>
          <p>
            <strong>Continuum AI</strong> is a developer gateway that sits between your app and
            LLM providers. Connect once, keep conversation history in PostgreSQL, automatically
            fail over when a provider fails, and monitor tokens, cost, and health from one console.
          </p>
          <div className="hero-actions">
            <button className="btn lg" onClick={onRegister}>
              Get started free
            </button>
            <button className="btn secondary lg" onClick={onLogin}>
              Open Developer Console
            </button>
          </div>
          <div className="hero-points">
            <div className="hero-point">
              <span className="hero-point-check">✓</span>
              <span>No vendor lock-in between LLMs</span>
            </div>
            <div className="hero-point">
              <span className="hero-point-check">✓</span>
              <span>Automatic 429 / 5xx failover</span>
            </div>
            <div className="hero-point">
              <span className="hero-point-check">✓</span>
              <span>SHA-256 hashed API keys</span>
            </div>
            <div className="hero-point">
              <span className="hero-point-check">✓</span>
              <span>Built-in usage &amp; memory inspector</span>
            </div>
          </div>
        </div>

        <div className="preview-card">
          <div className="preview-header">
            <div className="preview-dots">
              <span />
              <span />
              <span />
            </div>
            <span>POST /api/v1/chat/completions</span>
          </div>
          <pre className="preview-code">
            <code>
              <span className="code-muted">{"// 1. Your app sends one unified request\n"}</span>
              {"{\n"}
              {"  "}
              <span className="code-key">"conversationId"</span>:{" "}
              <span className="code-str">"conv_9a82f1"</span>
              {",\n"}
              {"  "}
              <span className="code-key">"message"</span>:{" "}
              <span className="code-str">"Which DB did we pick?"</span>
              {",\n"}
              {"  "}
              <span className="code-key">"allowFallback"</span>: true
              {",\n"}
              {"  "}
              <span className="code-key">"useMemory"</span>: true
              {"\n}\n\n"}
              <span className="code-muted">{"// 2. Gemini hits 429 -> routed to Groq\n"}</span>
              {"{\n"}
              {"  "}
              <span className="code-key">"provider"</span>:{" "}
              <span className="code-str">"groq"</span>
              {",\n"}
              {"  "}
              <span className="code-key">"model"</span>:{" "}
              <span className="code-str">"openai/gpt-oss-120b"</span>
              {",\n"}
              {"  "}
              <span className="code-key">"fallbackUsed"</span>: true
              {",\n"}
              {"  "}
              <span className="code-key">"usage"</span>: {"{ "}
              <span className="code-key">"totalTokens"</span>: 142 {" }"}
              {"\n}"}
            </code>
          </pre>
          <div className="preview-footer">
            <span>Idempotency-Key protected</span>
            <span style={{ color: "#34d399", fontWeight: 600 }}>200 OK · Context preserved</span>
          </div>
        </div>
      </section>

      <div className="section-band" id="problem">
        <section className="section">
          <div className="section-header">
            <div className="section-kicker">What Problem This Solves</div>
            <h2>Stop coupling your app to a single AI vendor.</h2>
            <p>
              Without a gateway, every app duplicates authentication, retries, chat storage, and
              token tracking. Continuum centralizes all of it in one Express + PostgreSQL backend.
            </p>
          </div>

          <div className="compare-grid">
            <div className="compare-card">
              <h3>
                <span className="badge err">Without Continuum</span>
                Direct Provider Calls
              </h3>
              <ul className="compare-list">
                <li>Separate request/response formats for Gemini and Groq.</li>
                <li>If one provider hits rate limits (429), your app goes down.</li>
                <li>Switching models loses conversation history and context.</li>
                <li>No central place to track token usage, latency, or cost.</li>
              </ul>
            </div>

            <div className="compare-card after">
              <h3>
                <span className="badge ok">With Continuum</span>
                One Resilient Gateway
              </h3>
              <ul className="compare-list">
                <li>Single normalized REST API for every supported provider.</li>
                <li>Automatic retries, circuit breakers, and failover built in.</li>
                <li>Conversations and memory stay in your PostgreSQL database.</li>
                <li>Full dashboard for API keys, health, usage, and RAG memory.</li>
              </ul>
            </div>
          </div>
        </section>
      </div>

      <section className="section" id="services">
        <div className="section-header">
          <div className="section-kicker">Exact Services Included</div>
          <h2>Everything inside the Continuum console</h2>
          <p>
            After signing in, you get dedicated tools for managing keys, conversations, memory,
            provider health, and analytics.
          </p>
        </div>

        <div className="feature-grid">
          {SERVICES.map((service) => (
            <article className="feature-card" key={service.title}>
              <div className="feature-icon">{service.icon}</div>
              <h3>{service.title}</h3>
              <p>{service.description}</p>
              <span className="feature-tag">{service.tag}</span>
            </article>
          ))}
        </div>
      </section>

      <div className="section-band" id="how-it-works">
        <section className="section">
          <div className="section-header">
            <div className="section-kicker">How It Works</div>
            <h2>Up and running in 3 simple steps</h2>
            <p>
              Continuum acts as your own self-hosted LLM gateway powered by Express, TypeScript,
              PostgreSQL, and Prisma.
            </p>
          </div>

          <div className="steps-grid">
            <div className="step-card">
              <div className="step-num">1</div>
              <h3>Create a Project &amp; API Key</h3>
              <p>
                Sign in, create a workspace project, start a conversation, and generate a hashed
                API key (`cont_...`) for your client app.
              </p>
            </div>
            <div className="step-card">
              <div className="step-num">2</div>
              <h3>Call the Unified Gateway</h3>
              <p>
                Send messages to <code>POST /api/v1/chat/completions</code> with your{" "}
                <code>x-api-key</code> header. Continuum routes to Gemini or Groq automatically.
              </p>
            </div>
            <div className="step-card">
              <div className="step-num">3</div>
              <h3>Monitor Health &amp; Memory</h3>
              <p>
                Track latency, tokens, cost, and fallback events in Overview. Inspect circuit
                breakers and query reconstructed RAG context anytime.
              </p>
            </div>
          </div>

          <div className="flow-strip">
            <div className="flow-node">Your App</div>
            <span className="flow-arrow">→</span>
            <div className="flow-node highlight">Continuum Express API</div>
            <span className="flow-arrow">→</span>
            <div className="flow-node">Router &amp; Circuit Breaker</div>
            <span className="flow-arrow">→</span>
            <div className="flow-node">Gemini / Groq</div>
            <span className="flow-arrow">→</span>
            <div className="flow-node">PostgreSQL &amp; Memory RAG</div>
          </div>
        </section>
      </div>

      <section className="section">
        <div className="cta-banner">
          <h2>Open the Continuum AI Console</h2>
          <p>
            Sign in or register to create projects, generate API keys, verify your Gemini and Groq
            configuration, and inspect live usage and memory.
          </p>
          <div className="hero-actions" style={{ justifyContent: "center" }}>
            <button className="btn lg" onClick={onRegister}>
              Create account
            </button>
            <button className="btn secondary lg" onClick={onLogin}>
              Sign in
            </button>
          </div>
        </div>
      </section>

      <footer className="footer">
        <div className="footer-inner">
          <span>Continuum AI — Provider-Independent LLM Gateway</span>
          <span>Express · TypeScript · PostgreSQL · Prisma · Gemini · Groq</span>
        </div>
      </footer>
    </div>
  );
}
