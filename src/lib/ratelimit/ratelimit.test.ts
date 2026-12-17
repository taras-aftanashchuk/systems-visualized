import { describe, expect, it } from 'vitest';
import { createLimiter, FixedWindow, SlidingCounter, SlidingLog, TokenBucket } from '.';
import type { Algorithm, LimiterConfig } from '.';
import { createRng } from '../sim/rng';

const cfg: LimiterConfig = { limit: 5, windowMs: 1000 };
const ALL: Algorithm[] = ['token-bucket', 'fixed-window', 'sliding-log', 'sliding-counter'];

/** Random arrival times, sorted, roughly `rate` per second over `durationMs`. */
function arrivals(seed: number, durationMs: number, ratePerSec: number): number[] {
  const rng = createRng(seed);
  const out: number[] = [];
  let t = 0;
  while (t < durationMs) {
    t += Math.floor((-Math.log(1 - rng()) / ratePerSec) * 1000);
    out.push(t);
  }
  return out;
}

/** Replay `history` on a fresh limiter, then report whether a request at `at` would be allowed. */
function cloneAndTry(algorithm: Algorithm, history: number[], at: number): boolean {
  const limiter = createLimiter(algorithm, cfg);
  for (const t of history) limiter.tryAcquire(t);
  return limiter.tryAcquire(at).allowed;
}

describe.each(ALL)('%s: common guarantees', (algorithm) => {
  it('allows a first burst of exactly `limit` requests', () => {
    const l = createLimiter(algorithm, cfg);
    const results = Array.from({ length: cfg.limit + 3 }, () => l.tryAcquire(100).allowed);
    expect(results.filter(Boolean)).toHaveLength(cfg.limit);
    expect(results.slice(0, cfg.limit).every(Boolean)).toBe(true);
  });

  it('reports retryAfterMs on denial, and a request after that wait is allowed', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const times = arrivals(seed, 8000, 12);
      const live = createLimiter(algorithm, cfg);
      for (let i = 0; i < times.length; i++) {
        const d = live.tryAcquire(times[i]);
        if (d.allowed) continue;
        expect(d.retryAfterMs).toBeGreaterThan(0);
        // Replay the same history on a fresh limiter, then wait as told.
        const replay = createLimiter(algorithm, cfg);
        for (let j = 0; j <= i; j++) replay.tryAcquire(times[j]);
        // Exact: one ms earlier is still too early…
        expect(cloneAndTry(algorithm, times.slice(0, i + 1), times[i] + d.retryAfterMs - 1)).toBe(false);
        // …and waiting exactly retryAfterMs is enough.
        expect(replay.tryAcquire(times[i] + d.retryAfterMs).allowed).toBe(true);
      }
    }
  });

  it('peek() does not change the outcome of later requests', () => {
    const a = createLimiter(algorithm, cfg);
    const b = createLimiter(algorithm, cfg);
    for (const t of arrivals(7, 5000, 10)) {
      b.peek(t - 3);
      b.peek(t);
      expect(b.tryAcquire(t)).toEqual(a.tryAcquire(t));
    }
  });

  it('reset() returns to a fresh state', () => {
    const l = createLimiter(algorithm, cfg);
    for (let i = 0; i < 20; i++) l.tryAcquire(10);
    l.reset();
    expect(l.tryAcquire(10).allowed).toBe(true);
  });
});

describe('token bucket', () => {
  it('refills continuously at limit / window', () => {
    const l = new TokenBucket(cfg); // 5 tokens, 5 per second => 1 token / 200ms
    for (let i = 0; i < 5; i++) l.tryAcquire(0);
    expect(l.tryAcquire(0).allowed).toBe(false);
    expect(l.tryAcquire(199).allowed).toBe(false);
    expect(l.tryAcquire(400).allowed).toBe(true); // ~1.0 token after 200ms more
  });

  it('never stores more than its capacity', () => {
    const l = new TokenBucket(cfg);
    l.tryAcquire(0);
    expect(l.peek(1_000_000).tokens).toBe(cfg.limit);
  });

  it('keeps the long-run average at the refill rate', () => {
    const l = new TokenBucket(cfg);
    let allowed = 0;
    for (let t = 0; t < 60_000; t += 20) if (l.tryAcquire(t).allowed) allowed++;
    // 60s × 5/s + initial bucket of 5
    expect(allowed).toBeGreaterThanOrEqual(300);
    expect(allowed).toBeLessThanOrEqual(306);
  });
});

describe('fixed window', () => {
  it('resets the counter at window boundaries aligned to the clock', () => {
    const l = new FixedWindow(cfg);
    for (let i = 0; i < 5; i++) expect(l.tryAcquire(900).allowed).toBe(true);
    const denied = l.tryAcquire(950);
    expect(denied.allowed).toBe(false);
    expect(denied.retryAfterMs).toBe(50);
    expect(l.tryAcquire(1000).allowed).toBe(true);
  });

  it('lets 2× the limit through around a boundary (the known weakness)', () => {
    const l = new FixedWindow(cfg);
    let allowed = 0;
    for (let i = 0; i < 5; i++) if (l.tryAcquire(990 + i).allowed) allowed++;
    for (let i = 0; i < 5; i++) if (l.tryAcquire(1000 + i).allowed) allowed++;
    expect(allowed).toBe(10); // 10 requests within ~15ms
  });
});

describe('sliding log', () => {
  it('never allows more than `limit` in any window-sized span', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const l = new SlidingLog(cfg);
      const accepted: number[] = [];
      for (const t of arrivals(seed, 10_000, 15)) if (l.tryAcquire(t).allowed) accepted.push(t);
      for (const t of accepted) {
        const inWindow = accepted.filter((x) => x > t - cfg.windowMs && x <= t).length;
        expect(inWindow).toBeLessThanOrEqual(cfg.limit);
      }
    }
  });

  it('blocks the boundary burst that a fixed window lets through', () => {
    const l = new SlidingLog(cfg);
    let allowed = 0;
    for (let i = 0; i < 5; i++) if (l.tryAcquire(990 + i).allowed) allowed++;
    for (let i = 0; i < 5; i++) if (l.tryAcquire(1000 + i).allowed) allowed++;
    expect(allowed).toBe(5);
  });

  it('says exactly when the oldest request leaves the window', () => {
    const l = new SlidingLog(cfg);
    for (let i = 0; i < 5; i++) l.tryAcquire(100 + i * 10);
    const d = l.tryAcquire(500);
    expect(d.retryAfterMs).toBe(600); // oldest at 100 leaves at 1100
    expect(l.tryAcquire(1099).allowed).toBe(false);
    expect(l.tryAcquire(1100).allowed).toBe(true);
  });
});

describe('sliding counter', () => {
  it('weights the previous window by its remaining overlap', () => {
    const l = new SlidingCounter(cfg);
    for (let i = 0; i < 4; i++) l.tryAcquire(500);
    const s = l.peek(1250); // 25% into the next window
    expect(s.previous).toBe(4);
    expect(s.current).toBe(0);
    expect(s.previousWeight).toBeCloseTo(0.75);
    expect(s.estimate).toBeCloseTo(3);
  });

  it('forgets the previous window after a gap longer than one window', () => {
    const l = new SlidingCounter(cfg);
    for (let i = 0; i < 5; i++) l.tryAcquire(500);
    expect(l.peek(2500).previous).toBe(0);
  });

  it('mostly blocks the boundary burst', () => {
    const l = new SlidingCounter(cfg);
    let allowed = 0;
    for (let i = 0; i < 5; i++) if (l.tryAcquire(990 + i).allowed) allowed++;
    for (let i = 0; i < 5; i++) if (l.tryAcquire(1000 + i).allowed) allowed++;
    expect(allowed).toBeLessThanOrEqual(6);
  });
});
