interface LandingPageProps {
  onLogin: () => void;
  onRegister: () => void;
}

const PILLARS = [
  {
    title: "Provider-Independent API",
    description: "One unified REST contract for any LLM provider—swap models with zero client rewrites."
  },
  {
    title: "Automatic Failover",
    description: "Retries with backoff, circuit breakers, and instant routing to healthy fallback models."
  },
  {
    title: "Persistent Context & RAG",
    description: "Your app owns every conversation, fact, and embedding inside PostgreSQL."
  },
  {
    title: "Usage, Cost & Latency",
    description: "Real-time tokens, response times, API key governance, and Prometheus metrics."
  }
];

export default function LandingPage({ onLogin, onRegister }: LandingPageProps) {
  return (
    <div className="landing-v2">
      <div className="ambient-glow glow-a" aria-hidden="true" />
      <div className="ambient-glow glow-b" aria-hidden="true" />

      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand wordmark-only">
            Continuum <span className="brand-suffix">AI</span>
          </div>

          <div className="row" style={{ gap: 10 }}>
            <button className="btn ghost" onClick={onLogin}>
              Sign in
            </button>
            <button className="btn" onClick={onRegister}>
              Get started
            </button>
          </div>
        </div>
      </header>

      <main className="landing-center">
        <div className="landing-eyebrow anim-fade-1">
          <span className="pulse-dot" />
          Independent LLM Gateway
        </div>

        <h1 className="landing-title anim-fade-2">
          Every AI model.
          <br />
          <span>One resilient API.</span>
        </h1>

        <p className="landing-subtitle anim-fade-3">
          Connect once. Route intelligently across interchangeable LLM providers with persistent
          memory, automatic failover, and live usage observability.
        </p>

        <div className="hero-actions anim-fade-4" style={{ justifyContent: "center" }}>
          <button className="btn lg" onClick={onRegister}>
            Create account
          </button>
          <button className="btn secondary lg" onClick={onLogin}>
            Open Console
          </button>
        </div>

        {/* Animated minimal routing visualizer */}
        <div className="route-visual anim-fade-4" aria-label="Gateway routing diagram">
          <div className="route-node">Your Application</div>
          <div className="route-beam">
            <span className="beam-pulse" />
          </div>
          <div className="route-node core">Continuum Gateway</div>
          <div className="route-beam">
            <span className="beam-pulse delay" />
          </div>
          <div className="route-node providers">Any LLM Provider</div>
        </div>

        <div className="pillar-grid anim-fade-4">
          {PILLARS.map((item) => (
            <div className="pillar-card" key={item.title}>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
            </div>
          ))}
        </div>
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <span>Continuum AI — Independent LLM Infrastructure</span>
          <span>Unified API · Persistent Memory · Reliability · Observability</span>
        </div>
      </footer>
    </div>
  );
}
