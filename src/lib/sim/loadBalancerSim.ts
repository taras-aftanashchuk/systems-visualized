import { createBalancer, type Balancer, type BalancerId } from '../loadbalancing';
import { percentile } from '../loadbalancing/stats';
import { createRng, exponentialMs } from './rng';
import { SteppedSim } from './store';

export interface Job {
  id: number;
  arrivedAt: number;
  /** Work in ms on a normal server; a slow server multiplies it. */
  workMs: number;
  startedAt: number;
  finishAt: number;
}

export interface LbServer {
  name: string;
  /** How many requests it works on at once (worker threads, processes…). */
  workers: number;
  running: Job[];
  waiting: Job[];
  done: number;
  /** Time of the last request sent here, for the flash on the diagram. */
  lastPickedAt: number;
}

export interface Completion {
  at: number;
  latencyMs: number;
  server: number;
}

export interface LbSettings {
  /** Requests per second arriving at the load balancer. */
  rate: number;
  /** How many times slower the last server is (1 = healthy). */
  slowFactor: number;
}

export const SERVER_NAMES = ['A', 'B', 'C', 'D'];
export const WORKERS = 2;
export const MEAN_WORK_MS = 200;
export const SLOW_FACTOR = 4;
/** Latency stats cover requests that finished in this many recent ms. */
export const STATS_WINDOW_MS = 10_000;
const SEED = 11;

/**
 * One load balancer in front of four servers. Arrivals and request sizes come
 * from their own seeded random streams, so clusters built with the same seed
 * see exactly the same traffic whatever balancer they use.
 */
export class LbCluster {
  balancer: Balancer;
  servers: LbServer[] = [];
  completions: Completion[] = [];
  private arrivalRng = createRng(SEED);
  private workRng = createRng(SEED + 1);
  private pickRng = createRng(SEED + 2);
  private nextArrivalAt = 0;
  private nextId = 0;

  constructor(
    balancerId: BalancerId,
    private readonly settings: LbSettings,
  ) {
    this.balancer = createBalancer(balancerId, this.pickRng);
    this.reset();
  }

  reset(): void {
    this.arrivalRng = createRng(SEED);
    this.workRng = createRng(SEED + 1);
    this.pickRng = createRng(SEED + 2);
    this.balancer = createBalancer(this.balancer.id, this.pickRng);
    this.servers = SERVER_NAMES.map((name) => ({
      name,
      workers: WORKERS,
      running: [],
      waiting: [],
      done: 0,
      lastPickedAt: -Infinity,
    }));
    this.completions = [];
    this.nextId = 0;
    this.nextArrivalAt = this.gap(0);
  }

  setBalancer(id: BalancerId): void {
    this.balancer = createBalancer(id, this.pickRng);
  }

  /** Called when the arrival rate changes, so the new rate applies right away. */
  rescheduleArrivals(now: number): void {
    this.nextArrivalAt = this.gap(now);
  }

  slowFactorOf(server: number): number {
    return server === this.servers.length - 1 ? this.settings.slowFactor : 1;
  }

  step(t: number): void {
    // 1. Requests that finish now.
    this.servers.forEach((s, i) => {
      const finished = s.running.filter((j) => j.finishAt <= t);
      if (finished.length === 0) return;
      s.running = s.running.filter((j) => j.finishAt > t);
      s.done += finished.length;
      for (const j of finished) this.completions.push({ at: t, latencyMs: t - j.arrivedAt, server: i });
    });
    // 2. New arrivals: the balancer picks a server for each.
    while (this.nextArrivalAt <= t) {
      const job: Job = {
        id: this.nextId++,
        arrivedAt: t,
        workMs: Math.max(1, Math.round(exponentialMs(this.workRng, 1000 / MEAN_WORK_MS))),
        startedAt: -1,
        finishAt: -1,
      };
      const chosen = this.balancer.pick(this.servers.map((s) => ({ inFlight: s.running.length + s.waiting.length })));
      this.servers[chosen].waiting.push(job);
      this.servers[chosen].lastPickedAt = t;
      this.nextArrivalAt = this.gap(this.nextArrivalAt);
    }
    // 3. Free workers take the oldest waiting request.
    this.servers.forEach((s, i) => {
      while (s.running.length < s.workers && s.waiting.length > 0) {
        const job = s.waiting.shift()!;
        job.startedAt = t;
        job.finishAt = t + job.workMs * this.slowFactorOf(i);
        s.running.push(job);
      }
    });
    // Keep only what the stats window needs.
    const cutoff = t - STATS_WINDOW_MS;
    if (this.completions.length > 0 && this.completions[0].at < cutoff) {
      this.completions = this.completions.filter((c) => c.at >= cutoff);
    }
  }

  inFlight(): number {
    return this.servers.reduce((sum, s) => sum + s.running.length + s.waiting.length, 0);
  }

  latencies(): number[] {
    return this.completions.map((c) => c.latencyMs);
  }

  p50(): number {
    return percentile(this.latencies(), 50);
  }

  p99(): number {
    return percentile(this.latencies(), 99);
  }

  /** Arrival time of the next request after `from`, or never when traffic is off. */
  private gap(from: number): number {
    return this.settings.rate > 0
      ? from + Math.max(1, Math.round(exponentialMs(this.arrivalRng, this.settings.rate)))
      : Infinity;
  }
}

/** A store around one or more clusters that share the same settings and clock. */
export class LoadBalancerSim extends SteppedSim {
  readonly settings: LbSettings;
  readonly clusters: LbCluster[];

  constructor(balancers: BalancerId[], { rate = 14, slow = true }: { rate?: number; slow?: boolean } = {}) {
    super();
    this.settings = { rate, slowFactor: slow ? SLOW_FACTOR : 1 };
    this.clusters = balancers.map((id) => new LbCluster(id, this.settings));
  }

  get slow(): boolean {
    return this.settings.slowFactor > 1;
  }

  setRate(rate: number): void {
    this.settings.rate = rate;
    for (const c of this.clusters) c.rescheduleArrivals(this.t);
    this.changed();
  }

  /** Make the last server slow or healthy. Requests already running keep their speed. */
  setSlow(slow: boolean): void {
    this.settings.slowFactor = slow ? SLOW_FACTOR : 1;
    this.changed();
  }

  setBalancer(id: BalancerId): void {
    this.clusters[0].setBalancer(id);
    this.reset();
  }

  reset(): void {
    this.restartClock();
    for (const c of this.clusters) c.reset();
    this.changed();
  }

  protected step(t: number): void {
    for (const c of this.clusters) c.step(t);
  }
}
