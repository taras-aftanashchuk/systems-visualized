import type { Decision, LimiterConfig, RateLimiter, SlidingCounterState } from './types';

/**
 * Sliding window counter (the approximation used by many API gateways).
 *
 * Stores only two counters: the current fixed window and the previous one.
 * The request count of the sliding window is estimated by weighting the
 * previous window by how much of it still overlaps:
 *
 *   estimate = previous × overlap / windowMs + current
 *
 * where `overlap` is how many ms of the previous window are still inside the
 * sliding window. To keep the arithmetic exact, comparisons are done on
 * `estimate × windowMs`, which is a whole number for whole-ms timestamps.
 *
 * O(1) memory like a fixed window, and it smooths away most of the boundary
 * burst. It assumes requests in the previous window were evenly spread, so
 * it can be slightly off in either direction.
 */
export class SlidingCounter implements RateLimiter {
  readonly algorithm = 'sliding-counter' as const;
  private windowStart = Number.NEGATIVE_INFINITY;
  private current = 0;
  private previous = 0;

  constructor(readonly config: LimiterConfig) {}

  private windowOf(now: number): number {
    return Math.floor(now / this.config.windowMs) * this.config.windowMs;
  }

  /** Counters as they would be at `now`, without changing anything. */
  private rolled(now: number) {
    const start = this.windowOf(now);
    if (start === this.windowStart) {
      return { start, current: this.current, previous: this.previous };
    }
    const previous = start - this.windowStart === this.config.windowMs ? this.current : 0;
    return { start, current: 0, previous };
  }

  tryAcquire(now: number): Decision {
    const r = this.rolled(now);
    this.windowStart = r.start;
    this.current = r.current;
    this.previous = r.previous;

    const { limit, windowMs } = this.config;
    const overlap = windowMs - (now - r.start);
    // estimate × windowMs, if this request is counted too
    const scaledWithRequest = this.previous * overlap + (this.current + 1) * windowMs;

    const allowed = scaledWithRequest <= limit * windowMs;
    if (allowed) this.current += 1;

    const scaledNow = this.previous * overlap + this.current * windowMs;
    return {
      allowed,
      remaining: Math.max(0, Math.floor((limit * windowMs - scaledNow) / windowMs)),
      retryAfterMs: allowed ? 0 : this.retryAt() - now,
    };
  }

  /**
   * Earliest time a request would be allowed, assuming no other requests:
   * the first moment where previous × overlap + (current + 1) × windowMs ≤ limit × windowMs.
   */
  private retryAt(): number {
    const { limit, windowMs } = this.config;
    const budget = (limit - this.current - 1) * windowMs;

    if (budget >= 0) {
      // Later in this window, once the previous window's share has shrunk enough.
      const maxOverlap = Math.floor(budget / this.previous);
      return this.windowStart + windowMs - maxOverlap;
    }

    // In the next window, today's count becomes "previous" and the new current is 0.
    const maxOverlap = Math.floor(((limit - 1) * windowMs) / this.current);
    return this.windowStart + 2 * windowMs - maxOverlap;
  }

  peek(now: number): SlidingCounterState {
    const r = this.rolled(now);
    const weight = (this.config.windowMs - (now - r.start)) / this.config.windowMs;
    return {
      algorithm: this.algorithm,
      windowStart: r.start,
      current: r.current,
      previous: r.previous,
      previousWeight: weight,
      estimate: r.previous * weight + r.current,
    };
  }

  reset(): void {
    this.windowStart = Number.NEGATIVE_INFINITY;
    this.current = 0;
    this.previous = 0;
  }
}
