import type { Decision, LimiterConfig, RateLimiter, TokenBucketState } from './types';

/**
 * Token bucket.
 *
 * The bucket holds up to `limit` tokens and refills at `limit` tokens per
 * `windowMs`. Each request spends one token. Bursts up to the bucket size are
 * allowed; the long-run average rate is capped at the refill rate.
 *
 * The refill rate per ms is usually a fraction (10 tokens / 5000 ms = 0.002),
 * and adding fractions up in floating point drifts. So the bucket stores
 * tokens multiplied by `windowMs`, which keeps every number whole:
 *
 *                    tokens    stored as (× windowMs)
 *   one token          1         5000  = windowMs
 *   refill per ms      0.002     10    = limit
 *   full bucket        10        50000 = limit × windowMs
 */
export class TokenBucket implements RateLimiter {
  readonly algorithm = 'token-bucket' as const;
  /** Tokens × windowMs. */
  private scaledTokens: number;
  private last: number | null = null;

  constructor(readonly config: LimiterConfig) {
    this.scaledTokens = config.limit * config.windowMs;
  }

  private scaledTokensAt(now: number): number {
    if (this.last === null) return this.scaledTokens;
    const { limit, windowMs } = this.config;
    const elapsed = Math.max(0, now - this.last);
    return Math.min(limit * windowMs, this.scaledTokens + elapsed * limit);
  }

  tryAcquire(now: number): Decision {
    const { limit, windowMs } = this.config;
    this.scaledTokens = this.scaledTokensAt(now);
    this.last = now;

    const allowed = this.scaledTokens >= windowMs; // at least one whole token
    if (allowed) this.scaledTokens -= windowMs; // spend it

    return {
      allowed,
      remaining: Math.floor(this.scaledTokens / windowMs),
      // When denied, wait until the missing part of a token has refilled.
      retryAfterMs: allowed ? 0 : Math.ceil((windowMs - this.scaledTokens) / limit),
    };
  }

  peek(now: number): TokenBucketState {
    const { limit, windowMs } = this.config;
    return {
      algorithm: this.algorithm,
      tokens: this.scaledTokensAt(now) / windowMs,
      capacity: limit,
      refillPerSec: (limit * 1000) / windowMs,
    };
  }

  reset(): void {
    this.scaledTokens = this.config.limit * this.config.windowMs;
    this.last = null;
  }
}
