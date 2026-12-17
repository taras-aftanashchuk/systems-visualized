import type { Decision, LimiterConfig, RateLimiter, SlidingLogState } from './types';

/**
 * Sliding window log.
 *
 * Keeps the timestamp of every accepted request. A new request is allowed
 * only if fewer than `limit` accepted requests happened in the last
 * `windowMs`. Exact, with no boundary loophole, but memory grows with the
 * limit (one timestamp per accepted request per client).
 */
export class SlidingLog implements RateLimiter {
  readonly algorithm = 'sliding-log' as const;
  private log: number[] = [];

  constructor(readonly config: LimiterConfig) {}

  /** Timestamps at or before this moment have left the window. */
  private floor(now: number): number {
    return now - this.config.windowMs;
  }

  private prune(now: number): void {
    const floor = this.floor(now);
    let i = 0;
    while (i < this.log.length && this.log[i] <= floor) i++;
    if (i > 0) this.log.splice(0, i);
  }

  tryAcquire(now: number): Decision {
    this.prune(now);

    const allowed = this.log.length < this.config.limit;
    if (allowed) this.log.push(now);

    return {
      allowed,
      remaining: this.config.limit - this.log.length,
      // When denied, wait until the oldest entry leaves the window.
      retryAfterMs: allowed ? 0 : this.log[0] + this.config.windowMs - now,
    };
  }

  peek(now: number): SlidingLogState {
    const floor = this.floor(now);
    return { algorithm: this.algorithm, timestamps: this.log.filter((t) => t > floor) };
  }

  reset(): void {
    this.log = [];
  }
}
