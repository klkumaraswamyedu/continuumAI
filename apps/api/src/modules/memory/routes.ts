import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../plugins/prisma.js";
import { authenticate } from "../../middleware/auth.js";
import { NotFoundError } from "../../shared/errors/app-error.js";
import { asyncHandler } from "../../shared/http/async-handler.js";
import type { MemoryService } from "./service.js";

const idParamsSchema = z.object({
  id: z.string().trim().min(1)
});

const retrieveSchema = z.object({
  query: z.string().trim().min(1, "query is required").max(5000),
  topK: z.number().int().positive().max(20).optional()
});

async function assertConversationOwnership(conversationId: string, userId: string): Promise<void> {
  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, project: { userId } },
    select: { id: true }
  });
  if (!conversation) {
    throw new NotFoundError("Conversation not found");
  }
}

export function createMemoryRouter(memoryService: MemoryService): Router {
  const router = Router();

  router.get(
    "/conversations/:id/memory",
    authenticate,
    asyncHandler(async (req, res) => {
      const { id } = idParamsSchema.parse(req.params);
      await assertConversationOwnership(id, req.currentUser!.id);
      const memory = await memoryService.getMemory(id);
      return res.json(memory);
    })
  );

  router.post(
    "/conversations/:id/retrieve",
    authenticate,
    asyncHandler(async (req, res) => {
      const { id } = idParamsSchema.parse(req.params);
      const body = retrieveSchema.parse(req.body);
      await assertConversationOwnership(id, req.currentUser!.id);
      const result = await memoryService.retrieveContext(id, body.query, body.topK ?? 5);
      return res.json(result);
    })
  );

  router.post(
    "/conversations/:id/rebuild-memory",
    authenticate,
    asyncHandler(async (req, res) => {
      const { id } = idParamsSchema.parse(req.params);
      await assertConversationOwnership(id, req.currentUser!.id);
      const result = await memoryService.rebuildConversationMemory(id);
      return res.json({ conversationId: id, ...result });
    })
  );

  router.get(
    "/conversations/:id/state",
    authenticate,
    asyncHandler(async (req, res) => {
      const { id } = idParamsSchema.parse(req.params);
      await assertConversationOwnership(id, req.currentUser!.id);
      const state = await memoryService.getSessionState(id);
      return res.json({ conversationId: id, state });
    })
  );

  return router;
}
