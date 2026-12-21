import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../plugins/prisma.js";
import { authenticate } from "../../middleware/auth.js";
import { NotFoundError } from "../../shared/errors/app-error.js";
import { asyncHandler } from "../../shared/http/async-handler.js";

const createProjectSchema = z.object({
  name: z.string().trim().min(1, "Project name is required").max(120),
  description: z.string().trim().max(500).nullable().optional()
});

const updateProjectSchema = z.object({
  name: z.string().trim().min(1, "Project name cannot be empty").max(120).optional(),
  description: z.string().trim().max(500).nullable().optional()
});

const idParamsSchema = z.object({
  id: z.string().trim().min(1)
});

export function createProjectRouter(): Router {
  const router = Router();

  router.use(authenticate);

  router.post(
    "/",
    asyncHandler(async (req, res) => {
      const body = createProjectSchema.parse(req.body);
      const project = await prisma.project.create({
        data: {
          userId: req.currentUser!.id,
          name: body.name,
          description: body.description || null
        }
      });
      return res.status(201).json({ project });
    })
  );

  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const projects = await prisma.project.findMany({
        where: { userId: req.currentUser!.id },
        orderBy: { updatedAt: "desc" }
      });
      return res.json(projects);
    })
  );

  router.get(
    "/:id",
    asyncHandler(async (req, res) => {
      const { id } = idParamsSchema.parse(req.params);
      const project = await prisma.project.findFirst({
        where: { id, userId: req.currentUser!.id }
      });
      if (!project) throw new NotFoundError("Project not found");
      return res.json({ project });
    })
  );

  router.patch(
    "/:id",
    asyncHandler(async (req, res) => {
      const { id } = idParamsSchema.parse(req.params);
      const body = updateProjectSchema.parse(req.body);

      const data: { name?: string; description?: string | null } = {};
      if (body.name !== undefined) data.name = body.name;
      if (body.description !== undefined) data.description = body.description || null;

      const result = await prisma.project.updateMany({
        where: { id, userId: req.currentUser!.id },
        data
      });
      if (result.count === 0) throw new NotFoundError("Project not found");

      const project = await prisma.project.findUnique({ where: { id } });
      return res.json({ project });
    })
  );

  router.delete(
    "/:id",
    asyncHandler(async (req, res) => {
      const { id } = idParamsSchema.parse(req.params);
      const deleteMemory = req.query.deleteMemory !== "false";

      if (!deleteMemory) {
        const existing = await prisma.project.findFirst({
          where: { id, userId: req.currentUser!.id },
          select: { id: true }
        });
        if (!existing) throw new NotFoundError("Project not found");

        await prisma.conversation.updateMany({
          where: { projectId: id },
          data: { status: "archived" }
        });
        return res.json({ deleted: false, archived: true, memoryPreserved: true });
      }

      const result = await prisma.project.deleteMany({
        where: { id, userId: req.currentUser!.id }
      });
      if (result.count === 0) throw new NotFoundError("Project not found");
      return res.status(204).send();
    })
  );

  return router;
}
