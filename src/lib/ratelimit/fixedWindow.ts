import type { Decision, FixedWindowState, LimiterConfig, RateLimiter } from './types';

/**
 * Fixed window counter.
 *
 * Time is cut into windows aligned to the clock (0–5s, 5–10s, …). Each window
 * has a counter that resets when the next window starts. Cheap and simple,
 * but a client can send `limit` requests at the end of one window and
 * `limit` more at the start of the next: 2× the limit in a short moment.
 */
export class FixedWindow implements RateLimiter {
  readonly algorithm = 'fixed-window' as const;
  private windowStart = Number.NEGATIVE_INFINITY;
  private count = 0;

  constructor(readonly config: LimiterConfig) {}

  private windowOf(now: number): number {
    return Math.floor(now / this.config.windowMs) * this.config.windowMs;
  }

  private countAt(now: number): number {
    return this.windowOf(now) === this.windowStart ? this.count : 0;
  }

  tryAcquire(now: number): Decision {
    const start = this.windowOf(now);
    if (start !== this.windowStart) {
      this.windowStart = start;
      this.count = 0;
    }

    const allowed = this.count < this.config.limit;
    if (allowed) this.count += 1;

    return {
      allowed,
      remaining: this.config.limit - this.count,
      // When denied, wait until the next window starts.
      retryAfterMs: allowed ? 0 : start + this.config.windowMs - now,
    };
  }

  peek(now: number): FixedWindowState {
    return { algorithm: this.algorithm, windowStart: this.windowOf(now), count: this.countAt(now) };
  }

  reset(): void {
    this.windowStart = Number.NEGATIVE_INFINITY;
    this.count = 0;
  }
}
