import { useEffect, useRef, useState } from "react";

interface LandingPageProps {
  onLogin: () => void;
  onRegister: () => void;
}

type RoutingModeKey = "auto" | "strict" | "rag";

const ROUTING_MODES: Record<
  RoutingModeKey,
  {
    label: string;
    summary: string;
    rows: Array<{ cmd: string; status: string; tone: "mint" | "muted" | "amber" }>;
  }
> = {
  auto: {
    label: "Auto Failover",
    summary: "Retries transient 429/503 errors with exponential backoff and fails over to a healthy provider.",
    rows: [
      { cmd: "gemini-2.5-flash · primary route", status: "guarded", tone: "amber" },
      { cmd: "circuit-breaker · 3 failures → OPEN", status: "active", tone: "mint" },
      { cmd: "llama-3.3-70b · automatic fallback", status: "ready", tone: "mint" }
    ]
  },
  strict: {
    label: "Strict Provider",
    summary: "Pins every completion to your chosen provider and model while preserving PostgreSQL history.",
    rows: [
      { cmd: "provider: \"gemini\" · allowFallback: false", status: "pinned", tone: "mint" },
      { cmd: "Idempotency-Key · safe request replay", status: "active", tone: "mint" },
      { cmd: "x-api-key · project-scoped rate limit", status: "enforced", tone: "muted" }
    ]
  },
  rag: {
    label: "Memory RAG",
    summary: "Extracts active vs. superseded facts and retrieves ranked conversation chunks before generation.",
    rows: [
      { cmd: "pgvector · cosine + keyword + recency", status: "indexed", tone: "mint" },
      { cmd: "SessionState · activeTask + version lock", status: "synced", tone: "mint" },
      { cmd: "MemoryFact · supersedes stale decisions", status: "active", tone: "mint" }
    ]
  }
};

const CAPABILITIES = [
  {
    num: "01",
    title: "Unified Chat Contract",
    description: "One REST endpoint for Gemini, Groq, and future adapters—swap models with zero client rewrites."
  },
  {
    num: "02",
    title: "Circuit Breakers & Retries",
    description: "Exponential backoff with jitter and per-provider circuit state protect your app from outages."
  },
  {
    num: "03",
    title: "Vendor-Owned History",
    description: "Conversations live in PostgreSQL with sequence ordering and optimistic version locking."
  },
  {
    num: "04",
    title: "Hybrid RAG Memory",
    description: "Automatic chunking, fact extraction, and semantic + keyword retrieval across model switches."
  },
  {
    num: "05",
    title: "Scoped API Key Governance",
    description: "SHA-256 hashed keys with project scoping, expiration, instant revocation, and rate limits."
  },
  {
    num: "06",
    title: "Cost, Latency & Prometheus",
    description: "Per-request token accounting, USD cost estimation, X-Request-Id tracing, and /metrics."
  }
];

const CURL_SNIPPET =
  'curl -X POST http://localhost:3000/api/v1/chat/completions -H "x-api-key: cont_..." -d \'{"conversationId":"...","message":"Hello"}\'';

export default function LandingPage({ onLogin, onRegister }: LandingPageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mode, setMode] = useState<RoutingModeKey>("auto");
  const [copiedCmd, setCopiedCmd] = useState(false);

  // Animated 3D mint particle dot-wave inspired by Jaitus hero
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    const cols = 48;
    const rows = 24;
    let t = 0;

    const draw = () => {
      t += 0.014;
      ctx.clearRect(0, 0, width, height);

      const centerX = width * 0.5;
      const horizonY = height * 0.24;

      for (let r = 0; r < rows; r++) {
        const depth = r / (rows - 1);
        const perspective = 0.35 + depth * 0.95;
        const yBase = horizonY + depth * (height * 0.62);

        for (let c = 0; c < cols; c++) {
          const normX = (c / (cols - 1) - 0.5) * 2;
          const wave =
            Math.sin(normX * 3.4 + t) * Math.cos(depth * 4.0 - t * 0.8) * (14 + depth * 22);
          const x = centerX + normX * (width * 0.54) * perspective;
          const y = yBase + wave;

          const edgeFade = 1 - Math.pow(Math.abs(normX), 2.4);
          const alpha = Math.max(0.04, Math.min(0.72, (0.14 + depth * 0.58) * edgeFade));
          const radius = 1.1 + depth * 1.45;

          ctx.fillStyle = `rgba(61, 242, 176, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  const handleCopyCurl = async () => {
    try {
      await navigator.clipboard.writeText(CURL_SNIPPET);
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 2000);
    } catch {
      setCopiedCmd(false);
    }
  };

  const activeMode = ROUTING_MODES[mode];

  return (
    <div className="nx-page">
      {/* Fixed 56px Minimal Top Navbar */}
      <header className="nx-bar">
        <div className="nx-bar-inner">
          <a href="#top" className="nx-brand">
            <span className="nx-logo-mark" aria-hidden="true">
              C
            </span>
            <span>Continuum AI</span>
          </a>

          <nav className="nx-nav-links" aria-label="Primary">
            <a href="#gateway">Gateway</a>
            <a href="#modes">Routing</a>
            <a href="#capabilities">Capabilities</a>
            <a href="#api">API</a>
          </nav>

          <div className="nx-bar-actions">
            <button type="button" className="nx-key ghost sm" onClick={onLogin}>
              Sign in
            </button>
            <button type="button" className="nx-key sm" onClick={onRegister}>
              Get started
            </button>
          </div>
        </div>
      </header>

      {/* Hero with animated 3D mint dot-wave */}
      <section id="top" className="nx-hero">
        <canvas ref={canvasRef} className="v-dotfield" aria-hidden="true" />
        <div className="nx-hero-fade" aria-hidden="true" />

        <div className="nx-hero-content">
          <div className="nx-eyebrow anim-fade-1">
            <span className="nx-dot" />
            Provider-Independent LLM Gateway
          </div>

          <h1 className="nx-h1 anim-fade-2">
            Every AI model.
            <br />
            <em>One resilient API.</em>
          </h1>

          <p className="nx-hero-sub anim-fade-3">
            Own your conversations in PostgreSQL. Route across Gemini and Groq with automatic
            failover, hybrid RAG memory, and real-time cost observability.
          </p>

          <div className="nx-hero-actions anim-fade-4">
            <button type="button" className="nx-key" onClick={onRegister}>
              Create account
            </button>
            <button type="button" className="nx-key ghost" onClick={onLogin}>
              Open Console
            </button>
          </div>
        </div>
      </section>

      {/* Section 1: Live Gateway Watch */}
      <section id="gateway" className="nx-section nx-wrap">
        <div className="nx-head">
          <h2>
            Send one prompt. <em>Watch it route.</em>
          </h2>
          <p>
            Continuum handles retries, circuit breaking, memory injection, and provider failover
            behind a single REST call.
          </p>
        </div>

        <div className="nx-stage">
          <div className="nx-win">
            <div className="nx-win-bar">
              <span />
              <span />
              <span />
              <span className="nx-win-title">continuum-gateway · POST /api/v1/chat/completions</span>
            </div>

            <div className="nx-win-body">
              <div className="nx-prompt-bubble">
                “Summarize our PostgreSQL schema decisions and switch to Groq if Gemini rate-limits.”
              </div>

              <div className="nx-steps">
                <div className="nx-step">
                  <span className="nx-beat" />
                  <code>memory.retrieve</code>
                  <span className="nx-step-meta">4 chunks · 2 active facts · 91% match</span>
                </div>
                <div className="nx-step">
                  <span className="nx-beat amber" />
                  <code>gemini-2.5-flash</code>
                  <span className="nx-step-meta">429 rate limit → circuit OPEN → failing over</span>
                </div>
                <div className="nx-step">
                  <span className="nx-beat" />
                  <code>llama-3.3-70b-versatile</code>
                  <span className="nx-step-meta mint">+200 OK · 184ms · 312 tokens</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Segmented Routing Modes */}
      <section id="modes" className="nx-section nx-wrap nx-narrow">
        <div className="nx-head">
          <h2>
            Your rules. <em>Zero vendor lock-in.</em>
          </h2>
          <p>Switch routing strategies per request without changing client SDKs.</p>
        </div>

        <div className="nx-choice" role="tablist" aria-label="Routing mode">
          {(Object.keys(ROUTING_MODES) as RoutingModeKey[]).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={mode === key}
              className={mode === key ? "active" : ""}
              onClick={() => setMode(key)}
            >
              <span className="choice-dot" />
              {ROUTING_MODES[key].label}
            </button>
          ))}
        </div>

        <p className="nx-mode-desc">{activeMode.summary}</p>

        <div className="nx-ask">
          {activeMode.rows.map((row) => (
            <div className="nx-ask-row" key={row.cmd}>
              <code>{row.cmd}</code>
              <span className={`nx-ask-status ${row.tone}`}>{row.status}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Section 3: Numbered Capabilities */}
      <section id="capabilities" className="nx-section nx-wrap">
        <div className="nx-head">
          <h2>
            Built for production. <em>Owned by you.</em>
          </h2>
        </div>

        <div className="nx-cap-grid">
          {CAPABILITIES.map((cap) => (
            <div className="nx-cap-item" key={cap.num}>
              <span className="nx-cap-num">{cap.num}</span>
              <h3>{cap.title}</h3>
              <p>{cap.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Section 4: API Quickstart Pill */}
      <section id="api" className="nx-section nx-wrap nx-end">
        <h2>
          Ready in one call.
          <br />
          <em>Start building locally.</em>
        </h2>

        <div className="nx-cmd">
          <span className="nx-cmd-dollar">$</span>
          <code className="nx-cmd-text">POST http://localhost:3000/api/v1/chat/completions</code>
          <button type="button" className="nx-cmd-copy" onClick={handleCopyCurl}>
            {copiedCmd ? "Copied" : "Copy cURL"}
          </button>
        </div>

        <div className="nx-hero-actions" style={{ marginTop: 28 }}>
          <button type="button" className="nx-key" onClick={onRegister}>
            Create developer account
          </button>
          <button type="button" className="nx-key ghost" onClick={onLogin}>
            Sign in to Console
          </button>
        </div>
      </section>

      <footer className="nx-footer">
        <div className="nx-wrap nx-footer-inner">
          <span>Continuum AI — Provider-Independent LLM Infrastructure</span>
          <span>Express · PostgreSQL · pgvector · Redis · React</span>
        </div>
      </footer>
    </div>
  );
}
