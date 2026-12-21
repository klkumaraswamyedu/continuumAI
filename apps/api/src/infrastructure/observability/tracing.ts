import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";

export interface TraceSpan {
  traceId: string;
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
  timestamp: string;
}

/**
 * Assigns a correlation/trace ID to every incoming request via X-Request-Id.
 * When OTEL_ENABLED=true, emits structured span records ready for collector ingestion.
 */
export function createTracingMiddleware(options: { enabled: boolean }): RequestHandler {
  return (req, res, next) => {
    const incomingId = req.headers["x-request-id"];
    const requestId =
      typeof incomingId === "string" && incomingId.trim().length > 0
        ? incomingId.trim().slice(0, 128)
        : randomUUID();

    res.setHeader("X-Request-Id", requestId);
    const startedAt = Date.now();

    if (options.enabled) {
      res.on("finish", () => {
        const span: TraceSpan = {
          traceId: requestId,
          method: req.method,
          path: req.originalUrl,
          statusCode: res.statusCode,
          durationMs: Date.now() - startedAt,
          timestamp: new Date().toISOString()
        };
        console.log(JSON.stringify({ type: "otel.span", ...span }));
      });
    }

    next();
  };
}
