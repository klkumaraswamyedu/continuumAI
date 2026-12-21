import express, { type Express, type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { config } from "./config/env.js";
import { prisma } from "./plugins/prisma.js";
import { createAuthRouter } from "./modules/auth/routes.js";
import { createApiKeyRouter } from "./modules/api-keys/routes.js";
import { createProjectRouter } from "./modules/projects/routes.js";
import { createConversationRouter } from "./modules/conversations/routes.js";
import {
  createDefaultProviderRegistry,
  type ProviderRegistry
} from "./modules/providers/registry.js";
import { createProviderRouter } from "./modules/providers/routes.js";
import { ProviderRouter } from "./modules/routing/router.js";
import { RequestOrchestrator } from "./modules/requests/service.js";
import { createRequestRouter } from "./modules/requests/routes.js";
import { createUsageRouter } from "./modules/usage/routes.js";
import { CircuitBreakerRegistry } from "./modules/reliability/circuit-breaker.js";
import { InMemoryRateLimiter, type RateLimiter } from "./modules/reliability/rate-limiter.js";
import { createRateLimitMiddleware } from "./middleware/rate-limit.js";
import { createDefaultEmbeddingProvider, MemoryService } from "./modules/memory/service.js";
import { createMemoryRouter } from "./modules/memory/routes.js";
import { NoopJobProducer, type BackgroundJobProducer } from "./infrastructure/queue/producer.js";
import { MetricsRegistry } from "./infrastructure/observability/metrics.js";
import { createTracingMiddleware } from "./infrastructure/observability/tracing.js";
import { AppError } from "./shared/errors/app-error.js";

export interface BuildAppOptions {
  registry?: ProviderRegistry;
  circuitBreakers?: CircuitBreakerRegistry;
  rateLimiter?: RateLimiter;
  memoryService?: MemoryService;
  jobProducer?: BackgroundJobProducer;
  metrics?: MetricsRegistry;
  logger?: boolean;
}

export function buildApp(options: BuildAppOptions = {}): Express {
  const app = express();
  const enableLogger = options.logger ?? true;
  const metrics = options.metrics ?? new MetricsRegistry();

  app.disable("x-powered-by");
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: "2mb" }));
  app.use(createTracingMiddleware({ enabled: config.otelEnabled }));

  // Initialize request auth context consistently on every request.
  app.use((req, _res, next) => {
    req.currentUser = null;
    req.apiKey = null;
    next();
  });

  app.use((req, res, next) => {
    const startedAt = Date.now();
    res.on("finish", () => {
      const durationMs = Date.now() - startedAt;
      metrics.recordHttpRequest(req.method, req.route?.path ?? req.path, res.statusCode);
      if (enableLogger) {
        console.log(
          JSON.stringify({
            method: req.method,
            path: req.originalUrl,
            statusCode: res.statusCode,
            durationMs
          })
        );
      }
    });
    next();
  });

  const registry = options.registry ?? createDefaultProviderRegistry(config);
  const circuitBreakers =
    options.circuitBreakers ??
    new CircuitBreakerRegistry({
      failureThreshold: config.circuitBreakerFailureThreshold,
      recoveryTimeoutMs: config.circuitBreakerRecoveryTimeoutMs
    });
  const rateLimiter =
    options.rateLimiter ??
    new InMemoryRateLimiter({
      maxRequests: config.rateLimitMaxRequests,
      windowMs: config.rateLimitWindowMs
    });
  const memoryService =
    options.memoryService ?? new MemoryService(prisma, createDefaultEmbeddingProvider(config));
  const jobProducer = options.jobProducer ?? new NoopJobProducer();

  const router = new ProviderRouter(registry);
  const orchestrator = new RequestOrchestrator({
    prisma,
    router,
    circuitBreakers,
    memoryService,
    jobProducer,
    metrics
  });

  const rateLimitMiddleware = createRateLimitMiddleware(rateLimiter);

  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "continuum-api",
      framework: "express",
      providersConfigured: registry.listConfigured().map((p) => p.id)
    });
  });

  app.get("/metrics", (_req, res) => {
    res.setHeader("content-type", "text/plain; version=0.0.4; charset=utf-8");
    res.send(metrics.renderPrometheus());
  });

  app.use("/api/v1/auth", createAuthRouter());
  app.use("/api/v1/api-keys", createApiKeyRouter());
  app.use("/api/v1/projects", createProjectRouter());
  app.use("/api/v1", createConversationRouter());
  app.use("/api/v1", createProviderRouter(registry, circuitBreakers));
  app.use("/api/v1", createRequestRouter(orchestrator, rateLimitMiddleware));
  app.use("/api/v1", createUsageRouter());
  app.use("/api/v1", createMemoryRouter(memoryService));

  app.use((_req, res) => {
    res.status(404).json({
      error: "NOT_FOUND",
      message: "Route not found"
    });
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof AppError) {
      return res.status(error.statusCode).json({
        error: error.code,
        message: error.message,
        ...(error.details !== undefined ? { details: error.details } : {})
      });
    }

    if (error instanceof ZodError) {
      return res.status(400).json({
        error: "VALIDATION_ERROR",
        message: "Invalid request payload",
        details: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message
        }))
      });
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        return res.status(409).json({
          error: "CONFLICT",
          message: "A record with the provided unique field already exists"
        });
      }
      if (error.code === "P2025") {
        return res.status(404).json({
          error: "NOT_FOUND",
          message: "Resource not found"
        });
      }
    }

    const maybeHttpError = error as { status?: number; statusCode?: number; message?: string; type?: string };
    if (maybeHttpError?.type === "entity.parse.failed") {
      return res.status(400).json({
        error: "INVALID_JSON",
        message: "Malformed JSON request body"
      });
    }

    const rawStatus = maybeHttpError?.statusCode ?? maybeHttpError?.status;
    const statusCode = typeof rawStatus === "number" && rawStatus >= 400 ? rawStatus : 500;

    if (statusCode >= 500) {
      console.error(error);
    }

    return res.status(statusCode).json({
      error: statusCode >= 500 ? "INTERNAL_SERVER_ERROR" : "REQUEST_ERROR",
      message:
        statusCode >= 500
          ? "An unexpected error occurred"
          : (maybeHttpError.message ?? "Bad request")
    });
  });

  return app;
}
