import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { prisma } from "../../plugins/prisma.js";
import { authenticate, authenticateGateway } from "../../middleware/auth.js";
import { NotFoundError } from "../../shared/errors/app-error.js";
import { asyncHandler } from "../../shared/http/async-handler.js";
import type { RequestOrchestrator } from "./service.js";

const chatCompletionSchema = z.object({
  conversationId: z.string().trim().min(1, "conversationId is required"),
  message: z.string().trim().min(1, "message is required").max(100_000),
  systemPrompt: z.string().max(20_000).optional(),
  provider: z.enum(["gemini", "groq"]).optional(),
  model: z.string().trim().min(1).max(120).optional(),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().int().positive().max(16_384).optional(),
  allowFallback: z.boolean().optional(),
  useMemory: z.boolean().optional()
});

const listRequestsQuerySchema = z.object({
  projectId: z.string().trim().min(1).optional(),
  conversationId: z.string().trim().min(1).optional(),
  status: z.enum(["succeeded", "failed"]).optional(),
  limit: z.coerce.number().int().positive().max(100).default(25)
});

const idParamsSchema = z.object({
  id: z.string().trim().min(1)
});

export function createRequestRouter(
  orchestrator: RequestOrchestrator,
  rateLimitMiddleware?: RequestHandler
): Router {
  const router = Router();
  const chatHandlers: RequestHandler[] = rateLimitMiddleware
    ? [authenticateGateway, rateLimitMiddleware]
    : [authenticateGateway];

  router.post(
    "/chat/completions",
    ...chatHandlers,
    asyncHandler(async (req, res) => {
      const body = chatCompletionSchema.parse(req.body);
      const idempotencyHeader = req.headers["idempotency-key"];
      const idempotencyKey =
        typeof idempotencyHeader === "string" && idempotencyHeader.trim().length > 0
          ? idempotencyHeader.trim().slice(0, 200)
          : undefined;

      const result = await orchestrator.executeChat({
        userId: req.currentUser!.id,
        apiKeyId: req.apiKey?.id ?? null,
        apiKeyProjectId: req.apiKey?.projectId ?? null,
        conversationId: body.conversationId,
        message: body.message,
        systemPrompt: body.systemPrompt,
        provider: body.provider,
        model: body.model,
        temperature: body.temperature,
        maxTokens: body.maxTokens,
        allowFallback: body.allowFallback,
        useMemory: body.useMemory,
        idempotencyKey
      });

      if (result.replayed) {
        res.setHeader("x-idempotency-replayed", "true");
      }

      return res.status(200).json(result);
    })
  );

  router.get(
    "/requests",
    authenticate,
    asyncHandler(async (req, res) => {
      const query = listRequestsQuerySchema.parse(req.query);
      const requests = await prisma.lLMRequest.findMany({
        where: {
          userId: req.currentUser!.id,
          ...(query.projectId ? { projectId: query.projectId } : {}),
          ...(query.conversationId ? { conversationId: query.conversationId } : {}),
          ...(query.status ? { status: query.status } : {})
        },
        orderBy: { createdAt: "desc" },
        take: query.limit,
        include: {
          usage: {
            select: {
              inputTokens: true,
              outputTokens: true,
              totalTokens: true,
              estimatedCostUsd: true
            }
          }
        }
      });

      return res.json({
        requests: requests.map((entry) => ({
          ...entry,
          usage: entry.usage
            ? {
                ...entry.usage,
                estimatedCostUsd: Number(entry.usage.estimatedCostUsd)
              }
            : null
        }))
      });
    })
  );

  router.get(
    "/requests/:id",
    authenticate,
    asyncHandler(async (req, res) => {
      const { id } = idParamsSchema.parse(req.params);
      const entry = await prisma.lLMRequest.findFirst({
        where: { id, userId: req.currentUser!.id },
        include: { usage: true }
      });
      if (!entry) {
        throw new NotFoundError("Request not found");
      }

      return res.json({
        request: {
          ...entry,
          usage: entry.usage
            ? {
                ...entry.usage,
                estimatedCostUsd: Number(entry.usage.estimatedCostUsd)
              }
            : null
        }
      });
    })
  );

  return router;
}
