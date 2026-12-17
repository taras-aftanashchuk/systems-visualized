import { createLimiter } from '../ratelimit';
import type { Algorithm, Decision, LimiterConfig, LimiterState, RateLimiter } from '../ratelimit';
import { createRng, exponentialMs } from './rng';

/**
 * Discrete-event simulation that feeds one stream of requests into one or
 * more rate limiters ("lanes") on a virtual clock.
 *
 * Nothing here touches the DOM or real time: the UI calls `advance(ms)` from
 * requestAnimationFrame (scaled by playback speed), and tests call it
 * directly. Pausing is simply not calling advance.
 */

export type TrafficMode = 'off' | 'steady' | 'random';

export interface RequestEvent {
  id: number;
  t: number;
  /** One decision per lane, same order as `lanes`. */
  decisions: Decision[];
}

export interface LaneStats {
  allowed: number;
  denied: number;
}

export interface RateLimitSimOptions {
  algorithms: Algorithm[];
  config: LimiterConfig;
  seed?: number;
  /** How much history to keep for drawing, in ms. */
  historyMs?: number;
}

export class RateLimitSim {
  t = 0;
  events: RequestEvent[] = [];
  lanes: RateLimiter[] = [];
  stats: LaneStats[] = [];
  mode: TrafficMode = 'off';
  ratePerSec = 0;
  /** Bumped on every change; UIs read it through `subscribe`/`getVersion`. */
  private version = 0;
  private readonly listeners = new Set<() => void>();

  private config: LimiterConfig;
  private algorithms: Algorithm[];
  private seed: number;
  private rng: () => number;
  private nextId = 1;
  private nextArrival: number | null = null;
  private pending: number[] = [];
  private readonly historyMs: number;

  constructor(opts: RateLimitSimOptions) {
    this.algorithms = opts.algorithms;
    this.config = opts.config;
    this.seed = opts.seed ?? 42;
    this.historyMs = opts.historyMs ?? 60_000;
    this.rng = createRng(this.seed);
    this.buildLanes();
  }

  get limiterConfig(): LimiterConfig {
    return this.config;
  }

  get algorithmIds(): readonly Algorithm[] {
    return this.algorithms;
  }

  private buildLanes(): void {
    this.lanes = this.algorithms.map((a) => createLimiter(a, this.config));
    this.stats = this.algorithms.map(() => ({ allowed: 0, denied: 0 }));
  }

  /** Start over at t = 0 with empty limiters and history. Traffic settings are kept. */
  reset(): void {
    this.t = 0;
    this.events = [];
    this.pending = [];
    this.nextId = 1;
    this.rng = createRng(this.seed);
    this.buildLanes();
    this.scheduleNextArrival();
    this.changed();
  }

  setAlgorithms(algorithms: Algorithm[]): void {
    this.algorithms = algorithms;
    this.reset();
  }

  setConfig(config: LimiterConfig): void {
    this.config = config;
    this.reset();
  }

  setTraffic(mode: TrafficMode, ratePerSec: number): void {
    this.mode = mode;
    this.ratePerSec = ratePerSec;
    this.scheduleNextArrival();
    this.changed();
  }

  /** Queue requests at absolute virtual times (ms). */
  schedule(times: number[]): void {
    this.pending.push(...times.filter((t) => t >= this.t));
    this.pending.sort((a, b) => a - b);
    this.changed();
  }

  /** `n` requests starting now, `spacingMs` apart. */
  burst(n: number, spacingMs = 35): void {
    this.schedule(Array.from({ length: n }, (_, i) => this.t + i * spacingMs));
  }

  /** Advance the virtual clock, processing every request that arrives on the way. */
  advance(dtMs: number): void {
    if (dtMs <= 0) return;
    const end = this.t + dtMs;

    for (;;) {
      const fromTraffic = this.nextArrival;
      const fromQueue = this.pending.length ? this.pending[0] : null;
      let at: number | null = null;
      let source: 'traffic' | 'queue' | null = null;

      if (fromTraffic !== null && fromTraffic <= end) {
        at = fromTraffic;
        source = 'traffic';
      }
      if (fromQueue !== null && fromQueue <= end && (at === null || fromQueue < at)) {
        at = fromQueue;
        source = 'queue';
      }
      if (at === null) break;

      if (source === 'queue') this.pending.shift();
      else this.nextArrival = this.nextArrivalAfter(at);

      this.process(at);
    }

    this.t = end;
    const keepFrom = this.t - this.historyMs;
    let drop = 0;
    while (drop < this.events.length && this.events[drop].t < keepFrom) drop++;
    if (drop) this.events.splice(0, drop);
    this.changed();
  }

  /** Store contract for React's useSyncExternalStore (arrow fns keep `this`). */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getVersion = (): number => this.version;

  private changed(): void {
    this.version++;
    for (const listener of this.listeners) listener();
  }

  peek(lane: number): LimiterState {
    return this.lanes[lane].peek(this.t);
  }

  /** Most recent event, if any. */
  get last(): RequestEvent | undefined {
    return this.events[this.events.length - 1];
  }

  private process(at: number): void {
    // Requests carry whole-millisecond timestamps, like Date.now() on a server.
    const t = Math.round(at);
    const decisions = this.lanes.map((l) => l.tryAcquire(t));
    decisions.forEach((d, i) => {
      if (d.allowed) this.stats[i].allowed++;
      else this.stats[i].denied++;
    });
    this.events.push({ id: this.nextId++, t, decisions });
  }

  private scheduleNextArrival(): void {
    this.nextArrival = this.nextArrivalAfter(this.t);
  }

  private nextArrivalAfter(from: number): number | null {
    if (this.mode === 'off' || this.ratePerSec <= 0) return null;
    if (this.mode === 'steady') return from + 1000 / this.ratePerSec;
    return from + exponentialMs(this.rng, this.ratePerSec);
  }
}
