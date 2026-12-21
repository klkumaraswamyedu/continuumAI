import type { RequestHandler } from "express";
import type { RateLimiter } from "../modules/reliability/rate-limiter.js";
import { TooManyRequestsError } from "../shared/errors/app-error.js";
import { asyncHandler } from "../shared/http/async-handler.js";

export function createRateLimitMiddleware(limiter: RateLimiter): RequestHandler {
  return asyncHandler(async (req, res, next) => {
    const key = req.apiKey
      ? `apiKey:${req.apiKey.id}`
      : req.currentUser
        ? `user:${req.currentUser.id}`
        : `ip:${req.ip || "unknown"}`;

    const result = await limiter.check(key);

    res.setHeader("X-RateLimit-Limit", String(result.limit));
    res.setHeader("X-RateLimit-Remaining", String(result.remaining));
    res.setHeader("X-RateLimit-Reset", String(Math.ceil(result.resetAtMs / 1000)));

    if (!result.allowed) {
      res.setHeader("Retry-After", String(result.retryAfterSeconds));
      throw new TooManyRequestsError(
        "Too many requests. Please slow down and try again later.",
        result.retryAfterSeconds
      );
    }

    next();
  });
}
