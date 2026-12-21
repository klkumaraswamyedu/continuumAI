import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { prisma } from "../../plugins/prisma.js";
import { config } from "../../config/env.js";
import { ConflictError, UnauthorizedError } from "../../shared/errors/app-error.js";
import { asyncHandler } from "../../shared/http/async-handler.js";

const registerSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  email: z.string().trim().email("A valid email is required").transform((value) => value.toLowerCase()),
  password: z.string().min(10, "Password must be at least 10 characters").max(128)
});

const loginSchema = z.object({
  email: z.string().trim().email("A valid email is required").transform((value) => value.toLowerCase()),
  password: z.string().min(1, "Password is required")
});

export function createAuthRouter(): Router {
  const router = Router();

  router.post(
    "/register",
    asyncHandler(async (req, res) => {
      const { name, email, password } = registerSchema.parse(req.body);

      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        throw new ConflictError("Unable to register with those details", "EMAIL_IN_USE");
      }

      const passwordHash = await bcrypt.hash(password, 12);
      const user = await prisma.user.create({
        data: { name, email, passwordHash },
        select: { id: true, name: true, email: true, createdAt: true }
      });

      return res.status(201).json({ user });
    })
  );

  router.post(
    "/login",
    asyncHandler(async (req, res) => {
      const { email, password } = loginSchema.parse(req.body);

      const user = await prisma.user.findUnique({ where: { email } });
      const valid = user ? await bcrypt.compare(password, user.passwordHash) : false;
      if (!user || !valid) {
        throw new UnauthorizedError("Email or password is incorrect", "INVALID_CREDENTIALS");
      }

      const token = jwt.sign({ sub: user.id, email: user.email }, config.jwtSecret, { expiresIn: "1h" });
      return res.json({
        token,
        tokenType: "Bearer",
        expiresIn: 3600,
        user: { id: user.id, name: user.name, email: user.email }
      });
    })
  );

  return router;
}
