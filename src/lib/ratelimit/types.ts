/**
 * Shared types for the rate limiting engines.
 *
 * Every engine is a pure, deterministic state machine. Time is always passed
 * in (`now`, whole milliseconds like `Date.now()`), never read from the clock. That is what
 * lets the same code power both the interactive visualizations (virtual
 * clock: pause, step, slow motion) and a real server (Date.now()).
 */

export type Algorithm = 'token-bucket' | 'fixed-window' | 'sliding-log' | 'sliding-counter';

export interface LimiterConfig {
  /** Max requests allowed per window (token bucket: bucket capacity). */
  limit: number;
  /** Window size in ms (token bucket: time to refill a full bucket). */
  windowMs: number;
}

export interface Decision {
  allowed: boolean;
  /** Requests still allowed right now after this decision. */
  remaining: number;
  /** When denied: ms until a request would be allowed again. 0 when allowed. */
  retryAfterMs: number;
}

export interface TokenBucketState {
  algorithm: 'token-bucket';
  tokens: number;
  capacity: number;
  refillPerSec: number;
}

export interface FixedWindowState {
  algorithm: 'fixed-window';
  windowStart: number;
  count: number;
}

export interface SlidingLogState {
  algorithm: 'sliding-log';
  /** Timestamps of accepted requests still inside the window, oldest first. */
  timestamps: number[];
}

export interface SlidingCounterState {
  algorithm: 'sliding-counter';
  windowStart: number;
  current: number;
  previous: number;
  /** Fraction (0..1) of the previous window that still overlaps the sliding window. */
  previousWeight: number;
  /** previous * previousWeight + current */
  estimate: number;
}

export type LimiterState = TokenBucketState | FixedWindowState | SlidingLogState | SlidingCounterState;

export interface RateLimiter {
  readonly algorithm: Algorithm;
  readonly config: LimiterConfig;
  /** Decide on a request arriving at `now` and record it if allowed. */
  tryAcquire(now: number): Decision;
  /** Read-only view of the state at `now` (does not change anything). */
  peek(now: number): LimiterState;
  reset(): void;
}
