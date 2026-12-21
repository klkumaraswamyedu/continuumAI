import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../plugins/prisma.js";
import { authenticate } from "../../middleware/auth.js";
import { asyncHandler } from "../../shared/http/async-handler.js";

const usageQuerySchema = z.object({
  projectId: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().positive().max(100).default(20)
});

export function createUsageRouter(): Router {
  const router = Router();

  router.get(
    "/usage",
    authenticate,
    asyncHandler(async (req, res) => {
      const { projectId, limit } = usageQuerySchema.parse(req.query);
      const userId = req.currentUser!.id;

      const where = {
        userId,
        ...(projectId ? { projectId } : {})
      };

      const [aggregate, byProvider, recentRequests, failedCount, fallbackCount] = await Promise.all([
        prisma.lLMRequest.aggregate({
          where,
          _count: { id: true },
          _avg: { latencyMs: true }
        }),
        prisma.usageRecord.groupBy({
          by: ["provider", "model"],
          where: { request: where },
          _count: { id: true },
          _sum: {
            inputTokens: true,
            outputTokens: true,
            totalTokens: true,
            estimatedCostUsd: true
          }
        }),
        prisma.lLMRequest.findMany({
          where,
          orderBy: { createdAt: "desc" },
          take: limit,
          select: {
            id: true,
            conversationId: true,
            projectId: true,
            provider: true,
            model: true,
            status: true,
            latencyMs: true,
            attemptCount: true,
            fallbackUsed: true,
            errorCode: true,
            createdAt: true,
            usage: {
              select: {
                inputTokens: true,
                outputTokens: true,
                totalTokens: true,
                estimatedCostUsd: true
              }
            }
          }
        }),
        prisma.lLMRequest.count({ where: { ...where, status: "failed" } }),
        prisma.lLMRequest.count({ where: { ...where, fallbackUsed: true } })
      ]);

      const totalInputTokens = byProvider.reduce((sum, row) => sum + (row._sum.inputTokens ?? 0), 0);
      const totalOutputTokens = byProvider.reduce((sum, row) => sum + (row._sum.outputTokens ?? 0), 0);
      const totalTokens = byProvider.reduce((sum, row) => sum + (row._sum.totalTokens ?? 0), 0);
      const totalEstimatedCostUsd = Number(
        byProvider.reduce((sum, row) => sum + Number(row._sum.estimatedCostUsd ?? 0), 0).toFixed(8)
      );

      return res.json({
        summary: {
          totalRequests: aggregate._count.id,
          failedRequests: failedCount,
          fallbackEvents: fallbackCount,
          averageLatencyMs: Math.round(aggregate._avg.latencyMs ?? 0),
          inputTokens: totalInputTokens,
          outputTokens: totalOutputTokens,
          totalTokens,
          estimatedCostUsd: totalEstimatedCostUsd
        },
        byProvider: byProvider.map((row) => ({
          provider: row.provider,
          model: row.model,
          requests: row._count.id,
          inputTokens: row._sum.inputTokens ?? 0,
          outputTokens: row._sum.outputTokens ?? 0,
          totalTokens: row._sum.totalTokens ?? 0,
          estimatedCostUsd: Number(row._sum.estimatedCostUsd ?? 0)
        })),
        recentRequests: recentRequests.map((entry) => ({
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

  return router;
}
