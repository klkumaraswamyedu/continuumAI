export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

export interface CircuitBreakerOptions {
  failureThreshold?: number;
  recoveryTimeoutMs?: number;
  halfOpenSuccessThreshold?: number;
  now?: () => number;
}

export interface CircuitSnapshot {
  state: CircuitState;
  consecutiveFailures: number;
  consecutiveSuccesses: number;
  totalFailures: number;
  totalSuccesses: number;
  lastFailureAt: string | null;
  openedAt: string | null;
  nextAttemptAt: string | null;
}

export class CircuitBreaker {
  private readonly failureThreshold: number;
  private readonly recoveryTimeoutMs: number;
  private readonly halfOpenSuccessThreshold: number;
  private readonly now: () => number;

  private state: CircuitState = "CLOSED";
  private consecutiveFailures = 0;
  private consecutiveSuccesses = 0;
  private totalFailures = 0;
  private totalSuccesses = 0;
  private lastFailureTime: number | null = null;
  private openedTime: number | null = null;

  constructor(options: CircuitBreakerOptions = {}) {
    this.failureThreshold = options.failureThreshold ?? 3;
    this.recoveryTimeoutMs = options.recoveryTimeoutMs ?? 30_000;
    this.halfOpenSuccessThreshold = options.halfOpenSuccessThreshold ?? 1;
    this.now = options.now ?? (() => Date.now());
  }

  canExecute(): boolean {
    if (this.state === "CLOSED") {
      return true;
    }

    if (this.state === "OPEN") {
      if (this.openedTime !== null && this.now() - this.openedTime >= this.recoveryTimeoutMs) {
        this.state = "HALF_OPEN";
        this.consecutiveSuccesses = 0;
        return true;
      }
      return false;
    }

    // HALF_OPEN allows probe traffic.
    return true;
  }

  recordSuccess(): void {
    this.totalSuccesses += 1;
    this.consecutiveFailures = 0;

    if (this.state === "HALF_OPEN") {
      this.consecutiveSuccesses += 1;
      if (this.consecutiveSuccesses >= this.halfOpenSuccessThreshold) {
        this.state = "CLOSED";
        this.openedTime = null;
        this.consecutiveSuccesses = 0;
      }
    }
  }

  recordFailure(): void {
    this.totalFailures += 1;
    this.consecutiveFailures += 1;
    this.consecutiveSuccesses = 0;
    this.lastFailureTime = this.now();

    if (this.state === "HALF_OPEN" || this.consecutiveFailures >= this.failureThreshold) {
      this.state = "OPEN";
      this.openedTime = this.now();
    }
  }

  getState(): CircuitState {
    // Reconcile OPEN -> HALF_OPEN transition for accurate reporting.
    if (
      this.state === "OPEN" &&
      this.openedTime !== null &&
      this.now() - this.openedTime >= this.recoveryTimeoutMs
    ) {
      return "HALF_OPEN";
    }
    return this.state;
  }

  getSnapshot(): CircuitSnapshot {
    const state = this.getState();
    const nextAttemptMs =
      state === "OPEN" && this.openedTime !== null ? this.openedTime + this.recoveryTimeoutMs : null;

    return {
      state,
      consecutiveFailures: this.consecutiveFailures,
      consecutiveSuccesses: this.consecutiveSuccesses,
      totalFailures: this.totalFailures,
      totalSuccesses: this.totalSuccesses,
      lastFailureAt: this.lastFailureTime !== null ? new Date(this.lastFailureTime).toISOString() : null,
      openedAt: this.openedTime !== null ? new Date(this.openedTime).toISOString() : null,
      nextAttemptAt: nextAttemptMs !== null ? new Date(nextAttemptMs).toISOString() : null
    };
  }

  reset(): void {
    this.state = "CLOSED";
    this.consecutiveFailures = 0;
    this.consecutiveSuccesses = 0;
    this.openedTime = null;
  }
}

export class CircuitBreakerRegistry {
  private readonly breakers = new Map<string, CircuitBreaker>();
  private readonly defaultOptions: CircuitBreakerOptions;

  constructor(defaultOptions: CircuitBreakerOptions = {}) {
    this.defaultOptions = defaultOptions;
  }

  get(key: string): CircuitBreaker {
    let breaker = this.breakers.get(key);
    if (!breaker) {
      breaker = new CircuitBreaker(this.defaultOptions);
      this.breakers.set(key, breaker);
    }
    return breaker;
  }

  getAllSnapshots(): Record<string, CircuitSnapshot> {
    const result: Record<string, CircuitSnapshot> = {};
    for (const [key, breaker] of this.breakers.entries()) {
      result[key] = breaker.getSnapshot();
    }
    return result;
  }
}
