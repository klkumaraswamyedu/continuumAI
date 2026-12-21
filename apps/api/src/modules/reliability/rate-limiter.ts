export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
}

export interface RateLimiter {
  check(key: string): Promise<RateLimitResult>;
}

export interface InMemoryRateLimiterOptions {
  maxRequests: number;
  windowMs: number;
  now?: () => number;
}

/**
 * Sliding-window in-memory rate limiter for single-instance deployments and tests.
 * For multi-instance horizontal scaling, swap in a Redis-backed implementation.
 */
export class InMemoryRateLimiter implements RateLimiter {
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly now: () => number;
  private readonly hits = new Map<string, number[]>();

  constructor(options: InMemoryRateLimiterOptions) {
    this.maxRequests = options.maxRequests;
    this.windowMs = options.windowMs;
    this.now = options.now ?? (() => Date.now());
  }

  async check(key: string): Promise<RateLimitResult> {
    const currentTime = this.now();
    const windowStart = currentTime - this.windowMs;

    const existing = this.hits.get(key) ?? [];
    const active = existing.filter((timestamp) => timestamp > windowStart);

    if (active.length >= this.maxRequests) {
      const oldest = active[0] ?? currentTime;
      const resetAtMs = oldest + this.windowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - currentTime) / 1000));
      this.hits.set(key, active);
      return {
        allowed: false,
        limit: this.maxRequests,
        remaining: 0,
        resetAtMs,
        retryAfterSeconds
      };
    }

    active.push(currentTime);
    this.hits.set(key, active);

    const oldest = active[0] ?? currentTime;
    const resetAtMs = oldest + this.windowMs;
    return {
      allowed: true,
      limit: this.maxRequests,
      remaining: Math.max(0, this.maxRequests - active.length),
      resetAtMs,
      retryAfterSeconds: 0
    };
  }
}
