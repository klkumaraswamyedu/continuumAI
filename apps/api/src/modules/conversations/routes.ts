import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../plugins/prisma.js";
import { authenticate } from "../../middleware/auth.js";
import { NotFoundError } from "../../shared/errors/app-error.js";
import { asyncHandler } from "../../shared/http/async-handler.js";

const projectIdParamsSchema = z.object({
  projectId: z.string().trim().min(1)
});

const idParamsSchema = z.object({
  id: z.string().trim().min(1)
});

const createConversationSchema = z.object({
  title: z.string().trim().min(1, "Conversation title is required").max(200)
});

const updateConversationSchema = z.object({
  title: z.string().trim().min(1, "Title cannot be empty").max(200).optional(),
  status: z.enum(["active", "archived"]).optional()
});

const listMessagesQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(200).default(100)
});

export function createConversationRouter(): Router {
  const router = Router();

  router.post(
    "/projects/:projectId/conversations",
    authenticate,
    asyncHandler(async (req, res) => {
      const { projectId } = projectIdParamsSchema.parse(req.params);
      const { title } = createConversationSchema.parse(req.body);

      const project = await prisma.project.findFirst({
        where: { id: projectId, userId: req.currentUser!.id },
        select: { id: true }
      });
      if (!project) throw new NotFoundError("Project not found");

      const conversation = await prisma.conversation.create({
        data: { projectId: project.id, title }
      });
      return res.status(201).json({ conversation });
    })
  );

  router.get(
    "/projects/:projectId/conversations",
    authenticate,
    asyncHandler(async (req, res) => {
      const { projectId } = projectIdParamsSchema.parse(req.params);

      const project = await prisma.project.findFirst({
        where: { id: projectId, userId: req.currentUser!.id },
        select: { id: true }
      });
      if (!project) throw new NotFoundError("Project not found");

      const includeArchived = req.query.includeArchived === "true";
      const conversations = await prisma.conversation.findMany({
        where: {
          projectId: project.id,
          ...(includeArchived ? {} : { status: "active" })
        },
        orderBy: { updatedAt: "desc" }
      });
      return res.json(conversations);
    })
  );

  router.get(
    "/conversations",
    authenticate,
    asyncHandler(async (req, res) => {
      const includeArchived = req.query.includeArchived === "true";
      const conversations = await prisma.conversation.findMany({
        where: {
          project: { userId: req.currentUser!.id },
          ...(includeArchived ? {} : { status: "active" })
        },
        orderBy: { updatedAt: "desc" },
        take: 30,
        include: {
          project: {
            select: { id: true, name: true }
          }
        }
      });
      return res.json({ conversations });
    })
  );

  router.get(
    "/conversations/:id",
    authenticate,
    asyncHandler(async (req, res) => {
      const { id } = idParamsSchema.parse(req.params);
      const conversation = await prisma.conversation.findFirst({
        where: { id, project: { userId: req.currentUser!.id } }
      });
      if (!conversation) throw new NotFoundError("Conversation not found");
      return res.json({ conversation });
    })
  );

  router.get(
    "/conversations/:id/messages",
    authenticate,
    asyncHandler(async (req, res) => {
      const { id } = idParamsSchema.parse(req.params);
      const { limit } = listMessagesQuerySchema.parse(req.query);

      const conversation = await prisma.conversation.findFirst({
        where: { id, project: { userId: req.currentUser!.id } },
        select: { id: true }
      });
      if (!conversation) throw new NotFoundError("Conversation not found");

      const messages = await prisma.message.findMany({
        where: { conversationId: conversation.id },
        orderBy: { sequence: "asc" },
        take: limit
      });

      return res.json({ conversationId: conversation.id, messages });
    })
  );

  router.patch(
    "/conversations/:id",
    authenticate,
    asyncHandler(async (req, res) => {
      const { id } = idParamsSchema.parse(req.params);
      const body = updateConversationSchema.parse(req.body);

      const data: { title?: string; status?: string } = {};
      if (body.title !== undefined) data.title = body.title;
      if (body.status !== undefined) data.status = body.status;

      const result = await prisma.conversation.updateMany({
        where: { id, project: { userId: req.currentUser!.id } },
        data
      });
      if (result.count === 0) throw new NotFoundError("Conversation not found");

      const conversation = await prisma.conversation.findUnique({ where: { id } });
      return res.json({ conversation });
    })
  );

  router.delete(
    "/conversations/:id",
    authenticate,
    asyncHandler(async (req, res) => {
      const { id } = idParamsSchema.parse(req.params);
      const deleteMemory = req.query.deleteMemory !== "false";

      if (!deleteMemory) {
        const result = await prisma.conversation.updateMany({
          where: { id, project: { userId: req.currentUser!.id } },
          data: { status: "archived" }
        });
        if (result.count === 0) throw new NotFoundError("Conversation not found");
        return res.json({ deleted: false, archived: true, memoryPreserved: true });
      }

      const result = await prisma.conversation.deleteMany({
        where: { id, project: { userId: req.currentUser!.id } }
      });
      if (result.count === 0) throw new NotFoundError("Conversation not found");
      return res.status(204).send();
    })
  );

  return router;
}
