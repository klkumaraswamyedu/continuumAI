import type { Request, RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config/env.js";
import { prisma } from "../plugins/prisma.js";
import { hashApiKey } from "../lib/crypto.js";
import { UnauthorizedError } from "../shared/errors/app-error.js";
import { asyncHandler } from "../shared/http/async-handler.js";

type TokenPayload = { sub: string; email: string };

export async function verifyJwt(req: Request): Promise<void> {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    throw new UnauthorizedError("Authentication required", "UNAUTHORIZED");
  }

  try {
    const token = header.slice("Bearer ".length);
    const payload = jwt.verify(token, config.jwtSecret) as TokenPayload;
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, name: true }
    });

    if (!user) {
      throw new UnauthorizedError("Invalid authentication", "UNAUTHORIZED");
    }
    req.currentUser = user;
  } catch (error) {
    if (error instanceof UnauthorizedError) throw error;
    throw new UnauthorizedError("Invalid or expired token", "UNAUTHORIZED");
  }
}

export async function verifyApiKey(req: Request): Promise<void> {
  const rawHeader = req.headers["x-api-key"];
  const bearerHeader = req.headers.authorization;
  const rawKey =
    typeof rawHeader === "string" && rawHeader.trim().length > 0
      ? rawHeader.trim()
      : bearerHeader?.startsWith("Bearer cont_")
        ? bearerHeader.slice("Bearer ".length).trim()
        : "";

  if (!rawKey) {
    throw new UnauthorizedError("API key required", "INVALID_API_KEY");
  }

  const apiKey = await prisma.apiKey.findUnique({
    where: { keyHash: hashApiKey(rawKey) },
    select: {
      id: true,
      userId: true,
      projectId: true,
      revokedAt: true,
      expiresAt: true,
      user: { select: { id: true, email: true, name: true } }
    }
  });

  if (!apiKey || apiKey.revokedAt) {
    throw new UnauthorizedError("API key is invalid or revoked", "INVALID_API_KEY");
  }

  if (apiKey.expiresAt && apiKey.expiresAt.getTime() <= Date.now()) {
    throw new UnauthorizedError("API key has expired", "API_KEY_EXPIRED");
  }

  await prisma.apiKey.update({
    where: { id: apiKey.id },
    data: { lastUsedAt: new Date() }
  });

  req.apiKey = {
    id: apiKey.id,
    userId: apiKey.userId,
    projectId: apiKey.projectId
  };
  req.currentUser = apiKey.user;
}

export const authenticate: RequestHandler = asyncHandler(async (req, _res, next) => {
  await verifyJwt(req);
  next();
});

export const validateApiKey: RequestHandler = asyncHandler(async (req, _res, next) => {
  await verifyApiKey(req);
  next();
});

export const authenticateGateway: RequestHandler = asyncHandler(async (req, _res, next) => {
  const rawHeader = req.headers["x-api-key"];
  const hasApiKeyHeader = typeof rawHeader === "string" && rawHeader.trim().length > 0;
  const isBearerApiKey = req.headers.authorization?.startsWith("Bearer cont_") ?? false;

  if (hasApiKeyHeader || isBearerApiKey) {
    await verifyApiKey(req);
  } else {
    await verifyJwt(req);
  }

  next();
});
