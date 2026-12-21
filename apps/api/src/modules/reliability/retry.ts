export interface RetryOptions {
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs: number;
  jitterRatio?: number;
  shouldRetry: (error: unknown) => boolean;
  getRetryAfterMs?: (error: unknown) => number | undefined;
  sleep?: (ms: number) => Promise<void>;
  onRetry?: (attempt: number, delayMs: number, error: unknown) => void;
}

export interface RetryResult<T> {
  value: T;
  attempts: number;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function computeBackoffDelayMs(
  attempt: number,
  baseDelayMs: number,
  maxDelayMs: number,
  jitterRatio = 0.2,
  retryAfterMs?: number
): number {
  const exponential = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, Math.max(0, attempt - 1)));
  const jitter = Math.round(exponential * jitterRatio * Math.random());
  const computed = Math.min(maxDelayMs, exponential + jitter);
  if (retryAfterMs !== undefined && Number.isFinite(retryAfterMs) && retryAfterMs > 0) {
    return Math.min(maxDelayMs, Math.max(computed, retryAfterMs));
  }
  return computed;
}

export async function retryWithBackoff<T>(
  operation: (attempt: number) => Promise<T>,
  options: RetryOptions
): Promise<RetryResult<T>> {
  const sleep = options.sleep ?? defaultSleep;
  const maxAttempts = Math.max(1, options.maxRetries + 1);

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const value = await operation(attempt);
      return { value, attempts: attempt };
    } catch (error) {
      const canRetry = attempt < maxAttempts && options.shouldRetry(error);
      if (!canRetry) {
        throw error;
      }

      const retryAfterMs = options.getRetryAfterMs?.(error);
      const delayMs = computeBackoffDelayMs(
        attempt,
        options.baseDelayMs,
        options.maxDelayMs,
        options.jitterRatio ?? 0.2,
        retryAfterMs
      );
      options.onRetry?.(attempt, delayMs, error);
      await sleep(delayMs);
    }
  }

  // Unreachable because loop always returns or throws.
  throw new Error("Retry loop terminated unexpectedly");
}
