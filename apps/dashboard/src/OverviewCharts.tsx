interface RecentRequest {
  id: string;
  provider: string | null;
  model: string | null;
  status: string;
  latencyMs: number;
  fallbackUsed: boolean;
  usage?: {
    totalTokens: number;
  } | null;
}

interface ProviderStat {
  provider: string;
  model: string;
  requests: number;
  totalTokens: number;
  estimatedCostUsd: number;
}

interface OverviewChartsProps {
  recentRequests: RecentRequest[];
  byProvider: ProviderStat[];
  totalRequests: number;
  failedRequests: number;
}

export default function OverviewCharts({
  recentRequests,
  byProvider,
  totalRequests,
  failedRequests
}: OverviewChartsProps) {
  const ordered = [...recentRequests].slice(0, 14).reverse();
  const maxLatency = Math.max(200, ...ordered.map((r) => r.latencyMs));

  const succeeded = Math.max(0, totalRequests - failedRequests);
  const successRate = totalRequests > 0 ? Math.round((succeeded / totalRequests) * 100) : 0;
  const ringCircumference = 2 * Math.PI * 38;
  const ringDashOffset =
    totalRequests > 0 ? ringCircumference * (1 - successRate / 100) : ringCircumference;

  const geminiRequests = byProvider
    .filter((p) => p.provider === "gemini")
    .reduce((sum, p) => sum + p.requests, 0);
  const groqRequests = byProvider
    .filter((p) => p.provider === "groq")
    .reduce((sum, p) => sum + p.requests, 0);
  const totalProviderRequests = geminiRequests + groqRequests;

  const geminiTokens = byProvider
    .filter((p) => p.provider === "gemini")
    .reduce((sum, p) => sum + p.totalTokens, 0);
  const groqTokens = byProvider
    .filter((p) => p.provider === "groq")
    .reduce((sum, p) => sum + p.totalTokens, 0);
  const totalProviderTokens = geminiTokens + groqTokens;

  const geminiReqPct =
    totalProviderRequests > 0 ? Math.round((geminiRequests / totalProviderRequests) * 100) : 0;
  const groqReqPct = totalProviderRequests > 0 ? 100 - geminiReqPct : 0;
  const geminiTokPct =
    totalProviderTokens > 0 ? Math.round((geminiTokens / totalProviderTokens) * 100) : 0;
  const groqTokPct = totalProviderTokens > 0 ? 100 - geminiTokPct : 0;

  // Build polyline points for the smooth latency overlay
  const linePoints = ordered.map((req, idx) => {
    const slot = 376 / Math.max(ordered.length, 1);
    const x = 40 + idx * slot + slot / 2;
    const y = 142 - Math.max(4, (req.latencyMs / maxLatency) * 116);
    return { x, y };
  });

  const areaPath =
    linePoints.length > 1
      ? `M ${linePoints[0]!.x} 142 ` +
        linePoints.map((pt) => `L ${pt.x} ${pt.y}`).join(" ") +
        ` L ${linePoints[linePoints.length - 1]!.x} 142 Z`
      : "";

  const polylineStr = linePoints.map((pt) => `${pt.x},${pt.y}`).join(" ");

  return (
    <div className="charts-grid">
      {/* Latency Chart */}
      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <h3>Latency Timeline</h3>
            <p className="card-subtitle">
              Response time (ms) across last {ordered.length} request{ordered.length === 1 ? "" : "s"}.
            </p>
          </div>
          {ordered.length > 0 && (
            <span className="badge info">
              Peak {Math.max(...ordered.map((r) => r.latencyMs))}ms
            </span>
          )}
        </div>

        {ordered.length === 0 ? (
          <div className="empty-state">Send a message in the playground below to generate latency charts.</div>
        ) : (
          <>
            <div className="chart-wrap">
              <svg viewBox="0 0 426 176" width="100%" height="100%" role="img" aria-label="Latency chart">
                <defs>
                  <linearGradient id="latencyArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.24" />
                    <stop offset="100%" stopColor="#60a5fa" stopOpacity="0" />
                  </linearGradient>
                </defs>

                {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = 142 - ratio * 116;
                  return (
                    <g key={ratio}>
                      <line x1="36" y1={y} x2="418" y2={y} stroke="#262b36" strokeDasharray="3 4" />
                      <text x="30" y={y + 3.5} textAnchor="end" fill="#64748b" fontSize="9.5">
                        {Math.round(maxLatency * ratio)}
                      </text>
                    </g>
                  );
                })}

                {areaPath && <path d={areaPath} fill="url(#latencyArea)" />}

                {ordered.map((req, idx) => {
                  const slot = 376 / Math.max(ordered.length, 1);
                  const barWidth = Math.min(20, Math.max(6, slot * 0.48));
                  const x = 40 + idx * slot + (slot - barWidth) / 2;
                  const h = Math.max(4, (req.latencyMs / maxLatency) * 116);
                  const y = 142 - h;
                  const fill =
                    req.status === "failed"
                      ? "#f87171"
                      : req.provider === "groq"
                        ? "#34d399"
                        : "#60a5fa";

                  return (
                    <g key={req.id}>
                      <rect x={x} y={y} width={barWidth} height={h} rx="4" fill={fill} opacity="0.82">
                        <title>
                          {`${req.provider ?? "unknown"} (${req.model ?? "-"}) · ${req.latencyMs}ms · ${req.status}${req.fallbackUsed ? " · fallback" : ""}`}
                        </title>
                      </rect>
                      {req.fallbackUsed && (
                        <circle cx={x + barWidth / 2} cy={Math.max(10, y - 6)} r="3.5" fill="#fbbf24">
                          <title>Fallback used</title>
                        </circle>
                      )}
                      <text x={x + barWidth / 2} y="160" textAnchor="middle" fill="#64748b" fontSize="9.5">
                        {idx + 1}
                      </text>
                    </g>
                  );
                })}

                {linePoints.length > 1 && (
                  <polyline
                    points={polylineStr}
                    fill="none"
                    stroke="#93c5fd"
                    strokeWidth="1.5"
                    strokeOpacity="0.55"
                  />
                )}
              </svg>
            </div>
            <div className="chart-legend">
              <span>
                <span className="legend-dot" style={{ background: "#60a5fa" }} />
                Gemini
              </span>
              <span>
                <span className="legend-dot" style={{ background: "#34d399" }} />
                Groq
              </span>
              <span>
                <span className="legend-dot" style={{ background: "#f87171" }} />
                Failed
              </span>
              <span>
                <span className="legend-dot" style={{ background: "#fbbf24", borderRadius: "50%" }} />
                Fallback
              </span>
            </div>
          </>
        )}
      </div>

      {/* Reliability Ring */}
      <div className="card ring-card">
        <h3>Reliability</h3>
        <p className="card-subtitle">Gateway completion success rate.</p>
        <div className="ring-wrap">
          <svg viewBox="0 0 100 100" width="128" height="128" role="img" aria-label="Success rate ring">
            <circle cx="50" cy="50" r="38" fill="none" stroke="#262b36" strokeWidth="9" />
            <circle
              cx="50"
              cy="50"
              r="38"
              fill="none"
              stroke={successRate >= 80 ? "#34d399" : successRate >= 50 ? "#fbbf24" : "#f87171"}
              strokeWidth="9"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringDashOffset}
              transform="rotate(-90 50 50)"
              style={{ transition: "stroke-dashoffset 0.4s ease" }}
            />
            <text x="50" y="48" textAnchor="middle" fill="#f1f5f9" fontSize="18" fontWeight="700">
              {totalRequests > 0 ? `${successRate}%` : "—"}
            </text>
            <text x="50" y="63" textAnchor="middle" fill="#8b95a7" fontSize="8.5">
              {totalRequests > 0 ? `${succeeded}/${totalRequests} OK` : "No data"}
            </text>
          </svg>
        </div>
        <div className="ring-stats">
          <span style={{ color: "var(--ok)" }}>{succeeded} succeeded</span>
          <span style={{ color: "var(--err)" }}>{failedRequests} failed</span>
        </div>
      </div>

      {/* Provider Share */}
      <div className="card">
        <h3>Provider Distribution</h3>
        <p className="card-subtitle">Requests and tokens split between Gemini &amp; Groq.</p>

        {totalProviderRequests === 0 ? (
          <div className="empty-state">No completed requests yet.</div>
        ) : (
          <div className="share-bar-group">
            <div>
              <div className="row" style={{ justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                <span>Requests</span>
                <span style={{ color: "var(--text-secondary)" }}>
                  {geminiReqPct}% Gemini · {groqReqPct}% Groq
                </span>
              </div>
              <div className="share-track">
                <div className="share-fill" style={{ width: `${geminiReqPct}%`, background: "#60a5fa" }} />
                <div className="share-fill" style={{ width: `${groqReqPct}%`, background: "#34d399" }} />
              </div>
            </div>

            <div>
              <div className="row" style={{ justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                <span>Tokens</span>
                <span style={{ color: "var(--text-secondary)" }}>
                  {geminiTokPct}% Gemini · {groqTokPct}% Groq
                </span>
              </div>
              <div className="share-track">
                <div className="share-fill" style={{ width: `${geminiTokPct}%`, background: "#60a5fa" }} />
                <div className="share-fill" style={{ width: `${groqTokPct}%`, background: "#34d399" }} />
              </div>
            </div>

            <div style={{ marginTop: 4 }}>
              {byProvider.map((row) => (
                <div className="kv-row" key={`${row.provider}-${row.model}`}>
                  <span style={{ fontSize: 12.5 }}>
                    <strong style={{ textTransform: "capitalize" }}>{row.provider}</strong>{" "}
                    <code style={{ fontSize: 11, color: "var(--text-muted)" }}>{row.model}</code>
                  </span>
                  <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                    {row.requests} req · ${row.estimatedCostUsd.toFixed(5)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
