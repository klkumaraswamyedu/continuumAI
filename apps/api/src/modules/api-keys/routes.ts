import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../plugins/prisma.js";
import { createApiKey } from "../../lib/crypto.js";
import { authenticate, validateApiKey } from "../../middleware/auth.js";
import { NotFoundError } from "../../shared/errors/app-error.js";
import { asyncHandler } from "../../shared/http/async-handler.js";

const createApiKeySchema = z.object({
  name: z.string().trim().min(1, "Key name is required").max(120),
  projectId: z.string().trim().min(1).optional(),
  expiresAt: z.string().datetime().optional()
});

const idParamsSchema = z.object({
  id: z.string().trim().min(1)
});

export function createApiKeyRouter(): Router {
  const router = Router();

  router.post(
    "/",
    authenticate,
    asyncHandler(async (req, res) => {
      const body = createApiKeySchema.parse(req.body);
      const userId = req.currentUser!.id;

      if (body.projectId) {
        const project = await prisma.project.findFirst({
          where: { id: body.projectId, userId },
          select: { id: true }
        });
        if (!project) {
          throw new NotFoundError("Project not found");
        }
      }

      const generated = createApiKey();
      const saved = await prisma.apiKey.create({
        data: {
          userId,
          projectId: body.projectId ?? null,
          name: body.name,
          keyHash: generated.keyHash,
          prefix: generated.prefix,
          expiresAt: body.expiresAt ? new Date(body.expiresAt) : null
        },
        select: {
          id: true,
          name: true,
          prefix: true,
          projectId: true,
          expiresAt: true,
          createdAt: true
        }
      });

      return res.status(201).json({
        apiKey: generated.rawKey,
        warning: "Copy this key now. It will not be shown again.",
        metadata: saved
      });
    })
  );

  router.get(
    "/",
    authenticate,
    asyncHandler(async (req, res) => {
      const keys = await prisma.apiKey.findMany({
        where: { userId: req.currentUser!.id },
        select: {
          id: true,
          name: true,
          prefix: true,
          projectId: true,
          expiresAt: true,
          lastUsedAt: true,
          revokedAt: true,
          createdAt: true
        },
        orderBy: { createdAt: "desc" }
      });

      return res.json(keys);
    })
  );

  router.delete(
    "/:id",
    authenticate,
    asyncHandler(async (req, res) => {
      const { id } = idParamsSchema.parse(req.params);
      const permanent = req.query.permanent === "true";

      if (permanent) {
        const result = await prisma.apiKey.deleteMany({
          where: { id, userId: req.currentUser!.id }
        });
        if (result.count === 0) {
          throw new NotFoundError("API key not found");
        }
        return res.status(204).send();
      }

      const result = await prisma.apiKey.updateMany({
        where: { id, userId: req.currentUser!.id, revokedAt: null },
        data: { revokedAt: new Date() }
      });
      if (result.count === 0) {
        throw new NotFoundError("API key not found");
      }
      return res.status(204).send();
    })
  );

  router.get(
    "/validate",
    validateApiKey,
    asyncHandler(async (req, res) => {
      return res.json({
        valid: true,
        userId: req.apiKey!.userId,
        keyId: req.apiKey!.id,
        projectId: req.apiKey!.projectId
      });
    })
  );

  return router;
}
