import type { OrchestratorMetricsHook } from "../../modules/requests/service.js";

/**
 * Lightweight Prometheus-compatible metrics collector (text exposition format 0.0.4).
 * Tracks HTTP request counts, LLM request counts, fallback events, token totals, and latency.
 */
export class MetricsRegistry implements OrchestratorMetricsHook {
  private readonly httpRequests = new Map<string, number>();
  private readonly llmRequests = new Map<string, number>();
  private readonly llmTokens = new Map<string, number>();
  private fallbackTotal = 0;
  private llmLatencySumMs = 0;
  private llmLatencyCount = 0;
  private readonly startedAtMs = Date.now();

  recordHttpRequest(method: string, route: string, statusCode: number): void {
    const key = `method="${escapeLabel(method)}",route="${escapeLabel(route)}",status="${statusCode}"`;
    this.httpRequests.set(key, (this.httpRequests.get(key) ?? 0) + 1);
  }

  recordLLMRequest(params: {
    provider: string;
    model: string;
    status: "succeeded" | "failed";
    fallbackUsed: boolean;
    latencyMs: number;
    inputTokens: number;
    outputTokens: number;
  }): void {
    const reqKey = `provider="${escapeLabel(params.provider)}",model="${escapeLabel(params.model)}",status="${params.status}"`;
    this.llmRequests.set(reqKey, (this.llmRequests.get(reqKey) ?? 0) + 1);

    if (params.fallbackUsed) {
      this.fallbackTotal += 1;
    }

    this.llmLatencySumMs += params.latencyMs;
    this.llmLatencyCount += 1;

    if (params.inputTokens > 0) {
      const inKey = `provider="${escapeLabel(params.provider)}",model="${escapeLabel(params.model)}",type="input"`;
      this.llmTokens.set(inKey, (this.llmTokens.get(inKey) ?? 0) + params.inputTokens);
    }
    if (params.outputTokens > 0) {
      const outKey = `provider="${escapeLabel(params.provider)}",model="${escapeLabel(params.model)}",type="output"`;
      this.llmTokens.set(outKey, (this.llmTokens.get(outKey) ?? 0) + params.outputTokens);
    }
  }

  renderPrometheus(): string {
    const lines: string[] = [
      "# HELP continuum_uptime_seconds Process uptime in seconds.",
      "# TYPE continuum_uptime_seconds gauge",
      `continuum_uptime_seconds ${((Date.now() - this.startedAtMs) / 1000).toFixed(2)}`,
      "",
      "# HELP continuum_http_requests_total Total HTTP requests handled.",
      "# TYPE continuum_http_requests_total counter"
    ];

    for (const [labels, count] of this.httpRequests.entries()) {
      lines.push(`continuum_http_requests_total{${labels}} ${count}`);
    }

    lines.push(
      "",
      "# HELP continuum_llm_requests_total Total LLM gateway requests.",
      "# TYPE continuum_llm_requests_total counter"
    );
    for (const [labels, count] of this.llmRequests.entries()) {
      lines.push(`continuum_llm_requests_total{${labels}} ${count}`);
    }

    lines.push(
      "",
      "# HELP continuum_llm_fallbacks_total Total LLM fallback events.",
      "# TYPE continuum_llm_fallbacks_total counter",
      `continuum_llm_fallbacks_total ${this.fallbackTotal}`,
      "",
      "# HELP continuum_llm_tokens_total Total LLM tokens processed.",
      "# TYPE continuum_llm_tokens_total counter"
    );
    for (const [labels, count] of this.llmTokens.entries()) {
      lines.push(`continuum_llm_tokens_total{${labels}} ${count}`);
    }

    lines.push(
      "",
      "# HELP continuum_llm_latency_ms_sum Sum of LLM request latencies in ms.",
      "# TYPE continuum_llm_latency_ms_sum counter",
      `continuum_llm_latency_ms_sum ${this.llmLatencySumMs}`,
      "# HELP continuum_llm_latency_ms_count Number of observed LLM requests.",
      "# TYPE continuum_llm_latency_ms_count counter",
      `continuum_llm_latency_ms_count ${this.llmLatencyCount}`,
      ""
    );

    return lines.join("\n");
  }
}

function escapeLabel(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
}
